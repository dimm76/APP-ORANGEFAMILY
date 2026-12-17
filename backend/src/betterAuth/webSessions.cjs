const pool = require("../../db");
const { handleAuthLogin } = require("../auth");

const WEB_IDLE_SECONDS = 30 * 24 * 60 * 60;
const WEB_REFRESH_SECONDS = 5 * 60;

async function createWebSessions({ secret, origin }) {
  const [{ betterAuth }, { createAuthEndpoint }, { deleteSessionCookie, setSessionCookie }] = await Promise.all([
    import("better-auth"),
    import("better-auth/api"),
    import("better-auth/cookies"),
  ]);
  await pool.query('SELECT id FROM better_auth_users LIMIT 0');
  await pool.query('SELECT token, "userId", "expiresAt" FROM better_auth_sessions LIMIT 0');
  const auth = betterAuth({
    baseURL: origin,
    secret,
    database: pool,
    user: { modelName: "better_auth_users" },
    session: {
      modelName: "better_auth_sessions",
      expiresIn: WEB_IDLE_SECONDS,
      updateAge: WEB_REFRESH_SECONDS,
    },
    advanced: { cookiePrefix: "of_web", database: { validateSchema: false } },
    plugins: [{
      id: "orangefamily-web-login",
      endpoints: {
        orangeFamilyLogin: createAuthEndpoint("/orangefamily-login", { method: "POST" }, async (ctx) => {
          let issued;
          const result = await handleAuthLogin({
            body: ctx.body,
            headers: Object.fromEntries(ctx.headers),
          }, async (userId) => {
            const user = await ctx.context.internalAdapter.findUserById(userId);
            const session = await ctx.context.internalAdapter.createSession(userId);
            issued = { user, session };
          });
          if (result.status === 200) {
            await setSessionCookie(ctx, issued);
          } else if (issued) {
            await ctx.context.internalAdapter.deleteSession(issued.session.token);
          }
          ctx.setStatus(result.status);
          return ctx.json(result.body);
        }),
        orangeFamilyLogout: createAuthEndpoint("/orangefamily-logout", { method: "POST" }, async (ctx) => {
          const cookieName = ctx.context.authCookies.sessionToken.name;
          const token = await ctx.getSignedCookie(cookieName, ctx.context.secret);
          if (token) await ctx.context.internalAdapter.deleteSession(token);
          deleteSessionCookie(ctx);
          return ctx.json({ ok: true });
        }),
      },
    }],
  });

  function headers(req) {
    const forwardedHeaders = new Headers(req.headers);
    if (!forwardedHeaders.has("x-forwarded-for") && req.socket.remoteAddress) {
      forwardedHeaders.set("x-forwarded-for", req.socket.remoteAddress);
    }
    return forwardedHeaders;
  }

  function requireOrigin(req) {
    if (req.headers.origin === origin) return null;
    return Response.json({ ok: false, message: "Origen no autorizado." }, { status: 403 });
  }

  return {
    origin,
    cookieName: (await auth.$context).authCookies.sessionToken.name,
    requireOrigin,
    async login(req) {
      return requireOrigin(req) || auth.api.orangeFamilyLogin({
        headers: headers(req), body: req.body, asResponse: true,
      });
    },
    getSession(req) {
      return auth.api.getSession({ headers: headers(req), query: { disableRefresh: true } });
    },
    async refreshSession(req, res, active) {
      if (Date.now() < new Date(active.session.expiresAt).getTime() - (WEB_IDLE_SECONDS - WEB_REFRESH_SECONDS) * 1000) {
        return active;
      }
      const response = await auth.api.getSession({ headers: headers(req), asResponse: true });
      for (const cookie of response.headers.getSetCookie()) res.append("Set-Cookie", cookie);
      return response.ok ? response.json() : null;
    },
    async logout(req) {
      return requireOrigin(req) || auth.api.orangeFamilyLogout({ headers: headers(req), asResponse: true });
    },
  };
}

module.exports = { createWebSessions };
