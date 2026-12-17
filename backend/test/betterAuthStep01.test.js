/* global require, process, __dirname, Buffer */
const assert = require("node:assert/strict");
const { spawn, execFile } = require("node:child_process");
const { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } = require("node:crypto");
const { mkdtemp, rm, rmdir, writeFile } = require("node:fs/promises");
const { tmpdir, userInfo } = require("node:os");
const { promisify } = require("node:util");
const { once } = require("node:events");
const net = require("node:net");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");
const { Pool } = require("pg");
const { hashPassword } = require("../src/passwordCrypto");
const { generateTotp, reencryptTotp, revealTotp, totpCode } = require("../src/betterAuth/totp.cjs");

const databaseUrl = process.env.PC244_TEST_DATABASE_URL;
const fixtureTotpKey = randomBytes(32).toString("base64url");
const fixturePassword = "Local-pc244-fixture-2026";

async function seedAccount(pool, {
  family, wiki = true, role = "member", status = "active", lockedUntil = null,
  permissions = { wiki, orange_photos: wiki },
} = {}) {
  if (!family) {
    family = randomUUID();
    await pool.query("INSERT INTO families (id, name) VALUES ($1, 'PC244 local')", [family]);
  }
  const person = randomUUID();
  const id = randomUUID();
  const page = randomUUID();
  const email = `pc244-${id}@example.test`;
  await pool.query("INSERT INTO persons (id, first_name) VALUES ($1, 'PC244')", [person]);
  await pool.query(
    "INSERT INTO family_memberships (family_id, person_id, role, module_access) VALUES ($1, $2, $3, $4)",
    [family, person, role, permissions]
  );
  await pool.query(
    "INSERT INTO auth_users (id, person_id, email, password_hash, status, locked_until) VALUES ($1, $2, $3, $4, $5, $6)",
    [id, person, email, hashPassword(fixturePassword), status, lockedUntil]
  );
  await pool.query("INSERT INTO wiki_pages (id, family_id, title) VALUES ($1, $2, 'PC244 página protegida')", [page, family]);
  return { id, person, family, email, page };
}

async function startApi(t, db, webEnabled, mail = null, trustLocalProxy = false, backendRoot = resolve(__dirname, ".."), overrides = {}) {
  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["app.js"], {
    cwd: backendRoot,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DB_HOST: db.hostname,
      DB_PORT: db.port,
      DB_NAME: db.pathname.slice(1),
      DB_USER: decodeURIComponent(db.username),
      DB_PASSWORD: decodeURIComponent(db.password) || "local-pc244-test",
      SESSION_COOKIE_SECURE: "false",
      BETTER_AUTH_URL: webEnabled ? origin : "",
      BETTER_AUTH_SECRET: webEnabled ? randomBytes(32).toString("base64url") : "",
      TOTP_ENCRYPTION_KEY: fixtureTotpKey,
      ...overrides,
      SMTP_HOST: mail ? "127.0.0.1" : "",
      SMTP_PORT: mail ? String(mail.port) : "",
      SMTP_SECURE: "false",
      SMTP_USER: "local-fixture",
      SMTP_PASSWORD: "local-fixture",
      MAIL_FROM: "fixture@example.test",
      APP_PUBLIC_URL: origin,
      AUTH_TRUST_LOCAL_PROXY: String(trustLocalProxy),
    },
  });
  let log = "";
  child.stderr.on("data", chunk => { log += chunk; });
  child.stdout.on("data", chunk => { log += chunk; });
  const exited = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(`${origin}/api/health`).catch(error => {
      if (attempt === 99) log += `\n${error.cause || error}`;
      return null;
    });
    if (response?.ok) return origin;
    if (response?.status === 500) assert.fail(`Node health failed: ${await response.text()}`);
    if (child.exitCode !== null) break;
    await delay(50);
  }
  assert.fail(`Node did not start: ${log}`);
}

