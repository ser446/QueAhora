import {useEffect,useState} from "react";
import {searchCatalogBooks} from "../db.js";
import {listWelcomeBooks,saveWelcomeBooks} from "../welcomeBooks.js";

export default function AdminWelcome(){
 const [books,setBooks]=useState(null);
 const [query,setQuery]=useState("");
 const [matches,setMatches]=useState([]);
 const [busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState(null);

 useEffect(()=>{
  let active=true;
  listWelcomeBooks().then(
   result=>{if(active)setBooks(result)},
   ()=>{if(active)setFeedback({error:"No pudimos cargar las recomendaciones."})},
  );
  return()=>{active=false};
 },[]);

 async function search(event){
  event.preventDefault();
  if(busy||!query.trim())return;
  setBusy(true);
  setFeedback(null);
  setMatches([]);
  try{
   const result=await searchCatalogBooks(query.trim());
   setMatches(result);
   if(!result.length)setFeedback({message:"No encontramos libros para esa búsqueda."});
  }catch{
   setFeedback({error:"No pudimos buscar en el catálogo."});
  }finally{
   setBusy(false);
  }
 }

 function move(index,offset){
  const next=[...books];
  [next[index],next[index+offset]]=[next[index+offset],next[index]];
  setBooks(next);
 }

 async function save(){
  if(busy)return;
  setBusy(true);
  setFeedback(null);
  try{
   await saveWelcomeBooks(books);
   setFeedback({message:"Recomendaciones publicadas."});
  }catch(error){
   setFeedback({error:error.message||"No pudimos publicar las recomendaciones."});
  }finally{
   setBusy(false);
  }
 }

 return <section>
  <h3 className="section">Recomendados de la bienvenida</h3>
  {!books&&!feedback&&<p className="note" role="status">Cargando recomendaciones…</p>}
  {books&&<>
   <form onSubmit={search}>
    <label>Buscar en el catálogo
     <input className="field" value={query} onChange={event=>setQuery(event.target.value)} disabled={busy}/>
    </label>
    <button className="chip" disabled={busy||!query.trim()}>Buscar</button>
   </form>
   {matches.map(book=><button key={book.id} className="item"
    disabled={busy||books.length===3||books.some(saved=>saved.id===book.id)}
    onClick={()=>setBooks([...books,{id:book.id,title:book.t,author:book.a,description:""}])}>
    {book.t}{book.a?" · "+book.a:""}
   </button>)}
   {books.map((book,index)=><article key={book.id}>
    <p><strong>{book.title}</strong> · {book.author}</p>
    <label>Recomendación breve
     <textarea className="field" value={book.description} maxLength={240} disabled={busy}
      onChange={event=>setBooks(books.map((item,i)=>i===index?{...item,description:event.target.value}:item))}/>
    </label>
    <button className="chip" disabled={busy||index===0} onClick={()=>move(index,-1)}>Subir</button>
    <button className="chip" disabled={busy||index===books.length-1} onClick={()=>move(index,1)}>Bajar</button>
    <button className="chip" disabled={busy} onClick={()=>setBooks(books.filter(item=>item.id!==book.id))}>Quitar</button>
   </article>)}
   <button className="btn" disabled={busy||books.length!==3||books.some(book=>!book.description.trim())}
    onClick={save}>Publicar tres recomendaciones</button>
  </>}
  {feedback&&<p className="note" role={feedback.error?"alert":"status"}>{feedback.error||feedback.message}</p>}
 </section>;
}
