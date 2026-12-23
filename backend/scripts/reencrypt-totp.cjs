require("dotenv").config();
const pool = require("../db");
const { reencryptTotp, validateTotpEncryptionConfig } = require("../src/betterAuth/totp.cjs");

async function run() {
  validateTotpEncryptionConfig();
  const options = {
    legacySecret: process.env.TOTP_LEGACY_ENCRYPTION_SECRET,
    previousKey: process.env.TOTP_PREVIOUS_ENCRYPTION_KEY,
  };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE public.auth_users IN SHARE ROW EXCLUSIVE MODE");
    const { rows } = await client.query(
      `SELECT id, totp_secret, totp_pending_secret FROM public.auth_users
       WHERE totp_secret IS NOT NULL OR totp_pending_secret IS NOT NULL`
    );
    let changed = 0;
    for (const row of rows) {
      const active = row.totp_secret && reencryptTotp(row.totp_secret, options);
      const pending = row.totp_pending_secret && reencryptTotp(row.totp_pending_secret, options);
      if (active === row.totp_secret && pending === row.totp_pending_secret) continue;
      await client.query("UPDATE public.auth_users SET totp_secret = $2, totp_pending_secret = $3 WHERE id = $1", [row.id, active, pending]);
      changed++;
    }
    await client.query("COMMIT");
    console.log(`TOTP re-encryption complete: ${changed} accounts updated.`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

run().catch(() => {
  console.error("TOTP re-encryption failed. Check the database and configured keys. No partial changes were committed.");
  process.exitCode = 1;
}).finally(() => pool.end());
