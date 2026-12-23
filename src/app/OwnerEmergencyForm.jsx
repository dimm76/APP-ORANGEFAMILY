import { useState } from "react";
import { completeEmergencyRecovery, startEmergencyRecovery } from "../shared/api/authApi.js";

async function acquireContinuation(storageKey) {
  const existing = localStorage.getItem(storageKey);
  if (existing) return existing;
  return navigator.locks.request(storageKey, () => {
    const saved = localStorage.getItem(storageKey);
    if (saved) return saved;
    const ticket = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
      .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    localStorage.setItem(storageKey, ticket);
    return ticket;
  });
}

export default function OwnerEmergencyForm({ email, password, onBack }) {
  const [key, setKey] = useState("");
  const storageKey = `orangefamily.owner-recovery:${email.trim().toLowerCase()}`;
  const [canResume, setCanResume] = useState(() => {
    try { return Boolean(localStorage.getItem(storageKey)); } catch { return false; }
  });
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(null);
  const [credentials, setCredentials] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (pending) {
        setCredentials(await completeEmergencyRecovery(email, password, pending.ticket, code));
        localStorage.removeItem(storageKey);
        setPending(null);
      } else {
        const input = key.trim();
        const assisted = /^OF-C-[A-Za-z0-9_-]{43}$/.test(input);
        let ticket;
        try {
          ticket = assisted ? input.slice(5) : await acquireContinuation(storageKey);
        } catch {
          setError("Usa un navegador actualizado con almacenamiento local habilitado para iniciar la recuperación.");
          return;
        }
        setCanResume(true);
        const recovery = await startEmergencyRecovery(email, password, assisted ? undefined : input, ticket);
        if (assisted) localStorage.setItem(storageKey, ticket);
        setPending(recovery);
        setKey("");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (credentials) return <div className="od-auth-action-form">
    <h1 className="od-login-page__title">Recuperación completada</h1>
    <p>Guarda la clave de emergencia y los códigos nuevos fuera de OrangeFamily.</p>
    <code className="of-emergency-key">{credentials.key}</code>
    <ul>{credentials.codes.map(item => <li key={item}><code>{item}</code></li>)}</ul>
    <button className="od-button-secondary" type="button" onClick={onBack}>Volver al inicio de sesión</button>
  </div>;

  return <form className="od-auth-action-form" onSubmit={submit}>
    <h1 className="od-login-page__title">Recuperación de emergencia</h1>
    {pending ? <>
      <p>Introduce esta clave en tu aplicación de autenticación.</p><code>{pending.secret}</code>
      <label className="od-form-field"><span className="od-form-label">Código de verificación</span>
        <input className="od-filter-input" value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" required />
      </label>
    </> : <label className="od-form-field"><span className="od-form-label">Clave de emergencia o código de continuación</span>
      <input className="od-filter-input" type="password" value={key} onChange={event => setKey(event.target.value)} required={!canResume} />
    </label>}
    {canResume && !pending && <p>Si ya iniciaste la recuperación, deja la clave en blanco para continuar.</p>}
    {error && <p className="od-login-page__error" role="alert">{error}</p>}
    <button type="submit" className="od-modal-primary" disabled={busy}>{pending ? "Confirmar nuevo TOTP" : canResume && !key.trim() ? "Continuar recuperación" : "Verificar clave"}</button>
    {!pending && <button className="od-button-secondary" type="button" onClick={onBack}>Volver al inicio de sesión</button>}
  </form>;
}
