const { createHmac } = require("node:crypto");
const pool = require("../../db");
const { hashToken, readLegacySessionToken, sessionMaxAgeMs, buildSessionCookie } = require("../auth");

const validKey = value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

function registerAndroidSessions(app, limitAuthRequests) {
  app.post("/api/auth/android/exchange", limitAuthRequests("android-exchange"), async (req, res) => {
    const token = readLegacySessionToken(req);
    const key = req.body?.next;
    if (!token || !validKey(key) || !req.user || req.user._sessionKind) {
      return res.status(401).json({ ok: false, message: "No autenticado." });
    }
    const hash = hashToken(key);
    const result = await pool.query(
      `UPDATE public.auth_sessions SET android_refresh_hash = $1
       WHERE id = $2 AND token_hash = $3 AND revoked_at IS NULL AND expires_at > now()
         AND (android_refresh_hash IS NULL OR android_refresh_hash = $1)`,
      [hash, req.user._sessionId, hashToken(token)]
    );
    if (!result.rowCount) return res.status(409).json({ ok: false, message: "La sesión no se puede intercambiar." });
    return res.json({ ok: true });
  });

  app.post("/api/auth/android/renew", limitAuthRequests("android-renew"), async (req, res) => {
    const { current, next } = req.body ?? {};
    if (!validKey(current) || !validKey(next) || current === next) {
      return res.status(400).json({ ok: false, message: "Solicitud no válida." });
    }
    const token = createHmac("sha256", next).update("orangefamily.android.access.v1").digest("base64url");
    const { rows } = await pool.query(
      `UPDATE public.auth_sessions s
       SET android_refresh_hash = $2, token_hash = $3,
           expires_at = CASE WHEN s.android_refresh_hash = $1 OR s.expires_at <= now()
                             THEN now() + $4 * interval '1 millisecond' ELSE s.expires_at END
       FROM public.auth_users u
       WHERE s.user_id = u.id AND u.status = 'active' AND (u.locked_until IS NULL OR u.locked_until <= now())
         AND s.revoked_at IS NULL
         AND (s.android_refresh_hash = $1 OR (s.android_refresh_hash = $2 AND s.token_hash = $3))
       RETURNING s.expires_at`,
      [hashToken(current), hashToken(next), hashToken(token), sessionMaxAgeMs()]
    );
    if (rows.length === 0) return res.status(401).json({ ok: false, message: "Sesión no válida." });
    res.set("Set-Cookie", buildSessionCookie(token, rows[0].expires_at));
    return res.json({ ok: true });
  });

  app.post("/api/auth/android/logout", limitAuthRequests("android-logout"), async (req, res) => {
    const key = req.body?.key;
    if (!validKey(key)) return res.status(400).json({ ok: false, message: "Solicitud no válida." });
    await pool.query(
      "UPDATE public.auth_sessions SET revoked_at = now() WHERE android_refresh_hash = $1 AND revoked_at IS NULL",
      [hashToken(key)]
    );
    return res.json({ ok: true });
  });
}

module.exports = { registerAndroidSessions };
