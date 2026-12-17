import {readerAvatar} from "../readerAvatars.js";
import PointsHistory from "./PointsHistory.jsx";
import ReferralLink from "./ReferralLink.jsx";
import {isConfigured} from "../supabase.js";
import PointsBalance from "./PointsBalance.jsx";
export default function Profile({isAdmin,showAdministration,user,profile,nRead,nRev,pend,go,points,onLogout}){
 const p=profile||{};
 const lugar=[p.localidad,p.provincia,p.pais].filter(Boolean).join(", ");
 return <>
  <div className="row" style={{alignItems:"center"}}><button type="button" style={{width:62,height:62,borderRadius:"50%",background:"var(--chip)",display:"grid",placeItems:"center",fontSize:30}} onClick={()=>go("edit")} aria-label="Cambiar avatar" title="Cambiar avatar">{readerAvatar(profile?.avatar_id).symbol}</button>
   <div><b>{[p.nombre,p.apellido].filter(Boolean).join(" ")||user.email}</b>
    {p.alias&&<div className="muted">@{p.alias}</div>}
    {lugar&&<div className="muted">{lugar}</div>}
    {isAdmin&&<span className="chip" style={{cursor:"default"}}>Administrador</span>}</div></div>
  <div className="section">Mi actividad</div>
  <div className="row"><div className="stat"><strong>{nRead}</strong><span className="muted">Libros leídos</span></div><div className="stat"><strong>{nRev}</strong><span className="muted">Reseñas</span></div></div>
  <div className="section">Mis puntos</div>
  <div className="stat" style={{textAlign:"left"}}><PointsBalance key={user.id} userId={user.id} demoPoints={points} suffix=" ✦"/><div className="muted">Puntos acumulados</div><p className="note">Podés ganar 2 puntos por lectura terminada y 5 por reseña. Los canjes se habilitarán con comercios participantes.</p></div>
  <PointsHistory key={user.id} userId={user.id}/>
  {pend>0&&<p className="note" style={{marginTop:12}}>Tenés {pend} {pend===1?"reseña":"reseñas"} en revisión. Suman puntos cuando se aprueban.</p>}
  <div className="section">Mi cuenta</div>
  <ReferralLink key={user.id}/>
  <button className="item" onClick={()=>go("edit")}>Editar perfil y ubicación <span>›</span></button>
  {isConfigured&&<button className="item" onClick={()=>go("importLibrary")}>Importar biblioteca <span>›</span></button>}
  {showAdministration&&<button className="item" onClick={()=>go("admin")}>Administración <span>›</span></button>}
  <button className="item" onClick={onLogout}>Cerrar sesión <span>›</span></button>
 </>;
}
