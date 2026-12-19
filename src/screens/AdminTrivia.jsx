import {useEffect,useState} from "react";
import {supabase} from "../supabase.js";

const calendarDate=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"});
const labels=["Primera opción","Segunda opción","Tercera opción"];

export default function AdminTrivia(){
 const [scheduled,setScheduled]=useState(null);
 const [notice,setNotice]=useState(null);
 const [busy,setBusy]=useState(false);

 useEffect(()=>{
  let active=true;
  supabase.rpc("listar_trivias_programadas").then(({data,error})=>{
   if(!active)return;
   if(error)setNotice({error:"No pudimos consultar la agenda de trivia."});
   else setScheduled(data);
  });
  return()=>{active=false};
 },[]);

 async function schedule(event){
  event.preventDefault();
  if(busy)return;
  const form=event.currentTarget;
  const fields=new FormData(form);
  const date=fields.get("fecha");
  const question=fields.get("pregunta").trim();
  setBusy(true);
  setNotice(null);
  try{
   const {error}=await supabase.rpc("programar_trivia_diaria",{
    p_fecha:date,p_pregunta:question,
    p_opciones:labels.map((label,index)=>fields.get("opcion"+index)),
    p_correcta:Number(fields.get("correcta")),
   });
   if(error)throw error;

   setScheduled(current=>[...(current??[]),{fecha:date,pregunta:question}]
    .sort((a,b)=>a.fecha.localeCompare(b.fecha)));
   form.reset();
   setNotice({message:"Pregunta agendada."});
  }catch(error){
   setNotice({error:error.message||"No pudimos agendar la pregunta."});
  }finally{
   setBusy(false);
  }
 }

 return <details>
  <summary className="section">Programar trivia diaria</summary>
  <form onSubmit={schedule}>
   <fieldset disabled={busy}>
    <label>Fecha en Argentina
     <input className="field" name="fecha" type="date" min={calendarDate.format(new Date())} required/>
    </label>
    <label>Pregunta
     <input className="field" name="pregunta" maxLength={240} required/>
    </label>
    {labels.map((label,index)=><label key={label}>{label}
     <input className="field" name={"opcion"+index} maxLength={120} required/>
    </label>)}
    <label>Respuesta correcta
     <select className="field" name="correcta" defaultValue="" required>
      <option value="">Elegí una opción</option>
      {labels.map((label,index)=><option key={label} value={index+1}>{label}</option>)}
     </select>
    </label>
    <button className="btn" type="submit">{busy?"Guardando…":"Agendar pregunta"}</button>
   </fieldset>
  </form>
  {notice&&<p className="note" role={notice.error?"alert":"status"}>{notice.error||notice.message}</p>}
  {scheduled?.length===0&&<p className="note">No hay preguntas agendadas.</p>}
  {scheduled?.length>0&&<ul>
   {scheduled.map(item=><li key={item.fecha}>
    <time dateTime={item.fecha}>{item.fecha.split("-").reverse().join("/")}</time> · {item.pregunta}
   </li>)}
  </ul>}
 </details>;
}
