import {useEffect,useMemo,useState} from "react";
import {findGoogleBooksCover} from "./db.js";

const openLibraryCover=/^https:\/\/covers\.openlibrary\.org\/b\/isbn\/([0-9]{13}|[0-9]{9}[0-9X])-M\.jpg\?default=false$/;

export function useCoverFallback(userId,carried){
 const [,refresh]=useState(0);
 const requests=useMemo(()=>new Map(
  userId&&carried?.userId===userId?[[carried.isbn,carried]]:[],
 ),[userId,carried]);

 useEffect(()=>{
  if(!userId||carried?.userId!==userId)return;
  let active=true;
  carried.promise.then(()=>{if(active)refresh(value=>value+1)});
  return()=>{active=false};
 },[userId,carried]);

 const isbnFor=url=>userId&&openLibraryCover.exec(url||"")?.[1];
 return {
  handoff(url){
   return requests.get(isbnFor(url));
  },
  cover(url){
   const isbn=isbnFor(url);
   const request=requests.get(isbn);
   return {
    url:request?(request.result?.coverUrl||null):url,
    sourceUrl:request?.result?.sourceUrl,
    onUnavailable(){
     if(!isbn||requests.has(isbn))return;
     const packet={userId,isbn,result:null,promise:null};
     requests.set(isbn,packet);
     packet.promise=findGoogleBooksCover(isbn,true).then(result=>{
      packet.result=result;
     }).catch(()=>{}).then(()=>refresh(value=>value+1));
    },
   };
  },
 };
}
