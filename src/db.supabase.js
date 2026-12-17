import {supabase} from "./supabase.js";
import {coverIdx} from "./data.js";

const fail = (e, fallback) => {
  if (e && e.code === "23505") throw new Error("Ese alias ya está en uso.");
  if (e && e.code === "42501") throw new Error("No tenés permiso para hacer esto.");
  throw new Error(fallback || "No pudimos completar la acción. Probá de nuevo.");
};

const toBook = r => ({id: r.id, t: r.title, a: r.author, p: r.pages || 0, g: r.genre || "Sin género", isbn: r.isbn || "",
  r: r.avg_rating ? Number(r.avg_rating) : 0, c: coverIdx(r.id)});
const toProfile = r => r ? ({nombre: r.nombre || "", apellido: r.apellido || "", alias: r.alias || "", pais: r.pais?.nombre || "",
  provincia: r.provincia?.nombre || "", localidad: r.localidad?.nombre || "",
  pais_id: r.pais_id, provincia_id: r.provincia_id, localidad_id: r.localidad_id,
  cumple_dia: r.cumple_dia, cumple_mes: r.cumple_mes, avatar_id: r.avatar_id}) : null;
const toEntry = (e, rv) => ({id: e.id, bookId: e.book_id, status: e.status, formats: e.formats || ["Físico"], date: e.finished_on || "",
  rating: e.rating || 0, review: rv ? rv.body : "", rs: rv ? rv.status : "none", reason: rv ? rv.reject_reason || "" : ""});

export async function hasAdminAccess(userId) {
  const {data, error} = await supabase.from("administradores")
    .select("usuario_id")
    .eq("usuario_id", userId)
    .maybeSingle();
  if (error) fail(error, "No pudimos consultar el acceso a Administración.");
  return Boolean(data);
}

// ---- Catálogo
const catalogColumns = "id, titulo, obras_autores(orden_autoria, rol, autores(nombre))";

const toCatalogBook = obra => ({
    id: obra.id,
    t: obra.titulo,
    a: (obra.obras_autores ?? [])
      .sort((a, b) => (a.orden_autoria ?? Infinity) - (b.orden_autoria ?? Infinity))
      .filter(relacion => relacion.autores?.nombre)
      .map(({autores, rol}) => {
        if (rol === "compilador") return autores.nombre + " (compilación)";
        if (rol === "coordinador") return autores.nombre + " (coordinación)";
        return autores.nombre;
      })
      .join(", "),
    c: parseInt(obra.id.slice(0, 8), 16) % 5,
});

function catalogQuery(columns = catalogColumns) {
  return supabase.from("obras").select(columns);
}

function publicCatalogQuery(columns) {
  return catalogQuery(columns).or("alta_manual.eq.false,estado_verificacion.eq.verificada");
}

function coverUrl(path) {
  return path ? supabase.storage.from("tapas-libros").getPublicUrl(path).data.publicUrl : null;
}

function editionCoverUrl(edition) {
  const storedCover = coverUrl(edition?.tapa_ruta);
  if (storedCover || edition?.estado_verificacion === "rechazada") return storedCover;

  const isbn = [edition?.isbn_13, edition?.isbn_10].find(value =>
    typeof value === "string" && /^(?:[0-9]{13}|[0-9]{9}[0-9X])$/.test(value)
  );
  return isbn ? "https://covers.openlibrary.org/b/isbn/" + isbn + "-M.jpg?default=false" : null;
}

async function withCatalogCovers(books, requestedIsbn) {
  if (!books.length) return books;

  const {data, error} = await supabase.from("ediciones")
    .select("id, obra_id, tapa_ruta, isbn_13, isbn_10, estado_verificacion")
    .in("obra_id", books.map(book => book.id))
    .or("alta_manual.eq.false,estado_verificacion.eq.verificada")
    .order("id");
  if (error) return books;

  const stored = new Map();
  const fallback = new Map();
  const exact = new Map();
  for (const edition of data) {
    const url = editionCoverUrl(edition);
    if (!url) continue;

    if (requestedIsbn && [edition.isbn_13, edition.isbn_10].includes(requestedIsbn)) {
      if (!exact.has(edition.obra_id)) exact.set(edition.obra_id, url);
    }
    const covers = edition.tapa_ruta ? stored : fallback;
    if (!covers.has(edition.obra_id)) covers.set(edition.obra_id, url);
  }
  return books.map(book => ({
    ...book,
    coverUrl: exact.get(book.id) ?? stored.get(book.id) ?? fallback.get(book.id),
  }));
}