async function startMailCapture(t) {
  const messages = [];
  const server = net.createServer(socket => {
    socket.setEncoding("utf8");
    socket.write("220 localhost ESMTP\r\n");
    let buffer = "";
    let message = null;
    socket.on("data", chunk => {
      buffer += chunk;
      while (buffer.includes("\r\n")) {
        const index = buffer.indexOf("\r\n");
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (message !== null) {
          if (line === ".") {
            messages.push(message);
            message = null;
            socket.write("250 Accepted\r\n");
          } else message += line + "\r\n";
        } else if (line.startsWith("EHLO")) {
          socket.write("250-localhost\r\n250 AUTH PLAIN\r\n");
        } else if (line.startsWith("AUTH PLAIN ")) {
          socket.write("235 Accepted\r\n");
        } else if (line === "DATA") {
          message = "";
          socket.write("354 Send data\r\n");
        } else if (line === "QUIT") {
          socket.end("221 Bye\r\n");
        } else {
          socket.write("250 Accepted\r\n");
        }
      }
    });
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  return {
    port: server.address().port,
    messages,
    token(path) {
      const message = messages.at(-1)?.replace(/=\r\n/g, "").replace(/=3D/g, "=");
      const token = message?.match(new RegExp(`/${path}\\?token=([\\w-]+)`))?.[1];
      assert.ok(token, `missing ${path} link in test mail`);
      return token;
    },
  };
}

function request(origin, path, { cookie, web, body, requestOrigin = origin, method } = {}) {
  return fetch(origin + path, {
    method: method || (body ? "POST" : "GET"),
    headers: {
      ...(cookie && { cookie }),
      ...(web && { origin: requestOrigin, "X-OrangeFamily-Web": "1" }),
      ...(body && { "content-type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
}

function cookieFrom(response, prefix) {
  const cookie = response.headers.getSetCookie().find(value => value.startsWith(prefix));
  assert.ok(cookie, `missing ${prefix} session cookie`);
  assert.match(cookie, /HttpOnly/i);
  return cookie.split(";")[0];
}

function currentCode(secret, offset = 0) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map(letter => alphabet.indexOf(letter).toString(2).padStart(5, "0")).join("");
  const bytes = Buffer.from(bits.match(/.{8}/g).map(group => Number.parseInt(group, 2)));
  return totpCode(bytes, Math.floor(Date.now() / 30_000) + offset);
}

async function setupTotp(t, account, origin) {
  const login = await request(origin, "/api/auth/login", {
    web: true, body: { email: account.email, password: fixturePassword },
  });
  const cookie = cookieFrom(login, "of_web.session_token=");
  const begin = await request(origin, "/api/auth/totp/enroll", {
    web: true, cookie, body: { password: fixturePassword },
  });
  assert.equal(begin.status, 200);
  const { secret } = await begin.json();
  const activated = await request(origin, "/api/auth/totp/confirm", {
    web: true, cookie, body: { code: currentCode(secret, -1) },
  });
  assert.equal(activated.status, 200);
  const { codes } = await activated.json();
  assert.equal(codes.length, 8);
  t.assert.ok(secret);
  return { cookie, secret, codes };
}

async function nativeLogin(origin, account, secondFactor) {
  return fetch(origin + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-orangefamily-android": "1" },
    body: JSON.stringify({ email: account.email, password: fixturePassword, secondFactor }),
  });
}

test("PC244 steps 15–16: one Node factor gate for web, new Android and legacy, with one-use recovery",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const account = await seedAccount(pool);
    const origin = await startApi(t, db, true);
    const body = { email: account.email, password: fixturePassword };
    const prior = cookieFrom(await request(origin, "/api/auth/login", { body }), "of_session=");
    const factor = await setupTotp(t, account, origin);
    const snapshot = async () => (await pool.query(
      `SELECT (SELECT count(*)::int FROM better_auth_sessions WHERE "userId" = $1) AS web,
               (SELECT count(*)::int FROM auth_sessions WHERE user_id = $1) AS legacy`, [account.id]
    )).rows[0];
    const counts = await snapshot();
    for (const [response, code] of [
      [await request(origin, "/api/auth/login", { web: true, body }), "TOTP_REQUIRED"],
      [await nativeLogin(origin, account), "TOTP_REQUIRED"],
      [await request(origin, "/api/auth/login", { body: { ...body, secondFactor: currentCode(factor.secret) } }), "APP_UPDATE_REQUIRED"],
    ]) {
      assert.equal(response.status, 403);
      assert.deepEqual(response.headers.getSetCookie(), []);
      const payload = await response.json();
      assert.equal(payload.code, code);
      assert.equal(payload.refresh_token, undefined);
    }
    assert.deepEqual(await snapshot(), counts);
    assert.equal((await request(origin, "/api/auth/me", { cookie: prior })).status, 200);
    const correctWeb = await request(origin, "/api/auth/login", { web: true, body: { ...body, secondFactor: currentCode(factor.secret) } });
    assert.equal(correctWeb.status, 200);
    const correctAndroid = await nativeLogin(origin, account, currentCode(factor.secret, 1));
    assert.equal(correctAndroid.status, 200);
    assert.ok((await correctAndroid.json()).refresh_token);
    const responses = await Promise.all([
      nativeLogin(origin, account, factor.codes[0]),
      request(origin, "/api/auth/login", { web: true, body: { ...body, secondFactor: factor.codes[0] } }),
    ]);
    assert.deepEqual(responses.map(value => value.status).sort(), [200, 401]);
    assert.equal((await nativeLogin(origin, account, factor.codes[0])).status, 401);
    const off = await request(origin, "/api/auth/totp/disable", {
      web: true, cookie: factor.cookie, body: { password: fixturePassword, code: currentCode(factor.secret, 1) },
    });
    assert.equal(off.status, 400);
    await pool.query("UPDATE auth_users SET totp_last_step = NULL WHERE id = $1", [account.id]);
    assert.equal((await request(origin, "/api/auth/totp/disable", {
      web: true, cookie: factor.cookie, body: { password: fixturePassword, code: currentCode(factor.secret) },
    })).status, 200);
    assert.equal((await request(origin, "/api/auth/login", { body })).status, 200);
  });

test("PC244 step 17: family recovery scopes permissions, credentials and audit to the selected member",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const owner = await seedAccount(pool, { role: "owner" });
    const otherOwner = await seedAccount(pool, { role: "owner" });
    const member = await seedAccount(pool, { family: owner.family });
    const origin = await startApi(t, db, true);
    const login = account => request(origin, "/api/auth/login", { web: true, body: { email: account.email, password: fixturePassword } });
    const ownerCookie = cookieFrom(await login(owner), "of_web.session_token=");
    const otherCookie = cookieFrom(await login(otherOwner), "of_web.session_token=");
    const native = await nativeLogin(origin, member);
    const nativeCookie = cookieFrom(native, "of_session=");
    const { refresh_token } = await native.json();
    const factor = await setupTotp(t, member, origin);
    const reset = (cookie, person, identityVerified = true) => request(origin, `/api/auth/totp/family/${person}/reset`, {
      web: true, cookie, body: { identityVerified },
    });
    await pool.query("INSERT INTO family_memberships (family_id, person_id, role) VALUES ($1, $2, 'member')", [owner.family, otherOwner.person]);
    const otherOwnerFactor = await setupTotp(t, otherOwner, origin);
    assert.equal((await reset(ownerCookie, otherOwner.person)).status, 403);
    assert.equal((await request(origin, "/api/auth/me", { cookie: otherOwnerFactor.cookie })).status, 200);
    assert.equal((await reset(otherCookie, member.person)).status, 403);
    assert.equal((await reset(factor.cookie, member.person)).status, 403);
    assert.equal((await reset(ownerCookie, member.person, false)).status, 400);
    assert.equal((await reset(ownerCookie, member.person)).status, 200);
    for (const cookie of [factor.cookie, nativeCookie]) assert.equal((await request(origin, "/api/auth/me", { cookie })).status, 401);
    const next = randomBytes(32).toString("base64url");
    assert.equal((await request(origin, "/api/auth/android/renew", { body: { current: refresh_token, next } })).status, 401);
    assert.equal((await request(origin, "/api/auth/me", { cookie: ownerCookie })).status, 200);
    assert.equal((await login(member)).status, 200);
    assert.equal((await pool.query("SELECT * FROM auth_totp_recovery_codes WHERE user_id = $1", [member.id])).rowCount, 0);
    const { rows } = await pool.query("SELECT user_id, entity_id, after_data FROM audit_logs WHERE entity_id = $1 AND action = 'family_totp_reset'", [member.id]);
    assert.deepEqual(rows, [{ user_id: owner.id, entity_id: member.id, after_data: { identity_verified: true, scope: "totp,codes,sessions,renewals" } }]);
  });

test("PC244 step 18: owner emergency key is one-use and requires a new factor before login",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const owner = await seedAccount(pool, { role: "owner" });
    const origin = await startApi(t, db, true);
    const legacy = cookieFrom(await request(origin, "/api/auth/login", {
      body: { email: owner.email, password: fixturePassword },
    }), "of_session=");
    const factor = await setupTotp(t, owner, origin);
    const issue = await request(origin, "/api/auth/owner-recovery/key", {
      web: true, cookie: factor.cookie, body: { password: fixturePassword, code: currentCode(factor.secret) },
    });
    assert.equal(issue.status, 200);
    const { key } = await issue.json();
    const start = (value, ticket = randomBytes(32).toString("base64url")) => request(origin, "/api/auth/owner-recovery/start", {
      web: true, body: { email: owner.email, password: fixturePassword, key: value, ticket },
    });
    assert.equal((await start("OF-E-" + randomBytes(32).toString("base64url"))).status, 400);
    const attempts = await Promise.all([start(key), start(key)]);
    assert.deepEqual(attempts.map(response => response.status).sort(), [200, 400]);
    const accepted = attempts.find(response => response.ok);
    assert.deepEqual(accepted.headers.getSetCookie(), []);
    const { secret, ticket } = await accepted.json();
    assert.equal((await start(key, ticket)).status, 400);
    const retry = await start(undefined, ticket);
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), { ok: true, secret, ticket });
    assert.equal((await request(origin, "/api/auth/me", { cookie: factor.cookie })).status, 401);
    const blocked = await nativeLogin(origin, owner, currentCode(factor.secret, 1));
    assert.equal((await blocked.json()).code, "TOTP_RECOVERY_PENDING");
    await pool.query("UPDATE auth_users SET totp_pending_until = now() - interval '1 second' WHERE id = $1", [owner.id]);
    assert.equal((await start(undefined, ticket)).status, 400);
    assert.equal((await start(key, ticket)).status, 400);
    await pool.query("UPDATE auth_users SET totp_pending_until = now() + interval '1 hour' WHERE id = $1", [owner.id]);
    const blockedCompletion = await request(origin, "/api/auth/owner-recovery/complete", {
      web: true, body: { email: owner.email, ticket, code: currentCode(secret, -1) },
    });
    assert.equal(blockedCompletion.status, 400);
    const changedPassword = fixturePassword + "-changed";
    const baseline = process.env.PC244_ROLLBACK_BACKEND;
    const resetOrigin = baseline ? await startApi(t, db, false, null, false, baseline) : origin;
    const rollbackLogin = await request(resetOrigin, "/api/auth/login", { body: { email: owner.email, password: fixturePassword } });
    assert.ok(rollbackLogin.status >= 400);
    assert.deepEqual(rollbackLogin.headers.getSetCookie(), []);
    assert.equal((await request(resetOrigin, "/api/auth/me", { cookie: legacy })).status, 401);
    const resetToken = randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO auth_password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 minute')", [
      owner.id, createHash("sha256").update(resetToken).digest("hex"),
    ]);
    assert.equal((await request(resetOrigin, "/api/auth/reset-password", {
      web: !baseline, body: { token: resetToken, password: changedPassword },
    })).status, 200);
    assert.equal((await request(origin, "/api/auth/me", { cookie: legacy })).status, 401);
    assert.equal((await start(undefined, ticket)).status, 400);
    const resumedAfterPasswordChange = await request(origin, "/api/auth/owner-recovery/start", {
      web: true, body: { email: owner.email, password: changedPassword, ticket },
    });
    assert.equal(resumedAfterPasswordChange.status, 200);
    assert.deepEqual(await resumedAfterPasswordChange.json(), { ok: true, secret, ticket });
    const complete = await request(origin, "/api/auth/owner-recovery/complete", {
      web: true, body: { email: owner.email, password: changedPassword, ticket, code: currentCode(secret, -1) },
    });
    assert.equal(complete.status, 200);
    const result = await complete.json();
    assert.notEqual(result.key, key);
    assert.equal(result.codes.length, 8);
    assert.deepEqual(complete.headers.getSetCookie(), []);
    assert.equal((await start(key)).status, 400);
    const signedIn = await request(origin, "/api/auth/login", {
      web: true, body: { email: owner.email, password: changedPassword, secondFactor: currentCode(secret) },
    });
    assert.equal(signedIn.status, 200);
    const audit = await pool.query("SELECT action, after_data FROM audit_logs WHERE entity_id = $1 AND action LIKE 'owner_emergency_%' ORDER BY created_at", [owner.id]);
    assert.deepEqual(audit.rows.map(row => row.action), [
      "owner_emergency_key_issued", "owner_emergency_recovery_started", "owner_emergency_recovery_completed",
    ]);
    assert.ok(audit.rows.every(row => row.after_data === null));
  });

