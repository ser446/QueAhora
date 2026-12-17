import {useEffect,useState} from "react";
import * as auth from "../auth.js";
import * as db from "../db.js";
import {isConfigured} from "../supabase.js";
import AvatarPicker from "./AvatarPicker.jsx";

const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const DIAS_POR_MES = [31,29,31,30,31,30,31,31,30,31,30,31];
const PAISES = ["Argentina","Bolivia","Brasil","Chile","Colombia","Ecuador","España","México","Paraguay","Perú","Uruguay","Venezuela"];
const ALIAS = /^[A-Za-z0-9._-]{3,20}$/;
const okEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
const CAMPOS = [["nombre","Nombre"],["apellido","Apellido"],["alias","Alias"],["pais","País"],["provincia","Provincia"],["localidad","Localidad"]];

function LocationSelect({label,value,country="",province="",enabled=true,onChange,onError}){
 const [result,setResult]=useState(null);
 const scope=country+":"+province;
 useEffect(()=>{
  if(!enabled)return;
  let active=true;
  db.listProfileLocations(country,province).then(options=>{
   if(active)setResult({scope,options});
  }).catch(error=>{
   if(active){setResult({scope,options:[]});onError(error.message)}
  });
  return()=>{active=false};
 },[country,province,enabled,scope,onError]);
 const options=result?.scope===scope?result.options:null;
 return <label>{label}
  <select className="field" value={value||""} disabled={!enabled||!options} onChange={onChange}>
   <option value="">{enabled&&!options?"Cargando…":"Elegí una opción"}</option>
   {options?.map(option=><option key={option.id} value={option.id}>{option.nombre}</option>)}
  </select>
 </label>;
}

