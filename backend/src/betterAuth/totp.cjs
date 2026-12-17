const {
  createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual,
} = require("node:crypto");

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const stepMs = 30_000;

function base32(bytes) {
  let accumulator = 0;
  let bits = 0;
  let encoded = "";
  for (const byte of bytes) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += alphabet[(accumulator >>> bits) & 31];
    }
  }
  if (bits) encoded += alphabet[(accumulator << (5 - bits)) & 31];
  return encoded;
}

function totpCode(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

function matchTotp(secret, code, lastStep, now = Date.now()) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / stepMs);
  for (const step of [current, current - 1, current + 1]) {
    if (step < 0 || (lastStep !== null && step <= Number(lastStep))) continue;
    if (timingSafeEqual(Buffer.from(code), Buffer.from(totpCode(secret, step)))) return step;
  }
  return null;
}

const format = "v2.";

function encryptionKey(secret = process.env.TOTP_ENCRYPTION_KEY) {
  const key = Buffer.from(secret || "", "base64url");
  if (key.length !== 32 || key.toString("base64url") !== secret) {
    throw new Error("TOTP_ENCRYPTION_KEY must be a base64url-encoded 32-byte key.");
  }
  return key;
}

function validateTotpEncryptionConfig() {
  encryptionKey();
  if (process.env.TOTP_ENCRYPTION_KEY === process.env.BETTER_AUTH_SECRET) {
    throw new Error("TOTP_ENCRYPTION_KEY must be independent from BETTER_AUTH_SECRET.");
  }
}

function encryptTotp(secret, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(secret), cipher.final()]);
  return format + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function generateTotp() {
  const secret = randomBytes(20);
  return { secret: base32(secret), protectedSecret: encryptTotp(secret, encryptionKey()) };
}

function decryptPayload(payload, key) {
  const packed = Buffer.from(payload, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, packed.subarray(0, 12));
  decipher.setAuthTag(packed.subarray(12, 28));
  return Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]);
}

function decryptTotp(protectedSecret) {
  if (!protectedSecret.startsWith(format)) throw new Error("TOTP seed requires offline re-encryption.");
  return decryptPayload(protectedSecret.slice(format.length), encryptionKey());
}

function reencryptTotp(protectedSecret, { legacySecret, previousKey } = {}) {
  const key = encryptionKey();
  if (protectedSecret.startsWith(format)) {
    if (!previousKey) {
      decryptPayload(protectedSecret.slice(format.length), key);
      return protectedSecret;
    }
    const payload = protectedSecret.slice(format.length);
    try {
      decryptPayload(payload, key);
      return protectedSecret;
    } catch {
      return encryptTotp(decryptPayload(payload, encryptionKey(previousKey)), key);
    }
  }
  if (!legacySecret) throw new Error("An explicit legacy TOTP decryption secret is required.");
  const oldKey = scryptSync(legacySecret, "orangefamily.totp.v1", 32);
  return encryptTotp(decryptPayload(protectedSecret, oldKey), key);
}

const revealTotp = protectedSecret => base32(decryptTotp(protectedSecret));
const verifyTotp = (protectedSecret, code, lastStep, now) =>
  typeof code === "string" && /^\d{6}$/.test(code) ? matchTotp(decryptTotp(protectedSecret), code, lastStep, now) : null;

const recoveryHash = code => createHash("sha256").update(code).digest("hex");

async function replaceRecoveryCodes(client, userId, revision) {
  const codes = Array.from({ length: 8 }, () => `OF-${randomBytes(12).toString("hex").toUpperCase()}`);
  await client.query("DELETE FROM public.auth_totp_recovery_codes WHERE user_id = $1", [userId]);
  await client.query(
    `INSERT INTO public.auth_totp_recovery_codes (user_id, revision, code_hash)
     SELECT $1, $2, unnest($3::text[])`, [userId, revision, codes.map(recoveryHash)]
  );
  return codes;
}

async function consumeRecoveryCode(pool, userId, revision, value) {
  if (typeof value !== "string" || !/^OF-[A-F0-9]{24}$/i.test(value)) return false;
  const used = await pool.query(
    "DELETE FROM public.auth_totp_recovery_codes WHERE user_id = $1 AND revision = $2 AND code_hash = $3",
    [userId, revision, recoveryHash(value.toUpperCase())]
  );
  return used.rowCount === 1;
}

module.exports = { consumeRecoveryCode, generateTotp, matchTotp, replaceRecoveryCodes, revealTotp, totpCode, verifyTotp, recoveryHash, validateTotpEncryptionConfig, reencryptTotp };