export async function listFeaturedBooks() {
  const {data, error} = await publicCatalogQuery()
    .order("creado_en", {ascending: false})
    .order("id")
    .limit(2);
  if (error) fail(error, "No pudimos cargar los libros del catálogo.");
  return withCatalogCovers(data.map(toCatalogBook));
}

export async function searchCatalogBooks(query) {
  const term = query.trim();
  if (!term) return [];

  const pattern = "%" + term.replace(/[\\%_]/g, "\\$&").replaceAll("*", "\\%") + "%";
  const isbn = term.replace(/[\s-]/g, "").toUpperCase();
  const queries = [
    publicCatalogQuery().ilike("titulo", pattern),
    publicCatalogQuery(catalogColumns + ", coincidencias:obras_autores!inner(autores!inner(nombre))")
      .ilike("coincidencias.autores.nombre", pattern),
  ];
  if (/^[0-9]{13}$/.test(isbn)) {
    queries.push(publicCatalogQuery(catalogColumns + ", coincidencias:ediciones!inner(isbn_13)")
      .eq("coincidencias.isbn_13", isbn)
      .or("alta_manual.eq.false,estado_verificacion.eq.verificada", {referencedTable: "coincidencias"}));
  } else if (/^[0-9]{9}[0-9X]$/.test(isbn)) {
    queries.push(publicCatalogQuery(catalogColumns + ", coincidencias:ediciones!inner(isbn_10)")
      .eq("coincidencias.isbn_10", isbn)
      .or("alta_manual.eq.false,estado_verificacion.eq.verificada", {referencedTable: "coincidencias"}));
  }

  const results = await Promise.all(queries.map(request =>
    request.order("titulo").order("id").limit(30)
  ));
  const failed = results.find(result => result.error);
  if (failed) fail(failed.error, "No pudimos buscar en el catálogo.");

  const books = new Map();
  for (const result of results) {
    for (const obra of result.data) books.set(obra.id, toCatalogBook(obra));
  }
  return withCatalogCovers([...books.values()].slice(0, 30), isbn);
}

export async function getCatalogBook(id) {
  const editionFields = "id, isbn_13, isbn_10, editorial, anio_publicacion, paginas, idioma, formato, estado_verificacion";
  const get = fields => catalogQuery(
    catalogColumns + ", descripcion, idioma_original, ediciones(" + fields + ")"
  ).eq("id", id).order("id", {referencedTable: "ediciones"}).maybeSingle();

  let result = await get(editionFields + ", tapa_ruta");
  // Permite probar la ficha antes de instalar la columna de tapas.
  if (result.error?.code === "42703" && result.error.message.includes("tapa_ruta")) {
    result = await get(editionFields);
  }
  if (result.error) fail(result.error, "No pudimos cargar la ficha del libro.");
  if (!result.data) return null;

  const obra = result.data;
  return {
    ...toCatalogBook(obra),
    description: obra.descripcion,
    language: obra.idioma_original,
    editions: (obra.ediciones ?? []).map(edition => ({
      ...edition,
      coverUrl: editionCoverUrl(edition),
    })),
  };
}

export async function addCatalogBook(bookId, editionId, status, finishedOn) {
  const {data, error} = await supabase.rpc("agregar_libro_biblioteca", {
    p_obra_id: bookId,
    p_edicion_id: editionId,
    p_estado: status,
    p_fecha_fin: finishedOn,
  });
  if (error) fail(error, "No pudimos agregar este libro a tu biblioteca.");
  return data;
}

export async function listCatalogLibrary(userId) {
  const {data, error} = await supabase.from("biblioteca_usuario")
    .select("id, obras(" + catalogColumns + "), ediciones!biblioteca_edicion_obra_correcta(formato, tapa_ruta, isbn_13, isbn_10, estado_verificacion), lecturas(id, estado, fecha_fin, creado_en)")
    .eq("usuario_id", userId)
    .order("agregado_en", {ascending: false})
    .order("id")
    .order("creado_en", {referencedTable: "lecturas", ascending: false})
    .order("id", {referencedTable: "lecturas"})
    .limit(1, {referencedTable: "lecturas"});
  if (error) fail(error, "No pudimos cargar tu biblioteca.");
  return data.filter(entry => entry.obras).map(entry => ({
    id: entry.id,
    book: {
  ...toCatalogBook(entry.obras),
  coverUrl: editionCoverUrl(entry.ediciones),
},
    format: entry.ediciones?.formato,
    status: entry.lecturas?.[0]?.estado ?? "pendiente",
    readingId: entry.lecturas?.[0]?.id,
    finishedOn: entry.lecturas?.[0]?.fecha_fin, 
  }));
}

