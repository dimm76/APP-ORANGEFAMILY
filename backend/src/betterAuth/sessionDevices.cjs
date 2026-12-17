const pool = require("../../db");

function registerSessionDevices(app) {
  app.use("/api/auth/sessions", (req, res, next) => {
    if (!req.user) return res.status(401).json({ ok: false, message: "No autenticado." });
    if (!app.locals.webSessions) return res.status(503).json({ ok: false, message: "Sesiones y dispositivos no está disponible." });
    if (req.method === "DELETE" && app.locals.webSessions.requireOrigin(req)) {
      return res.status(403).json({ ok: false, message: "Origen no autorizado." });
    }
    return next();
  });

  app.get("/api/auth/sessions", async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, 'web' AS kind, "userAgent" AS agent, "createdAt" AS created_at
       FROM public.better_auth_sessions WHERE "userId" = $1 AND "expiresAt" > now()
       UNION ALL
       SELECT id::text, 'legacy', user_agent, created_at FROM public.auth_sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC, id`, [req.user.id]
    );
    const sessions = rows.map(({ id, kind, agent, created_at }) => {
      const current = isCurrent(req, kind, id);
      const android = kind === "legacy" && /Dalvik|Android/i.test(agent ?? "");
      const label = current ? "Este navegador" : android ? "Orange Photos · Android" : "Otro dispositivo";
      return { id, kind, label, current, created_at };
    });
    return res.json({ ok: true, sessions });
  });

  app.delete("/api/auth/sessions/:kind/:id", async (req, res) => {
    const { kind, id } = req.params;
    if (!["web", "legacy"].includes(kind) || !/^[\w-]{1,128}$/.test(id)) {
      return res.status(404).json({ ok: false, message: "Sesión no encontrada." });
    }
    const sql = kind === "web"
      ? 'DELETE FROM public.better_auth_sessions WHERE id = $1 AND "userId" = $2 AND "expiresAt" > now()'
      : 'UPDATE public.auth_sessions SET revoked_at = now() WHERE id::text = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > now()';
    const result = await pool.query(sql, [id, req.user.id]);
    if (!result.rowCount) return res.status(404).json({ ok: false, message: "Sesión no encontrada." });
    return res.json({ ok: true, current: isCurrent(req, kind, id) });
  });
}

function isCurrent(req, kind, id) {
  return id === req.user._sessionId && kind === (req.user._sessionKind || "legacy");
}

module.exports = { registerSessionDevices };
