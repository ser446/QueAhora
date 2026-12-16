import { timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2";

const encoder = new TextEncoder();

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Método no permitido." }, { status: 405 });
  }

  const sharedSecret = Deno.env.get("TELEGRAM_ALERT_SECRET");
  const supplied = encoder.encode(request.headers.get("x-alert-secret") ?? "");
  const expected = encoder.encode(sharedSecret ?? "");
  if (!sharedSecret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ error: "Acceso no autorizado." }, { status: 401 });
  }

  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID");
  const url = Deno.env.get("SUPABASE_URL");
  const databaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!token || !chatId || !url || !databaseKey) {
    return Response.json({ error: "Falta configurar la función." }, { status: 500 });
  }

  try {
    const supabase = createClient(url, databaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.rpc("contar_pendientes_alerta_admin").single();
    if (error || !data) {
      return Response.json({ error: "No se pudieron consultar los pendientes." }, { status: 500 });
    }

    const { altas_pendientes: altas, portadas_pendientes: portadas } = data as {
      altas_pendientes: number;
      portadas_pendientes: number;
    };
    if (altas === 0 && portadas === 0) return Response.json({ enviado: false, altas, portadas });

    const response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: [
          "QuéAhora? Lectores · Pendientes de Administración",
          "Altas manuales por revisar: " + altas,
          "Portadas sugeridas por revisar: " + portadas,
        ].join("\n"),
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok || !(await response.json()).ok) {
      return Response.json({ error: "Telegram no confirmó el envío." }, { status: 502 });
    }

    return Response.json({ enviado: true, altas, portadas });
  } catch {
    return Response.json({ error: "No se pudo completar el aviso." }, { status: 502 });
  }
});