test("PC244 TOTP encryption survives rotation of the session secret", { skip: !databaseUrl }, async t => {
  const { db, pool } = openTestDatabase(t);
  const account = await seedAccount(pool);
  const first = await startApi(t, db, true);
  const { secret, codes } = await setupTotp(t, account, first);
  const before = await nativeLogin(first, account, codes[0]);
  assert.equal(before.status, 200);
  const second = await startApi(t, db, true);
  const webLogin = await request(second, "/api/auth/login", {
    web: true, body: { email: account.email, password: fixturePassword, secondFactor: currentCode(secret) },
  });
  assert.equal(webLogin.status, 200);
  assert.equal((await nativeLogin(second, account, codes[0])).status, 401);
  assert.equal((await nativeLogin(second, account, codes[1])).status, 200);
  await assert.rejects(startApi(t, db, true, null, false, undefined, { TOTP_ENCRYPTION_KEY: "" }), /TOTP_ENCRYPTION_KEY/);
});

test("PC244 TOTP re-encryption is explicit, authenticated and repeatable", () => {
  const original = process.env.TOTP_ENCRYPTION_KEY;
  try {
    process.env.TOTP_ENCRYPTION_KEY = fixtureTotpKey;
    const { secret, protectedSecret } = generateTotp();
    const next = randomBytes(32).toString("base64url");
    process.env.TOTP_ENCRYPTION_KEY = next;
    assert.throws(() => revealTotp(protectedSecret));
    const rotated = reencryptTotp(protectedSecret, { previousKey: fixtureTotpKey });
    assert.equal(revealTotp(rotated), secret);
    assert.equal(reencryptTotp(rotated, { previousKey: fixtureTotpKey }), rotated);
  } finally {
    if (original === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
    else process.env.TOTP_ENCRYPTION_KEY = original;
  }
});

test.beforeEach(async () => {
  if (!databaseUrl) return;
  const db = new URL(databaseUrl);
  assert.ok(["localhost", "127.0.0.1"].includes(db.hostname) && db.pathname.startsWith("/pc244_") && db.port);
  const pool = new Pool({ connectionString: databaseUrl });
  try { await pool.query("DELETE FROM auth_request_limits"); } finally { await pool.end(); }
});

test("PC244 step 09: atomic request boundary and existing account lock on PostgreSQL",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const account = await seedAccount(pool);
    const origin = await startApi(t, db, true, null, true);
    const source = "192.0.2.90";
    const hash = createHash("sha256").update(source).digest("hex");
    const send = async (path, body, ip = source) => fetch(origin + path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `192.0.2.123, ${ip}`, Origin: origin, "X-OrangeFamily-Web": "1" },
      body: JSON.stringify(body),
    });
    await pool.query("INSERT INTO auth_request_limits VALUES ('forgot-password', $1, now(), 29)", [hash]);
    const responses = await Promise.all(Array.from({ length: 5 }, () =>
      send("/api/auth/forgot-password", { email: "pc244-unknown@example.test" })));
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 429, 429, 429, 429]);
    assert.equal((await send("/api/auth/forgot-password", {}, "192.0.2.91")).status, 200);
    assert.equal((await send("/api/auth/activate", {})).status, 400);
    await pool.query("UPDATE auth_request_limits SET window_start = now() - interval '15 minutes' WHERE origin_hash = $1", [hash]);
    assert.equal((await send("/api/auth/forgot-password", {})).status, 200);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      assert.equal((await send("/api/auth/login", { email: account.email, password: "incorrect" })).status, 401);
    }
    assert.equal((await send("/api/auth/login", { email: account.email, password: fixturePassword })).status, 401);
    await pool.query("UPDATE auth_users SET locked_until = now() - interval '1 second' WHERE id = $1", [account.id]);
    assert.equal((await send("/api/auth/login", { email: account.email, password: fixturePassword })).status, 200);
  });

