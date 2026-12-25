import {supabase} from "./supabase.js";

const buckets = ["portadas-personales", "portadas-sugeridas"];

export async function loadOwnCovers() {
  const {data, error} = await supabase.rpc("listar_mis_portadas_personales");
  if (error) throw error;

  const groups = await Promise.all(buckets.map(async bucket => {
    const covers = data.filter(cover => cover.bucket === bucket);
    if (!covers.length) return [];
    const {data: signed} = await supabase.storage.from(bucket)
      .createSignedUrls(covers.map(cover => cover.ruta), 900);
    const urls = new Map(signed?.map(cover => [cover.path, cover.signedUrl]));
    return covers.map(cover => [cover.biblioteca_id, {url: urls.get(cover.ruta)}]);
  }));
  return Object.fromEntries(groups.flat());
}

export async function saveOwnCover(userId, entryId, file) {
  let path = null;
  if (file) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)
        || file.size === 0 || file.size > 5242880) {
      throw new Error("Elegí una imagen JPG, PNG o WebP de hasta 5 MB.");
    }
    path = [userId, entryId, crypto.randomUUID()].join("/");
    const {error} = await supabase.storage.from("portadas-personales")
      .upload(path, file, {contentType: file.type});
    if (error) throw new Error("No pudimos subir la portada. Volvé a intentar.");
  }

  const {error} = await supabase.rpc("guardar_mi_portada_personal", {
    p_biblioteca_id: entryId, p_ruta: path,
  });
  if (error) throw new Error("No pudimos guardar la portada en tu biblioteca.");
  if (!path) return null;
  const {data} = await supabase.storage.from("portadas-personales").createSignedUrl(path, 900);
  return {url: data?.signedUrl};
}
