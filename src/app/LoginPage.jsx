import { useState } from "react";
import { IonApp, IonContent, IonIcon, IonPage } from "@ionic/react";
import { eyeOffOutline, eyeOutline } from "ionicons/icons";
import { safeInternalReturnTo, useAuth } from "./authContext.js";
import { postForgotPassword } from "../shared/api/authApi.js";
import OwnerEmergencyForm from "./OwnerEmergencyForm.jsx";
import "./app-login.css";

export default function LoginPage() {
  const { login } = useAuth(); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [showPassword, setShowPassword] = useState(false); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState(""); const [forgot, setForgot] = useState(false); const [notice, setNotice] = useState(() => new URLSearchParams(window.location.search).get("auth_message") || "");
  const [challenge, setChallenge] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [lostFactor, setLostFactor] = useState(false);
  const [ownerEmergency, setOwnerEmergency] = useState(false);
  const [secondFactor, setSecondFactor] = useState("");
  async function handleSubmit(e) { e.preventDefault(); setError(""); setSubmitting(true); try { const user=await login(email,password,secondFactor.trim()); const target=safeInternalReturnTo(new URLSearchParams(window.location.search).get("returnTo"))||(user?.families?.length?"/":"/guest"); window.history.replaceState({},"",target); window.dispatchEvent(new Event("od-spa-navigate")); } catch (loginError) { if (loginError.code === "TOTP_REQUIRED") setChallenge(true); else if (loginError.code === "TOTP_RECOVERY_PENDING") setLostFactor(true); else setError(loginError instanceof Error ? loginError.message : "No se pudo iniciar sesión."); } finally { setSubmitting(false); } }
  async function handleForgot(e) { e.preventDefault(); setError(""); setSubmitting(true); try { setNotice((await postForgotPassword(email)).message); } catch (forgotError) { setError(forgotError.message); } finally { setSubmitting(false); } }
  function returnToLogin() {
    setChallenge(false); setRecoveryMode(false); setLostFactor(false); setOwnerEmergency(false);
    setSecondFactor(""); setError(""); setPassword("");
  }
  if (lostFactor) return <IonApp><IonPage className="od-login-page"><IonContent fullscreen className="od-login-page__content od-login-page__access-content">
    <div className="od-login-page__split"><div className="od-login-page__form-side">
      <div className="od-login-page__form-stack"><div className="od-login-page__card">
        {ownerEmergency ? <OwnerEmergencyForm email={email} password={password} onBack={returnToLogin} /> :
          <div className="od-auth-action-form">
            <h1 className="od-login-page__title">Recuperar el acceso</h1>
            <p>Si eres familiar, contacta con el propietario para que verifique tu identidad.</p>
            <button type="button" className="od-button-secondary" onClick={() => setOwnerEmergency(true)}>Usar clave de emergencia</button>
            <button type="button" className="od-button-secondary" onClick={returnToLogin}>Volver al inicio de sesión</button>
          </div>}
      </div></div>
    </div><div className="od-login-page__brand-side" aria-hidden="true" /></div>
  </IonContent></IonPage></IonApp>;
  if (challenge) return <IonApp><IonPage className="od-login-page"><IonContent fullscreen className="od-login-page__content od-login-page__access-content">
    <div className="od-login-page__split">
      <div className="od-login-page__form-side"><div className="od-login-page__form-stack"><div className="od-login-page__card">
        <img className="od-login-page__logo" src="/favicon.svg" alt="OrangeFamily" width="51" height="73" />
        <h1 className="od-login-page__title">{recoveryMode ? "Código de recuperación" : "Verificación en dos pasos"}</h1>
        <p className="od-login-page__subtitle">{recoveryMode ? "Introduce uno de tus códigos de un solo uso." : "Introduce el código de tu aplicación de autenticación."}</p>
        <form className="od-auth-action-form" onSubmit={handleSubmit}>
          <label className="od-form-field"><span className="od-form-label">{recoveryMode ? "Código de recuperación" : "Código de verificación"}</span>
            <input className="od-filter-input" value={secondFactor} onChange={event => setSecondFactor(event.target.value)} inputMode={recoveryMode ? "text" : "numeric"} autoComplete="one-time-code" required />
          </label>
          {error && <p className="od-login-page__error" role="alert">{error}</p>}
          <button type="submit" className="od-modal-primary" disabled={submitting}>{recoveryMode ? "Usar código" : "Verificar código"}</button>
          <button type="button" className="od-button-secondary" onClick={() => {
            setRecoveryMode(!recoveryMode); setSecondFactor(""); setError("");
          }}>{recoveryMode ? "Usar el autenticador" : "Usar un código de recuperación"}</button>
          {recoveryMode && <button type="button" className="od-button-secondary" onClick={() => setLostFactor(true)}>Perdí el autenticador y los códigos</button>}
          <button type="button" className="od-button-secondary" onClick={returnToLogin}>Volver al inicio de sesión</button>
        </form>
      </div></div></div>
      <div className="od-login-page__brand-side" aria-hidden="true" />
    </div>
  </IonContent></IonPage></IonApp>;
  return <IonApp><IonPage className="od-login-page"><IonContent fullscreen className="od-login-page__content od-login-page__access-content">
    <div className="od-login-page__split">
      <div className="od-login-page__form-side"><div className="od-login-page__form-stack"><div className="od-login-page__card">
        <img className="od-login-page__logo" src="/favicon.svg" alt="OrangeFamily" width="51" height="73" />
        <h1 className="od-login-page__title">OrangeFamily</h1>
        <p className="od-login-page__subtitle">{forgot ? "Solicita un enlace de recuperación" : "Inicia sesión para continuar"}</p>
        <form className="od-login-page__form" onSubmit={forgot ? handleForgot : handleSubmit}>
          <div className="od-login-page__list od-auth-action-form">
            <label className="od-form-field"><span className="od-form-label">Email</span>
              <input className="od-filter-input" type="email" autoComplete="username" inputMode="email" value={email}
                required disabled={submitting} onChange={event => setEmail(event.target.value)} />
            </label>
            {!forgot && <div className="od-form-field">
              <label className="od-form-field"><span className="od-form-label">Contraseña</span>
                <input className="od-filter-input" type={showPassword ? "text" : "password"} autoComplete="current-password"
                  value={password} required disabled={submitting} onChange={event => setPassword(event.target.value)} />
              </label>
              <button type="button" className="od-button-secondary od-access-password-toggle"
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setShowPassword(value => !value)}>
                <IonIcon icon={showPassword ? eyeOffOutline : eyeOutline} />
              </button>
            </div>}
          </div>
          {notice && <p className="od-login-page__notice" role="status">{notice}</p>}
          {error && <p className="od-login-page__error" role="alert">{error}</p>}
          <button type="submit" className="od-modal-primary" disabled={submitting}>
            {submitting ? "Procesando…" : forgot ? "Enviar enlace" : "Entrar"}
          </button>
          <button type="button" className="od-button-secondary" onClick={() => {
            setForgot(value => !value); setError(""); setNotice("");
          }}>{forgot ? "Volver al inicio de sesión" : "He olvidado mi contraseña"}</button>
        </form>
      </div></div></div>
      <div className="od-login-page__brand-side" aria-hidden="true" />
    </div>
  </IonContent></IonPage></IonApp>;
}
