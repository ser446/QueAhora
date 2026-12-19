import {useState} from "react";
import {findCoverEditions,getCatalogBook} from "../db.js";
import {supabase} from "../supabase.js";

export default function AdminEditEdition(){
 const [isbn,setIsbn]=useState("");
 const [matches,setMatches]=useState([]);
 const [edition,setEdition]=useState(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState(null);

 async function select(match){
  const book=await getCatalogBook(match.obra.id);
  const found=book?.editions.find(item=>item.id===match.id);
  if(!found)throw new Error("La edición ya no está disponible.");
  setEdition({...found,title:book.t});
 }

 async function search(event){
  event.preventDefault();
  if(busy)return;
  setBusy(true);
  setNotice(null);
  setMatches([]);
  setEdition(null);
  try{
   const found=await findCoverEditions(isbn.trim());
   setMatches(found);
   if(found.length===1)await select(found[0]);
   if(found.length===0)setNotice({message:"No encontramos una edición con ese ISBN."});
  }catch(error){
   setNotice({error:error.message||"No pudimos buscar la edición."});
  }finally{
   setBusy(false);
  }
 }

 async function choose(match){
  setBusy(true);
  setNotice(null);
  setEdition(null);
  try{
   await select(match);
  }catch(error){
   setNotice({error:error.message||"No pudimos abrir la edición."});
  }finally{
   setBusy(false);
  }
 }

 async function save(event){
  event.preventDefault();
  if(busy)return;
  const values=new FormData(event.currentTarget);
  setBusy(true);
  setNotice(null);
  try{
   const {error}=await supabase.rpc("editar_datos_edicion",{
    p_edicion_id:edition.id,p_editorial:values.get("editorial"),
    p_anio:Number(values.get("anio"))||null,p_paginas:Number(values.get("paginas"))||null,
   });
   if(error)throw error;
   setNotice({message:"Cambios guardados."});
  }catch(error){
   setNotice({error:error.message||"No pudimos guardar los cambios."});
  }finally{
   setBusy(false);
  }
 }

 return <details>
  <summary className="section">Editar datos del catálogo</summary>
  <form onSubmit={search}>
   <label>ISBN
    <input className="field" value={isbn} onChange={event=>setIsbn(event.target.value)} disabled={busy} required/>
   </label>
   <button className="chip" disabled={busy}>Buscar edición</button>
  </form>
  {matches.length>1&&matches.map(match=><button type="button" className="item" key={match.id} disabled={busy}
   onClick={()=>choose(match)}>{[match.obra.t,match.editorial,match.formato].filter(Boolean).join(" · ")}</button>)}
  {edition&&<form key={edition.id} onSubmit={save}>
   <fieldset disabled={busy}>
    <legend>{edition.title}</legend>
    <label>Editorial
     <input className="field" name="editorial" defaultValue={edition.editorial??""} maxLength={200}/>
    </label>
    <label>Año de publicación
     <input className="field" name="anio" type="number" min={1} max={9999} defaultValue={edition.anio_publicacion??""}/>
    </label>
    <label>Páginas
     <input className="field" name="paginas" type="number" min={1} max={32767} defaultValue={edition.paginas??""}/>
    </label>
    <button type="submit" className="btn">{busy?"Guardando…":"Guardar cambios"}</button>
   </fieldset>
  </form>}
  {notice&&<p className="note" role={notice.error?"alert":"status"}>{notice.error||notice.message}</p>}
 </details>;
}
