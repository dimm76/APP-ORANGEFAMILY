const pool = require("../../db");
const { verifyPassword } = require("../passwordCrypto");
const { generateTotp, replaceRecoveryCodes, verifyTotp } = require("./totp.cjs");

function registerTotpRoutes(app, limitAuthRequests) {
  app.use("/api/auth/totp", (req, res, next) => {
    if (!req.user) return res.status(401).json({ ok: false, message: "No autenticado." });
    const web = req.app.locals.webSessions;
    if (!web) return res.status(503).json({ ok: false, message: "TOTP no está disponible." });
    if (req.method === "POST" && web.requireOrigin(req)) {
      return res.status(403).json({ ok: false, message: "Origen no autorizado." });
    }
    return next();
  });
  app.get("/api/auth/totp", async (req, res) => {
    const { rows } = await pool.query("SELECT totp_secret IS NOT NULL AS enabled FROM public.auth_users WHERE id = $1", [req.user.id]);
    return res.json({ ok: true, enabled: rows[0]?.enabled === true });
  });
  app.post("/api/auth/totp/enroll", limitAuthRequests("totp"), async (req, res) => {
    const { rows: [user] } = await pool.query(
      "SELECT email, password_hash, totp_secret FROM public.auth_users WHERE id = $1", [req.user.id]
    );
    if (!validPassword(user, req.body?.password)) return reject(res, "La contraseña actual no coincide.");
    if (user.totp_secret) return res.status(409).json({ ok: false, message: "La verificación en dos pasos ya está activada." });
    const { secret, protectedSecret } = generateTotp();
    const result = await pool.query(
      `UPDATE public.auth_users SET totp_pending_secret = $2, totp_pending_until = now() + interval '10 minutes'
       WHERE id = $1 AND totp_secret IS NULL AND password_hash = $3`,
      [req.user.id, protectedSecret, user.password_hash]
    );
    if (!result.rowCount) return reject(res, "No se pudo iniciar la configuración.");
    const params = new URLSearchParams({ secret, issuer: "OrangeFamily", algorithm: "SHA1", digits: "6", period: "30" });
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, secret, uri: `otpauth://totp/OrangeFamily:${encodeURIComponent(user.email)}?${params}` });
  });
  app.post("/api/auth/totp/confirm", limitAuthRequests("totp"), async (req, res) => {
    const { rows: [user] } = await pool.query(
      `SELECT totp_pending_secret FROM public.auth_users
       WHERE id = $1 AND totp_secret IS NULL AND totp_pending_until > now()`, [req.user.id]
    );
    const step = user?.totp_pending_secret ? verifyTotp(user.totp_pending_secret, req.body?.code, null) : null;
    if (step === null) return reject(res, "El código no es válido o la configuración ha caducado.");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        `UPDATE public.auth_users SET totp_secret = totp_pending_secret, totp_pending_secret = NULL,
           totp_pending_until = NULL, totp_last_step = $3, totp_revision = totp_revision + 1
         WHERE id = $1 AND totp_pending_secret = $2 AND totp_pending_until > now() AND totp_secret IS NULL
         RETURNING totp_revision`, [req.user.id, user.totp_pending_secret, step]
      );
      if (!rows.length) {
        await client.query("ROLLBACK");
        return reject(res, "La configuración ya no está disponible.");
      }
      const codes = await replaceRecoveryCodes(client, req.user.id, rows[0].totp_revision);
      await client.query("COMMIT");
      res.set("Cache-Control", "no-store");
      return res.json({ ok: true, codes });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  });
  app.post("/api/auth/totp/disable", limitAuthRequests("totp"), async (req, res) => {
    const { rows: [user] } = await pool.query(
      "SELECT password_hash, totp_secret, totp_last_step, totp_revision FROM public.auth_users WHERE id = $1", [req.user.id]
    );
    if (!validPassword(user, req.body?.password)) return reject(res, "La contraseña actual no coincide.");
    const step = user.totp_secret ? verifyTotp(user.totp_secret, req.body?.code, user.totp_last_step) : null;
    if (step === null) return reject(res, "El código no es válido o ya se ha utilizado.");
    const updated = await pool.query(
      `UPDATE public.auth_users SET totp_secret = NULL, totp_pending_secret = NULL,
         totp_pending_until = NULL, totp_last_step = NULL, totp_emergency_hash = NULL,
         totp_owner_recovery_hash = NULL, totp_revision = totp_revision + 1
       WHERE id = $1 AND totp_revision = $2 AND password_hash = $3
         AND (totp_last_step IS NULL OR totp_last_step < $4)`,
      [req.user.id, user.totp_revision, user.password_hash, step]
    );
    if (!updated.rowCount) return reject(res, "El código no es válido o ya se ha utilizado.");
    return res.json({ ok: true });
  });
  app.post("/api/auth/totp/family/:personId/reset", limitAuthRequests("totp"), async (req, res) => {
    if (req.body?.identityVerified !== true || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(req.params.personId)) {
      return reject(res, "Confirma que has verificado la identidad del familiar.");
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows: [target] } = await client.query(
        `SELECT subject.id FROM public.auth_users subject
         JOIN public.family_memberships member ON member.person_id = subject.person_id
         JOIN public.families family ON family.id = member.family_id AND family.status = 'active'
         JOIN public.family_memberships owner ON owner.family_id = family.id
         JOIN public.auth_users actor ON actor.person_id = owner.person_id
         WHERE actor.id = $1 AND actor.status = 'active'
           AND subject.person_id = $2 AND subject.id <> actor.id AND subject.totp_secret IS NOT NULL
           AND member.role = 'member' AND member.status = 'active'
           AND owner.role = 'owner' AND owner.status = 'active'
           AND NOT subject.totp_recovery_required
           AND NOT EXISTS (
             SELECT 1 FROM public.family_memberships subject_owner
             JOIN public.families owned_family ON owned_family.id = subject_owner.family_id AND owned_family.status = 'active'
             WHERE subject_owner.person_id = subject.person_id AND subject_owner.status = 'active' AND subject_owner.role = 'owner'
           )
         FOR NO KEY UPDATE OF subject FOR SHARE OF family, member, owner, actor`, [req.user.id, req.params.personId]
      );
      if (!target) {
        await client.query("ROLLBACK");
        return res.status(403).json({ ok: false, message: "No puedes restablecer el segundo factor de este familiar." });
      }
      await client.query(
        `UPDATE public.auth_users SET totp_secret = NULL, totp_pending_secret = NULL, totp_pending_until = NULL,
           totp_last_step = NULL, totp_revision = totp_revision + 1 WHERE id = $1`, [target.id]
      );
      await revokeTotpAccess(client, target.id);
      await client.query(
        `INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, after_data)
         VALUES ($1, 'family_totp_reset', 'auth_user', $2, $3)`,
        [req.user.id, target.id, { identity_verified: true, scope: "totp,codes,sessions,renewals" }]
      );
      await client.query("COMMIT");
      return res.json({ ok: true });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  });
}

async function revokeTotpAccess(client, userId) {
  await client.query("DELETE FROM public.auth_totp_recovery_codes WHERE user_id = $1", [userId]);
  await client.query('DELETE FROM public.better_auth_sessions WHERE "userId" = $1', [userId]);
  await client.query("UPDATE public.auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
}

function reject(res, message) {
  return res.status(400).json({ ok: false, message });
}

function validPassword(user, password) {
  return typeof password === "string" && user?.password_hash && verifyPassword(password, user.password_hash);
}

module.exports = { registerTotpRoutes, revokeTotpAccess };
