const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers });
}

type Volume = {
  id?: string;
  volumeInfo?: {
    industryIdentifiers?: { identifier: string }[];
    imageLinks?: { thumbnail?: string; smallThumbnail?: string };
  };
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return reply({ error: "Método no permitido." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply({ error: "Ingresá a tu cuenta." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const key = Deno.env.get("GOOGLE_BOOKS_API_KEY");
  if (!url || !anon || !key) return reply({ error: "Google Books no está configurado." }, 503);

  try {
    const body = await request.json().catch(() => null);
    const isbn = typeof body?.isbn === "string" ? body.isbn : "";
    if (!/^(?:[0-9]{13}|[0-9]{9}[0-9X])$/.test(isbn)) {
      return reply({ error: "Ingresá un ISBN válido." }, 400);
    }

    const sessionHeaders = { apikey: anon, Authorization: authorization };
    if (body?.fallback === true) {
      const session = await fetch(url + "/auth/v1/user", {
        headers: sessionHeaders, signal: AbortSignal.timeout(5000),
      });
      if (!session.ok) return reply({ error: "Ingresá a tu cuenta." }, 401);

      const edition = new URL(url + "/rest/v1/ediciones");
      edition.searchParams.set("select", "id");
      edition.searchParams.set(isbn.length === 13 ? "isbn_13" : "isbn_10", "eq." + isbn);
      edition.searchParams.set("tapa_ruta", "is.null");
      edition.searchParams.set("estado_verificacion", "neq.rechazada");
      edition.searchParams.set("limit", "1");
      const catalog = await fetch(edition, {
        headers: sessionHeaders, signal: AbortSignal.timeout(5000),
      });
      if (!catalog.ok) return reply({ error: "No pudimos verificar la edición." }, 502);
      if (!(await catalog.json()).length) return reply({ coverUrl: null });

      const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!service) return reply({ error: "El respaldo todavía no está configurado." }, 503);
      const budget = await fetch(url + "/rest/v1/rpc/reservar_consulta_google_books", {
        method: "POST",
        headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(5000),
      });
      if (!budget.ok) return reply({ error: "No pudimos verificar el cupo." }, 503);
      if (!(await budget.json())) return reply({ error: "Cupo temporal agotado." }, 429);
    } else {
      // La política de administradores solo deja ver el permiso de la propia cuenta.
      const permission = await fetch(url + "/rest/v1/administradores?select=usuario_id&limit=1", {
        headers: sessionHeaders, signal: AbortSignal.timeout(5000),
      });
      if (!permission.ok || !(await permission.json()).length) {
        return reply({ error: "Se requiere acceso a Administración." }, 403);
      }
    }

    const lookup = new URL("https://www.googleapis.com/books/v1/volumes");
    lookup.searchParams.set("q", "isbn:" + isbn);
    lookup.searchParams.set("maxResults", "10");
    const result = await fetch(lookup, {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok) return reply({ error: "Google Books no está disponible en este momento." }, 502);

    const { items = [] }: { items?: Volume[] } = await result.json();
    for (const { id, volumeInfo } of items) {
      if (!id || !volumeInfo?.industryIdentifiers?.some(item => item.identifier === isbn)) continue;
      const image = volumeInfo.imageLinks?.thumbnail || volumeInfo.imageLinks?.smallThumbnail;
      if (!image) continue;
      const cover = new URL(image.replace(/^http:/, "https:"));
      if (cover.protocol !== "https:" ||
          !["books.google.com", "books.googleusercontent.com"].includes(cover.hostname)) continue;

      return reply({
        coverUrl: cover.href,
        sourceUrl: "https://books.google.com/books?id=" + encodeURIComponent(id),
      });
    }
    return reply({ coverUrl: null });
  } catch {
    return reply({ error: "No pudimos consultar Google Books." }, 502);
  }
});
