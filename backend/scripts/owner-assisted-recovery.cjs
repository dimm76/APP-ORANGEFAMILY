require("dotenv").config();
const { createHash, createPublicKey, verify } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { userInfo } = require("node:os");
const pool = require("../db");
const { beginOwnerRecovery, ownerClause, transaction } = require("../src/betterAuth/ownerTotpRecovery.cjs");
const { validateTotpEncryptionConfig } = require("../src/betterAuth/totp.cjs");

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hex = /^[0-9a-f]{64}$/;
const purpose = "orangefamily.owner-assisted-totp.v1";
const maxLifetime = 15 * 60 * 1000;

async function describe() {
  const { D10_OWNER_ID: ownerId, D10_DEPLOYMENT_ID: deploymentId } = process.env;
  if (!uuid.test(ownerId) || !uuid.test(deploymentId)) return false;
  const { rows: [user] } = await pool.query(
    `SELECT u.totp_revision, COALESCE(u.totp_pending_until > now() AND u.totp_recovery_required, false) AS pending
     FROM public.auth_users u WHERE u.id = $1 AND u.status = 'active' AND u.totp_secret IS NOT NULL AND ${ownerClause}`, [ownerId]
  );
  if (!user) return false;
  console.log(JSON.stringify({ ownerId, deploymentId, actor: userInfo().username, expectedRevision: user.totp_revision, pending: user.pending }));
  return true;
}

async function main() {
  const [authorizationPath, signaturePath, ...extra] = process.argv.slice(2);
  if (authorizationPath === "--describe" && !signaturePath && !extra.length) return describe();
  if (!authorizationPath || !signaturePath || extra.length) return false;
  validateTotpEncryptionConfig();
  const publicKey = createPublicKey(await readFile(process.env.D10_OWNER_PUBLIC_KEY_PATH));
  const [message, signature] = await Promise.all([readFile(authorizationPath), readFile(signaturePath)]);
  if (publicKey.asymmetricKeyType !== "ed25519" || message.length > 2048 || signature.length !== 64 ||
      !verify(null, message, publicKey, signature)) return false;
  const authorization = JSON.parse(message);
  if (!authorization || Object.keys(authorization).sort().join() !== "actor,authorizationId,deploymentId,expectedRevision,expiresAt,issuedAt,ownerId,purpose,ticketHash") return false;
  const { authorizationId, deploymentId, expectedRevision, ownerId, actor, ticketHash, issuedAt, expiresAt } = authorization;
  const now = Date.now();
  if (authorization.purpose !== purpose || !uuid.test(deploymentId) || deploymentId !== process.env.D10_DEPLOYMENT_ID ||
      !uuid.test(authorizationId) || !uuid.test(ownerId) || ownerId !== process.env.D10_OWNER_ID ||
      !Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 2147483647 || !hex.test(ticketHash) ||
      actor !== userInfo().username || !Number.isSafeInteger(issuedAt) || !Number.isSafeInteger(expiresAt) ||
      issuedAt > now || expiresAt <= now || expiresAt - issuedAt > maxLifetime) return false;

  return transaction(async client => {
    const { rows: [user] } = await client.query(
      `SELECT u.id FROM public.auth_users u WHERE u.id = $1 AND u.status = 'active'
       AND u.totp_secret IS NOT NULL AND u.totp_revision = $2 AND ${ownerClause} FOR NO KEY UPDATE OF u`, [ownerId, expectedRevision]
    );
    if (!user || Date.now() >= expiresAt) return false;
    const audit = await client.query(
      `INSERT INTO public.audit_logs (action, entity_type, entity_id, after_data)
       VALUES ('owner_assisted_recovery_authorized', 'auth_user', $1, $2)
       ON CONFLICT ((after_data ->> 'authorization_id')) WHERE action = 'owner_assisted_recovery_authorized' DO NOTHING`,
      [user.id, JSON.stringify({ authorization_id: authorizationId, actor, scope: purpose, verification: "ed25519",
        key_fingerprint: createHash("sha256").update(publicKey.export({ type: "spki", format: "der" })).digest("hex") })]
    );
    if (!audit.rowCount) return false;
    await beginOwnerRecovery(client, user.id, ticketHash, authorizationId);
    return true;
  });
}

main().then(committed => {
  if (committed && process.argv[2] !== "--describe") console.log("Assisted recovery started. The owner must complete TOTP enrollment.");
  if (!committed) {
    console.error("Assisted recovery authorization rejected.");
    process.exitCode = 1;
  }
}).catch(() => {
  console.error("Assisted recovery could not be confirmed. Check the audit record before retrying.");
  process.exitCode = 1;
}).finally(() => pool.end());
