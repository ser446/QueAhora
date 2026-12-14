import {supabase} from "./supabase.js";

export async function listWelcomeBooks(){
 const {data,error}=await supabase.from("recomendados_bienvenida")
  .select("obra_id,titulo,autor,descripcion").order("posicion");
 if(error)throw error;
 return data.map(row=>({
  id:row.obra_id,title:row.titulo,author:row.autor,description:row.descripcion,
 }));
}

export async function saveWelcomeBooks(books){
 const {error}=await supabase.rpc("guardar_recomendados_bienvenida",{
  p_libros:books.map(({id,description})=>({id,description:description.trim()})),
 });
 if(error)throw error;
}
