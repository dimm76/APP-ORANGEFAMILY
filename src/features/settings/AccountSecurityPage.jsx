import { useState } from "react";
import { IonIcon } from "@ionic/react";
import { keyOutline } from "ionicons/icons";
import { postChangePassword } from "../../shared/api/authApi.js";
import TotpPanel from "./TotpPanel.jsx";
import "./sessions.css";

const fields = [
  ["current", "Contraseña actual", "current-password"],
  ["next", "Nueva contraseña", "new-password"],
  ["confirm", "Repetir nueva contraseña", "new-password"],
];
const emptyForm = { current: "", next: "", confirm: "" };

export default function AccountSecurityPage() {
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function close() {
    setForm(emptyForm);
    setEditing(false);
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (form.next.length < 10) return setError("La nueva contraseña debe tener al menos 10 caracteres.");
    if (form.next !== form.confirm) return setError("Las contraseñas nuevas no coinciden.");
    setBusy(true);
    setError("");
    try {
      await postChangePassword(form.current, form.next);
      close();
      setNotice("Contraseña actualizada. Las demás sesiones se han cerrado.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="od-page"><div className="od-page-inner">
    <header className="od-page-header"><h1 className="od-page-title">Ajustes · Seguridad de la cuenta</h1></header>
    <div className="of-account-security-grid">
    <section className="od-card of-session-panel">
      <h2 className="od-card-title"><IonIcon icon={keyOutline} aria-hidden="true" />Contraseña</h2>
      <p>Para cambiarla desde Ajustes, confirma tu contraseña actual.</p>
      {!editing ? <button type="button" className="od-modal-primary" onClick={() => { setNotice(""); setEditing(true); }}>Cambiar contraseña</button> :
        <form className="od-auth-action-form" onSubmit={submit}>
          {fields.map(([name, label, autoComplete]) => <label key={name} className="od-form-field">
            <span className="od-form-label">{label}</span>
            <input className="od-filter-input" type="password" autoComplete={autoComplete} value={form[name]}
              onChange={event => setForm({ ...form, [name]: event.target.value })} required />
          </label>)}
          <div className="of-session-actions">
            <button type="submit" className="od-modal-primary" disabled={busy}>Guardar contraseña</button>
            <button type="button" className="od-button-secondary" disabled={busy} onClick={close}>Cancelar</button>
          </div>
          {error && <p className="od-status-line od-status-line--error" role="alert">{error}</p>}
        </form>}
      {notice && <p className="od-status-line" role="status">{notice}</p>}
    </section>
    <TotpPanel />
    </div>
  </div></div>;
}
