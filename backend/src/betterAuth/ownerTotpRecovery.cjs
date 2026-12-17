const { randomBytes } = require("node:crypto");
const pool = require("../../db");
const { normalizeEmail } = require("../auth");
const { verifyPassword } = require("../passwordCrypto");
const { generateTotp, recoveryHash, replaceRecoveryCodes, revealTotp, verifyTotp } = require("./totp.cjs");
const { revokeTotpAccess } = require("./totpRoutes.cjs");

const ownerClause = `EXISTS (
  SELECT 1 FROM public.family_memberships fm JOIN public.families f ON f.id = fm.family_id
  WHERE fm.person_id = u.person_id AND fm.status = 'active' AND fm.role = 'owner' AND f.status = 'active'
)`;
const emergencyKey = () => `OF-E-${randomBytes(32).toString("base64url")}`;

function registerOwnerTotpRecovery(app, limitAuthRequests) {
  const limit = limitAuthRequests("totp");
  app.post("/api/auth/owner-recovery/key", limit, async (req, res) => {
    if (!req.user) return res.status(401).json({ ok: false, message: "No autenticado." });
    const web = req.app.locals.webSessions;
    if (!web || web.requireOrigin(req)) return res.status(403).json({ ok: false, message: "Origen no autorizado." });
    const result = await transaction(async client => {
      const { rows: [user] } = await client.query(
        `SELECT u.* FROM public.auth_users u WHERE u.id = $1 AND ${ownerClause} FOR NO KEY UPDATE OF u`, [req.user.id]
      );
      if (!user?.totp_secret || user.totp_recovery_required || !passwordMatches(user, req.body?.password)) return null;
      const step = verifyTotp(user.totp_secret, req.body?.code, user.totp_last_step);
      if (step === null) return null;
      const key = emergencyKey();
      await client.query(
        "UPDATE public.auth_users SET totp_emergency_hash = $2, totp_last_step = $3 WHERE id = $1",
        [user.id, recoveryHash(key), step]
      );
      await audit(client, user.id, "owner_emergency_key_issued");
      return { key };
    });
    return send(res, result);
  });

  app.post("/api/auth/owner-recovery/start", limit, async (req, res) => {
    const web = req.app.locals.webSessions;
    if (!web || web.requireOrigin(req)) return res.status(403).json({ ok: false, message: "Origen no autorizado." });
    const { email, password, key, ticket } = req.body ?? {};
    if (typeof ticket !== "string" || !/^[\w-]{43}$/.test(ticket)) return send(res, null);
    const result = await transaction(async client => {
      const { rows: [user] } = await client.query(
        `SELECT u.* FROM public.auth_users u
         WHERE lower(btrim(u.email)) = $1 AND u.status = 'active'
           AND (u.locked_until IS NULL OR u.locked_until <= now()) AND ${ownerClause}
         FOR NO KEY UPDATE OF u`, [normalizeEmail(email)]
      );
      if (!user?.totp_secret || !passwordMatches(user, password)) return null;
      if (!key && user.totp_recovery_required && user.totp_owner_recovery_hash === recoveryHash(ticket) && user.totp_pending_until > new Date()) {
        return { ticket, secret: revealTotp(user.totp_pending_secret) };
      }
      if (typeof key !== "string" || !/^OF-E-[\w-]{43}$/.test(key) || user.totp_emergency_hash !== recoveryHash(key)) return null;
      const secret = await beginOwnerRecovery(client, user.id, recoveryHash(ticket));
      await audit(client, user.id, "owner_emergency_recovery_started");
      return { ticket, secret };
    });
    if (!result) await audit(pool, null, "owner_emergency_recovery_rejected");
    return send(res, result);
  });

  app.post("/api/auth/owner-recovery/complete", limit, async (req, res) => {
    const web = req.app.locals.webSessions;
    if (!web || web.requireOrigin(req)) return res.status(403).json({ ok: false, message: "Origen no autorizado." });
    const { email, password, ticket, code } = req.body ?? {};
    if (typeof ticket !== "string" || !/^[\w-]{43}$/.test(ticket)) return send(res, null);
    const result = await transaction(async client => {
      const { rows: [user] } = await client.query(
        `SELECT u.* FROM public.auth_users u
         WHERE lower(btrim(u.email)) = $1 AND u.status = 'active' AND u.totp_owner_recovery_hash = $2
           AND u.totp_recovery_required AND u.totp_pending_until > now()
           AND (u.locked_until IS NULL OR u.locked_until <= now()) AND ${ownerClause} FOR NO KEY UPDATE OF u`,
        [normalizeEmail(email), recoveryHash(ticket)]
      );
      const step = user?.totp_pending_secret && passwordMatches(user, password) ? verifyTotp(user.totp_pending_secret, code, null) : null;
      if (step === null) return null;
      const key = emergencyKey();
      const { rows: [updated] } = await client.query(
        `UPDATE public.auth_users SET totp_secret = totp_pending_secret, totp_pending_secret = NULL,
           totp_pending_until = NULL, totp_owner_recovery_hash = NULL, totp_recovery_required = false, totp_last_step = $2,
           totp_emergency_hash = $3, totp_assisted_authorization_id = NULL, totp_revision = totp_revision + 1
         WHERE id = $1 RETURNING totp_revision`, [user.id, step, recoveryHash(key)]
      );
      const codes = await replaceRecoveryCodes(client, user.id, updated.totp_revision);
      if (user.totp_assisted_authorization_id) {
        await client.query(
          `INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, after_data)
           VALUES ($1, 'owner_assisted_recovery_completed', 'auth_user', $1, $2)`,
          [user.id, JSON.stringify({ authorization_id: user.totp_assisted_authorization_id })]
        );
      } else {
        await audit(client, user.id, "owner_emergency_recovery_completed");
      }
      return { key, codes };
    });
    if (!result) await audit(pool, null, "owner_emergency_recovery_confirmation_rejected");
    return send(res, result);
  });
}

async function beginOwnerRecovery(client, userId, ticketHash, authorizationId = null) {
  const { secret, protectedSecret } = generateTotp();
  await client.query(
    `UPDATE public.auth_users SET totp_emergency_hash = NULL, totp_pending_secret = $2,
       totp_owner_recovery_hash = $3, totp_pending_until = now() + interval '24 hours', totp_recovery_required = true,
       totp_assisted_authorization_id = $4, totp_revision = totp_revision + 1 WHERE id = $1`,
    [userId, protectedSecret, ticketHash, authorizationId]
  );
  await revokeTotpAccess(client, userId);
  return secret;
}

function passwordMatches(user, value) {
  return typeof value === "string" && user?.password_hash && verifyPassword(value, user.password_hash);
}

function send(res, result) {
  res.set("Cache-Control", "no-store");
  return result ? res.json({ ok: true, ...result })
    : res.status(400).json({ ok: false, message: "No se pudo verificar la recuperación." });
}

async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query(result ? "COMMIT" : "ROLLBACK");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function audit(client, user, action) {
  await client.query(
    "INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, $2, 'auth_user', $1)",
    [user, action]
  );
}

module.exports = { beginOwnerRecovery, ownerClause, registerOwnerTotpRecovery, transaction };
