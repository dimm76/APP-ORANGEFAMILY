const { createHash } = require("node:crypto");
const { isIP } = require("node:net");
const pool = require("../../db");

const WINDOW_SECONDS = 15 * 60;
const limits = {
  login: 60,
  activate: 30,
  "forgot-password": 30,
  "reset-password": 30,
  "change-password": 30,
  "android-exchange": 60,
  "android-renew": 120,
  "android-logout": 60,
  totp: 15,
};

function requestOrigin(req) {
  const peer = req.socket.remoteAddress;
  const trustedPeer = process.env.AUTH_TRUST_LOCAL_PROXY === "true"
    && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer);
  const lastForwarded = req.get("X-Forwarded-For")?.split(",").at(-1)?.trim();
  return trustedPeer && isIP(lastForwarded ?? "") ? lastForwarded : peer;
}

function limitAuthRequests(scope) {
  return async (req, res, next) => {
    const originHash = createHash("sha256").update(requestOrigin(req)).digest("hex");
    const { rows } = await pool.query(
      `INSERT INTO public.auth_request_limits (scope, origin_hash, window_start, attempts)
       VALUES ($1, $2, statement_timestamp(), 1)
       ON CONFLICT (scope, origin_hash) DO UPDATE SET
         attempts = CASE WHEN auth_request_limits.window_start <= statement_timestamp() - $3 * interval '1 second'
                         THEN 1 ELSE auth_request_limits.attempts + 1 END,
         window_start = CASE WHEN auth_request_limits.window_start <= statement_timestamp() - $3 * interval '1 second'
                             THEN statement_timestamp() ELSE auth_request_limits.window_start END
       WHERE auth_request_limits.attempts < $4
          OR auth_request_limits.window_start <= statement_timestamp() - $3 * interval '1 second'
       RETURNING attempts`,
      [scope, originHash, WINDOW_SECONDS, limits[scope]]
    );
    if (rows.length === 0) {
      res.set("Retry-After", String(WINDOW_SECONDS));
      return res.status(429).json({ ok: false, message: "Demasiados intentos. Inténtalo más tarde." });
    }
    return next();
  };
}

module.exports = { limitAuthRequests };
