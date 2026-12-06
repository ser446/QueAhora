import {useEffect,useRef,useState} from "react";
import {completeLibraryImportAuthor,completeLibraryImportDate,listLatestLibraryImports,listLibraryImportReviewRows,processLatestLibraryImport,registerLibraryImport} from "../db.js";
import {parseLibraryCsv} from "../importCsv.js";

function newImportId(){
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;
 bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("");
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}

function CompleteImportAuthor({row,onSave,busy}){
 const [credits,setCredits]=useState([{id:0,nombre:"",rol:"autor"}]);
 const nextId=useRef(1);
 const changeCredit=(id,field,value)=>{
  setCredits(current=>current.map(credit=>credit.id===id?{...credit,[field]:value}:credit));
 };
 const names=credits.map(credit=>credit.nombre.trim().replace(/\s+/g," ").toLowerCase());
 const duplicateNames=new Set(names.filter(Boolean)).size<names.filter(Boolean).length;
 const valid=names.every(Boolean)&&!duplicateNames&&credits.some(credit=>credit.rol==="autor");

 return <form onSubmit={event=>{
  event.preventDefault();
  if(valid)onSave(row.numero_fila,credits.map(({nombre,rol})=>({nombre:nombre.trim(),rol})));
 }}>
  <fieldset disabled={busy}>
   <legend>Autoría de {row.titulo_original}</legend>
   {credits.map((credit,index)=><div key={credit.id}>
    <label>Nombre {credits.length>1?index+1:"del autor"}
     <input className="field" value={credit.nombre} required
      onChange={event=>changeCredit(credit.id,"nombre",event.target.value)}/>
    </label>
    {(credits.length>1||credit.rol!=="autor")&&<>
     <label>Rol
      <select className="field" value={credit.rol}
       onChange={event=>changeCredit(credit.id,"rol",event.target.value)}>
       <option value="autor">Autor</option>
       <option value="compilador">Compilación</option>
       <option value="coordinador">Coordinación</option>
      </select>
     </label>
     {credits.length>1&&<button className="chip" type="button" aria-label={`Quitar nombre ${index+1}`}
      onClick={()=>setCredits(current=>current.filter(item=>item.id!==credit.id))}>Quitar</button>}
    </>}
   </div>)}
   <button className="chip" type="button" onClick={()=>{
    const id=nextId.current++;
    setCredits(current=>[...current,{id,nombre:"",rol:"autor"}]);
   }}>Agregar otro nombre</button>
   {duplicateNames&&<p className="note" role="status">Ingresá cada nombre una sola vez.</p>}
   <button className="chip" disabled={!valid}>Guardar y reintentar</button>
  </fieldset>
 </form>;
}

const missingFinishDate="Falta una fecha de finalización válida.";
const argentinaDate=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"});

function CompleteImportDate({onSave,busy}){
 const [date,setDate]=useState("");
 return <form onSubmit={event=>{
  event.preventDefault();
  onSave(date);
 }}>
  <label>Fecha de finalización
   <input className="field" type="date" required max={argentinaDate.format(new Date())}
    value={date} disabled={busy} onChange={event=>setDate(event.target.value)}/>
  </label>
  <button className="chip" disabled={busy||!date}>Guardar y reintentar</button>
 </form>;
}

function ImportReviewRows({importId,origin,onSaveAuthor,onSaveDate,busy}){
 const [result,setResult]=useState(null);
 useEffect(()=>{
  let active=true;
  listLibraryImportReviewRows(importId).then(
   rows=>{if(active)setResult({rows})},
   ()=>{if(active)setResult({error:true})},
  );
  return ()=>{active=false};
 },[importId]);

 if(!result)return <p className="note" role="status">Cargando filas para revisar…</p>;
 if(result.error)return <p className="note" role="alert">No pudimos cargar el detalle. Cerralo y volvé a abrirlo.</p>;
 if(!result.rows.length)return <p className="note">No hay filas marcadas para revisión.</p>;
 return <ul>{result.rows.map(row=><li key={row.numero_fila}>
  <b>{row.titulo_original||"Sin título"}</b>{row.autor_original&&" · "+row.autor_original}
  <div className="note">Registro {row.numero_fila} · {row.motivo||"Requiere revisión."}</div>
  {origin==="bookmory"&&row.titulo_original?.trim()&&!row.autor_original?.trim()&&
   ![missingFinishDate,"Estado de lectura sin equivalencia."].includes(row.motivo)&&
   <CompleteImportAuthor row={row} onSave={onSaveAuthor} busy={busy}/>}
  {origin==="goodreads"&&row.motivo===missingFinishDate&&
   <CompleteImportDate onSave={date=>onSaveDate(row.numero_fila,date)} busy={busy}/>}
 </li>)}</ul>;
}

