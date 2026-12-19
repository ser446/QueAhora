import {useEffect,useState} from "react";
import {isConfigured} from "../supabase.js";
import {listWelcomeBooks} from "../welcomeBooks.js";

const recommendations = [
 {title:"La cacería de Hierro", author:"Hugo Alconada Mon", description:"Un policial histórico con Vucetich y una investigación en Necochea."},
 {title:"Muertes administradas", author:"Berenguer y Breglia", description:"Novela negra ambientada en la Patagonia."},
 {title:"Canto lo que se me canta", author:"Flora Molochnik", description:"Una guía de canto para quienes quieren explorar su voz."},
];

export default function Welcome({go}){
 const [published,setPublished]=useState(null);
 useEffect(()=>{
  if(!isConfigured)return;
  let active=true;
  listWelcomeBooks().then(books=>{
   if(active&&books.length===3)setPublished(books);
  }).catch(()=>{});
  return()=>{active=false};
 },[]);
 return <>
  <p>QuéAhora? Lectores es un espacio para descubrir libros, organizar tus lecturas y compartir reseñas.</p>

  <h3 className="section">Libros recomendados</h3>
  {(published??recommendations).map(({title,author,description})=>
   <article key={title} className="listbook">
    <div>
     <strong>{title}</strong>
     <div className="muted">{author}</div>
     <p className="note">{description}</p>
    </div>
   </article>
  )}

  <h3 className="section">Armá tu biblioteca</h3>
  <p>Guardá lo que querés leer, registrá tus lecturas y sumá puntos al terminar libros y escribir reseñas.</p>
  <button className="btn" onClick={()=>go("register")}>Crear una cuenta</button>
  <button className="chip" onClick={()=>go("login")}>Ya tengo cuenta</button>
 </>;
}
