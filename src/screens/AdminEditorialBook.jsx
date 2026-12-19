import {useState} from "react";
import {assignEditionCover,uploadEditionCover} from "../db.js";
import {supabase} from "../supabase.js";

const fields=[
 {name:"titulo",label:"Título",maxLength:300},
 {name:"autor",label:"Autor o autora",maxLength:200},
 {name:"editorial",label:"Editorial",maxLength:200},
 {name:"isbn",label:"ISBN-13",inputMode:"numeric",maxLength:25},
 {name:"anio",label:"Año de publicación (opcional)",type:"number",min:1,max:9999},
 {name:"paginas",label:"Páginas (opcional)",type:"number",min:1,max:32767},
];

const coverTypes={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
const maxCoverBytes=5*1024*1024;

export default function AdminEditorialBook({userId}){
 const [busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState(null);
 const [pendingCover,setPendingCover]=useState(null);

 async function submit(event){
  event.preventDefault();
  if(busy)return;
  const form=event.currentTarget;
  const values=new FormData(form);
  const cover=values.get("cover");
  const hasCover=Boolean(cover?.name);
  if(hasCover&&(!cover.size||cover.size>maxCoverBytes||!coverTypes[cover.type])){
   setFeedback({error:"Elegí un archivo JPG, PNG o WebP de hasta 5 MB."});
   return;
  }

  setBusy(true);
  setFeedback(null);
  let saved=pendingCover;
  try{
   if(!saved){
    const {data,error}=await supabase.rpc("cargar_novedad_editorial",{
     p_titulo:values.get("titulo"),p_autor:values.get("autor"),p_editorial:values.get("editorial"),
     p_isbn:values.get("isbn"),p_anio:Number(values.get("anio"))||null,
     p_paginas:Number(values.get("paginas"))||null,
    });
    if(error)throw error;
    saved={editionId:data,path:null};
   }
   if(hasCover||saved.path){
    if(!saved.path){
     const suffix=crypto.randomUUID().replaceAll("-","");
     const path="administracion/"+userId+"/"+saved.editionId+"/"+suffix+"."+coverTypes[cover.type];
     await uploadEditionCover(path,cover);
     saved={...saved,path};
    }
    await assignEditionCover(saved.editionId,saved.path);
   }
   form.reset();
   setPendingCover(null);
   setFeedback({message:saved.path?"Edición incorporada con portada.":"Edición incorporada al catálogo."});
  }catch(error){
   setPendingCover(saved);
   setFeedback({error:(saved?"La edición ya quedó guardada. ":"")+(error.message||"No pudimos completar la carga.")});
  }finally{
   setBusy(false);
  }
 }

 return <details>
  <summary className="section">Cargar novedad editorial</summary>
  <form onSubmit={submit}>
   <fieldset disabled={busy}>
    {fields.map(({label,type,...input})=><label key={input.name}>{label}
     <input className="field" {...input} type={type||"text"} required={type!=="number"} disabled={Boolean(pendingCover)}/>
    </label>)}
    <label>Portada autorizada (opcional)
     <input className="field" name="cover" type="file" accept={Object.keys(coverTypes).join(",")}
      disabled={Boolean(pendingCover?.path)}/>
    </label>
    <p className="note">JPG, PNG o WebP, hasta 5 MB.</p>
    <button className="btn" type="submit">
     {busy?"Guardando…":pendingCover?"Reintentar portada":"Agregar al catálogo"}
    </button>
    {pendingCover&&<button className="chip" type="button" onClick={event=>{
     event.currentTarget.form.reset();
     setPendingCover(null);
     setFeedback({message:"La edición quedó incorporada al catálogo."});
    }}>Terminar por ahora</button>}
   </fieldset>
  </form>
  {feedback&&<p className="note" role={feedback.error?"alert":"status"}>{feedback.error||feedback.message}</p>}
 </details>;
}
