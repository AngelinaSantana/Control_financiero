"use server";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { hayClaveClaude, mensajeErrorClaude, OPCIONES_CLAUDE } from "@/lib/claude";
import { contexto, leerTodo } from "@/lib/datos";
import { hoyISO } from "@/lib/fechas";
import { aRD } from "@/lib/numeros";
import { num, type Tarjeta } from "@/lib/tipos";
import { buscarPorNombre, interpretarFrase, type ContextoFrase, type MovimientoDictado } from "@/lib/voz";

export type RespuestaDictado =
  | { ok: true; movimiento: MovimientoDictado; fuente: "claude" | "reglas"; aviso?: string }
  | { ok: false; error: string };

const Esquema = z.object({
  tipo: z.enum(["gasto", "ingreso"]),
  fecha: z.string().describe("YYYY-MM-DD"),
  monto: z.number().nullable().describe("Monto positivo en la moneda indicada; null si no se dijo"),
  moneda: z.enum(["DOP", "USD"]),
  concepto: z.string().describe("Descripción corta, con mayúscula inicial, sin el monto ni la tarjeta"),
  categoria: z.string().nullable().describe("Nombre exacto de una categoría de la lista, o null"),
  persona: z.string().nullable().describe("Nombre exacto de una persona de la lista si se menciona, o null"),
  tarjeta: z.string().nullable().describe("Nombre exacto de la tarjeta con la que se pagó, o null si fue en efectivo o no se dijo"),
  notas: z.string().nullable(),
});

/**
 * Convierte una frase dicha o escrita ("Gasté 1,500 en el súper con la Visa") en un
 * movimiento para precargar el formulario. No guarda nada: el usuario revisa y confirma.
 * Usa Claude si está configurado; si no (o si falla), reglas sencillas.
 */
export async function interpretarMovimiento(texto: string, preferida: "gastos" | "ingresos"): Promise<RespuestaDictado> {
  const frase = texto.trim();
  if (!frase) return { ok: false, error: "Di o escribe el movimiento, por ejemplo: “Gasté 1,500 en el súper con la Visa”." };
  if (frase.length > 500) return { ok: false, error: "La frase es demasiado larga: describe un solo movimiento." };

  const { supabase, hogar, personas, categorias, miPersonaId } = await contexto();
  const tarjetas = await leerTodo<Tarjeta>(supabase, "tarjetas", (q) => q.eq("activa", true), { columna: "nombre" });
  const ctx: ContextoFrase = {
    hoy: hoyISO(),
    tasa: num(hogar.tasa_cambio_usd),
    miPersonaId,
    personas: personas.map((p) => ({ id: p.id, nombre: p.nombre })),
    tarjetas: tarjetas.map((t) => ({ id: t.id, nombre: t.nombre })),
    categorias: categorias.map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo })),
  };
  const porReglas = (aviso?: string): RespuestaDictado => ({ ok: true, movimiento: interpretarFrase(frase, ctx, preferida), fuente: "reglas", aviso });

  if (!hayClaveClaude()) return porReglas();
  try {
    const r = await new Anthropic().beta.messages.parse({
      ...OPCIONES_CLAUDE,
      max_tokens: 4000,
      output_config: { effort: "low", format: betaZodOutputFormat(Esquema) },
      system:
        "Conviertes una frase dictada en español dominicano en un movimiento de un presupuesto familiar. " +
        "Usa solo nombres de las listas dadas (categoría, persona, tarjeta) o null. 'Ayer', 'el lunes', etc. son relativos a la fecha de hoy. " +
        "'Pesos' o sin moneda = DOP; 'dólares', 'US$' = USD. Montos dictados como '1.500' o '1,500' son mil quinientos. " +
        "Es ingreso si dice que cobró, recibió o le pagaron; si no queda claro, usa el tipo sugerido.",
      messages: [{
        role: "user",
        content:
          `Hoy es ${ctx.hoy}. Tipo sugerido: ${preferida === "gastos" ? "gasto" : "ingreso"}.\n` +
          `Categorías de gasto: ${ctx.categorias.filter((c) => c.tipo === "gasto").map((c) => c.nombre).join(", ")}.\n` +
          `Categorías de ingreso: ${ctx.categorias.filter((c) => c.tipo === "ingreso").map((c) => c.nombre).join(", ")}.\n` +
          `Personas: ${ctx.personas.map((p) => p.nombre).join(", ")}.\n` +
          `Tarjetas: ${ctx.tarjetas.map((t) => t.nombre).join(", ") || "ninguna"}.\n` +
          `<frase>${frase}</frase>`,
      }],
    });
    const d = r.parsed_output;
    if (r.stop_reason === "refusal" || !d) return porReglas();

    const tabla = d.tipo === "ingreso" ? "ingresos" : "gastos";
    const cats = ctx.categorias.filter((c) => c.tipo === (tabla === "gastos" ? "gasto" : "ingreso"));
    const reglas = interpretarFrase(frase, ctx, tabla);
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(d.fecha) ? d.fecha : reglas.fecha;
    const notaUSD = d.moneda === "USD" && d.monto !== null ? `US$${d.monto.toFixed(2)} a ${ctx.tasa}` : null;
    return {
      ok: true,
      fuente: "claude",
      movimiento: {
        tabla,
        fecha,
        monto: d.monto === null ? reglas.monto : aRD(Math.abs(d.monto), d.moneda, ctx.tasa),
        concepto: d.concepto.trim().slice(0, 120) || reglas.concepto,
        categoria_id: buscarPorNombre(d.categoria, cats)?.id ?? reglas.categoria_id,
        persona_id: buscarPorNombre(d.persona, ctx.personas)?.id ?? reglas.persona_id,
        pagado_con_tarjeta_id: tabla === "gastos" ? buscarPorNombre(d.tarjeta, ctx.tarjetas)?.id ?? null : null,
        notas: [notaUSD, d.notas?.trim()].filter(Boolean).join(" · ") || null,
      },
    };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect de Next (sesión vencida)
    const mensaje = mensajeErrorClaude(e);
    console.error("interpretarMovimiento", mensaje ?? e);
    return porReglas(mensaje ? `Claude no respondió (${mensaje}); se interpretó con reglas simples.` : undefined);
  }
}
