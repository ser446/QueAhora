import {useEffect,useState} from "react";
import {isConfigured} from "../supabase.js";
import WelcomeBook from "./WelcomeBook.jsx";
import {listWelcomeBooks} from "../welcomeBooks.js";

const recommendations = [
 {title:"La cacería de Hierro", author:"Hugo Alconada Mon", description:"Un policial histórico con Vucetich y una investigación en Necochea."},
 {title:"Muertes administradas", author:"Berenguer y Breglia", description:"Novela negra ambientada en la Patagonia."},
 {title:"Canto lo que se me canta", author:"Flora Molochnik", description:"Una guía de canto para quienes quieren explorar su voz."},
];

export default function Welcome({go}){
 const [published,setPublished]=useState(null);
 const [selected,setSelected]=useState(null);
 useEffect(()=>{
  if(!isConfigured)return;
  let active=true;
  listWelcomeBooks().then(books=>{
   if(active&&books.length===3)setPublished(books);
  }).catch(()=>{});
  return()=>{active=false};
 },[]);
 if(selected)return <WelcomeBook book={selected} onBack={()=>setSelected(null)} onRegister={()=>go("register")}/>;
 return <>
  <p>QuéAhora? Lectores es un espacio para descubrir libros, organizar tus lecturas y compartir reseñas.</p>

  <h3 className="section">Libros recomendados</h3>
  {(published??recommendations).map(book=>
   <article key={book.id||book.title} className="listbook">
    <div>
     <strong>{book.title}</strong>
     <div className="muted">{book.author}</div>
     <p className="note">{book.description}</p>
     <button className="chip" type="button" aria-label={"Ver ficha de "+book.title}
      onClick={()=>setSelected(book)}>Ver ficha</button>
    </div>
   </article>
  )}

  <h3 className="section">Armá tu biblioteca</h3>
  <p>Guardá lo que querés leer, registrá tus lecturas y sumá puntos al terminar libros y escribir reseñas.</p>
  <button className="btn" onClick={()=>go("register")}>Crear una cuenta</button>
  <button className="chip" onClick={()=>go("login")}>Ya tengo cuenta</button>
 </>;
}
