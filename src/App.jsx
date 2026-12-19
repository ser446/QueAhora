import AdminOverview from "./screens/AdminOverview.jsx";
import {useState,useEffect} from "react";
import {setCatalog,ST,PTS_LIBRO,PTS_RESENA} from "./data.js";
import * as auth from "./auth.js";
import * as db from "./db.js";
import Auth from "./screens/Auth.jsx";
import ProfileForm from "./screens/ProfileForm.jsx";
import Home from "./screens/Home.jsx";
import Welcome from "./screens/Welcome.jsx";
import Library from "./screens/Library.jsx";
import ImportLibrary from "./screens/ImportLibrary.jsx";
import CatalogLibrary from "./screens/CatalogLibrary.jsx";
import {isConfigured} from "./supabase.js";
import ManualCatalogBook from "./screens/ManualCatalogBook.jsx";
import Search from "./screens/Search.jsx";
import Book from "./screens/Book.jsx";
import CatalogBook from "./screens/CatalogBook.jsx";
import Log from "./screens/Log.jsx";
import Profile from "./screens/Profile.jsx";
import AddBook from "./screens/AddBook.jsx";
import AdminEditEdition from "./screens/AdminEditEdition.jsx";
import AdminTrivia from "./screens/AdminTrivia.jsx";
import AdminManualSubmissions from "./screens/AdminManualSubmissions.jsx";
import AdminWelcome from "./screens/AdminWelcome.jsx";
import AdminEditorialBook from "./screens/AdminEditorialBook.jsx";
import AdminCovers from "./screens/AdminCovers.jsx";
import AdminCoverSuggestions from "./screens/AdminCoverSuggestions.jsx";
import Moderation from "./screens/Moderation.jsx";

// Pantallas que requieren haber ingresado (si no, se muestra Login)
const PRIVATE=["library","importLibrary","log","add","edit","admin"];