test("PC244 steps 06 and 07: invitation and public reset link from locally captured mail",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const owner = await seedAccount(pool, { role: "owner" });
    const mail = await startMailCapture(t);
    const origin = await startApi(t, db, true, mail);
    const login = (email, password = fixturePassword, web = true) => request(origin, "/api/auth/login", {
      web, body: { email, password },
    });
    const ownerCookie = cookieFrom(await login(owner.email), "of_web.session_token=");
    const email = `pc244-${randomUUID()}@example.test`;
    const invited = await request(origin, "/api/settings/family-members", {
      cookie: ownerCookie, body: { first_name: "PC244", last_name: "Invitación", email, role: "member", module_access: { wiki: true } },
    });
    assert.equal(invited.status, 201);
    const { item, invitation_sent } = await invited.json();
    assert.equal(invitation_sent, true);
    const activate = token => request(origin, "/api/auth/activate", { body: { token, password: fixturePassword } });
    assert.equal((await login(email)).status, 401);
    const expired = mail.token("activate");
    await pool.query("UPDATE auth_activation_tokens SET expires_at = now() WHERE token_hash = $1", [
      createHash("sha256").update(expired).digest("hex"),
    ]);
    assert.equal((await activate(expired)).status, 400);
    const resend = await request(origin, `/api/settings/family-members/${item.person_id}/resend-invitation`, {
      cookie: ownerCookie, body: {},
    });
    assert.equal(resend.status, 200);
    const token = mail.token("activate");
    assert.notEqual(expired, token);
    assert.equal((await activate(token)).status, 200);
    assert.equal((await activate(token)).status, 400);
    const activated = await login(email);
    assert.equal(activated.status, 200);
    const web = cookieFrom(activated, "of_web.session_token=");
    const { user } = await activated.json();
    assert.equal(user.person.id, item.person_id);
    assert.equal(user.families[0].id, owner.family);
    assert.equal(user.families[0].module_access.wiki, true);
    assert.equal((await request(origin, "/api/auth/sign-up/email", { body: { email, password: fixturePassword } })).status, 404);

    const legacy = cookieFrom(await login(email, fixturePassword, false), "of_session=");
    const forgot = email => request(origin, "/api/auth/forgot-password", { body: { email } });
    const before = mail.messages.length;
    const unknown = await forgot("not-an-account@example.test");
    assert.equal(mail.messages.length, before);
    const existing = await forgot(email);
    assert.equal(mail.messages.length, before + 1);
    assert.deepEqual(await existing.json(), await unknown.json());
    const expiredReset = mail.token("reset-password");
    await pool.query("UPDATE auth_password_reset_tokens SET expires_at = now() WHERE token_hash = $1", [
      createHash("sha256").update(expiredReset).digest("hex"),
    ]);
    const password = "Local-pc244-reset-password";
    const reset = token => request(origin, "/api/auth/reset-password", { body: { token, password } });
    assert.equal((await reset(expiredReset)).status, 400);
    assert.equal((await forgot(email)).status, 200);
    const resetToken = mail.token("reset-password");
    assert.equal((await reset(resetToken)).status, 200);
    assert.equal((await reset(resetToken)).status, 400);
    for (const cookie of [web, legacy]) assert.equal((await request(origin, "/api/auth/me", { cookie })).status, 401);
    assert.equal((await request(origin, "/api/auth/me", { cookie: ownerCookie })).status, 200);
    assert.equal((await login(email)).status, 401);
    assert.equal((await login(email, password)).status, 200);
  });

function openTestDatabase(t) {
  const db = new URL(databaseUrl);
  assert.ok(["localhost", "127.0.0.1"].includes(db.hostname) && db.pathname.startsWith("/pc244_") && db.port,
    "Use a dedicated local PC244 PostgreSQL test database.");
  const pool = new Pool({ connectionString: databaseUrl });
  t.after(() => pool.end());
  return { db, pool };
}

test("PC244: web Better Auth and pre-existing of_session coexist against PostgreSQL", { skip: !databaseUrl }, async t => {
  const { db, pool } = openTestDatabase(t);
  const allowed = await seedAccount(pool, { wiki: true });
  const denied = await seedAccount(pool, { wiki: false });
  const olderServer = await startApi(t, db, false);
  const login = (origin, account, web, password = fixturePassword, requestOrigin = origin) =>
    request(origin, "/api/auth/login", { web, requestOrigin, body: { email: account.email, password } });
  const legacyLogin = await login(olderServer, allowed, false);
  assert.equal(legacyLogin.status, 200);
  const legacy = cookieFrom(legacyLogin, "of_session=");
  const origin = await startApi(t, db, true);

  const wrongOrigin = await login(origin, allowed, true, fixturePassword, "https://foreign.example.test");
  assert.equal(wrongOrigin.status, 403);
  const wrongPassword = await login(origin, allowed, true, "not-the-password");
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(wrongPassword.headers.getSetCookie(), []);
  const webLogin = await login(origin, allowed, true);
  assert.equal(webLogin.status, 200);
  assert.equal((await webLogin.json()).user.id, allowed.id);
  const web = cookieFrom(webLogin, "of_web.session_token=");
  assert.match(webLogin.headers.getSetCookie().find(value => value.startsWith("of_session=")), /^of_session=;.*Max-Age=0/);
  const { rows } = await pool.query('SELECT "userId" FROM better_auth_sessions WHERE "userId" = $1', [allowed.id]);
  assert.deepEqual(rows, [{ userId: allowed.id }]);
  assert.equal((await pool.query("SELECT count(*)::int AS total FROM auth_sessions WHERE user_id = $1", [allowed.id])).rows[0].total, 1);

  for (const cookie of [web, legacy]) {
    const me = await request(origin, "/api/auth/me", { cookie });
    assert.equal(me.status, 200);
    const { user } = await me.json();
    assert.equal(user.id, allowed.id);
    assert.equal(Object.hasOwn(user, "_sessionId"), false);
    assert.equal(Object.hasOwn(user, "_sessionKind"), false);
    assert.equal(user.person.id, allowed.person);
    assert.equal(user.families[0].id, allowed.family);
    assert.equal(user.families[0].module_access.wiki, true);
    assert.equal((await request(origin, `/api/wiki/${allowed.page}`, { cookie })).status, 200);
    assert.equal((await request(origin, `/api/wiki/${denied.page}`, { cookie })).status, 404);
  }
  assert.equal((await request(origin, "/api/orange-photo-members", { cookie: legacy })).status, 200);
  assert.equal((await request(origin, `/api/wiki/${allowed.page}`)).status, 401);
  const deniedLogin = await login(origin, denied, true);
  const deniedCookie = cookieFrom(deniedLogin, "of_web.session_token=");
  assert.equal((await request(origin, `/api/wiki/${allowed.page}`, { cookie: deniedCookie })).status, 403);
  const mixed = await request(origin, "/api/auth/me", { cookie: `${deniedCookie}; ${legacy}` });
  assert.equal((await mixed.json()).user.id, denied.id);
  assert.equal((await request(origin, "/api/auth/me", {
    cookie: `of_web.session_token=invalid; ${legacy}`,
  })).status, 401);

  const logout = await request(origin, "/api/auth/logout", { web: true, cookie: web, body: {} });
  assert.equal(logout.status, 200);
  assert.equal((await request(origin, "/api/auth/me", { cookie: web })).status, 401);
  assert.equal((await request(origin, "/api/auth/me", { cookie: legacy })).status, 200);

  const resetWeb = cookieFrom(await login(origin, allowed, true), "of_web.session_token=");
  const resetToken = randomBytes(32).toString("base64url");
  await pool.query("INSERT INTO auth_password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 minute')", [
    allowed.id, createHash("sha256").update(resetToken).digest("hex"),
  ]);
  const reset = await request(olderServer, "/api/auth/reset-password", {
    body: { token: resetToken, password: "Local-pc244-updated-2026" },
  });
  assert.equal(reset.status, 200);
  assert.equal((await request(origin, "/api/auth/me", { cookie: resetWeb })).status, 401);
  assert.equal((await request(origin, "/api/auth/me", { cookie: legacy })).status, 401);
});

