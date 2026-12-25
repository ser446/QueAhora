import {useEffect,useRef,useState} from "react";
import {changeCatalogReadingStatus,listCatalogLibrary} from "../db.js";
import {loadOwnCovers,saveOwnCover} from "../personalCovers.js";
import {useCoverFallback} from "../useCoverFallback.js";
import {Cover,GoogleBooksCredit} from "../ui.jsx";

const labels={pendiente:"Quiero leer",leyendo:"Leyendo",terminado:"Leído",abandonado:"Abandonado"};

const transitions={
 pendiente:["leyendo","terminado","abandonado"],
 leyendo:["pendiente","terminado","abandonado"],
 abandonado:["pendiente","leyendo"],
 terminado:[],
};
const argentinaDate=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"});

const searchText=value=>value.normalize("NFD").replace(/\p{M}/gu,"")
 .toLocaleLowerCase("es").trim().replace(/\s+/g," ");

export default function CatalogLibrary({userId,go,filter,initialReadQuery="",carriedCover}){
 const covers=useCoverFallback(userId,carriedCover);
 const [readQuery,setReadQuery]=useState(initialReadQuery);
 const [result,setResult]=useState(null);
 const [saving,setSaving]=useState(false);
 const mounted=useRef(false);
 const [feedback,setFeedback]=useState(null);

 const [finishingId,setFinishingId]=useState(null);
 const [finishedOn,setFinishedOn]=useState("");
 const today=argentinaDate.format(new Date());

 const changeStatus=async (entry,status,date=null)=>{
  if(saving)return;
  setSaving(true);
  setFeedback(null);
  try {
   const readingId=await changeCatalogReadingStatus(entry.id,entry.readingId,entry.status,status,date);
   if(!mounted.current)return;
   if(!readingId){
    setFinishingId(null);
    const entries=await listCatalogLibrary(userId);
    if(!mounted.current)return;
    setResult({entries});
    setFeedback({error:true,message:"El estado cambió. Revisá tu biblioteca e intentá de nuevo."});
    return;
   }
   setResult(current=>({entries:current.entries.map(item=>item.id===entry.id
    ? {...item,readingId,status,finishedOn:date}
    : item)}));
   setFinishingId(null);
   setFeedback({
    message:"«"+entry.book.t+"» pasó a "+labels[status]+".",
    review:status==="terminado"?{id:entry.book.id,entryId:entry.id,date}:null,
   });
   go("library",{f:status});
  } catch(error) {
   setFeedback({error:true,message:error.message});
  } finally {
   setSaving(false);
  }
 };

 const selectStatus=(entry,status)=>{
  setFeedback(null);
  if(status==="terminado"){
   setFinishingId(entry.id);
   setFinishedOn(today);
   return;
  }
  setFinishingId(null);
  changeStatus(entry,status);
 };

 const [ownCovers,setOwnCovers]=useState({});
 const [editingCover,setEditingCover]=useState(null);
 const [coversReady,setCoversReady]=useState(false);
 async function changeCover(entryId,file){
  if(saving)return;
  setSaving(true);
  setFeedback(null);
  try{
   const next=await saveOwnCover(userId,entryId,file);
   if(!mounted.current)return;
   setOwnCovers(current=>({...current,[entryId]:next}));
   setEditingCover(null);
   setFeedback({message:next?"Portada personal guardada.":"Ahora se muestra la portada del catálogo."});
  }catch(error){
   if(mounted.current)setFeedback({error:true,message:error.message});
  }finally{
   if(mounted.current)setSaving(false);
  }
 }

 useEffect(()=>{
  let active=true;
  loadOwnCovers().then(covers=>{
   if(active){setOwnCovers(covers);setCoversReady(true)}
  }).catch(()=>{
   if(active)setFeedback({error:true,message:"No pudimos cargar tus portadas personales."});
  });
  return()=>{active=false};
 },[userId]);

 useEffect(()=>{
  let active=true;
  mounted.current=true;
  listCatalogLibrary(userId).then(
   entries=>{if(active)setResult({entries})},
   ()=>{if(active)setResult({error:true})},
  );
  return()=>{active=false;mounted.current=false};
 },[userId]);

 const inStatus=result?.entries?.filter(entry=>entry.status===filter)??[];
 const term=searchText(readQuery);
 const visible=filter==="terminado"
  ? inStatus
   .filter(({book})=>!term||[book.t,book.a].some(value=>searchText(value||"").includes(term)))
   .sort((a,b)=>(b.finishedOn||"").localeCompare(a.finishedOn||""))
  : inStatus;
 return <>
  <div>{Object.entries(labels).map(([status,label])=>
   <button key={status} className={"chip"+(status===filter?" active":"")}
    aria-pressed={status===filter} disabled={saving} onClick={()=>{setFinishingId(null);setFeedback(null);go("library",{f:status})}}>{label}</button>
  )}</div>
  <div className="section">{labels[filter]}</div>
  {filter==="terminado"&&<label>Buscar en Leídos
   <input className="search" type="search" placeholder="Título o autor"
    value={readQuery} onChange={event=>setReadQuery(event.target.value)}/>
  </label>}
  {!result&&<p className="note" role="status">Cargando tu biblioteca…</p>}
  {result?.error&&<p className="note" role="alert">No pudimos cargar tu biblioteca.</p>}
  {result?.entries&&visible.length===0&&<p className="note" role="status">
   {inStatus.length?"No encontramos libros con ese título o autor.":"No hay libros en «"+labels[filter]+"»."}
  </p>}
  {feedback&&<p className="note" role={feedback.error?"alert":"status"}>{feedback.message}</p>}
  {feedback?.review&&<div>
   <button className="chip" onClick={()=>go("catalogBook",{
    id:feedback.review.id,from:"library",libraryFilter:"terminado",
    finishedOn:feedback.review.date,reviewEntryId:feedback.review.entryId,openReview:true,
   })}>Escribir reseña</button>
   <button className="chip" onClick={()=>setFeedback(null)}>Ahora no</button>
  </div>}
  {visible.map(entry=>{
   const privateCover=ownCovers[entry.id]?.url;
   const cover=covers.cover(entry.book.coverUrl);
   return <article className="catalog-library-card" key={entry.id}>
   <div className="catalog-library-row">
    <button className="catalog-library-book"
    disabled={saving} onClick={()=>go("catalogBook",{id:entry.book.id,from:"library",libraryFilter:filter,readQuery,carriedCover:covers.handoff(entry.book.coverUrl),finishedOn:entry.finishedOn,reviewEntryId:entry.status==="terminado"?entry.id:null})}>
    <Cover b={entry.book} cls="mini" url={privateCover||cover.url} onUnavailable={privateCover?()=>setOwnCovers(current=>({...current,[entry.id]:{url:null}})):cover.onUnavailable}/>
    <div><b>{entry.book.t}</b>{entry.book.a&&<div className="muted">{entry.book.a}</div>}
    {entry.format&&<div className="muted">Formato · {entry.format}</div>}</div>
    </button>
    {transitions[entry.status]?.length>0
     ? <select className="chip" value={finishingId===entry.id?"terminado":entry.status}
       aria-label={"Estado de "+entry.book.t} disabled={saving}
       onChange={event=>{
        const status=event.target.value;
        if(status===entry.status){setFinishingId(null);setFeedback(null)}
        else selectStatus(entry,status);
       }}>
       <option value={entry.status}>{labels[entry.status]}</option>
       {transitions[entry.status].map(status=><option key={status} value={status}>{labels[status]}</option>)}
      </select>
     : <span className="muted">{labels[entry.status]}</span>}
   </div>
   {!privateCover&&cover.sourceUrl&&<GoogleBooksCredit url={cover.sourceUrl}/>}
   {coversReady&&<button className="chip" type="button" disabled={saving}
    onClick={()=>setEditingCover(editingCover===entry.id?null:entry.id)}>
    {ownCovers[entry.id]?"Cambiar portada personal":"Agregar portada personal"}
   </button>}
   {editingCover===entry.id&&<form onSubmit={event=>{
    event.preventDefault();
    const file=new FormData(event.currentTarget).get("portada");
    changeCover(entry.id,file);
   }}>
    <label>Imagen para tu biblioteca
     <input className="field" name="portada" type="file" required disabled={saving}
      accept="image/jpeg,image/png,image/webp"/>
    </label>
    <button className="chip" type="submit" disabled={saving}>Guardar portada</button>
    {ownCovers[entry.id]&&<button className="chip" type="button" disabled={saving}
     onClick={()=>changeCover(entry.id,null)}>Usar portada del catálogo</button>}
   </form>}
   {finishingId===entry.id&&<form onSubmit={event=>{
    event.preventDefault();
    changeStatus(entry,"terminado",finishedOn);
   }}>
    <label>Fecha de finalización
     <input className="search" type="date" required max={today} value={finishedOn}
      disabled={saving} onChange={event=>setFinishedOn(event.target.value)}/>
    </label>
    <button className="chip" type="submit" disabled={saving}>{saving?"Guardando…":"Confirmar"}</button>
    <button className="chip" type="button" disabled={saving}
     onClick={()=>{setFinishingId(null);setFeedback(null)}}>Cancelar</button>
   </form>}
  </article>})}
  <button className="btn" disabled={saving} onClick={()=>go("search")}>Buscar libros</button>
  <button className="chip" disabled={saving} onClick={()=>go("importLibrary")}>Importar biblioteca</button>
 </>;
}
