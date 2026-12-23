import { timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2";

Deno.serve(async (request) => {
  if (request.method !== "POST") return Response.json({ error: "Método no permitido." }, { status: 405 });

  const secret = Deno.env.get("COVER_EMAIL_TEST_SECRET");
  const encoder = new TextEncoder();
  const supplied = encoder.encode(request.headers.get("x-cover-test-secret") ?? "");
  const expected = encoder.encode(secret ?? "");
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ error: "Acceso no autorizado." }, { status: 401 });
  }

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const recipient = Deno.env.get("COVER_EMAIL_TEST_TO");
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!apiKey || !recipient || !url || !key) {
    return Response.json({ error: "Falta configurar la función." }, { status: 500 });
  }

  const input = await request.json().catch(() => null);
  const title = typeof input?.titulo === "string" ? input.titulo.trim() : "";
  if (!title || title.length > 500) {
    return Response.json({ error: "Indicá el título del libro." }, { status: 400 });
  }

  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("obtener_aviso_portada_prueba", { p_titulo: title }).maybeSingle();
    if (error) return Response.json({ error: "No se pudo consultar el aviso." }, { status: 500 });
    if (!data) return Response.json({ error: "No hay un aviso pendiente para ese título." }, { status: 404 });

    const text = data.aprobada
      ? "Aprobamos la portada que sugeriste para «" + data.titulo + "» y ya está disponible en el catálogo."
      : "No aprobamos para el catálogo la portada que sugeriste para «" + data.titulo + "».\n\n"
        + "Motivo: " + data.fundamento + "\n\nPodés seguir usando tu portada en Mi biblioteca.";

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "cover-email-test/v1/" + data.ruta,
      },
      body: JSON.stringify({
        from: "QuéAhora? Lectores <onboarding@resend.dev>",
        to: [recipient],
        subject: "[Prueba] Revisamos tu sugerencia de portada",
        text,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return Response.json({ error: "Resend no aceptó el envío.", estado_proveedor: response.status }, { status: 502 });
    }

    return Response.json({ aceptado: true, modo: "prueba", titulo: data.titulo });
  } catch {
    return Response.json({ error: "No se pudo completar la prueba." }, { status: 502 });
  }
});