test("PC244 step 08: authenticated password change keeps only the current session and rolls back on failure",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const account = await seedAccount(pool);
    const origin = await startApi(t, db, true);
    const login = (web, password = fixturePassword) => request(origin, "/api/auth/login", {
      web, body: { email: account.email, password },
    });
    const current = cookieFrom(await login(true), "of_web.session_token=");
    const second = cookieFrom(await login(true), "of_web.session_token=");
    const legacy = cookieFrom(await login(false), "of_session=");
    const secret = "Local-pc244-new-password";
    const change = currentPassword => request(origin, "/api/auth/change-password", {
      web: true, cookie: current, body: { currentPassword, newPassword: secret },
    });
    assert.equal((await change("incorrect-password")).status, 400);
    for (const cookie of [current, second, legacy]) {
      assert.equal((await request(origin, "/api/auth/me", { cookie })).status, 200);
    }

    await pool.query(`ALTER TABLE audit_logs ADD CONSTRAINT pc244_reject_change
      CHECK (action <> 'password_changed' OR user_id <> '${account.id}'::uuid) NOT VALID`);
    try {
      assert.equal((await change(fixturePassword)).status, 503);
      for (const cookie of [current, second, legacy]) {
        assert.equal((await request(origin, "/api/auth/me", { cookie })).status, 200);
      }
      assert.equal((await login(true, secret)).status, 401);
    } finally {
      await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT pc244_reject_change");
    }
    assert.equal((await change(fixturePassword)).status, 200);
    for (const [cookie, status] of [[current, 200], [second, 401], [legacy, 401]]) {
      assert.equal((await request(origin, "/api/auth/me", { cookie })).status, status);
    }
    assert.equal((await login(true)).status, 401);
    assert.equal((await login(true, secret)).status, 200);
  });

test("PC244 steps 10–14 and 20: Android renewal, legacy coexistence and usage observation",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const account = await seedAccount(pool);
    const observedLegacy = await seedAccount(pool);
    const origin = await startApi(t, db, true);
    const body = { email: account.email, password: fixturePassword };
    const key = () => randomBytes(32).toString("base64url");
    const fresh = await fetch(origin + "/api/auth/login", {
      method: "POST", headers: { "content-type": "application/json", "x-orangefamily-android": "1" },
      body: JSON.stringify(body),
    });
    const compatible = cookieFrom(fresh, "of_session=");
    const freshRefresh = (await fresh.json()).refresh_token;
    assert.match(freshRefresh, /^[A-Za-z0-9_-]{43}$/);
    const lookup = value => pool.query("SELECT id, revoked_at FROM auth_sessions WHERE android_refresh_hash = $1", [
      createHash("sha256").update(value).digest("hex"),
    ]);
    assert.equal((await lookup(freshRefresh)).rowCount, 1);
    const olderLogin = await request(origin, "/api/auth/login", { body });
    const old = cookieFrom(olderLogin, "of_session=");
    assert.equal((await olderLogin.json()).refresh_token, undefined);
    const otherLegacy = cookieFrom(await request(origin, "/api/auth/login", {
      body: { email: observedLegacy.email, password: fixturePassword },
    }), "of_session=");
    assert.equal((await request(origin, "/api/auth/me", { cookie: otherLegacy })).status, 200);
    assert.equal((await request(origin, "/api/auth/me", { cookie: compatible })).status, 200);
    const usage = await pool.query(
      `SELECT android_refresh_hash IS NOT NULL AS renewable, count(*)::int AS observed
       FROM auth_sessions WHERE user_id = ANY($1::uuid[]) AND last_seen_at >= now() - interval '30 days'
       GROUP BY 1 ORDER BY 1`, [[account.id, observedLegacy.id]]
    );
    assert.deepEqual(usage.rows, [{ renewable: false, observed: 1 }, { renewable: true, observed: 1 }]);
    const expired = cookieFrom(await request(origin, "/api/auth/login", { body }), "of_session=");
    await pool.query("UPDATE auth_sessions SET expires_at = now() WHERE token_hash = $1", [
      createHash("sha256").update(expired.slice("of_session=".length)).digest("hex"),
    ]);
    const exchange = (cookie, next) => request(origin, "/api/auth/android/exchange", { cookie, body: { next } });
    assert.equal((await exchange(expired, key())).status, 401);
    const upgraded = key();
    assert.equal((await exchange(old, upgraded)).status, 200);
    assert.equal((await exchange(old, upgraded)).status, 200);
    assert.equal((await exchange(old, key())).status, 409);
    assert.equal((await request(origin, "/api/auth/me", { cookie: old })).status, 200);
    await pool.query("UPDATE auth_sessions SET expires_at = now() - interval '100 days' WHERE id = $1", [
      (await lookup(upgraded)).rows[0].id,
    ]);
    const renew = (current, next) => request(origin, "/api/auth/android/renew", { body: { current, next } });
    const successor = key();
    const [a, b] = await Promise.all([renew(upgraded, successor), renew(upgraded, successor)]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    const renewed = cookieFrom(a, "of_session=");
    assert.equal(cookieFrom(b, "of_session="), renewed);
    await pool.query("UPDATE auth_sessions SET expires_at = now() - interval '100 days' WHERE id = $1", [
      (await lookup(successor)).rows[0].id,
    ]);
    assert.equal(cookieFrom(await renew(upgraded, successor), "of_session="), renewed);
    assert.equal((await renew(upgraded, key())).status, 401);
    for (const [cookie, status] of [[old, 401], [renewed, 200], [compatible, 200]]) {
      assert.equal((await request(origin, "/api/auth/me", { cookie })).status, status);
    }

    await request(origin, "/api/auth/android/logout", { body: { key: successor } });
    assert.ok((await lookup(successor)).rows[0].revoked_at instanceof Date);
    assert.equal((await renew(successor, key())).status, 401);
    assert.equal((await request(origin, "/api/auth/me", { cookie: renewed })).status, 401);
    assert.equal((await request(origin, "/api/auth/me", { cookie: compatible })).status, 200);

    const resetToken = key();
    await pool.query("INSERT INTO auth_password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 minute')", [
      account.id, createHash("sha256").update(resetToken).digest("hex"),
    ]);
    assert.equal((await request(origin, "/api/auth/reset-password", {
      body: { token: resetToken, password: "Local-pc244-android-rotated" },
    })).status, 200);
    assert.equal((await renew(freshRefresh, key())).status, 401);
    assert.equal((await request(origin, "/api/auth/me", { cookie: compatible })).status, 401);
  });

