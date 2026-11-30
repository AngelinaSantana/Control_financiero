import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { CorreoBanco, NotificacionLeida } from "./lector";

const Esquema = z.object({
  es_consumo: z.boolean().describe("true solo si el correo notifica una compra, consumo, cargo o retiro con tarjeta"),
  banco: z.string().nullable(),
  tarjeta_texto: z.string().nullable().describe("Nombre de la tarjeta, p. ej. VISA ISI"),
  ultimos4: z.string().nullable().describe("Últimos 4 dígitos de la tarjeta"),
  fecha: z.string().nullable().describe("YYYY-MM-DD"),
  monto: z.number().nullable(),
  moneda: z.enum(["DOP", "USD"]).nullable(),
  comercio: z.string().nullable(),
  estatus: z.enum(["aprobada", "rechazada", "reverso", "otro"]),
});

/** Lee con Claude una notificación que las reglas no reconocen. Devuelve null si falla. */
export async function leerConClaude(correo: CorreoBanco): Promise<NotificacionLeida | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const r = await new Anthropic().beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(Esquema) },
      system:
        "Extraes datos de notificaciones de consumo de bancos de República Dominicana. Las fechas vienen como día/mes/año: conviértelas a YYYY-MM-DD. " +
        "El monto siempre positivo. moneda USD si dice US$, USD o dólares; si no, DOP. Si el correo no es la notificación de un consumo con tarjeta, es_consumo = false.",
      messages: [{
        role: "user",
        content: `<correo>\nDe: ${correo.de}\nAsunto: ${correo.asunto}\n\n${correo.texto.slice(0, 6000)}\n</correo>`,
      }],
    });
    if (r.stop_reason === "refusal") return null;
    return r.parsed_output ?? null;
  } catch (e) {
    console.error("leerConClaude", e instanceof Error ? e.message : e);
    return null;
  }
}
