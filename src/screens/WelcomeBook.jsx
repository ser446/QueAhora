import {useEffect, useState} from "react";
import {supabase} from "../supabase.js";

export default function WelcomeBook({book, onBack, onRegister}) {
  const [result, setResult] = useState(null);
  const [hideCover, setHideCover] = useState(false);

  useEffect(() => {
    if (!book.id) return;
    let active = true;
    supabase.rpc("obtener_ficha_recomendada", {p_obra_id: book.id}).maybeSingle()
      .then(({data, error}) => {
        if (active) setResult({detail: data, error: Boolean(error)});
      }, () => {
        if (active) setResult({error: true});
      });
    return () => { active = false; };
  }, [book.id]);

  const detail = result?.detail;
  const cover = detail?.tapa_ruta
    ? supabase.storage.from("tapas-libros").getPublicUrl(detail.tapa_ruta).data.publicUrl
    : null;
  const fields = [
    ["Editorial", detail?.editorial], ["Año de la edición", detail?.anio],
    ["Páginas", detail?.paginas], ["ISBN", detail?.isbn]
  ].filter(([, value]) => value);

  if (book.id && result && !detail) return <>
    <button className="chip" type="button" onClick={onBack}>Volver a recomendaciones</button>
    <p role="status">{result.error ? "No pudimos cargar la ficha. Volvé a intentarlo." : "Esta ficha ya no está disponible en la bienvenida."}</p>
  </>;

  return <article>
    <button className="chip" type="button" onClick={onBack}>Volver a recomendaciones</button>
    <h2 className="section">{detail?.titulo || book.title}</h2>
    {(detail?.autor || book.author) && <p className="muted">{detail?.autor || book.author}</p>}
    {book.id && !result && <p role="status">Cargando ficha…</p>}
    {cover && !hideCover && <img src={cover} alt={"Portada de " + detail.titulo}
      width="128" onError={() => setHideCover(true)}/>}
    {(detail?.recomendacion || book.description) && <p>{detail?.recomendacion || book.description}</p>}
    {detail?.sinopsis && detail.sinopsis !== detail.recomendacion && <>
      <h3 className="section">Sinopsis</h3>
      <p>{detail.sinopsis}</p>
    </>}
    {fields.length > 0 && <dl>
      {fields.map(([key, value]) => <div key={key}>
        <dt><strong>{key}</strong></dt>
        <dd>{value}</dd>
      </div>)}
    </dl>}
    <button className="btn" type="button" onClick={onRegister}>Crear una cuenta</button>
  </article>;
}