test("PC244 step 21: base backend cannot restore revoked legacy or renewable access",
  { skip: !databaseUrl || !process.env.PC244_ROLLBACK_BACKEND }, async t => {
    const { db, pool } = openTestDatabase(t);
    const account = await seedAccount(pool);
    const control = await seedAccount(pool);
    const currentBackend = await startApi(t, db, true);
    const oldBackend = await startApi(t, db, false, null, false, process.env.PC244_ROLLBACK_BACKEND);
    const body = { email: account.email, password: fixturePassword };
    const old = cookieFrom(await request(currentBackend, "/api/auth/login", { body }), "of_session=");
    const controlCookie = cookieFrom(await request(oldBackend, "/api/auth/login", {
      body: { ...body, email: control.email },
    }), "of_session=");
    const web = cookieFrom(await request(currentBackend, "/api/auth/login", { body, web: true }), "of_web.session_token=");
    await setupTotp(t, account, currentBackend);
    const bypass = await request(oldBackend, "/api/auth/login", { body });
    assert.ok(bypass.status >= 400);
    assert.deepEqual(bypass.headers.getSetCookie(), []);
    assert.equal((await request(oldBackend, "/api/auth/me", { cookie: old })).status, 200);
    const nativeKey = randomBytes(32).toString("base64url");
    assert.equal((await request(currentBackend, "/api/auth/android/exchange", { cookie: old, body: { next: nativeKey } })).status, 200);
    const token = randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO auth_password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 minute')", [
      account.id, createHash("sha256").update(token).digest("hex"),
    ]);
    assert.equal((await request(oldBackend, "/api/auth/reset-password", {
      body: { token, password: "Rollback-pc244-fixture" },
    })).status, 200);
    for (const host of [oldBackend, currentBackend]) {
      assert.equal((await request(host, "/api/auth/me", { cookie: old })).status, 401);
      assert.equal((await request(host, "/api/auth/me", { cookie: controlCookie })).status, 200);
    }
    assert.equal((await request(currentBackend, "/api/auth/me", { cookie: web })).status, 401);
    assert.equal((await request(currentBackend, "/api/auth/android/renew", {
      body: { current: nativeKey, next: randomBytes(32).toString("base64url") },
    })).status, 401);
  });

test("PC244 step 05: 30-day web idle deadline and bounded refresh preserve legacy expiry",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const account = await seedAccount(pool);
    const origin = await startApi(t, db, true);
    const body = { email: account.email, password: fixturePassword };
    const login = web => request(origin, "/api/auth/login", { web, body });
    const legacy = cookieFrom(await login(false), "of_session=");
    const cookie = cookieFrom(await login(true), "of_web.session_token=");
    const readExpiry = async () => (await pool.query(
      'SELECT "expiresAt" AS expires FROM better_auth_sessions WHERE "userId" = $1', [account.id]
    )).rows[0].expires;
    const legacyExpiry = async () => (await pool.query(
      "SELECT expires_at FROM auth_sessions WHERE user_id = $1", [account.id]
    )).rows[0].expires_at;
    const before = await readExpiry();
    const legacyBefore = await legacyExpiry();
    assert.ok(Math.abs(before.getTime() - Date.now() - 30 * 86400_000) < 5000);
    const me = (cookie, web = true) => request(origin, "/api/auth/me", { cookie, web });
    async function moveDeadline(seconds) {
      await pool.query(
        'UPDATE better_auth_sessions SET "expiresAt" = clock_timestamp() + $2 * interval \'1 second\' WHERE "userId" = $1',
        [account.id, seconds]
      );
    }

    const fresh = await me(cookie);
    assert.equal(fresh.status, 200);
    assert.deepEqual(fresh.headers.getSetCookie(), []);
    assert.deepEqual(await readExpiry(), before);
    await moveDeadline(5);
    const almostExpired = await readExpiry();
    assert.equal((await me(cookie, false)).status, 200);
    assert.deepEqual(await readExpiry(), almostExpired);
    const renewed = await me(cookie);
    assert.equal(renewed.status, 200);
    assert.match(renewed.headers.getSetCookie().join(" "), /Max-Age=2592000/);
    assert.ok(Math.abs((await readExpiry()).getTime() - Date.now() - 30 * 86400_000) < 5000);
    assert.deepEqual(await legacyExpiry(), legacyBefore);
    await moveDeadline(0);
    assert.equal((await me(cookie)).status, 401);
    assert.equal((await me(legacy, false)).status, 200);
    assert.deepEqual(await legacyExpiry(), legacyBefore);
  });

test("PC244 step 03: logout revokes only the presented session in PostgreSQL", { skip: !databaseUrl }, async t => {
  const { db, pool } = openTestDatabase(t);
  const account = await seedAccount(pool);
  const origin = await startApi(t, db, true);
  async function login(web) {
    const response = await request(origin, "/api/auth/login", {
      web, body: { email: account.email, password: fixturePassword },
    });
    assert.equal(response.status, 200);
    return cookieFrom(response, web ? "of_web.session_token=" : "of_session=");
  }
  async function webIds() {
    return (await pool.query('SELECT id FROM better_auth_sessions WHERE "userId" = $1 ORDER BY id',
      [account.id])).rows.map(row => row.id);
  }
  async function legacyRevokedAt(cookie) {
    const hash = createHash("sha256").update(cookie.slice("of_session=".length)).digest("hex");
    const { rows } = await pool.query("SELECT revoked_at FROM auth_sessions WHERE user_id = $1 AND token_hash = $2",
      [account.id, hash]);
    assert.equal(rows.length, 1);
    return rows[0].revoked_at;
  }
  async function assertSession(cookie, status) {
    const response = await request(origin, "/api/auth/me", { cookie });
    assert.equal(response.status, status);
    if (status === 200) assert.equal((await response.json()).user.id, account.id);
  }

  const first = await login(true);
  const [firstId] = await webIds();
  assert.ok(firstId);
  const second = await login(true);
  const liveWebIds = await webIds();
  assert.equal(liveWebIds.length, 2);
  const secondId = liveWebIds.find(id => id !== firstId);
  assert.ok(secondId);
  assert.notEqual(first, second);
  const legacy = await login(false);
  for (const cookie of [first, second, legacy]) await assertSession(cookie, 200);
  assert.equal(await legacyRevokedAt(legacy), null);

  const foreignLogout = await request(origin, "/api/auth/logout", {
    web: true, requestOrigin: "https://foreign.example.test", cookie: `${first}; ${legacy}`, body: {},
  });
  assert.equal(foreignLogout.status, 403);
  assert.deepEqual(await webIds(), liveWebIds);
  assert.equal(await legacyRevokedAt(legacy), null);

  const webLogout = await request(origin, "/api/auth/logout", {
    web: true, cookie: `${first}; ${legacy}`, body: {},
  });
  assert.equal(webLogout.status, 200);
  assert.deepEqual(await webIds(), [secondId]);
  assert.equal(await legacyRevokedAt(legacy), null);
  await assertSession(first, 401);
  await assertSession(second, 200);
  await assertSession(legacy, 200);

  const legacyLogout = await request(origin, "/api/auth/logout", { cookie: legacy, body: {} });
  assert.equal(legacyLogout.status, 200);
  assert.ok(await legacyRevokedAt(legacy) instanceof Date);
  assert.deepEqual(await webIds(), [secondId]);
  await assertSession(legacy, 401);
  await assertSession(first, 401);
  await assertSession(second, 200);
});