export async function abandonCatalogReading(readingId) {
  const {data, error} = await supabase.rpc("abandonar_lectura", {
    p_lectura_id: readingId,
  });
  if (error) fail(error, "No pudimos cambiar el estado de la lectura.");
  return data;
}
export async function listBooks() {
  const {data, error} = await supabase.rpc("books_with_stats");
  if (error) fail(error, "No pudimos cargar los libros.");
  return data.map(toBook);
}
export async function addBook(userId, b) {
  const {data, error} = await supabase.from("books")
    .insert({title: b.t, author: b.a, pages: b.p || null, genre: b.g, isbn: b.isbn || null, created_by: userId}).select().single();
  if (error) fail(error);
  return toBook(data);
}

export async function getReaderActivity() {
  const {data, error} = await supabase.rpc("obtener_mi_actividad_lectora").single();
  if (error) fail(error, "No pudimos cargar tu actividad lectora.");
  return data;
}

// ---- Perfiles
const profileColumns = "nombre,apellido,alias,cumple_dia,cumple_mes,avatar_id,pais_id,provincia_id,localidad_id,pais:paises(nombre),provincia:provincias(nombre),localidad:localidades(nombre)";

export async function getProfile(userId) {
  const {data, error} = await supabase.from("usuarios").select(profileColumns).eq("id", userId).maybeSingle();
  if (error) fail(error, "No pudimos cargar tu perfil.");
  return toProfile(data);
}

export async function saveProfile(userId, f) {
  const {data, error} = await supabase.from("usuarios")
    .upsert({
      id: userId, nombre: f.nombre, apellido: f.apellido, alias: f.alias,
      pais_id: f.pais_id, provincia_id: f.provincia_id, localidad_id: f.localidad_id,
      cumple_dia: f.cumple_dia, cumple_mes: f.cumple_mes,
      ...(f.avatar_id !== undefined ? {avatar_id: f.avatar_id} : {}),
    }, {onConflict: "id", defaultToNull: false})
    .select(profileColumns).single();
  if (error) fail(error, "No pudimos guardar tu perfil.");
  return toProfile(data);
}

export async function listProfileLocations(countryId, provinceId) {
  let query;
  if (provinceId) {
    query = supabase.from("localidades").select("id,nombre").eq("provincia_id", provinceId);
  } else if (countryId) {
    query = supabase.from("provincias").select("id,nombre").eq("pais_id", countryId);
  } else {
    query = supabase.from("paises").select("id,nombre");
  }
  const {data, error} = await query.eq("activo", true).order("nombre").order("id");
  if (error) fail(error, "No pudimos cargar las ubicaciones.");
  return data;
}

export async function aliasAvailable(alias) {
  const {data, error} = await supabase.rpc("alias_available", {a: alias});
  return error ? true : Boolean(data); // si falla la consulta, la base de datos igual impide duplicados
}

// ---- Lecturas del usuario
export async function listEntries(userId) {
  const [a, b] = await Promise.all([
    supabase.from("reading_entries").select("*").eq("user_id", userId),
    supabase.from("reviews").select("*").eq("user_id", userId)
  ]);
  if (a.error || b.error) fail(a.error || b.error, "No pudimos cargar tu biblioteca.");
  return a.data.map(e => toEntry(e, b.data.find(r => r.book_id === e.book_id)));
}
export async function addEntry(userId, bookId) {
  const {data, error} = await supabase.from("reading_entries")
    .insert({user_id: userId, book_id: bookId, status: "Quiero leer", formats: ["Físico"]}).select().single();
  if (error) fail(error);
  return toEntry(data, null);
}
export async function saveEntry(userId, e) {
  const {data: ent, error} = await supabase.from("reading_entries")
    .update({status: e.status, formats: e.formats, finished_on: e.status === "Leído" && e.date ? e.date : null, rating: e.rating || null})
    .eq("id", e.id).eq("user_id", userId).select().single();
  if (error) fail(error);
  const {data: old} = await supabase.from("reviews").select("*").eq("user_id", userId).eq("book_id", ent.book_id).maybeSingle();
  const body = (e.review || "").trim();
  let rv = old;
  if (!body) {
    if (old) { await supabase.from("reviews").delete().eq("id", old.id); rv = null; }
  } else if (!old) {
    const r = await supabase.from("reviews").insert({user_id: userId, book_id: ent.book_id, body, rating: e.rating || null}).select().single();
    if (r.error) fail(r.error);
    rv = r.data; // el trigger la deja en "pending"
  } else if (old.body !== body || (old.rating || 0) !== (e.rating || 0)) {
    const r = await supabase.from("reviews").update({body, rating: e.rating || null}).eq("id", old.id).select().single();
    if (r.error) fail(r.error);
    rv = r.data; // si cambió el texto, el trigger la vuelve a "pending"
  }
  return toEntry(ent, rv);
}

