import { useState } from "react";
import { resetMemberTotp } from "./familyMembersApi.js";

export default function MemberTotpReset({ member }) {
  const [confirming, setConfirming] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await resetMemberTotp(member.person_id);
      setConfirming(false);
      setNotice("Segundo factor restablecido. Se han cerrado las sesiones del familiar.");
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="od-btn od-btn-secondary" onClick={() => {
      setVerified(false); setNotice(""); setConfirming(true);
    }}>Restablecer TOTP</button>
    {confirming && <form className="of-family-form" onSubmit={submit}>
      <p>Restablecer el segundo factor de {member.first_name} {member.last_name} invalidará sus códigos y cerrará sus sesiones.</p>
      <label className="of-family-form__check">
        <input type="checkbox" checked={verified} onChange={event => setVerified(event.target.checked)} required />
        He verificado personalmente su identidad por un medio independiente.
      </label>
      <div className="of-family-actions">
        <button type="submit" className="od-btn od-btn-primary" disabled={!verified || busy}>Confirmar restablecimiento</button>
        <button type="button" className="od-btn od-btn-secondary" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</button>
      </div>
    </form>}
    {notice && <p role="status">{notice}</p>}
  </>;
}
