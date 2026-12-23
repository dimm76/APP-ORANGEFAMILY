import { useEffect, useState } from "react";
import { IonIcon } from "@ionic/react";
import { shieldCheckmarkOutline } from "ionicons/icons";
import { confirmTotp, disableTotp, enrollTotp, fetchTotp, issueEmergencyKey } from "../../shared/api/authApi.js";
import { useAuth } from "../../app/authContext.js";

export default function TotpPanel() {
  const { user } = useAuth();
  const isOwner = user.families.some(family => family.role === "owner");
  const [enabled, setEnabled] = useState(null);
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [codes, setCodes] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [emergency, setEmergency] = useState(false);
  const [emergencyKey, setEmergencyKey] = useState("");

  useEffect(() => {
    let active = true;
    fetchTotp().then(data => { if (active) setEnabled(data.enabled); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  function close() {
    setPassword("");
    setCode("");
    setSecret("");
    setEditing(false);
    setError("");
    setEmergency(false);
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (emergency) {
        const result = await issueEmergencyKey(password, code);
        setEmergencyKey(result.key);
        close();
      } else if (enabled) {
        await disableTotp(password, code);
        setEnabled(false);
        close();
      } else if (secret) {
        const result = await confirmTotp(code);
        setEnabled(true);
        setCodes(result.codes);
        close();
      } else {
        const result = await enrollTotp(password);
        setSecret(result.secret);
        setPassword("");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="od-card of-session-panel">
    <h2 className="od-card-title"><IonIcon icon={shieldCheckmarkOutline} aria-hidden="true" />Verificación en dos pasos</h2>
    {enabled !== null && <p><strong>{enabled ? "Activada" : "Desactivada"}</strong> · Opcional para todas las cuentas.</p>}
    {codes.length > 0 && <div className="of-session-confirm">
      <h3>Códigos de recuperación</h3><p>Guárdalos fuera de OrangeFamily. Cada código se puede usar una sola vez.</p>
      <ul>{codes.map(item => <li key={item}><code>{item}</code></li>)}</ul>
      <button type="button" className="od-button-secondary" onClick={() => setCodes([])}>He guardado los códigos</button>
    </div>}
    {emergencyKey && <div className="of-session-confirm">
      <h3>Clave de emergencia</h3><p>Guarda esta clave fuera de OrangeFamily. Reemplaza la clave anterior.</p>
      <code className="of-emergency-key">{emergencyKey}</code>
      <button type="button" className="od-button-secondary" onClick={() => setEmergencyKey("")}>He guardado la clave</button>
    </div>}
    {enabled !== null && !editing && codes.length === 0 && !emergencyKey && <div className="of-session-actions">
      <button type="button" className={enabled ? "od-button-secondary" : "od-modal-primary"}
        onClick={() => setEditing(true)}>{enabled ? "Desactivar TOTP" : "Activar TOTP"}</button>
      {enabled && isOwner && <button type="button" className="od-button-secondary" onClick={() => {
        setEmergency(true); setEditing(true);
      }}>Generar clave de emergencia</button>}
    </div>}
    {editing && <form className="od-auth-action-form" onSubmit={submit}>
      {!secret && <label className="od-form-field"><span className="od-form-label">Contraseña actual</span>
        <input className="od-filter-input" type="password" autoComplete="current-password" value={password}
          onChange={event => setPassword(event.target.value)} required />
      </label>}
      {secret && <div className="of-session-confirm"><p>Introduce esta clave en tu aplicación de autenticación.</p><code>{secret}</code></div>}
      {(enabled || secret) && <label className="od-form-field"><span className="od-form-label">Código de verificación</span>
        <input className="od-filter-input" value={code} inputMode="numeric" autoComplete="one-time-code"
          onChange={event => setCode(event.target.value)} required />
      </label>}
      <div className="of-session-actions">
        <button type="submit" className="od-modal-primary" disabled={busy}>
          {emergency ? "Generar clave" : enabled ? "Confirmar desactivación" : secret ? "Confirmar activación" : "Continuar"}
        </button>
        <button type="button" className="od-button-secondary" disabled={busy} onClick={close}>Cancelar</button>
      </div>
    </form>}
    {error && <p className="od-status-line od-status-line--error" role="alert">{error}</p>}
  </section>;
}
