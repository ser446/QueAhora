import {useState} from "react";
import {isConfigured, supabase} from "../supabase.js";

export default function ReferralLink() {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!isConfigured) return null;

  async function getLink() {
    setBusy(true);
    setMessage("");
    try {
      const {data, error} = await supabase.rpc("obtener_mi_codigo_referido");
      if (error || !data) throw new Error();
      const url = new URL(location.pathname, location.origin);
      url.searchParams.set("referido", data);
      setLink(url.href);
    } catch {
      setMessage("No pudimos generar tu enlace. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Enlace copiado.");
    } catch {
      setMessage("Seleccioná el enlace para copiarlo.");
    }
  }

  return <>
    <button className="item" type="button" disabled={busy} onClick={link ? copyLink : getLink}>
      {busy ? "Generando enlace…" : link ? "Copiar enlace de invitación" : "Invitar a alguien"}
    </button>
    {link && <>
      <input aria-label="Enlace de invitación" value={link} readOnly onFocus={event => event.target.select()}/>
      <p className="note">Compartí tu enlace. Si la persona se registra con correo y gana sus primeros puntos, cada uno recibe 5 puntos extra.</p>
    </>}
    {message && <p className="note" role="status">{message}</p>}
  </>;
}
