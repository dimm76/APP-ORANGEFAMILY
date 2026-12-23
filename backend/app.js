/* global require, process */
require("dotenv").config();

const express = require("express");
const pool = require("./db");
const { startVideoJobQueueWorker } = require("./src/orangePhotosVideoJobQueue");
const {
  attachAuthToRequest,
  handleAuthLogin,
  handleAuthLogout,
  handleAuthMe,
  handleAuthActivate,
  handleAuthForgotPassword,
  handleAuthResetPassword,
  handleAuthChangePassword,
  buildClearSessionCookie,
  hasWebSessionCookie,
} = require("./src/auth");
const { handleAttachmentsRoutes } = require("./src/attachmentsHttp");
const { handleWikiRoutes } = require("./src/wikiHttp");
const { handleOrangePhotosRoutes } = require("./src/orangePhotosHttp");
const { handleOrangePhotoAlbumAccessRoutes } = require("./src/orangePhotoAlbumAccessHttp");
const { handleOrangePhotosGuestRoutes } = require("./src/orangePhotosGuestHttp");
const { handleFamilyMembersRoutes } = require("./src/familyMembersHttp");
const { handleStorageUsageRoutes } = require("./src/storageUsageHttp");
const { handleAppReleaseRoutes } = require("./src/appReleasesHttp");
const { requireFamilyModule } = require("./src/moduleAccess");
const { createWebSessions } = require("./src/betterAuth/webSessions.cjs");
const { registerSessionDevices } = require("./src/betterAuth/sessionDevices.cjs");
const { limitAuthRequests } = require("./src/betterAuth/requestLimits.cjs");
const { registerAndroidSessions } = require("./src/betterAuth/androidSessions.cjs");
const { validateTotpEncryptionConfig } = require("./src/betterAuth/totp.cjs");
const { registerTotpRoutes } = require("./src/betterAuth/totpRoutes.cjs");
const { registerOwnerTotpRecovery } = require("./src/betterAuth/ownerTotpRecovery.cjs");

const app = express();
const port = Number(process.env.PORT || 3001);

app.use(express.json());
app.use(attachAuthToRequest);

handleOrangePhotosGuestRoutes(app);

function sendAuthResult(res, result) {
  if (result.setCookie) res.setHeader("Set-Cookie", result.setCookie);
  return res.status(result.status).json(result.body);
}

function isWebAuthRequest(req) {
  return req.app.locals.webSessions && req.get("X-OrangeFamily-Web") === "1";
}

async function sendWebAuthResult(res, response) {
  for (const cookie of response.headers.getSetCookie()) res.append("Set-Cookie", cookie);
  return res.status(response.status).json(await response.json());
}

app.post("/api/auth/login", limitAuthRequests("login"), async (req, res) => {
  if (isWebAuthRequest(req)) {
    const response = await app.locals.webSessions.login(req);
    if (response.ok) res.append("Set-Cookie", buildClearSessionCookie());
    return sendWebAuthResult(res, response);
  }
  return sendAuthResult(res, await handleAuthLogin(req));
});

app.post("/api/auth/logout", async (req, res) => {
  const webSession = hasWebSessionCookie(req);
  if (webSession || isWebAuthRequest(req)) {
    const response = await app.locals.webSessions.logout(req);
    if (response.ok) {
      const clearLegacyCookie = webSession ? buildClearSessionCookie() : (await handleAuthLogout(req)).setCookie;
      res.append("Set-Cookie", clearLegacyCookie);
    }
    return sendWebAuthResult(res, response);
  }
  return sendAuthResult(res, await handleAuthLogout(req));
});

app.get("/api/auth/me", async (req, res) => {
  return sendAuthResult(res, await handleAuthMe(req));
});

registerSessionDevices(app);
registerAndroidSessions(app, limitAuthRequests);
registerTotpRoutes(app, limitAuthRequests);
registerOwnerTotpRecovery(app, limitAuthRequests);

app.post("/api/auth/activate", limitAuthRequests("activate"), async (req, res) => sendAuthResult(res, await handleAuthActivate(req)));
app.post("/api/auth/forgot-password", limitAuthRequests("forgot-password"), async (req, res) => sendAuthResult(res, await handleAuthForgotPassword(req)));
app.post("/api/auth/reset-password", limitAuthRequests("reset-password"), async (req, res) => sendAuthResult(res, await handleAuthResetPassword(req)));
app.post("/api/auth/change-password", limitAuthRequests("change-password"), async (req, res) => {
  const webSessions = req.app.locals.webSessions;
  if (!webSessions) return res.status(503).json({ ok: false, message: "El cambio de contraseña no está disponible." });
  const rejected = webSessions.requireOrigin(req);
  if (rejected) return sendWebAuthResult(res, rejected);
  return sendAuthResult(res, await handleAuthChangePassword(req));
});

app.use("/api/wiki", requireFamilyModule("wiki"));
// Todos los attachments actuales pertenecen funcionalmente a Wiki.
app.use("/api/attachments", requireFamilyModule("wiki"));
app.use("/api/orange-photos", requireFamilyModule("orange_photos"));
app.use("/api/orange-photo-albums", requireFamilyModule("orange_photos"));
app.use("/api/orange-photo-tags", requireFamilyModule("orange_photos"));
app.use("/api/orange-photo-members", requireFamilyModule("orange_photos"));

handleAttachmentsRoutes(app);
handleWikiRoutes(app);
handleOrangePhotoAlbumAccessRoutes(app);
handleOrangePhotosRoutes(app);
handleFamilyMembersRoutes(app);
handleStorageUsageRoutes(app);
handleAppReleaseRoutes(app);

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");

    res.status(200).json({
      ok: true,
      service: "orangefamily-api",
      database: "connected",
    });
  } catch (error) {
    console.error("Database health check failed:", error.message);

    res.status(503).json({
      ok: false,
      service: "orangefamily-api",
      database: "unavailable",
    });
  }
});

async function start() {
  const { BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: baseURL } = process.env;
  if (secret || baseURL || process.env.TOTP_ENCRYPTION_KEY) validateTotpEncryptionConfig();
  if (secret || baseURL) {
    if (!secret || !baseURL) throw new Error("BETTER_AUTH_SECRET and BETTER_AUTH_URL are both required.");
    const url = new URL(baseURL);
    if (!["http:", "https:"].includes(url.protocol) || (process.env.NODE_ENV === "production" && url.protocol !== "https:")) {
      throw new Error("BETTER_AUTH_URL must be an HTTP(S) origin (HTTPS in production).");
    }
    app.locals.webSessions = await createWebSessions({ secret, origin: url.origin });
  }
  app.listen(port, () => {
    console.log(`OrangeFamily API listening on http://localhost:${port}`);
  });
  startVideoJobQueueWorker();
}

start().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
