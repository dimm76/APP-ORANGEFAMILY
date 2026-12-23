import { useEffect, useState } from "react";
import { IonIcon } from "@ionic/react";
import { desktopOutline, phonePortraitOutline } from "ionicons/icons";
import { useAuth } from "../../app/authContext.js";
import { fetchSessions, revokeSession } from "../../shared/api/authApi.js";
import "./sessions.css";

const formatDate = new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" });

export default function SessionsPage() {
  const { logout } = useAuth();
  const [sessions, setSessions] = useState(null);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchSessions().then(items => {
      if (active) setSessions(items);
    }).catch(err => {
      if (active) setError(err.message);
    });
    return () => { active = false; };
  }, []);

  async function closeSession() {
    setBusy(true);
    setError("");
    try {
      const { current } = await revokeSession(pending);
      if (current) {
        await logout();
        return;
      }
      setSessions(items => items.map(item =>
        item.kind === pending.kind && item.id === pending.id ? { ...item, revoked: true } : item));
      setNotice(`Sesión cerrada en ${pending.label}. Las demás sesiones siguen como estaban.`);
      setPending(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="od-page"><div className="od-page-inner">
    <header className="od-page-header"><h1 className="od-page-title">Ajustes · Sesiones y dispositivos</h1></header>
    <section className="od-card of-session-panel">
      <h2 className="od-card-title"><IonIcon icon={desktopOutline} aria-hidden="true" />Dispositivos conectados</h2>
      {sessions === null && !error && <p role="status">Cargando sesiones…</p>}
      {sessions?.length === 0 && <p>No hay sesiones activas.</p>}
      {sessions?.length > 0 && <ul className="of-session-list">{sessions.map(session =>
        <li key={`${session.kind}:${session.id}`}>
          <IonIcon icon={session.kind === "web" ? desktopOutline : phonePortraitOutline} aria-hidden="true" />
          <div>
            <strong>{session.label}</strong>
            <p>Inicio de sesión: {formatDate.format(new Date(session.created_at))}</p>
            <small>{session.revoked ? "Sin sesión" : "Sesión activa"}</small>
          </div>
          <button type="button" className="od-button-secondary" disabled={session.revoked || busy}
            onClick={() => { setPending(session); setNotice(""); setError(""); }}>Cerrar sesión</button>
        </li>)}</ul>}
      {pending && <div className="of-session-confirm">
        <h3>¿Cerrar sesión en {pending.label}?</h3>
        <p>Se revocará únicamente la sesión de este dispositivo.</p>
        <div className="of-session-actions">
          <button autoFocus type="button" className="od-button-secondary" disabled={busy} onClick={() => setPending(null)}>Cancelar</button>
          <button type="button" className="od-modal-primary" disabled={busy} onClick={closeSession}>Confirmar cierre</button>
        </div>
      </div>}
      {notice && <p className="od-status-line" role="status">{notice}</p>}
      {error && <p className="od-status-line od-status-line--error" role="alert">{error}</p>}
    </section>
  </div></div>;
}
