import {useEffect,useState} from "react";
import {supabase} from "../supabase.js";

export default function DailyTrivia({onAnswered}){
 const [trivia,setTrivia]=useState(null);
 const [choice,setChoice]=useState(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");

 useEffect(()=>{
  let active=true;
  supabase.rpc("obtener_trivia_diaria").maybeSingle().then(({data,error})=>{
   if(!active)return;
   if(error)setError("No pudimos cargar la trivia.");
   else setTrivia(data);
  });
  return()=>{active=false};
 },[]);

 async function submit(event){
  event.preventDefault();
  if(busy||choice===null)return;
  setBusy(true);
  setError("");
  try{
   const {data,error}=await supabase.rpc("responder_trivia_diaria",{
    p_trivia_id:trivia.id,p_opcion:choice,
   }).single();
   if(error)throw error;
   setTrivia(current=>({...current,...data}));
   onAnswered();
  }catch(error){
   setError(error.message||"No pudimos guardar tu respuesta.");
  }finally{
   setBusy(false);
  }
 }

 if(!trivia)return error?<p className="note" role="alert">{error}</p>:null;
 const answered=trivia.opcion_elegida!==null;
 return <section>
  <h3 className="section">Trivia diaria</h3>
  <form onSubmit={submit}>
   <fieldset disabled={busy||answered}>
    <legend>{trivia.pregunta}</legend>
    {trivia.opciones.map((option,index)=><label key={index} style={{display:"block"}}>
     <input type="radio" name="trivia-option" checked={(answered?trivia.opcion_elegida:choice)===index+1}
      onChange={()=>setChoice(index+1)}/> {option}
    </label>)}
    {!answered&&<button className="chip" disabled={choice===null} type="submit">{busy?"Enviando…":"Responder"}</button>}
   </fieldset>
  </form>
  {answered&&<p className="note" role="status">
   {trivia.correcta?"¡Respuesta correcta! Sumaste 1 punto.":"Respuesta incorrecta. Podés volver a jugar mañana."}
  </p>}
  {error&&<p className="note" role="alert">{error}</p>}
 </section>;
}
