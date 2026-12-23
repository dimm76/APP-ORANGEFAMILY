async function authRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: "include",
    headers: options.body
      ? { "Content-Type": "application/json", ...options.headers }
      : options.headers,
  });

  const data = await response.json().catch(() => null);

  return { ok: response.ok, status: response.status, data };
}

/**
 * Sesión actual vía cookie httpOnly (no lanza en 401).
 * @returns {Promise<{ user: object | null }>}
 */
export async function fetchAuthMe() {
  try {
    const { ok, status, data } = await authRequest("/api/auth/me", { method: "GET" });
    if (ok && data && data.ok === true && data.user && typeof data.user === "object") {
      return { user: data.user };
    }
    if (status === 401) return { user: null };
  } catch {
    return { user: null };
  }
  return { user: null };
}

/**
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ ok?: boolean, user?: object }>}
 */
export async function postAuthLogin(email, password, secondFactor) {
  const normalized = String(email ?? "").trim().toLowerCase();
  const { ok, data } = await authRequest("/api/auth/login", {
    method: "POST",
    headers: { "X-OrangeFamily-Web": "1" },
    body: JSON.stringify({ email: normalized, password, secondFactor }),
  });

  if (!ok) {
    const error = new Error(
      data && typeof data.message === "string"
        ? data.message
        : "No se pudo iniciar sesión."
    );
    error.code = data?.code;
    throw error;
  }

  return data;
}

export async function postAuthLogout() {
  const { data } = await authRequest("/api/auth/logout", {
    method: "POST",
    headers: { "X-OrangeFamily-Web": "1" },
    body: JSON.stringify({}),
  });
  return data;
}

async function publicAuthPost(path, body) {
  const { ok, data } = await authRequest(path, { method: "POST", body: JSON.stringify(body) });
  if (!ok) throw new Error(data?.message || "No se pudo completar la operación.");
  return data;
}

export const postForgotPassword = (email) => publicAuthPost("/api/auth/forgot-password", { email: String(email || "").trim().toLowerCase() });
export const postActivate = (token, password) => publicAuthPost("/api/auth/activate", { token, password });
export const postResetPassword = (token, password) => publicAuthPost("/api/auth/reset-password", { token, password });
export const postChangePassword = (currentPassword, newPassword) =>
  publicAuthPost("/api/auth/change-password", { currentPassword, newPassword });

export async function fetchTotp() {
  const { ok, data } = await authRequest("/api/auth/totp");
  if (!ok) throw new Error(data?.message || "No se pudo consultar la verificación en dos pasos.");
  return data;
}

export const enrollTotp = password => publicAuthPost("/api/auth/totp/enroll", { password });
export const confirmTotp = code => publicAuthPost("/api/auth/totp/confirm", { code });
export const disableTotp = (password, code) => publicAuthPost("/api/auth/totp/disable", { password, code });
export const issueEmergencyKey = (password, code) => publicAuthPost("/api/auth/owner-recovery/key", { password, code });
export const startEmergencyRecovery = (email, password, key, ticket) =>
  publicAuthPost("/api/auth/owner-recovery/start", { email, password, key, ticket });
export const completeEmergencyRecovery = (email, password, ticket, code) =>
  publicAuthPost("/api/auth/owner-recovery/complete", { email, password, ticket, code });

export async function fetchSessions() {
  const { ok, data } = await authRequest("/api/auth/sessions");
  if (!ok) throw new Error(data?.message || "No se pudieron cargar las sesiones.");
  return data.sessions;
}

export async function revokeSession({ kind, id }) {
  const { ok, data } = await authRequest(`/api/auth/sessions/${kind}/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!ok) throw new Error(data?.message || "No se pudo cerrar la sesión.");
  return data;
}
