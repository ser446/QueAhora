import {useEffect,useState} from "react";
import {isConfigured,supabase} from "../supabase.js";

export default function PointsBalance({userId,demoPoints,suffix=""}){
 const [result,setResult]=useState(null);
 useEffect(()=>{
  if(!isConfigured||!userId)return;
  let active=true;
  async function load(){
   try{
    const {data,error}=await supabase.rpc("obtener_mi_saldo_puntos");
    if(error)throw error;
    if(active)setResult({userId,points:data});
   }catch{
    if(active)setResult({userId,error:true});
   }
  }
  load();
  return()=>{active=false};
 },[userId]);

 if(!isConfigured)return <strong>{demoPoints}{suffix}</strong>;
 if(result?.userId!==userId)return <span className="muted" role="status">Consultando saldo…</span>;
 if(result?.error)return <span className="muted" role="alert">Saldo no disponible</span>;
 return <strong>{result.points}{suffix}</strong>;
}