export default function ImportLibrary({go}){
 const [preview,setPreview]=useState(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState(false);
 const [imports,setImports]=useState(null);
 const [revision,setRevision]=useState(0);
 const [openReviewId,setOpenReviewId]=useState(null);
 const working=useRef(false);

 useEffect(()=>{
  let active=true;
  listLatestLibraryImports().then(
   lots=>{if(active)setImports({lots})},
   ()=>{if(active)setImports({error:true})},
  );
  return ()=>{active=false};
 },[revision]);

 const refreshImports=()=>{
  setImports(null);
  setRevision(value=>value+1);
 };

 const load=async event=>{
  const file=event.target.files?.[0];
  if(working.current)return;
  setError("");
  setNotice("");
  setPreview(null);
  setSaved(false);
  if(!file)return;
  working.current=true;
  setBusy(true);
  try {
   if(file.size>10*1024*1024)throw new Error("Elegí un CSV de hasta 10 MB.");
   setPreview({...parseLibraryCsv(await file.text()),id:newImportId()});
  } catch(error) {
   setError(error.message);
  } finally {
   working.current=false;
   setBusy(false);
  }
 };

 const confirm=async()=>{
  if(working.current||saved||!preview)return;
  working.current=true;
  setBusy(true);
  setError("");
  setNotice("");
  try {
   await registerLibraryImport(preview.id,preview.origin,preview.records);
   setSaved(true);
   refreshImports();
  } catch(error) {
   setError(error.message);
  } finally {
   working.current=false;
   setBusy(false);
  }
 };

 const process=async origin=>{
  if(working.current)return;
  working.current=true;
  setBusy(true);
  setError("");
  setNotice("");
  try {
   await processLatestLibraryImport(origin);
   refreshImports();
  } catch(error) {
   setError(error.message);
  } finally {
   working.current=false;
   setBusy(false);
  }
 };

 const retryRow=async (save,lotId,rowNumber,value)=>{
  if(working.current)return;
  working.current=true;
  setBusy(true);
  setError("");
  setNotice("");
  try {
   const row=await save(lotId,rowNumber,value);
   setNotice(row.estado==="incorporado"?"Libro incorporado a tu biblioteca."
    :row.estado==="duplicado"?"El libro ya estaba en tu biblioteca."
    :row.motivo||"La fila todavía requiere revisión.");
   refreshImports();
  } catch(error) {
   setError(error.message);
  } finally {
   working.current=false;
   setBusy(false);
  }
 };

 return <>
  <button className="chip" disabled={busy} onClick={()=>go("library")}>Volver</button>
  <p>Seleccioná un CSV exportado desde Goodreads o Bookmory.</p>
  <label>Archivo CSV
   <input className="field" type="file" accept=".csv,text/csv" disabled={busy} onChange={load}/>
  </label>
  {error&&<p className="note" role="alert">{error}</p>}
  {notice&&<p className="note" role="status">{notice}</p>}
  {preview&&<>
   <h3>{preview.origin==="goodreads"?"Goodreads":"Bookmory"} · {preview.records.length} filas</h3>
   <ul>{preview.records.slice(0,5).map(({titulo,autor},index)=><li key={index}>{titulo||"Sin título"}{autor&&" · "+autor}</li>)}</ul>
   {saved?<p role="status">Archivo registrado.</p>
    :<button className="btn" disabled={busy} onClick={confirm}>{busy?"Guardando…":"Confirmar importación"}</button>}
  </>}
  <h3 className="section">Últimos archivos guardados</h3>
  {!imports&&<p className="note" role="status">Cargando importaciones…</p>}
  {imports?.error&&<p className="note" role="alert">No pudimos cargar tus importaciones.</p>}
  {imports?.lots?.length===0&&<p className="note">Todavía no guardaste ningún archivo.</p>}
  {imports?.lots?.map(lot=><article className="review" key={lot.id}>
   <b>{lot.origen==="goodreads"?"Goodreads":"Bookmory"} · {lot.registros_analizados} filas</b>
   {lot.por_procesar
    ? <div><button className="chip" disabled={busy} onClick={()=>process(lot.origen)}>Procesar</button></div>
    : <p className="note">
     Incorporados: {lot.libros_incorporados} · Duplicados: {lot.duplicados_detectados}
     {" · "}Para revisar: {lot.pendientes_revision} · Errores: {lot.errores}
    </p>}
   {!lot.por_procesar&&lot.pendientes_revision>0&&<>
    <button className="chip" aria-expanded={openReviewId===lot.id}
     onClick={()=>setOpenReviewId(openReviewId===lot.id?null:lot.id)}>
     {openReviewId===lot.id?"Ocultar filas para revisar":"Ver filas para revisar"}
    </button>
    {openReviewId===lot.id&&<ImportReviewRows key={lot.id} importId={lot.id} origin={lot.origen} busy={busy}
     onSaveAuthor={(rowNumber,credits)=>retryRow(completeLibraryImportAuthor,lot.id,rowNumber,credits)}
     onSaveDate={(rowNumber,date)=>retryRow(completeLibraryImportDate,lot.id,rowNumber,date)}/>}
   </>}
  </article>)}
 </>;
}
