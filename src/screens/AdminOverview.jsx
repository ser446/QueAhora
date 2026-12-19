import {useEffect, useState} from "react";
import {supabase} from "../supabase.js";

const format = new Intl.NumberFormat("es-AR");

export default function AdminOverview() {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    supabase.rpc("obtener_resumen_admin").single().then(({data, error}) => {
      if (active) setResult(error || !data ? {error: true} : {data});
    });
    return () => { active = false; };
  }, [version]);

  function refresh() {
    setResult(null);
    setVersion(current => current + 1);
  }

  function openQueue(id) {
    const target = id === "admin-altas-pendientes"
      ? document.getElementById(id)
      : [...document.querySelectorAll("h2, h3, h4, summary")].find(heading =>
          heading.textContent.trim() === "Portadas pendientes");
    if (!target) return;
    if (target.tagName === "DETAILS") target.open = true;
    target.scrollIntoView({block: "start"});
    const heading = target.querySelector("summary") || target;
    if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
    heading.focus({preventScroll: true});
  }

  const summary = result?.data;
  return <section aria-labelledby="resumen-admin">
    <h3 id="resumen-admin">Resumen</h3>
    {!result && <p className="note" role="status">Cargando resumen…</p>}
    {result?.error && <p className="note" role="alert">No pudimos cargar el resumen.</p>}
    {summary && <>
      <div className="row">
        <div className="stat"><strong>{format.format(summary.usuarios_total)}</strong><span className="muted">Cuentas habilitadas</span></div>
        <div className="stat"><strong>{format.format(summary.usuarios_ultimos_30_dias)}</strong><span className="muted">Altas en los últimos 30 días</span></div>
      </div>
      <button className="item" type="button" onClick={() => openQueue("admin-altas-pendientes")}>
        Altas manuales pendientes <span>{format.format(summary.altas_pendientes)} ›</span>
      </button>
      <button className="item" type="button" onClick={() => openQueue("admin-portadas-pendientes")}>
        Portadas pendientes <span>{format.format(summary.portadas_pendientes)} ›</span>
      </button>
    </>}
    <button className="chip" type="button" disabled={!result} onClick={refresh}>
      {result?.error ? "Reintentar" : "Actualizar resumen"}
    </button>
  </section>;
}
