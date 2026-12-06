import {useState} from "react";

export function Cover({b,cls="cover",style,url=b.coverUrl,onUnavailable}) {
 const [failedUrl,setFailedUrl]=useState(null);
 return <div className={cls+" c"+b.c} style={{...style,overflow:"hidden",overflowWrap:"anywhere",position:"relative"}}>
  {url&&url!==failedUrl
    ? <img src={url} alt={"Tapa de "+b.t} loading="lazy" referrerPolicy="no-referrer" onError={()=>{setFailedUrl(url);onUnavailable?.()}}
       style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"contain"}}/>
    : b.t.toUpperCase()}
 </div>;
}
export function GoogleBooksCredit({url}) {
 return <p className="note"><a href={url} target="_blank" rel="noreferrer">
  <img src="https://books.google.com/googlebooks/images/poweredby.png"
   alt="Powered by Google" loading="lazy" referrerPolicy="no-referrer"/>
  <br/>Ver edición en Google Books
 </a></p>;
}

export const Stars=({v,set})=><div className="stars" role="radiogroup" aria-label="Calificación">{[1,2,3,4,5].map(n=><button key={n} className={n<=v?"on":""} onClick={()=>set(n)} aria-label={n+" estrellas"}>★</button>)}</div>;
