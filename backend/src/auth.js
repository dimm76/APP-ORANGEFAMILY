/* global require, process, module */
const { createHash, randomBytes } = require("node:crypto");
const { isIP } = require("node:net");
const pool = require("../db");
const { hashPassword, verifyPassword } = require("./passwordCrypto");
const { sendPasswordResetEmail } = require("./mailService");
const { normalizeModuleAccess } = require("./moduleAccess");
const { consumeRecoveryCode, verifyTotp } = require("./betterAuth/totp.cjs");

const SESSION_COOKIE_NAME = "of_session";
const MAX_FAILED_LOGINS = 8;
const LOCK_MINUTES = 15;
const SESSION_DEFAULT_MS = 14 * 24 * 60 * 60 * 1000;

function sessionMaxAgeMs() {
  const raw = String(process.env.SESSION_MAX_AGE_MS || "").trim();
  if (!raw) return SESSION_DEFAULT_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 60_000) return SESSION_DEFAULT_MS;
  return Math.min(value, 365 * 24 * 60 * 60 * 1000);
}

function cookieSecure() {
  const configured = String(process.env.SESSION_COOKIE_SECURE || "").trim().toLowerCase();
  return configured === "true" || (!configured && process.env.NODE_ENV === "production");
}

function hashSessionToken(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function createSecureToken() {
  return randomBytes(32).toString("base64url");
}

function parseCookieHeader(req) {
  const raw = req.headers.cookie;
  if (typeof raw !== "string" || !raw.trim()) return {};

  const cookies = {};
  for (const part of raw.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    const name = part.slice(0, separator).trim();
    if (!name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

function buildSessionCookie(token, expiresAt) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Expires=${expiresAt.toUTCString()}`,
    `Max-Age=${Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))}`,
  ];
  if (cookieSecure()) parts.push("Secure");
  return parts.join("; ");
}

function readLegacySessionToken(req) {
  return parseCookieHeader(req)[SESSION_COOKIE_NAME];
}

function buildClearSessionCookie() {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    `Expires=${new Date(0).toUTCString()}`,
  ];
  if (cookieSecure()) parts.push("Secure");
  return parts.join("; ");
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    const address = forwarded.split(",")[0].trim();
    return isIP(address) ? address : null;
  }
  const address = req.socket && req.socket.remoteAddress
    ? String(req.socket.remoteAddress)
    : "";
  return isIP(address) ? address : null;
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

async function insertAuditLog(queryable, userId, action, req) {
  const userAgent = typeof req.headers["user-agent"] === "string"
    ? req.headers["user-agent"]
    : null;
  const ipAddress = clientIp(req);

  try {
    await queryable.query(
      `INSERT INTO public.audit_logs (user_id, action, ip_address, user_agent)
       VALUES ($1, $2, $3::inet, $4)`,
      [userId, action, ipAddress, userAgent]
    );
  } catch {
    // La auditoría no debe revelar ni sustituir el resultado de autenticación.
  }
}

function mapUser(row, memberships = [], externalAccess = null) {
  const displayName = row.preferred_name
    || [row.first_name, row.last_name].filter(Boolean).join(" ")
    || null;

  return {
    id: String(row.user_id),
    email: String(row.email),
    status: String(row.auth_status),
    person: row.person_id ? {
      id: String(row.person_id),
      first_name: String(row.first_name),
      last_name: row.last_name == null ? null : String(row.last_name),
      preferred_name: row.preferred_name == null ? null : String(row.preferred_name),
      display_name: displayName,
    } : null,
    families: memberships.map((membership) => ({
      id: String(membership.family_id),
      name: String(membership.family_name),
      role: String(membership.role),
      module_access: normalizeModuleAccess(membership.module_access, membership.role),
    })),
    external_access: { has_album_grants: Number(externalAccess?.count || 0) > 0, album_grant_count: Number(externalAccess?.count || 0) },
  };
}

async function loadExternalAccess(queryable, userId) {
  if (!userId) return { count: 0 };
  const result = await queryable.query(`SELECT count(*)::int FROM public.orange_photo_album_guest_grants WHERE user_id=$1::uuid AND status='active' AND revoked_at IS NULL AND can_view=true`, [userId]);
  return { count: result.rows[0]?.count || 0 };
}

async function loadUserMemberships(queryable, personId) {
  if (!personId) return [];
  const result = await queryable.query(
    `SELECT f.id AS family_id, f.name AS family_name, fm.role, fm.module_access
     FROM public.family_memberships fm
     INNER JOIN public.families f ON f.id = fm.family_id
     WHERE fm.person_id = $1::uuid
       AND fm.status = 'active'
       AND f.status = 'active'
     ORDER BY f.created_at, f.id`,
    [personId]
  );
  return result.rows;
}

async function loadAuthUser(userId) {
  const { rows: [row] } = await pool.query(
    `SELECT u.id AS user_id, u.email, u.status AS auth_status, u.locked_until,
            u.person_id, p.first_name, p.last_name, p.preferred_name
     FROM public.auth_users u
     LEFT JOIN public.persons p ON p.id = u.person_id
     WHERE u.id = $1::uuid`,
    [userId]
  );
  if (!row || row.auth_status !== "active" || new Date(row.locked_until).getTime() > Date.now()) {
    return null;
  }
  return mapUser(row, await loadUserMemberships(pool, row.person_id), await loadExternalAccess(pool, row.user_id));
}

function hasWebSessionCookie(req, cookies = parseCookieHeader(req)) {
  const webSessions = req.app?.locals.webSessions;
  return Boolean(webSessions && Object.hasOwn(cookies, webSessions.cookieName));
}

async function attachAuthToRequest(req, res, next) {
  req.user = null;
  const cookies = parseCookieHeader(req);
  if (hasWebSessionCookie(req, cookies)) {
    const webSessions = req.app.locals.webSessions;
    const active = await webSessions.getSession(req);
    const user = active && await loadAuthUser(active.user.id);
    const sameOrigin = req.get("Sec-Fetch-Site") === "same-origin" || req.get("Origin") === webSessions.origin;
    const session = user && (sameOrigin ? await webSessions.refreshSession(req, res, active) : active);
    if (session) req.user = { ...user, _sessionId: session.session.id, _sessionKind: "web" };
    return next();
  }
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token || typeof token !== "string" || !token.trim()) return next();

  try {
    const result = await pool.query(
      `SELECT u.id AS user_id, u.email, u.status AS auth_status, u.locked_until,
              u.person_id, s.id AS session_id, s.expires_at, s.revoked_at, s.last_seen_at,
              p.first_name, p.last_name, p.preferred_name
       FROM public.auth_sessions s
       INNER JOIN public.auth_users u ON u.id = s.user_id
       LEFT JOIN public.persons p ON p.id = u.person_id
       WHERE s.token_hash = $1
       LIMIT 1`,
      [hashSessionToken(token.trim())]
    );
    const row = result.rows[0];
    const expiresAt = row && row.expires_at ? new Date(row.expires_at).getTime() : 0;
    const lockedUntil = row && row.locked_until ? new Date(row.locked_until).getTime() : 0;
    if (!row || row.revoked_at || expiresAt <= Date.now()
      || row.auth_status !== "active" || lockedUntil > Date.now()) {
      return next();
    }

    const memberships = await loadUserMemberships(pool, row.person_id);
    req.user = { ...mapUser(row, memberships, await loadExternalAccess(pool, row.user_id)), _sessionId: String(row.session_id) };
    if (!row.last_seen_at || Date.now() - new Date(row.last_seen_at).getTime() >= 86400_000) {
      await pool.query(
        `UPDATE public.auth_sessions SET last_seen_at = now()
         WHERE id = $1 AND revoked_at IS NULL
           AND (last_seen_at IS NULL OR last_seen_at <= now() - interval '1 day')`,
        [row.session_id]
      ).catch(() => {});
    }
  } catch {
    req.user = null;
  }
  return next();
}

function toPublicUser(user) {
  const publicUser = { ...user };
  delete publicUser._sessionId;
  delete publicUser._sessionKind;
  return publicUser;
}

function requireAuthUser(req) {
  if (!req.user || !req.user.id) {
    return { ok: false, status: 401, body: { ok: false, message: "No autenticado." } };
  }
  return { ok: true };
}

async function handleAuthLogin(req, issueWebSession) {
  const email = normalizeEmail(req.body && req.body.email);
  const password = req.body && typeof req.body.password === "string" ? req.body.password : "";
  if (!email || !email.includes("@") || !password) {
    return { status: 400, body: { ok: false, message: "Email y contraseña son obligatorios." } };
  }

  const genericFailure = { status: 401, body: { ok: false, message: "Credenciales incorrectas." } };
  let row;
  try {
    const result = await pool.query(
      `SELECT id, person_id, email, password_hash, status, locked_until, failed_login_count,
              totp_secret, totp_last_step, totp_revision, totp_recovery_required
       FROM public.auth_users
       WHERE lower(btrim(email)) = $1
       LIMIT 1`,
      [email]
    );
    row = result.rows[0];
  } catch {
    return { status: 503, body: { ok: false, message: "Servicio no disponible." } };
  }

  if (!row) {
    await insertAuditLog(pool, null, "login_failed", req);
    return genericFailure;
  }

  const userId = String(row.id);
  const lockedUntil = row.locked_until ? new Date(row.locked_until).getTime() : 0;
  if (lockedUntil > Date.now() || !["active", "locked"].includes(String(row.status))) {
    await insertAuditLog(pool, userId, "login_failed", req);
    return genericFailure;
  }

  if (!row.password_hash || !verifyPassword(password, String(row.password_hash))) {
    try {
      await recordLoginFailure(userId);
    } catch {
      // Se mantiene una respuesta genérica para no exponer errores internos.
    }
    await insertAuditLog(pool, userId, "login_failed", req);
    return genericFailure;
  }

  const nativeClient = req.headers["x-orangefamily-android"] === "1";
  if (row.totp_recovery_required) {
    return { status: 403, body: { ok: false, code: "TOTP_RECOVERY_PENDING",
      message: "Completa la recuperación del segundo factor antes de iniciar sesión." } };
  }
  if (row.totp_secret) {
    if (!issueWebSession && !nativeClient) {
      return { status: 403, body: { ok: false, code: "APP_UPDATE_REQUIRED",
        message: "Actualiza Orange Photos para iniciar sesión con verificación en dos pasos." } };
    }
    if (!req.body.secondFactor) {
      return { status: 403, body: { ok: false, code: "TOTP_REQUIRED",
        message: "Introduce el código de verificación." } };
    }
    const step = verifyTotp(row.totp_secret, req.body.secondFactor, row.totp_last_step);
    const verified = step === null
      ? await consumeRecoveryCode(pool, userId, row.totp_revision, req.body.secondFactor)
      : await consumeLoginTotp(userId, row.totp_revision, step);
    if (!verified) {
      await recordLoginFailure(userId);
      await insertAuditLog(pool, userId, "totp_login_failed", req);
      return { status: 401, body: { ok: false, code: "TOTP_INVALID",
        message: "El código no es válido o ya se ha utilizado." } };
    }
  }
  const token = issueWebSession ? undefined : createSecureToken();
  const androidRefresh = !issueWebSession && nativeClient ? createSecureToken() : null;
  const expiresAt = new Date(Date.now() + sessionMaxAgeMs());
  if (issueWebSession) await issueWebSession(userId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      `UPDATE public.auth_users
       SET failed_login_count = 0, locked_until = NULL, status = 'active', last_login_at = now()
       WHERE id = $1::uuid
         AND password_hash = $2
         AND totp_revision = $3
         AND status IN ('active', 'locked')
         AND (locked_until IS NULL OR locked_until <= now())`,
      [userId, row.password_hash, row.totp_revision]
    );
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return genericFailure;
    }
    if (!issueWebSession) {
      if (row.totp_secret) {
        await client.query("SELECT set_config('orangefamily.verified_totp_user', $1, true)", [userId]);
      }
      await client.query(
        `INSERT INTO public.auth_sessions
          (user_id, token_hash, ip_address, user_agent, expires_at${androidRefresh ? ", android_refresh_hash" : ""})
         VALUES ($1::uuid, $2, $3::inet, $4, $5${androidRefresh ? ", $6" : ""})`,
        [userId, hashSessionToken(token), clientIp(req), req.headers["user-agent"] || null, expiresAt,
          ...(androidRefresh ? [hashSessionToken(androidRefresh)] : [])]
      );
    }
    await client.query("COMMIT");
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    return { status: 503, body: { ok: false, message: "No se pudo crear la sesión." } };
  } finally {
    client.release();
  }

  await insertAuditLog(pool, userId, "login_success", req);
  try {
    const user = await loadAuthUser(userId);
    if (!user) return genericFailure;
    return {
      status: 200,
      body: { ok: true, user, ...(androidRefresh ? { refresh_token: androidRefresh } : {}) },
      setCookie: issueWebSession ? undefined : buildSessionCookie(token, expiresAt),
    };
  } catch {
    return { status: 503, body: { ok: false, message: "Servicio no disponible." } };
  }
}

async function consumeLoginTotp(userId, revision, step) {
  const result = await pool.query(
    `UPDATE public.auth_users SET totp_last_step = $3
     WHERE id = $1 AND totp_revision = $2 AND totp_secret IS NOT NULL
       AND (totp_last_step IS NULL OR totp_last_step < $3)`,
    [userId, revision, step]
  );
  return result.rowCount === 1;
}

async function recordLoginFailure(userId) {
  await pool.query(
    `UPDATE public.auth_users SET failed_login_count = failed_login_count + 1,
       locked_until = CASE WHEN failed_login_count + 1 >= $2 THEN now() + ($3::int * interval '1 minute') ELSE locked_until END,
       status = CASE WHEN failed_login_count + 1 >= $2 THEN 'locked' ELSE status END
     WHERE id = $1 AND (locked_until IS NULL OR locked_until <= now())`,
    [userId, MAX_FAILED_LOGINS, LOCK_MINUTES]
  );
}

async function handleAuthLogout(req) {
  const token = parseCookieHeader(req)[SESSION_COOKIE_NAME];
  if (token && typeof token === "string" && token.trim()) {
    try {
      const result = await pool.query(
        `UPDATE public.auth_sessions
         SET revoked_at = now()
         WHERE token_hash = $1 AND revoked_at IS NULL
         RETURNING user_id`,
        [hashSessionToken(token.trim())]
      );
      if (result.rows[0]) {
        await insertAuditLog(pool, String(result.rows[0].user_id), "logout", req);
      }
    } catch {
      // La cookie se elimina incluso si la sesión ya no está disponible.
    }
  }
  return { status: 200, body: { ok: true }, setCookie: buildClearSessionCookie() };
}

async function handleAuthMe(req) {
  const check = requireAuthUser(req);
  if (!check.ok) return { status: check.status, body: check.body };
  return { status: 200, body: { ok: true, user: toPublicUser(req.user) } };
}

function validNewPassword(value) {
  return typeof value === "string" && value.length >= 10;
}

async function handleAuthChangePassword(req) {
  const check = requireAuthUser(req);
  if (!check.ok) return check;
  const { currentPassword, newPassword } = req.body ?? {};
  if (typeof currentPassword !== "string" || !currentPassword || !validNewPassword(newPassword)) {
    return { status: 400, body: { ok: false, message: "Indica tu contraseña actual y una nueva de al menos 10 caracteres." } };
  }
  const { id, _sessionId, _sessionKind } = req.user;
  const web = _sessionKind === "web";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [user] } = await client.query(
      "SELECT password_hash FROM public.auth_users WHERE id = $1 AND status = 'active' AND (locked_until IS NULL OR locked_until <= now()) FOR NO KEY UPDATE",
      [id]
    );
    const session = await client.query(web
      ? 'SELECT id FROM public.better_auth_sessions WHERE id = $1 AND "userId" = $2 AND "expiresAt" > now() FOR UPDATE'
      : 'SELECT id FROM public.auth_sessions WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > now() FOR UPDATE',
      [_sessionId, id]);
    if (!user || !session.rowCount) {
      await client.query("ROLLBACK");
      return { status: 401, body: { ok: false, message: "No autenticado." } };
    }
    if (!user.password_hash || !verifyPassword(currentPassword, user.password_hash)) {
      await client.query("ROLLBACK");
      return { status: 400, body: { ok: false, message: "La contraseña actual no coincide." } };
    }
    if (web) await client.query("SELECT set_config('orangefamily.keep_web_session', $1, true)", [_sessionId]);
    await client.query("UPDATE public.auth_users SET password_hash = $2 WHERE id = $1", [id, hashPassword(newPassword)]);
    await client.query(
      "UPDATE public.auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL AND id IS DISTINCT FROM $2::uuid",
      [id, web ? null : _sessionId]
    );
    await client.query(
      "INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'password_changed', 'auth_user', $1)",
      [id]
    );
    await client.query("COMMIT");
    return { status: 200, body: { ok: true } };
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    return { status: 503, body: { ok: false, message: "No se pudo actualizar la contraseña." } };
  } finally {
    client.release();
  }
}

async function handleAuthActivate(req) {
  const token = req.body && typeof req.body.token === "string" ? req.body.token.trim() : "";
  const password = req.body && req.body.password;
  if (!token || !validNewPassword(password)) return { status: 400, body: { ok: false, message: "Token y contraseña de al menos 10 caracteres son obligatorios." } };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      `SELECT t.id, t.user_id FROM public.auth_activation_tokens t
       INNER JOIN public.auth_users u ON u.id=t.user_id
       WHERE t.token_hash=$1 AND t.used_at IS NULL AND t.expires_at>now() AND u.status='pending'
       FOR UPDATE`,
      [hashSessionToken(token)]
    );
    const row = found.rows[0];
    if (!row) { await client.query("ROLLBACK"); return { status: 400, body: { ok: false, message: "El enlace de activación no es válido o ha caducado." } }; }
    await client.query(`UPDATE public.auth_users SET password_hash=$2,status='active',email_verified=true,failed_login_count=0,locked_until=NULL WHERE id=$1`, [row.user_id, hashPassword(password)]);
    await client.query(`UPDATE public.auth_activation_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL`, [row.user_id]);
    await client.query("COMMIT");
    return { status: 200, body: { ok: true } };
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    return { status: 503, body: { ok: false, message: "No se pudo activar la cuenta." } };
  } finally { client.release(); }
}

async function createPasswordResetForUser(queryable, userId) {
  const token = createSecureToken();
  await queryable.query(`UPDATE public.auth_password_reset_tokens SET used_at=now() WHERE user_id=$1::uuid AND used_at IS NULL`, [userId]);
  await queryable.query(`INSERT INTO public.auth_password_reset_tokens(user_id,token_hash,expires_at) VALUES($1::uuid,$2,now()+interval '60 minutes')`, [userId, hashSessionToken(token)]);
  return token;
}

async function handleAuthForgotPassword(req) {
  const generic = { status: 200, body: { ok: true, message: "Si existe una cuenta asociada, recibirás un correo." } };
  const email = normalizeEmail(req.body && req.body.email);
  if (!email) return generic;
  try {
    const found = await pool.query(`SELECT u.id,u.email,p.first_name,p.last_name FROM public.auth_users u LEFT JOIN public.persons p ON p.id=u.person_id WHERE lower(btrim(u.email))=$1 AND u.status='active' AND u.password_hash IS NOT NULL LIMIT 1`, [email]);
    const user = found.rows[0];
    if (!user) return generic;
    const token = await createPasswordResetForUser(pool, user.id);
    await insertAuditLog(pool, user.id, "password_reset_requested", req);
    await sendPasswordResetEmail({ to: user.email, displayName: [user.first_name, user.last_name].filter(Boolean).join(" "), token });
  } catch (error) {
    console.error("Password reset email failed:", error.message);
  }
  return generic;
}

async function handleAuthResetPassword(req) {
  const token = req.body && typeof req.body.token === "string" ? req.body.token.trim() : "";
  const password = req.body && req.body.password;
  if (!token || !validNewPassword(password)) return { status: 400, body: { ok: false, message: "Token y contraseña de al menos 10 caracteres son obligatorios." } };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(`SELECT t.id,t.user_id FROM public.auth_password_reset_tokens t INNER JOIN public.auth_users u ON u.id=t.user_id WHERE t.token_hash=$1 AND t.used_at IS NULL AND t.expires_at>now() AND u.status='active' FOR UPDATE OF t,u`, [hashSessionToken(token)]);
    const row = found.rows[0];
    if (!row) { await client.query("ROLLBACK"); return { status: 400, body: { ok: false, message: "El enlace de recuperación no es válido o ha caducado." } }; }
    await client.query(`UPDATE public.auth_users SET password_hash=$2,status='active',failed_login_count=0,locked_until=NULL WHERE id=$1`, [row.user_id, hashPassword(password)]);
    await client.query(`UPDATE public.auth_password_reset_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL`, [row.user_id]);
    await client.query(`UPDATE public.auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [row.user_id]);
    await client.query(`INSERT INTO public.audit_logs(user_id,action,entity_type,entity_id) VALUES($1,'password_reset_completed','auth_user',$1)`, [row.user_id]);
    await client.query("COMMIT");
    return { status: 200, body: { ok: true } };
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    return { status: 503, body: { ok: false, message: "No se pudo actualizar la contraseña." } };
  } finally { client.release(); }
}

module.exports = {
  SESSION_COOKIE_NAME,
  buildClearSessionCookie,
  buildSessionCookie,
  readLegacySessionToken,
  normalizeEmail,
  hasWebSessionCookie,
  sessionMaxAgeMs,
  attachAuthToRequest,
  handleAuthLogin,
  handleAuthLogout,
  handleAuthMe,
  handleAuthActivate,
  handleAuthForgotPassword,
  handleAuthResetPassword,
  handleAuthChangePassword,
  createPasswordResetForUser,
  createSecureToken,
  hashToken: hashSessionToken,
};
