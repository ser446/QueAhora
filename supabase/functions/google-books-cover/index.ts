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

type CoverResult = {
  coverUrl: string | null;
  sourceUrl?: string;
  reuseUntil?: number;
};
type LookupResult = { data: CoverResult } | { error: string; status: number };

const cached = new Map<string, CoverResult>();
const pending = new Map<string, Promise<LookupResult>>();

function reusableUntil(response: Response, started: number) {
  const directives = (response.headers.get("Cache-Control") || "").toLowerCase().split(",")
    .map(value => value.trim());
  if (directives.some(value => /^(private|no-store|no-cache)(?:=|$)/.test(value))) return;
  if (response.headers.get("Vary")?.split(",").some(value => value.trim() === "*")) return;

  const shared = directives.filter(value => value.startsWith("s-maxage="));
  const maxAge = directives.filter(value => value.startsWith("max-age="));
  const ageLimit = shared.length ? shared : directives.includes("public") ? maxAge : [];
  if (ageLimit.length !== 1 || !/^(?:s-)?max-age="?\d+"?$/.test(ageLimit[0])) return;

  const now = Date.now();
  const seconds = Number(ageLimit[0].replace(/[^0-9]/g, ""));
  const age = Number(response.headers.get("Age") || "0");
  const date = Date.parse(response.headers.get("Date") || "");
  if (!Number.isSafeInteger(seconds) || !Number.isSafeInteger(age) || age < 0) return;
  const used = Math.max(Number.isFinite(date) ? now - date : 0, age * 1000 + now - started);
  const remaining = Math.min(seconds * 1000 - used, 10 * 60 * 1000);
  return remaining > 0 ? now + remaining : undefined;
}

async function lookupCover(isbn: string, url: string, key: string, automatic: boolean): Promise<LookupResult> {
  if (automatic) {
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!service) return { error: "El respaldo todavía no está configurado.", status: 503 };
    const budget = await fetch(url + "/rest/v1/rpc/reservar_consulta_google_books", {
      method: "POST",
      headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(5000),
    });
    if (!budget.ok) return { error: "No pudimos verificar el cupo.", status: 503 };
    if (!(await budget.json())) return { error: "Cupo temporal agotado.", status: 429 };
  }

  const lookup = new URL("https://www.googleapis.com/books/v1/volumes");
  lookup.searchParams.set("q", "isbn:" + isbn);
  lookup.searchParams.set("maxResults", "10");
  const started = Date.now();
  const result = await fetch(lookup, {
    headers: { "x-goog-api-key": key },
    signal: AbortSignal.timeout(8000),
  });
  if (!result.ok) return { error: "Google Books no está disponible en este momento.", status: 502 };

  const { items = [] }: { items?: Volume[] } = await result.json();
  let data: CoverResult = { coverUrl: null };
  for (const { id, volumeInfo } of items) {
    if (!id || !volumeInfo?.industryIdentifiers?.some(item => item.identifier === isbn)) continue;
    const image = volumeInfo.imageLinks?.thumbnail || volumeInfo.imageLinks?.smallThumbnail;
    if (!image) continue;
    const cover = new URL(image.replace(/^http:/, "https:"));
    if (cover.protocol !== "https:" ||
        !["books.google.com", "books.googleusercontent.com"].includes(cover.hostname)) continue;

    data = {
      coverUrl: cover.href,
      sourceUrl: "https://books.google.com/books?id=" + encodeURIComponent(id),
    };
    break;
  }

  const reuseUntil = reusableUntil(result, started);
  if (reuseUntil) {
    data.reuseUntil = reuseUntil;
    if (cached.size >= 256) {
      const oldest = cached.keys().next();
      if (!oldest.done) cached.delete(oldest.value);
    }
    cached.set(isbn, data);
    setTimeout(() => {
      if (cached.get(isbn) === data) cached.delete(isbn);
    }, Math.max(0, reuseUntil - Date.now()));
  }
  return { data };
}

async function reusableLookup(isbn: string, url: string, key: string, automatic: boolean) {
  const entry = cached.get(isbn);
  if (entry?.reuseUntil && entry.reuseUntil > Date.now()) return { data: entry };
  cached.delete(isbn);

  // La consulta manual tiene permisos y tratamiento del cupo distintos.
  const requestKey = (automatic ? "automatic:" : "manual:") + isbn;
  const active = pending.get(requestKey);
  if (active) return active;

  const ongoing = lookupCover(isbn, url, key, automatic).finally(() => pending.delete(requestKey));
  pending.set(requestKey, ongoing);
  return ongoing;
}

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

    } else {
      // La política de administradores solo deja ver el permiso de la propia cuenta.
      const permission = await fetch(url + "/rest/v1/administradores?select=usuario_id&limit=1", {
        headers: sessionHeaders, signal: AbortSignal.timeout(5000),
      });
      if (!permission.ok || !(await permission.json()).length) {
        return reply({ error: "Se requiere acceso a Administración." }, 403);
      }
    }

    const result = await reusableLookup(isbn, url, key, body?.fallback === true);
    return "data" in result ? reply(result.data) : reply({ error: result.error }, result.status);
  } catch {
    return reply({ error: "No pudimos consultar Google Books." }, 502);
  }
});