test("PC244 step 04: sessions screen API lists and revokes only the account's selected sessions",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const account = await seedAccount(pool);
    const outsider = await seedAccount(pool);
    const origin = await startApi(t, db, true);
    async function login(user, web) {
      const response = await request(origin, "/api/auth/login", {
        web, body: { email: user.email, password: fixturePassword },
      });
      assert.equal(response.status, 200);
      return cookieFrom(response, web ? "of_web.session_token=" : "of_session=");
    }
    const current = await login(account, true);
    const second = await login(account, true);
    const legacy = await login(account, false);
    const other = await login(outsider, true);
    const url = "/api/auth/sessions";
    async function list(cookie) {
      const response = await request(origin, url, { cookie });
      assert.equal(response.status, 200);
      return (await response.json()).sessions;
    }
    const sessions = await list(current);
    const selected = sessions.find(s => s.kind === "web" && !s.current);
    assert.equal(sessions.length, 3);
    assert.equal(sessions.filter(s => s.current).length, 1);
    assert.equal(sessions.find(s => s.current).label, "Este navegador");
    for (const session of sessions) {
      assert.deepEqual(Object.keys(session).sort(), ["created_at", "current", "id", "kind", "label"]);
    }
    assert.equal((await request(origin, url)).status, 401);
    const otherSession = (await list(other))[0];
    const response = await request(origin, `${url}/web/${otherSession.id}`, {
      web: true, cookie: current, method: "DELETE",
    });
    assert.equal(response.status, 404);
    const target = `${url}/web/${selected.id}`;
    const crossOrigin = await request(origin, target, {
      web: true, cookie: current, method: "DELETE", requestOrigin: "https://foreign.example.test",
    });
    assert.equal(crossOrigin.status, 403);
    const closed = await request(origin, target, { web: true, cookie: current, method: "DELETE" });
    assert.equal(closed.status, 200);
    assert.deepEqual(await closed.json(), { ok: true, current: false });
    assert.equal((await list(current)).length, 2);
    for (const [cookie, status] of [[second, 401], [current, 200], [legacy, 200], [other, 200]]) {
      assert.equal((await request(origin, "/api/auth/me", { cookie })).status, status);
    }
  });

test("PC244 step 02: existing PostgreSQL identities, restrictions and album grants survive repeated projection",
  { skip: !databaseUrl }, async t => {
    const { db, pool } = openTestDatabase(t);
    const owner = await seedAccount(pool, { role: "owner", permissions: {} });
    const member = await seedAccount(pool, {
      family: owner.family, permissions: { wiki: false, orange_photos: true, notes: true },
    });
    const other = await seedAccount(pool);
    const guest = await seedAccount(pool, { family: owner.family, role: "guest" });
    const external = await seedAccount(pool, { family: owner.family, role: "guest" });
    const pending = await seedAccount(pool, { family: owner.family, status: "pending" });
    const disabled = await seedAccount(pool, { family: owner.family, status: "disabled" });
    const locked = await seedAccount(pool, {
      family: owner.family, status: "locked", lockedUntil: new Date("2099-01-01T00:00:00Z"),
    });
    const expiredLock = await seedAccount(pool, {
      family: owner.family, status: "locked", lockedUntil: new Date("2000-01-01T00:00:00Z"),
    });
    const accounts = [owner, member, other, guest, external, pending, disabled, locked, expiredLock];
    const ids = accounts.map(account => account.id);
    const people = accounts.map(account => account.person);
    const album = randomUUID();
    await pool.query(
      "INSERT INTO orange_photo_albums (id, family_id, owner_user_id, title, visibility) VALUES ($1, $2, $3, $4, 'selected')",
      [album, owner.family, owner.id, `PC244 ${album}`]
    );
    await pool.query(
      `INSERT INTO orange_photo_album_access (album_id, user_id, subject_type, created_by_user_id, accepted_at)
       VALUES ($1, $2, 'family', $5, now()), ($1, $3, 'family', $5, now()), ($1, $4, 'external', $5, now())`,
      [album, member.id, guest.id, external.id, owner.id]
    );
    await pool.query(
      `INSERT INTO orange_photo_album_guest_grants (album_id, user_id, granted_by_user_id, can_comment)
       VALUES ($1, $2, $3, true)`, [album, external.id, owner.id]
    );

    async function readIdentityState() {
      const queries = [
        ["SELECT id, person_id, email, password_hash FROM auth_users WHERE id = ANY($1::uuid[]) ORDER BY id", ids],
        ["SELECT * FROM persons WHERE id = ANY($1::uuid[]) ORDER BY id", people],
        ["SELECT * FROM family_memberships WHERE person_id = ANY($1::uuid[]) ORDER BY id", people],
        ["SELECT * FROM orange_photo_album_access WHERE album_id = $1 ORDER BY id", album],
        ["SELECT * FROM orange_photo_album_guest_grants WHERE album_id = $1 ORDER BY id", album],
      ];
      return Promise.all(queries.map(async ([sql, value]) => (await pool.query(sql, [value])).rows));
    }

    const expected = await readIdentityState();
    const projectionQuery = "SELECT id, email FROM better_auth_users WHERE id = ANY($1::uuid[]) ORDER BY id";
    const projected = accounts.map(({ id, email }) => ({ id, email })).sort((a, b) => a.id.localeCompare(b.id));
    const origin = await startApi(t, db, true);
    const checks = [
      [owner, "owner", { orange_photos: true, wiki: true, notes: true, documents: true, finances: true }, 0],
      [member, "member", { orange_photos: true, wiki: false, notes: true, documents: false, finances: false }, 0],
      [other, "member", { orange_photos: true, wiki: true, notes: false, documents: false, finances: false }, 0],
      [guest, "guest", { orange_photos: true, wiki: false, notes: false, documents: false, finances: false }, 0],
      [external, "guest", { orange_photos: true, wiki: false, notes: false, documents: false, finances: false }, 1],
    ];

    for (let pass = 1; pass <= 2; pass += 1) {
      await t.test(`projection and authentication pass ${pass}`, async () => {
        assert.deepEqual((await pool.query(projectionQuery, [ids])).rows, projected);
        const cookies = new Map();
        for (const [account, role, permissions, grants] of checks) {
          const login = await request(origin, "/api/auth/login", {
            web: true, body: { email: account.email, password: fixturePassword },
          });
          assert.equal(login.status, 200);
          const cookie = cookieFrom(login, "of_web.session_token=");
          cookies.set(account.id, cookie);
          const me = await request(origin, "/api/auth/me", { cookie });
          assert.equal(me.status, 200);
          const { user } = await me.json();
          assert.equal(user.id, account.id);
          assert.equal(user.person.id, account.person);
          assert.deepEqual(user.families, [{ id: account.family, name: "PC244 local", role, module_access: permissions }]);
          assert.deepEqual(user.external_access, { has_album_grants: grants > 0, album_grant_count: grants });
        }

        const albumPhotos = `/api/orange-photo-albums/${album}/photo-ids`;
        for (const [account, path, status] of [
          [owner, `/api/wiki/${owner.page}`, 200],
          [member, `/api/wiki/${owner.page}`, 403],
          [other, `/api/wiki/${owner.page}`, 404],
          [owner, `/api/wiki/${other.page}`, 404],
          [owner, albumPhotos, 200],
          [member, albumPhotos, 200],
          [other, albumPhotos, 404],
          [guest, `/api/guest/orange-photo-albums/${album}`, 200],
          [external, `/api/guest/orange-photo-albums/${album}`, 404],
        ]) {
          assert.equal((await request(origin, path, { cookie: cookies.get(account.id) })).status, status, path);
        }

        for (const account of [pending, disabled, locked]) {
          const response = await request(origin, "/api/auth/login", {
            web: true, body: { email: account.email, password: fixturePassword },
          });
          assert.equal(response.status, 401);
          assert.deepEqual(response.headers.getSetCookie(), []);
        }
        assert.equal((await pool.query(
          'SELECT count(*)::int AS total FROM better_auth_sessions WHERE "userId" = ANY($1::uuid[])',
          [[pending.id, disabled.id, locked.id]]
        )).rows[0].total, 0);
        const { rows: restricted } = await pool.query(
          "SELECT id, status FROM auth_users WHERE id = ANY($1::uuid[])",
          [[pending.id, disabled.id, locked.id]]
        );
        assert.deepEqual(new Map(restricted.map(({ id, status }) => [id, status])),
          new Map([[pending.id, "pending"], [disabled.id, "disabled"], [locked.id, "locked"]]));
        const unlocked = await request(origin, "/api/auth/login", {
          web: true, body: { email: expiredLock.email, password: fixturePassword },
        });
        assert.equal(unlocked.status, 200);
        assert.equal((await unlocked.json()).user.id, expiredLock.id);
        assert.deepEqual((await pool.query("SELECT status, locked_until FROM auth_users WHERE id = $1", [expiredLock.id])).rows,
          [{ status: "active", locked_until: null }]);
        assert.deepEqual(await readIdentityState(), expected);
      });
    }
  });

