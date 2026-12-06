import {useState} from "react";
import {suggestEditionCover} from "../db.js";

const coverFormats = ["image/jpeg", "image/png", "image/webp"];
const sourceOptions = [
 ["photo", "Foto de mi ejemplar"],
 ["web", "Imagen descargada de internet"],
 ["screenshot", "Captura de pantalla"],
 ["other", "Otra fuente"],
];
const maxCoverSize = 5 * 1024 * 1024;

export function readCoverSuggestion(data, required=false) {
  const file=data.get("cover");
  if(!file?.size&&!required&&file?.name==="")return null;
  const origin=data.get("coverOrigin");
  const originLabel=sourceOptions.find(([value])=>value===origin)?.[1];
  const detail=data.get("sourceDetail")?.trim();
  const source=[originLabel,detail].filter(Boolean).join(" · ");
  if(!file.size||file.size>maxCoverSize||!coverFormats.includes(file.type)){
   throw new Error("Elegí un archivo JPG, PNG o WebP de hasta 5 MB.");
  }
  if(!originLabel||(origin==="other"&&!detail)){
   throw new Error("Indicá de dónde viene la imagen.");
  }
  return {file,source};
}

export function CoverSuggestionFields({disabled,required=false}) {
 const [origin,setOrigin]=useState("");
 const [hasFile,setHasFile]=useState(false);
 return <>
  <label>Archivo de portada (JPG, PNG o WebP, hasta 5 MB)
   <input className="search" type="file" name="cover" onChange={event=>setHasFile(Boolean(event.target.files.length))} accept={coverFormats.join(",")}
    required={required} disabled={disabled}/>
  </label>
  {(required||hasFile)&&<><label>¿De dónde salió la imagen?
   <select className="search" value={origin} required disabled={disabled}
    name="coverOrigin" onChange={event=>setOrigin(event.target.value)}>
    <option value="">Elegí una opción</option>
    {sourceOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}
   </select>
  </label>
  {(origin==="web"||origin==="screenshot")&&<label key={origin}>
   Enlace de la página donde la encontraste (opcional)
   <input className="search" type="url" name="sourceDetail" maxLength={500} disabled={disabled}/>
  </label>}
  {origin==="other"&&<label key="other">
   Contanos de dónde salió
   <input className="search" name="sourceDetail" required maxLength={500} disabled={disabled}/>
  </label>}
  </>}
 </>;
}

export default function CoverSuggestion({editionId}) {
 const [open,setOpen]=useState(false);
 const [sending,setSending]=useState(false);
 const [sent,setSent]=useState(false);
 const [error,setError]=useState("");

 const submit=async event=>{
  event.preventDefault();
  if(sending||sent)return;
  const data=new FormData(event.currentTarget);
  setSending(true);
  setError("");
  try{
   const {file,source}=readCoverSuggestion(data,true);
   await suggestEditionCover(editionId,file,source);
   setSent(true);
  }catch(error){
   setError(error.message);
  }finally{
   setSending(false);
  }
 };

 if(sent)return <p className="note" role="status">Portada enviada para revisión.</p>;
 if(!open)return <button className="chip" onClick={()=>setOpen(true)}>Sugerir portada</button>;

 return <form onSubmit={submit}>
  <CoverSuggestionFields required disabled={sending}/>
  <button className="chip" type="submit" disabled={sending}>{sending?"Enviando…":"Enviar a revisión"}</button>
  <button className="chip" type="button" disabled={sending} onClick={()=>{setOpen(false);setError("")}}>
   Cancelar
  </button>
  {error&&<p className="note" role="alert">{error}</p>}
 </form>;
}