// ---- Reseñas y moderación (funciones RPC: ver supabase/schema.sql)
export async function listReviews(bookId) {
  const {data, error} = await supabase.rpc("book_reviews", {p_book: bookId});
  if (error) fail(error, "No pudimos cargar las reseñas.");
  return data.map(r => ({id: r.id, alias: r.alias || "Lector", rating: r.rating || 0, body: r.body, status: r.status, reason: r.reject_reason || "", mine: r.mine}));
}
export async function listPending() {
  const {data, error} = await supabase.rpc("pending_reviews");
  if (error) fail(error, "No pudimos cargar las reseñas pendientes.");
  return data.map(r => ({id: r.id, bookId: r.book_id, title: r.title, alias: r.alias || "Lector", rating: r.rating || 0, body: r.body}));
}
export async function moderate(id, ok, reason) {
  const {error} = await supabase.rpc("moderate_review", {p_id: id, p_ok: ok, p_reason: reason || null});
  if (error) fail(error, "No pudimos moderar la reseña.");
}

export async function changeCatalogReadingStatus(entryId, readingId, currentStatus, status, finishedOn) {
  const {data, error} = await supabase.rpc("cambiar_estado_lectura", {
    p_biblioteca_id: entryId,
    p_lectura_id: readingId ?? null,
    p_estado_actual: currentStatus,
    p_estado_nuevo: status,
    p_fecha_fin: finishedOn,
  });
  if (error) fail(error, "No pudimos cambiar el estado de la lectura.");
  return data;
}

export async function getCatalogReview(entryId) {
  const {data, error} = await supabase.rpc("obtener_resena_biblioteca", {
    p_biblioteca_id: entryId,
  }).maybeSingle();
  if (error) fail(error, "No pudimos cargar tu reseña.");
  return data;
}

export async function saveCatalogReview(entryId, review) {
  const {error} = await supabase.rpc("guardar_resena_biblioteca", {
    p_biblioteca_id: entryId,
    p_contenido: review.contenido,
    p_es_publica: review.es_publica,
    p_contiene_spoilers: review.contiene_spoilers,
  });
  if (error) fail(error, "No pudimos guardar tu reseña.");
}

export async function listPublicCatalogReviews(bookId) {
  const {data, error} = await supabase.rpc("listar_resenas_publicas", {
    p_obra_id: bookId,
  });
  if (error) fail(error, "No pudimos cargar las reseñas públicas.");
  return data;
}

export async function registerLibraryImport(id, origin, records) {
  const {data, error} = await supabase.rpc("registrar_importacion_biblioteca", {
    p_lote_id: id,
    p_origen: origin,
    p_filas: records,
  });
  if (error) fail(error, "No pudimos guardar el archivo.");
  return data;
}

export async function processLatestLibraryImport(origin) {
  const {data, error} = await supabase.rpc("procesar_ultima_importacion", {p_origen: origin});
  if (error) fail(error, "No pudimos procesar la importación.");
  return data;
}

export async function listLatestLibraryImports() {
  const {data, error} = await supabase.rpc("listar_ultimas_importaciones");
  if (error) fail(error, "No pudimos cargar tus importaciones.");
  return data;
}

export async function listLibraryImportReviewRows(importId) {
  const {data, error} = await supabase.rpc("listar_filas_para_revisar", {
    p_importacion_id: importId,
  });
  if (error) fail(error, "No pudimos cargar las filas para revisar.");
  return data;
}

export async function completeLibraryImportAuthor(importId, rowNumber, credits) {
  const {data, error} = await supabase.rpc("completar_autoria_importacion", {
    p_lote_id: importId, p_numero_fila: rowNumber, p_creditos: credits,
  }).single();
  if (error) fail(error, "No pudimos completar la autoría.");
  return data;
}

export async function completeLibraryImportDate(importId, rowNumber, finishedOn) {
  const {data, error} = await supabase.rpc("completar_fecha_importacion", {
    p_lote_id: importId, p_numero_fila: rowNumber, p_fecha_fin: finishedOn,
  }).single();
  if (error) fail(error, "No pudimos corregir la fecha de finalización.");
  return data;
}

