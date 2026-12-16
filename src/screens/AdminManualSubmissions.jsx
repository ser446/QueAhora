import {useEffect,useState} from "react";
import {supabase} from "../supabase.js";

export default function AdminManualSubmissions(){
 const [items,setItems]=useState(null);
 const [notice,setNotice]=useState(null);
 const [selected,setSelected]=useState(null);
 const [saving,setSaving]=useState(false);

 useEffect(()=>{
  let active=true;
  supabase.rpc("listar_altas_manuales_pendientes").then(({data,error})=>{
   if(!active)return;
   if(error)setNotice({error:"No pudimos cargar las altas pendientes."});
   else setItems(data);
  });
  return()=>{active=false};
 },[]);

 async function approve(item){
  if(saving)return;
  setSaving(true);
  setNotice(null);
  try{
   const {error}=await supabase.rpc("aprobar_alta_manual",{p_edicion_id:item.edicion_id});
   if(error)throw error;
   setItems(current=>current.filter(entry=>entry.edicion_id!==item.edicion_id));
   setSelected(null);
   setNotice({message:"El libro se publicó en el catálogo."});
  }catch(error){
   setNotice({error:error.message||"No pudimos aprobar el alta."});
  }finally{
   setSaving(false);
  }
 }

 return <details>
  <summary className="section">Altas manuales pendientes</summary>
  {!items&&!notice&&<p className="note" role="status">Cargando altas…</p>}
  {notice&&<p className="note" role={notice.error?"alert":"status"}>{notice.error||notice.message}</p>}
  {items?.length===0&&<p className="note">No hay altas manuales pendientes.</p>}
  {items?.map(item=><article className="listbook" key={item.edicion_id}>
   <div>
    <strong>{item.titulo}</strong>
    {item.autoria&&<div>{item.autoria}</div>}
    <div className="muted">{[item.formato,item.isbn?"ISBN "+item.isbn:"Sin ISBN"].filter(Boolean).join(" · ")}</div>
    {selected===item.edicion_id?<>
     <p className="note">El libro quedará disponible en Buscar.</p>
     <button className="chip" type="button" disabled={saving} onClick={()=>approve(item)}>
      {saving?"Publicando…":"Confirmar publicación"}
     </button>
     <button className="chip" type="button" disabled={saving} onClick={()=>setSelected(null)}>Cancelar</button>
    </>:<button className="chip" type="button" disabled={saving} onClick={()=>setSelected(item.edicion_id)}>
     Aprobar alta
    </button>}
   </div>
  </article>)}
 </details>;
}
