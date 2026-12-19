import {useEffect, useState} from "react";
import {isConfigured, supabase} from "../supabase.js";

const pageSize = 20;
const signedPoints = new Intl.NumberFormat("es-AR", {signDisplay: "exceptZero"});
const reasons = {
  lectura: "Lectura terminada",
  resena: "Reseña",
  importacion: "Importación de biblioteca",
  trivia: "Trivia diaria",
  referido: "Bono por referido"
};

function label(concept) {
  return Object.hasOwn(reasons, concept)
    ? reasons[concept]
    : concept?.replaceAll("_", " ") || "Movimiento de puntos";
}

function HistoryPage({userId, page, setPage}) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const from = page * pageSize;
    supabase.from("movimientos_puntos")
      .select("id,fecha_actividad,concepto,tipo_movimiento,puntos")
      .eq("usuario_id", userId)
      .order("fecha_actividad", {ascending: false, nullsFirst: false})
      .order("id", {ascending: false})
      .range(from, from + pageSize)
      .then(({data, error}) => {
        if (active) setResult(error || !data ? {error: true} : {rows: data});
      }, () => {
        if (active) setResult({error: true});
      });
    return () => { active = false; };
  }, [userId, page, attempt]);

  if (!result) return <p className="note" role="status">Cargando movimientos…</p>;
  if (result.error) return <>
    <p className="note" role="alert">No pudimos cargar tus movimientos.</p>
    <button type="button" className="chip" onClick={() => {
      setResult(null);
      setAttempt(previous => previous + 1);
    }}>Reintentar</button>
  </>;

  return <>
    {result.rows.length === 0 ? <p className="note">No hay movimientos para mostrar.</p> :
      <ul aria-label="Movimientos de puntos">
        {result.rows.slice(0, pageSize).map(row => {
          const [year, month, day] = row.fecha_actividad?.split("-") || [];
          const points = row.tipo_movimiento === "descuento" ? -Math.abs(row.puntos) : Number(row.puntos);
          return <li key={row.id} className="note">
            {day ? <time dateTime={row.fecha_actividad}>{day}/{month}/{year}</time> : "Sin fecha"}
            {" · "}{label(row.concepto)}{" · "}<strong>{signedPoints.format(points)}</strong>
          </li>;
        })}
      </ul>}
    {page > 0 && <button type="button" className="chip" onClick={() => setPage(page - 1)}>Anterior</button>}
    {result.rows.length > pageSize && <button type="button" className="chip" onClick={() => setPage(page + 1)}>Siguiente</button>}
  </>;
}

export default function PointsHistory({userId}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);

  if (!isConfigured) return null;
  return <details onToggle={event => {
    const expanded = event.currentTarget.open;
    setOpen(expanded);
    if (!expanded) setPage(0);
  }}>
    <summary className="item">Ver movimientos de puntos</summary>
    {open && <HistoryPage key={page} userId={userId} page={page} setPage={setPage}/>}
  </details>;
}
