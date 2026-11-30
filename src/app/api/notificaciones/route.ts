import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerConClaude } from "@/lib/notificaciones/claude";
import { leerConReglas, tarjetaDeNotificacion, type CorreoBanco } from "@/lib/notificaciones/lector";

/**
 * Recibe los correos de notificación que envía el script de Gmail.
 * No usa la sesión del usuario: se identifica el hogar con su token secreto.
 */
export const maxDuration = 60;

const Cuerpo = z.object({
  token: z.string().min(32).max(200),
  mensajes: z.array(z.object({
    id: z.string().min(1).max(200),
    de: z.string().max(500).default(""),
    asunto: z.string().max(500).default(""),
    fecha: z.string().max(60).optional(),
    texto: z.string().max(20000).default(""),
  })).max(100),
});

const MAX_CLAUDE_POR_ENVIO = 10;

export async function POST(request: Request) {
  let cuerpo: z.infer<typeof Cuerpo>;
  try {
    cuerpo = Cuerpo.parse(await request.json());
  } catch {
    return NextResponse.json({ ok: false, error: "Solicitud no válida" }, { status: 400 });
  }
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: ctx, error: errCtx } = await supabase.rpc("notif_contexto", {
    p_token: cuerpo.token,
    p_mensajes: cuerpo.mensajes.map((m) => m.id),
  });
  if (errCtx) {
    const sinTabla = /notif_contexto|does not exist|schema cache/i.test(errCtx.message);
    return NextResponse.json(
      { ok: false, error: sinTabla ? "Falta ejecutar la migración 0006_notificaciones.sql en Supabase" : "Token no válido" },
      { status: sinTabla ? 503 : 401 },
    );
  }
  const tarjetas = (ctx?.tarjetas ?? []) as { id: string; nombre: string; ultimos4: string | null }[];
  const existentes = new Set<string>(ctx?.existentes ?? []);

  const filas: Record<string, unknown>[] = [];
  let usosClaude = 0;
  let noConsumos = 0;
  const reintentar: string[] = [];
  for (const m of cuerpo.mensajes) {
    if (existentes.has(m.id)) continue;
    const correo: CorreoBanco = { id: m.id, de: m.de, asunto: m.asunto, fecha: m.fecha, texto: m.texto };
    let leida = leerConReglas(correo);
    let leidoCon = "reglas";
    if (!leida && usosClaude < MAX_CLAUDE_POR_ENVIO) {
      usosClaude++;
      leida = await leerConClaude(correo);
      leidoCon = "claude";
    }
    if (!leida) { reintentar.push(m.id); continue; } // el script lo volverá a enviar
    if (!leida.es_consumo) { noConsumos++; continue; }
    filas.push({
      mensaje_id: m.id,
      remitente: m.de,
      asunto: m.asunto,
      recibido_en: m.fecha ?? null,
      banco: leida.banco,
      tarjeta_texto: leida.tarjeta_texto,
      ultimos4: leida.ultimos4,
      tarjeta_id: tarjetaDeNotificacion(leida, tarjetas),
      fecha: leida.fecha ?? (m.fecha ? m.fecha.slice(0, 10) : null),
      monto: leida.monto,
      moneda: leida.moneda ?? "DOP",
      comercio: leida.comercio,
      estatus: leida.estatus,
      leido_con: leidoCon,
      texto: m.texto.slice(0, 3000),
    });
  }

  if (filas.length) {
    const { error } = await supabase.rpc("notif_guardar", { p_token: cuerpo.token, p_filas: filas });
    if (error) return NextResponse.json({ ok: false, error: "No se pudo guardar" }, { status: 500 });
  }
  // El script marca como enviados los correos aceptados (incluidos los que no eran consumos)
  return NextResponse.json({ ok: true, guardadas: filas.length, no_consumos: noConsumos, leidas_con_claude: usosClaude, reintentar });
}