// Pantalla de datos del usuario. La misma sirve para crear la cuenta (mode="register")
// y para editar el perfil (mode="edit", con los datos del usuario ya cargados).
export default function ProfileForm({mode,user,profile,notice="",onRegistered,onSaved,goLogin}){
 const edit=mode==="edit";
 const [f,setF]=useState({nombre:"",apellido:"",alias:"",pais:"",provincia:"",localidad:"",...(profile||{})});
 const [acc,setAcc]=useState({email:"",pw:"",pw2:""});
 const [show,setShow]=useState(false);
 const [err,setErr]=useState("");
 const [busy,setBusy]=useState(false);
 const set=k=>e=>{setF({...f,[k]:e.target.value});setErr("")};
 const setA=k=>e=>{setAcc({...acc,[k]:e.target.value});setErr("")};

 const submit=async ev=>{
  ev.preventDefault();
  if(busy)return;
  const fields=isConfigured
   ? [...CAMPOS.slice(0,3),["pais_id","País"],["provincia_id","Provincia"],["localidad_id","Localidad"]]
   : CAMPOS;
  const v={};
  for(const [k,l] of fields){
   v[k]=String(f[k]??"").trim();
   if(!v[k])return setErr("Completá el campo "+l+".");
  }
  if(isConfigured){
   v.pais_id=Number(v.pais_id);
   v.provincia_id=Number(v.provincia_id);
   v.localidad_id=Number(v.localidad_id);
  }
  const dia=Number(f.cumple_dia)||null;
  const mes=Number(f.cumple_mes)||null;
  if((dia||mes)&&(!dia||!mes||dia<1||!(dia<=DIAS_POR_MES[mes-1]))){
   return setErr("Elegí un día y mes de cumpleaños válidos, o dejá ambos vacíos.");
  }
  v.cumple_dia=dia;
  v.cumple_mes=mes;
  if(!ALIAS.test(v.alias))return setErr("El alias debe tener entre 3 y 20 caracteres: letras, números, punto, guion o guion bajo.");
  if(!edit){
   if(!okEmail(acc.email))return setErr("Ingresá un correo válido.");
   if(acc.pw.length<8)return setErr("La contraseña debe tener al menos 8 caracteres.");
   if(acc.pw!==acc.pw2)return setErr("Las contraseñas no coinciden.");
  }
  setBusy(true);setErr("");
  try{
   const changed=!edit||v.alias.toLowerCase()!==(profile?.alias||"").toLowerCase();
   if(changed&&!(await db.aliasAvailable(v.alias)))throw new Error("Ese alias ya está en uso. Elegí otro.");
   if(edit)onSaved(await db.saveProfile(user.id,{...v,avatar_id:f.avatar_id}));
   else onRegistered(await auth.register({email:acc.email,password:acc.pw,profile:v}));
  }catch(e){setErr(e.message||"Ocurrió un error. Probá de nuevo.");setBusy(false)}
 };

 return <form onSubmit={submit} noValidate>
  {notice&&<p className="note" style={{color:"var(--teal)",fontWeight:600}} role="status">{notice}</p>}
  {edit&&<p className="note">Cuenta: <b>{user.email}</b></p>}
  {edit&&<AvatarPicker value={f.avatar_id} disabled={busy}
   onChange={avatar_id=>setF(current=>({...current,avatar_id}))}/>}
  {!edit&&<p className="note">Completá tus datos para crear tu usuario. El alias es el nombre que verán otros lectores en tus reseñas.</p>}
  {(isConfigured?CAMPOS.slice(0,3):CAMPOS).map(([k,l])=><div key={k}>
   <div className="label">{l}</div>
   <input className="field" value={f[k]} maxLength={k==="nombre"||k==="apellido"?100:undefined} onChange={set(k)} aria-label={l} list={k==="pais"?"paises":undefined}
    autoComplete={{nombre:"given-name",apellido:"family-name",pais:"country-name",provincia:"address-level1",localidad:"address-level2"}[k]||"nickname"}/>
  </div>)}
  {isConfigured?<fieldset disabled={busy}>
   <legend>Ubicación</legend>
   <LocationSelect label="País" value={f.pais_id} onError={setErr}
    onChange={e=>{setF({...f,pais_id:e.target.value,provincia_id:"",localidad_id:""});setErr("")}}/>
   <LocationSelect label="Provincia" value={f.provincia_id} country={f.pais_id||""}
    enabled={Boolean(f.pais_id)} onError={setErr}
    onChange={e=>{setF({...f,provincia_id:e.target.value,localidad_id:""});setErr("")}}/>
   <LocationSelect label="Localidad" value={f.localidad_id} country={f.pais_id||""}
    province={f.provincia_id||""} enabled={Boolean(f.provincia_id)} onError={setErr} onChange={set("localidad_id")}/>
  </fieldset>:<datalist id="paises">{PAISES.map(p=><option key={p} value={p}/>)}</datalist>}
  <fieldset disabled={busy}>
   <legend>Cumpleaños (opcional)</legend>
   <label>Día
    <select className="field" value={f.cumple_dia??""} onChange={set("cumple_dia")}>
     <option value="">Sin indicar</option>
     {Array.from({length:31},(_,index)=>index+1).map(dia=><option key={dia} value={dia}>{dia}</option>)}
    </select>
   </label>
   <label>Mes
    <select className="field" value={f.cumple_mes??""} onChange={set("cumple_mes")}>
     <option value="">Sin indicar</option>
     {MESES.map((mes,index)=><option key={mes} value={index+1}>{mes}</option>)}
    </select>
   </label>
   <p className="note">Solo vos podés ver este dato en tu perfil.</p>
  </fieldset>
  {isConfigured&&<p className="note">Tu nombre y apellido quedan en tu perfil privado. Otros lectores ven tu alias.</p>}
  {!edit&&<>
   <div className="label">Correo electrónico (tu usuario para ingresar)</div>
   <input className="field" type="email" inputMode="email" autoComplete="email" value={acc.email} onChange={setA("email")} aria-label="Correo electrónico"/>
   <div className="label">Contraseña (mínimo 8 caracteres)</div>
   <div className="pw"><input className="field" type={show?"text":"password"} autoComplete="new-password" value={acc.pw} onChange={setA("pw")} aria-label="Contraseña"/>
    <button type="button" className="link" onClick={()=>setShow(!show)}>{show?"Ocultar":"Mostrar"}</button></div>
   <div className="label">Repetí la contraseña</div>
   <input className="field" type={show?"text":"password"} autoComplete="new-password" value={acc.pw2} onChange={setA("pw2")} aria-label="Repetí la contraseña"/>
  </>}
  {err&&<p className="err" role="alert">{err}</p>}
  <button className="btn" type="submit" disabled={busy}>{busy?"Un momento…":edit?"Guardar cambios":"Crear usuario"}</button>
  {!edit&&<div style={{textAlign:"center",marginTop:14}}><div className="note">¿Ya tenés usuario?</div><button type="button" className="link" onClick={goLogin}>Volver a Login</button></div>}
 </form>;
}