export default function App(){
 const [user,setUser]=useState(null);       // {id,email,provider} o null (invitado)
 const [profile,setProfile]=useState(null); // datos del perfil; null = cargando
 const [adminUserId,setAdminUserId]=useState(null);
 const [ready,setReady]=useState(false);
 const [recovery,setRecovery]=useState(false);
 const [scr,setScr]=useState({n:"home"});
 const [books,setBooks]=useState([]);
 const [entries,setEntries]=useState([]);
 const [activity,setActivity]=useState(null);
 const [toast,setToast]=useState("");
 const [q,setQ]=useState("");
 setCatalog(books);
 const say=m=>setToast(m);
 const fail=e=>say((e&&e.message)||"Ocurrió un error. Probá de nuevo.");
 const isAdmin=isConfigured&&Boolean(user)&&adminUserId===user.id;
 const canModerateDemo=!isConfigured&&profile?.role==="admin";

 // Sesión
 useEffect(()=>{
  let on=true;
  auth.getUser().then(u=>{if(on){setUser(u);setReady(true)}}).catch(()=>{if(on)setReady(true)});
  const off=auth.onAuthChange((ev,u)=>{if(!on)return;if(ev==="PASSWORD_RECOVERY"){setRecovery(true);setScr({n:"login"})}setUser(u)});
  return()=>{on=false;off()};
 },[]);
 // La bienvenida pública usa recomendaciones editoriales.
 useEffect(()=>{
  if(isConfigured&&!user?.id)return;
  let active=true;
  db.listBooks().then(books=>{if(active)setBooks(books)}).catch(error=>{if(active)fail(error)});
  return()=>{active=false};
 },[user?.id]);
 // Supabase aplica RLS a la consulta del permiso de la cuenta actual.
 useEffect(()=>{
  setAdminUserId(null);
  const userId=user?.id;
  if(!isConfigured||!userId)return;
  let active=true;
  db.hasAdminAccess(userId).then(allowed=>{
   if(active&&allowed)setAdminUserId(userId);
  }).catch(error=>{if(active)fail(error)});
  return()=>{active=false};
 },[user?.id]);
 // Perfil y lecturas de la persona que ingresó
 useEffect(()=>{
  if(!user){setProfile(null);setEntries([]);return}
  let on=true;
  setProfile(null);
  db.getProfile(user.id).then(p=>{
   if(!on)return;
   setProfile(p||{});
   if(!p?.alias||(isConfigured&&(!p.nombre||!p.apellido||!p.localidad_id))){
    setScr(current=>current.n==="login"?current:{n:"edit",notice:"Completá tu perfil para seguir."});
   }
  }).catch(e=>{if(on)fail(e)});
  if(!isConfigured)db.listEntries(user.id).then(es=>{if(on)setEntries(es)}).catch(e=>{if(on)fail(e)});
  return()=>{on=false};
 },[user?.id]);
 useEffect(()=>{
  const userId=user?.id;
  if(!isConfigured||!userId||(scr.n!=="home"&&scr.n!=="profile"))return;
  let active=true;
  db.getReaderActivity().then(counts=>{
   if(active)setActivity({userId,screen:scr.n,...counts});
  }).catch(error=>{
   if(active){setActivity(null);fail(error)}
  });
  return()=>{active=false};
 },[user?.id,scr.n]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(""),2600);return()=>clearTimeout(t)},[toast]);

 const go=(n,p={})=>{
  if(n==="profile"&&!user)n="login";
  if(PRIVATE.includes(n)&&!user){setScr({n:"login",notice:"Ingresá o registrate para usar esta función."});return}
  if((n==="admin"&&!isAdmin)||(n==="mod"&&!canModerateDemo)){setScr({n:"home"});return}
  setScr({n,...p});
 };
 const logout=async()=>{try{await auth.logout()}catch(e){}setUser(null);setScr({n:"home"})};

 const read=entries.filter(e=>e.status==="Leído");
 const revs=entries.filter(e=>e.rs==="approved");
 const pend=entries.filter(e=>e.rs==="pending");
 const currentActivity=activity?.userId===user?.id&&activity?.screen===scr.n?activity:null;
 const nRead=isConfigured?(currentActivity?.libros_leidos??"—"):read.length;
 const nRev=isConfigured?(currentActivity?.resenas??"—"):revs.length;
 const points=read.length*PTS_LIBRO+revs.length*PTS_RESENA;

 const add=async bookId=>{
  if(!user){setScr({n:"login",notice:"Ingresá o registrate para agregar libros a tu biblioteca."});return}
  if(entries.find(e=>e.bookId===bookId)){say("Ya está en tu biblioteca");return}
  try{const e=await db.addEntry(user.id,bookId);setEntries(es=>[...es,e]);say("Agregado a tu biblioteca")}catch(x){fail(x)}
 };
 const upd=async(id,patch)=>{
  const cur=entries.find(e=>e.id===id);
  const next=await db.saveEntry(user.id,{...cur,...patch});
  setEntries(es=>es.map(e=>e.id===id?next:e));
  return next;
 };
 const nextStatus=async e=>{const s=ST[(ST.indexOf(e.status)+1)%3];try{await upd(e.id,{status:s});say("Ahora: "+s)}catch(x){fail(x)}};
 const addBook=async b=>{try{const nb=await db.addBook(user.id,b);setBooks(bs=>[...bs,nb]);say("Libro cargado");go("book",{id:nb.id})}catch(x){fail(x)}};

 const heads={importLibrary:["Importar biblioteca","Goodreads y Bookmory"],catalogBook:["Ficha del libro",""],home:user?["¿Qué leemos hoy?","Descubrí tu próxima historia"]:["Descubrí tu próxima lectura",""],library:["Mi biblioteca","Organizá tus lecturas"],search:["Buscar","Título, autor o ISBN"],book:["Ficha del libro","Conocé la historia y las opiniones"],log:["Registrar lectura","Guardá tu experiencia"],add:["Cargar un libro","Sumalo al catálogo compartido"],admin:["Administración",""],mod:["Moderación","Reseñas pendientes de aprobación"],edit:["Editar perfil","Tus datos personales y tu ubicación"],profile:["Mi perfil","Tu recorrido como lector"],login:["Login","Ingresá a tu cuenta"],register:["Crear usuario","Sumate a QuéAhora?"]}[scr.n]||["QuéAhora?",""];
 const tab=scr.n==="catalogBook"?(scr.from||"search"):["home","library","search","mod"].includes(scr.n)?scr.n:(scr.n==="book"||scr.n==="add")?"search":["log","importLibrary"].includes(scr.n)?"library":["profile","edit","login","register","admin"].includes(scr.n)?"profile":"home";
 const tabs=user?[["home","⌂","Inicio"],["library","▤","Biblioteca"],["search","⌕","Buscar"],["profile",user?"◯":"→",user?"Perfil":"Login"],...(canModerateDemo?[["mod","✓","Moderar"]]:[])]:[["home","⌂","Inicio"],["profile","→","Ingresar"]];

 if(!ready)return <div className="phone"><div className="top"><small>QuéAhora? 📚</small><h2>Cargando…</h2></div></div>;
 return <div className="phone">
  <div className="top"><small>QuéAhora? 📚</small><h2>{heads[0]}</h2>{heads[1]&&<small>{heads[1]}</small>}</div>
  <div className="content">
   {scr.n==="home"&&(user
    ? <Home go={go} user={user} entries={entries} points={points} nRead={nRead} q={q} setQ={setQ}/>
    : <Welcome go={go}/>)}
   {scr.n==="library"&&user&&(isConfigured
    ? <CatalogLibrary key={user.id} userId={user.id} go={go} filter={scr.f||"pendiente"} initialReadQuery={scr.readQuery} carriedCover={scr.carriedCover}/>
    : <Library go={go} entries={entries} nextStatus={nextStatus} filter={scr.f||"Leyendo"}/>)}
   {scr.n==="importLibrary"&&user&&isConfigured&&<ImportLibrary key={user.id} go={go}/>}
   {scr.n==="search"&&<Search go={go} q={q} setQ={setQ} userId={user?.id} carriedCover={scr.carriedCover}/>}
   {scr.n==="catalogBook"&&<CatalogBook key={scr.id} id={scr.id} carriedCover={scr.carriedCover} readingFinishedOn={scr.finishedOn} reviewEntryId={scr.reviewEntryId} openReview={scr.openReview} inLibrary={scr.from === "library"} user={user} onLogin={()=>go("login")} onBack={()=>go(scr.from||"search",scr.from==="library"?{f:scr.libraryFilter,readQuery:scr.readQuery,carriedCover:scr.carriedCover}:{carriedCover:scr.carriedCover})}/>}
   {scr.n==="book"&&<Book id={scr.id} go={go} add={add} entries={entries} user={user}/>}
   {scr.n==="log"&&user&&<Log key={scr.entryId} entry={entries.find(e=>e.id===scr.entryId)} upd={upd} go={go} toast={setToast}/>}
   {scr.n==="add"&&user&&(isConfigured?<ManualCatalogBook go={go}/>:<AddBook addBook={addBook}/>)}
   {scr.n==="add"&&!user&&<button className="btn" onClick={()=>go("login")}>Ingresá para cargar un libro</button>}
   {scr.n==="admin"&&isAdmin&&<>
    <AdminEditorialBook key={"editorial-"+user.id} userId={user.id}/>
    <AdminOverview key={user.id}/>
    <AdminEditEdition key={"edition-"+user.id}/>
    <AdminTrivia key={"trivia-"+user.id}/>
    <AdminManualSubmissions key={"manual-"+user.id}/>
    <AdminWelcome key={"welcome-"+user.id}/>
    <AdminCoverSuggestions key={"covers-"+user.id} userId={user.id}/>
    <AdminCovers key={user.id} userId={user.id}/>
    <button className="item" onClick={()=>go("profile")}>Volver a mi perfil <span>›</span></button>
   </>}
   {scr.n==="admin"&&!isAdmin&&<button className="item" onClick={()=>go("profile")}>Volver a mi perfil <span>›</span></button>}
   {scr.n==="mod"&&canModerateDemo&&<Moderation toast={setToast}/>}
   {scr.n==="login"&&(!user||recovery)&&<Auth key={(scr.notice||"")+recovery} recovery={recovery} notice={scr.notice} goRegister={()=>go("register")}
     onAuth={u=>{setRecovery(false);setUser(u);setScr({n:"home"})}}/>}
   {scr.n==="register"&&!user&&<ProfileForm mode="register" goLogin={()=>go("login")}
     onRegistered={u=>{if(u){setUser(u);setScr({n:"home"})}else setScr({n:"login",notice:"Te enviamos un correo para confirmar tu cuenta. Confirmala y luego ingresá."})}}/>}
   {scr.n==="edit"&&user&&(profile?<ProfileForm key={scr.notice||"edit"} mode="edit" user={user} profile={profile} notice={scr.notice}
     onSaved={p=>{setProfile(p);say("Perfil guardado");setScr({n:"profile"})}}/>:<p className="note">Cargando tu perfil…</p>)}
   {scr.n==="profile"&&user&&<Profile isAdmin={isAdmin||canModerateDemo} showAdministration={isAdmin} user={user} profile={profile} nRead={nRead} nRev={nRev} pend={pend.length} go={go} points={points} toast={setToast} onLogout={logout}/>}
  </div>
  {toast&&<div className="toast" role="status">{toast}</div>}
  <nav className="nav">{tabs.map(([k,i,l])=><button key={k} className={tab===k?"on":""} onClick={()=>go(k)}><i>{i}</i>{l}</button>)}</nav>
 </div>;
}
