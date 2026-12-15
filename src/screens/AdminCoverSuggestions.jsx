import {useEffect,useRef,useState} from "react";
import {uploadEditionCover} from "../db.js";
import {supabase} from "../supabase.js";

function CoverSuggestionPreview({path}){
 const [preview,setPreview]=useState(null);
 const [loading,setLoading]=useState(false);

 async function show(){
  setLoading(true);
  setPreview(null);
  try{
   const {data,error}=await supabase.storage.from("portadas-sugeridas").createSignedUrl(path,300);
   setPreview(error?{error:true}:{url:data.signedUrl});
  }catch{
   setPreview({error:true});
  }finally{
   setLoading(false);
  }
 }

 return <>
  <button className="chip" disabled={loading} onClick={show}>
   {loading?"Cargando…":preview?.url?"Volver a cargar la imagen":"Ver imagen"}
  </button>
  {preview?.error&&<p className="note" role="alert">No pudimos abrir la portada.</p>}
  {preview?.url&&<img className="suggested-cover-preview" src={preview.url} alt="Portada sugerida"
   style={{display:"block",maxWidth:"100%",maxHeight:240,objectFit:"contain"}}
   onError={()=>setPreview({error:true})}/>}
 </>;
}

const extensions={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};

function CoverDecision({path,userId,onDecided}){
 const [approved,setApproved]=useState(null);
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const uploadedPath=useRef(null);

 async function submit(event){
  event.preventDefault();
  if(busy||!reason.trim())return;
  setBusy(true);
  setError("");
  try{
   if(approved&&!uploadedPath.current){
    const {data,error}=await supabase.storage.from("portadas-sugeridas").download(path);
    if(error)throw error;
    const extension=extensions[data.type];
    if(!extension)throw new Error("La imagen debe ser JPG, PNG o WebP.");
    const edition=path.split("/")[1];
    const name="administracion/"+userId+"/"+edition+"/"+crypto.randomUUID().replaceAll("-","")+"."+extension;
    await uploadEditionCover(name,data);
    uploadedPath.current=name;
   }
   const {error}=await supabase.rpc("decidir_portada_sugerida",{
    p_ruta:path,p_aprobada:approved,p_fundamento:reason.trim(),
    p_archivo_publico:approved?uploadedPath.current:null,
   });
   if(error)throw error;
   onDecided(approved);
  }catch(error){
   setError(error.message||"No pudimos guardar la decisión.");
  }finally{
   setBusy(false);
  }
 }

 if(approved===null)return <>
  <button className="chip" onClick={()=>setApproved(true)}>Aprobar</button>
  <button className="chip" onClick={()=>setApproved(false)}>Rechazar</button>
 </>;

 return <form onSubmit={submit}>
  <label>{approved?"Evidencia del permiso para publicar":"Motivo del rechazo"}
   <textarea className="field" value={reason} maxLength={500} required disabled={busy}
    onChange={event=>setReason(event.target.value)}/>
  </label>
  <button className="chip" type="submit" disabled={busy||!reason.trim()}>
   {busy?"Guardando…":approved?"Confirmar aprobación":"Confirmar rechazo"}
  </button>
  <button className="chip" type="button" disabled={busy}
   onClick={()=>{setApproved(null);setReason("");setError("")}}>Cancelar</button>
  {error&&<p className="note" role="alert">{error}</p>}
 </form>;
}

export default function AdminCoverSuggestions({userId}){
 const [result,setResult]=useState(null);
 const [message,setMessage]=useState("");
 useEffect(()=>{
  let active=true;
  async function load(){
   try{
    const {data,error}=await supabase.rpc("listar_portadas_pendientes");
    if(active)setResult(error?{error:true}:{items:data});
   }catch{
    if(active)setResult({error:true});
   }
  }
  load();
  return()=>{active=false};
 },[]);

 return <section>
  <h3 className="section">Portadas pendientes</h3>
  {!result&&<p className="note" role="status">Cargando portadas…</p>}
  {result?.error&&<p className="note" role="alert">No pudimos cargar las portadas pendientes.</p>}
  {message&&<p className="note" role="status">{message}</p>}
  {result?.items?.length===0&&<p className="note">No hay portadas pendientes.</p>}
  {result?.items?.map(item=><article className="listbook" key={item.ruta}>
   <div>
    <strong>{item.titulo}</strong>
    {item.autor&&<div>{item.autor}</div>}
    <div className="muted">{[item.editorial,item.formato,item.isbn&&"ISBN "+item.isbn].filter(Boolean).join(" · ")}</div>
    <p className="note" style={{overflowWrap:"anywhere"}}>Fuente declarada · {item.fuente||"Sin informar"}</p>
    <CoverSuggestionPreview path={item.ruta}/>
    <CoverDecision path={item.ruta} userId={userId} onDecided={approved=>{
     setResult(current=>({items:current.items.filter(cover=>cover.ruta!==item.ruta)}));
     setMessage(approved?"Portada aprobada.":"Sugerencia rechazada.");
    }}/>
   </div>
  </article>)}
 </section>;
}
