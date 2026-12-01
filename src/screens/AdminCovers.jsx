import {useEffect,useState} from "react";
import {findCoverEditions,uploadEditionCover,assignEditionCover} from "../db.js";

const formats={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};

export default function AdminCovers({userId}){
 const [isbn,setIsbn]=useState("");
 const [editions,setEditions]=useState(null);
 const [selectedId,setSelectedId]=useState("");
 const [file,setFile]=useState(null);
 const [preview,setPreview]=useState("");
 const [uploadedPath,setUploadedPath]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [saved,setSaved]=useState(false);
 const edition=editions?.find(item=>item.id===selectedId);

 useEffect(()=>{
  if(!file){setPreview("");return}
  const url=URL.createObjectURL(file);
  setPreview(url);
  return ()=>URL.revokeObjectURL(url);
 },[file]);

 const selectEdition=id=>{
  setSelectedId(id);
  setFile(null);
  setUploadedPath("");
  setSaved(false);
  setError("");
 };

 const search=async event=>{
  event.preventDefault();
  if(busy)return;
  selectEdition("");
  setEditions(null);
  setBusy(true);
  try{
   const results=await findCoverEditions(isbn);
   setEditions(results);
   if(results.length===1)setSelectedId(results[0].id);
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 };

 const save=async event=>{
  event.preventDefault();
  if(busy||!file||!edition||edition.tapa_ruta||saved)return;
  setBusy(true);
  setError("");
  try{
   let path=uploadedPath;
   if(!path){
    const suffix=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,"0")).join("");
    path="administracion/"+userId+"/"+edition.id+"/"+suffix+"."+formats[file.type];
    await uploadEditionCover(path,file);
    setUploadedPath(path);
   }
   await assignEditionCover(edition.id,path);
   setSaved(true);
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 };

 return <section>
  <h3>Portadas</h3>
  <form onSubmit={search}>
   <label>ISBN de la edición
    <input className="field" value={isbn} required disabled={busy} onChange={e=>setIsbn(e.target.value)}/>
   </label>
   <button className="chip" disabled={busy}>Buscar edición</button>
  </form>
  {editions?.length===0&&<p role="status">No encontramos una edición con ese ISBN.</p>}
  {editions?.length>1&&<label>Elegí la edición
   <select className="field" value={selectedId} disabled={busy} onChange={e=>selectEdition(e.target.value)}>
    <option value="">Seleccioná una edición</option>
    {editions.map(item=><option key={item.id} value={item.id}>
     {[item.obra.t,item.editorial,item.formato,item.isbn_13||item.isbn_10].filter(Boolean).join(" · ")}
    </option>)}
   </select>
  </label>}
  {edition&&<div>
   <h4>{edition.obra.t}</h4>
   <p>{[edition.obra.a,edition.editorial,edition.isbn_13||edition.isbn_10].filter(Boolean).join(" · ")}</p>
   {(edition.coverUrl||preview)&&<img src={preview||edition.coverUrl} alt="Portada de la edición" width="120"/>}
   {saved?<p role="status">Portada guardada.</p>
    :edition.tapa_ruta?<p role="status">Esta edición ya tiene portada.</p>
    :<form onSubmit={save}>
     <label>Archivo de portada (JPG, PNG o WebP, hasta 5 MB)
      <input key={edition.id} className="field" type="file" accept="image/jpeg,image/png,image/webp"
       disabled={busy||Boolean(uploadedPath)} onChange={event=>{
        const next=event.target.files?.[0];
        const valid=next&&formats[next.type]&&next.size>0&&next.size<=5*1024*1024;
        setFile(valid?next:null);
        setError(next&&!valid?"Elegí una imagen JPG, PNG o WebP de hasta 5 MB.":"");
       }}/>
     </label>
     <button className="chip" disabled={busy||!file}>Guardar portada</button>
    </form>}
  </div>}
  {error&&<p className="note" role="alert">{error}</p>}
 </section>;
}
