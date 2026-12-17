import { useState } from "react";
import { IonApp, IonContent, IonIcon, IonPage } from "@ionic/react";
import { eyeOffOutline, eyeOutline } from "ionicons/icons";
import { postActivate, postResetPassword } from "../shared/api/authApi.js";
import { safeInternalReturnTo } from "./authContext.js";
import "./app-login.css";

export default function AuthActionPage({ mode }) {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token") || "";
  const returnTo = safeInternalReturnTo(params.get("returnTo"));
  const [password, setPassword] = useState(""); const [confirm, setConfirm] = useState(""); const [error, setError] = useState(""); const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const activating = mode === "activate";
  async function submit(event) { event.preventDefault(); setError(""); if (password.length < 10) return setError("La contraseña debe tener al menos 10 caracteres."); if (password !== confirm) return setError("Las contraseñas no coinciden."); setSubmitting(true); try { await (activating ? postActivate(token, password) : postResetPassword(token, password)); const next = new URLSearchParams({ auth_message: activating ? "Cuenta activada. Inicia sesión para acceder al álbum compartido." : "Contraseña actualizada. Ya puedes iniciar sesión." }); if (activating && returnTo) next.set("returnTo", returnTo); window.location.assign(`/?${next.toString()}`); } catch (submitError) { setError(submitError.message); } finally { setSubmitting(false); } }
  return <IonApp><IonPage className="od-login-page"><IonContent fullscreen className="od-login-page__content od-login-page__access-content">
    <div className="od-login-page__split">
      <div className="od-login-page__form-side"><div className="od-login-page__form-stack"><div className="od-login-page__card">
        <h1 className="od-login-page__title">{activating ? "Activa tu cuenta" : "Nueva contraseña"}</h1>
        <p className="od-login-page__subtitle">Elige una contraseña de al menos 10 caracteres.</p>
        <form className="od-auth-action-form" onSubmit={submit}>
          <div className="od-form-field">
            <label className="od-form-field">
              <span className="od-form-label">Nueva contraseña</span>
              <input className="od-filter-input" type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} required />
            </label>
            <button type="button" className="od-button-secondary od-access-password-toggle"
              aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setShowPassword(value => !value)}>
              <IonIcon icon={showPassword ? eyeOffOutline : eyeOutline} />
            </button>
          </div>
          <label className="od-form-field">
            <span className="od-form-label">Repetir contraseña</span>
            <input className="od-filter-input" type="password" autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} required />
          </label>
          {!activating && <p className="od-login-page__subtitle">El restablecimiento cerrará las sesiones de todos tus dispositivos.</p>}
          {error && <p className="od-login-page__error" role="alert">{error}</p>}
          <button type="submit" className="od-modal-primary" disabled={submitting || !token}>
            {submitting ? "Guardando…" : activating ? "Activar cuenta" : "Guardar contraseña"}
          </button>
          <a className="od-button-secondary" href="/">Volver al inicio de sesión</a>
          {!token && <p className="od-login-page__error">El enlace no contiene un token válido.</p>}
        </form>
      </div></div></div>
      <div className="od-login-page__brand-side" aria-hidden="true" />
    </div>
  </IonContent></IonPage></IonApp>;
}