export async function findCoverEditions(value) {
  const isbn = value.replace(/[\s-]/g, "").toUpperCase();
  const column = /^[0-9]{13}$/.test(isbn) ? "isbn_13" : "isbn_10";
  if (column === "isbn_10" && !/^[0-9]{9}[0-9X]$/.test(isbn)) {
    throw new Error("Ingresá un ISBN de 10 o 13 caracteres.");
  }

  const {data, error} = await supabase.from("ediciones")
    .select("id, isbn_10, isbn_13, editorial, formato, tapa_ruta, estado_verificacion, obra:obras(" + catalogColumns + ")")
    .eq(column, isbn)
    .order("id");
  if (error) fail(error, "No pudimos buscar la edición.");
  return data.filter(edition => edition.obra && edition.estado_verificacion !== "rechazada")
    .map(edition => ({...edition, obra: toCatalogBook(edition.obra), coverUrl: coverUrl(edition.tapa_ruta)}));
}

export async function uploadEditionCover(path, file) {
  const {error} = await supabase.storage.from("tapas-libros").upload(path, file, {
    contentType: file.type,
  });
  if (error) fail(error, "No pudimos subir el archivo de portada.");
}

export async function assignEditionCover(editionId, path) {
  const {error} = await supabase.rpc("asignar_portada_edicion", {
    p_edicion: editionId, p_ruta: path,
  });
  if (error) fail(error, "No pudimos vincular la portada. Volvé a intentar o buscá la edición para comprobar si ya tiene portada.");
}

const pendingGoogleBooksCovers = new Map();

export async function findGoogleBooksCover(isbn, fallback = false) {
  const session = await supabase.auth.getSession();
  const userId = session.data.session?.user.id;
  if (!userId) throw new Error("Ingresá a tu cuenta.");

  const key = userId + ":" + fallback + ":" + isbn;
  const active = pendingGoogleBooksCovers.get(key);
  if (active) return active;

  const ongoing = (async () => {
    const {data, error} = await supabase.functions.invoke("google-books-cover", {
      body: {isbn, fallback},
    });
    if (error) fail(error, "No pudimos consultar Google Books.");
    return data;
  })().finally(() => pendingGoogleBooksCovers.delete(key));
  pendingGoogleBooksCovers.set(key, ongoing);
  return ongoing;
}

export async function suggestEditionCover(editionId, file, source) {
  const {data: {session}} = await supabase.auth.getSession();
  if (!session) throw new Error("Ingresá a tu cuenta.");

  const path = session.user.id + "/" + editionId;
  const {error} = await supabase.storage.from("portadas-sugeridas").upload(path, file, {
    contentType: file.type,
    metadata: {fuente: source},
  });
  if (error?.statusCode === "409" || error?.statusCode === 409) {
    throw new Error("Ya hay una sugerencia tuya para esta edición.");
  }
  if (error) fail(error, "No pudimos enviar la portada. Volvé a intentar.");
}

export async function addManualCatalogBook({title, author, isbn}, work, edition) {
  const {data, error} = await supabase.rpc("alta_manual_biblioteca", {
    p_titulo: title,
    p_autor: author,
    p_isbn: isbn,
    p_obra: work,
    p_edicion: edition,
  });
  if (error) fail(error, "No pudimos guardar el libro.");
  return data;
}

export async function findManualEdition(isbn) {
  if (!isbn) return [];
  let isbn10 = isbn.length === 10 ? isbn : null;
  let isbn13 = isbn.length === 13 ? isbn : null;
  if (isbn10) {
    const base = "978" + isbn10.slice(0, 9);
    const total = [...base].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0);
    isbn13 = base + (10 - total % 10) % 10;
  } else if (isbn13.startsWith("978")) {
    const base = isbn13.slice(3, 12);
    const total = [...base].reduce((sum, digit, index) => sum + Number(digit) * (10 - index), 0);
    const check = (11 - total % 11) % 11;
    isbn10 = base + (check === 10 ? "X" : check);
  }
  const lookup = supabase.from("ediciones")
    .select("id,isbn_10,isbn_13,obra:obras(" + catalogColumns + ")");
  const {data, error} = await (isbn10
    ? lookup.or("isbn_10.eq." + isbn10 + ",isbn_13.eq." + isbn13)
    : lookup.eq("isbn_13", isbn13))
    .limit(10);
  if (error) fail(error, "No pudimos comprobar el ISBN.");
  return data.filter(edition => edition.obra).map(edition => ({
    id: edition.id,
    book: toCatalogBook(edition.obra),
  }));
}