test("PC244 D10 verifies offline authorization once and uses D09 enrollment after interruption", { skip: !databaseUrl }, async t => {
  const { db, pool } = openTestDatabase(t);
  const owner = await seedAccount(pool, { role: "owner" });
  const origin = await startApi(t, db, true);
  const legacy = cookieFrom(await request(origin, "/api/auth/login", {
    body: { email: owner.email, password: fixturePassword },
  }), "of_session=");
  const refresh = randomBytes(32).toString("base64url");
  assert.equal((await request(origin, "/api/auth/android/exchange", { cookie: legacy, body: { next: refresh } })).status, 200);
  const before = await setupTotp(t, owner, origin);
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const directory = await mkdtemp(resolve(tmpdir(), "pc244-d10-"));
  const pub = resolve(directory, "owner.pub");
  const payload = resolve(directory, "authorization.json");
  const signature = resolve(directory, "authorization.sig");
  t.after(async () => {
    await Promise.all([pub, payload, signature].map(path => rm(path, { force: true })));
    await rmdir(directory);
  });
  await writeFile(pub, publicKey.export({ type: "spki", format: "pem" }));
  const ticket = randomBytes(32).toString("base64url");
  const authorization = {
    purpose: "orangefamily.owner-assisted-totp.v1", ownerId: owner.id, actor: userInfo().username,
    expectedRevision: (await pool.query("SELECT totp_revision FROM auth_users WHERE id = $1", [owner.id])).rows[0].totp_revision,
    authorizationId: randomUUID(), deploymentId: randomUUID(), ticketHash: createHash("sha256").update(ticket).digest("hex"),
    issuedAt: Date.now() - 1000, expiresAt: Date.now() + 60_000,
  };
  async function writeAuthorization(data, signer = privateKey) {
    const message = Buffer.from(JSON.stringify(data));
    await writeFile(payload, message);
    await writeFile(signature, sign(null, message, signer));
  }
  const run = () => promisify(execFile)(process.execPath, [resolve(__dirname, "../scripts/owner-assisted-recovery.cjs"), payload, signature], {
    env: { ...process.env, D10_OWNER_PUBLIC_KEY_PATH: pub, D10_DEPLOYMENT_ID: authorization.deploymentId, D10_OWNER_ID: owner.id,
      TOTP_ENCRYPTION_KEY: fixtureTotpKey,
      DB_HOST: db.hostname, DB_PORT: db.port, DB_NAME: db.pathname.slice(1),
      DB_USER: decodeURIComponent(db.username), DB_PASSWORD: "local-pc244-test" },
  }).then(() => 0, error => error.code);
  await writeAuthorization(authorization, generateKeyPairSync("ed25519").privateKey);
  assert.equal(await run(), 1);
  await writeAuthorization({ ...authorization, deploymentId: randomUUID() });
  assert.equal(await run(), 1);
  await writeAuthorization({ ...authorization, ownerId: randomUUID() });
  assert.equal(await run(), 1);
  await writeAuthorization({ ...authorization, actor: "wrong-actor" });
  assert.equal(await run(), 1);
  await writeAuthorization({ ...authorization, expiresAt: authorization.issuedAt });
  assert.equal(await run(), 1);
  assert.equal((await request(origin, "/api/auth/me", { cookie: before.cookie })).status, 200);
  await writeAuthorization(authorization);
  assert.deepEqual((await Promise.all([run(), run()])).sort(), [0, 1]);
  assert.equal(await run(), 1);
  await writeAuthorization({ ...authorization, authorizationId: randomUUID() });
  assert.equal(await run(), 1);
  await writeAuthorization(authorization);
  assert.equal((await request(origin, "/api/auth/owner-recovery/assisted", { web: true, body: {} })).status, 404);
  for (const cookie of [legacy, before.cookie]) assert.equal((await request(origin, "/api/auth/me", { cookie })).status, 401);
  assert.equal((await request(origin, "/api/auth/android/renew", { body: { current: refresh, next: ticket } })).status, 401);
  const resume = () => request(origin, "/api/auth/owner-recovery/start", {
    web: true, body: { email: owner.email, password: fixturePassword, ticket },
  });
  const abandoned = await resume();
  assert.equal(abandoned.status, 200);
  const reopened = await resume();
  const { secret } = await reopened.json();
  assert.deepEqual(await abandoned.json(), { ok: true, ticket, secret });
  assert.deepEqual(reopened.headers.getSetCookie(), []);
  const complete = await request(origin, "/api/auth/owner-recovery/complete", {
    web: true, body: { email: owner.email, password: fixturePassword, ticket, code: currentCode(secret, -1) },
  });
  assert.equal(complete.status, 200);
  assert.deepEqual(complete.headers.getSetCookie(), []);
  assert.equal((await complete.json()).codes.length, 8);
  assert.equal((await resume()).status, 400);
  assert.equal(await run(), 1);
  const { rows } = await pool.query(`SELECT action, after_data FROM audit_logs WHERE entity_id = $1 AND action LIKE 'owner_assisted_recovery_%' ORDER BY created_at`, [owner.id]);
  assert.deepEqual(rows.map(row => row.action), ["owner_assisted_recovery_authorized", "owner_assisted_recovery_completed"]);
  assert.ok(rows.every(row => row.after_data.authorization_id === authorization.authorizationId));
  assert.ok(rows.every(row => !JSON.stringify(row).includes(ticket) && !JSON.stringify(row).includes(authorization.ticketHash)));
  const state = await pool.query("SELECT totp_owner_recovery_hash, totp_assisted_authorization_id, totp_pending_secret, totp_recovery_required FROM auth_users WHERE id = $1", [owner.id]);
  assert.deepEqual(state.rows[0], { totp_owner_recovery_hash: null, totp_assisted_authorization_id: null, totp_pending_secret: null, totp_recovery_required: false });
  assert.equal((await nativeLogin(origin, owner, currentCode(secret))).status, 200);
});
