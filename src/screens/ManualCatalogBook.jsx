import {useState} from "react";
import {addManualCatalogBook,findManualEdition,searchCatalogBooks,suggestEditionCover} from "../db.js";
import {CoverSuggestionFields,readCoverSuggestion} from "./CoverSuggestion.jsx";

const normalize=value=>value.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();

export default function ManualCatalogBook({go}){
 const [draft,setDraft]=useState(null);
 const [choice,setChoice]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [saved,setSaved]=useState(null);

 const check=async event=>{
  event.preventDefault();
  if(busy)return;
  const data=new FormData(event.currentTarget);
  const title=data.get("title").trim();
  const author=data.get("author").trim();
  const isbn=data.get("isbn").replace(/[\s-]/g,"").toUpperCase();
  if(!title||!author||(isbn&&!/^(?:[0-9]{13}|[0-9]{9}[0-9X])$/.test(isbn))){
   setError("Completá el título y el autor. Si ingresás un ISBN, debe tener 10 o 13 caracteres.");
   return;
  }
  setBusy(true);
  setError("");
  try{
   const exact=await findManualEdition(isbn);
   const matches=exact.length?[]:(await searchCatalogBooks(title))
    .filter(book=>normalize(book.a).includes(normalize(author)));
   setChoice(exact.length||matches.length?"":"new");
   setDraft({title,author,isbn,exact,matches});
  }catch(error){
   setError(error.message);
  }finally{
   setBusy(false);
  }
 };

 const save=async event=>{
  event.preventDefault();
  if(busy||(!choice&&!saved))return;
  setBusy(true);
  setError("");
  let editionId=saved?.editionId;
  try{
   const cover=draft.exact.length?null:readCoverSuggestion(new FormData(event.currentTarget));
   if(!editionId){
    const exact=draft.exact.find(edition=>edition.id===choice);
    editionId=await addManualCatalogBook(draft,exact?.book.id??(choice==="new"?null:choice),exact?.id??null);
   }
   if(cover)await suggestEditionCover(editionId,cover.file,cover.source);
   setSaved({editionId,complete:true,cover:Boolean(cover)});
  }catch(error){
   if(editionId)setSaved({editionId,complete:false});
   setError(editionId?"El libro quedó en tu biblioteca. "+error.message:error.message);
  }finally{
   setBusy(false);
  }
 };

 if(saved?.complete)return <>
  <p role="status">El libro quedó en tu biblioteca.{saved.cover?" Portada enviada para revisión.":""}</p>
  <button className="btn" onClick={()=>go("library")}>Ir a Mi biblioteca</button>
 </>;

 return <>
  <button className="chip" type="button" disabled={busy} onClick={()=>go("search")}>Volver a Buscar</button>
  <form onSubmit={check} hidden={Boolean(draft)}>
   <label>Título<input className="field" name="title" required maxLength={300} disabled={busy}/></label>
   <label>Autor o autora<input className="field" name="author" required maxLength={200} disabled={busy}/></label>
   <label>ISBN (opcional)<input className="field" name="isbn" disabled={busy}/></label>
   <button className="btn" disabled={busy}>{busy?"Buscando…":"Comprobar si ya existe"}</button>
  </form>
  {draft&&<form onSubmit={save}>
   <p><strong>{draft.title}</strong> · {draft.author}</p>
   {!saved&&<>
    <button className="chip" type="button" disabled={busy} onClick={()=>{setDraft(null);setError("")}}>Editar datos</button>
    {draft.exact.length>0&&<label>Encontramos este ISBN
     <select className="field" required value={choice} onChange={event=>setChoice(event.target.value)} disabled={busy}>
      <option value="">Elegí la edición</option>
      {draft.exact.map(({id,book})=><option key={id} value={id}>{book.t} · {book.a}</option>)}
     </select>
    </label>}
    {draft.matches.length>0&&<label>Encontramos posibles coincidencias
     <select className="field" required value={choice} onChange={event=>setChoice(event.target.value)} disabled={busy}>
      <option value="">Elegí cómo seguir</option>
      {draft.matches.map(book=><option key={book.id} value={book.id}>Agregar edición a {book.t} · {book.a}</option>)}
      <option value="new">Es un libro distinto</option>
     </select>
    </label>}
   </>}
   {!draft.exact.length&&<CoverSuggestionFields disabled={busy}/>}
   <button className="btn" disabled={busy||!choice}>{busy?"Guardando…":saved?"Reintentar portada":"Guardar en Mi biblioteca"}</button>
   {saved&&<button className="chip" type="button" disabled={busy} onClick={()=>go("library")}>Ir a Mi biblioteca</button>}
  </form>}
  {error&&<p className="note" role="alert">{error}</p>}
 </>;
}
