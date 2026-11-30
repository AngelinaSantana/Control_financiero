"use server";

import Anthropic from "@anthropic-ai/sdk";
import { cargarDatosAsesor, ejecutarHerramienta, HERRAMIENTAS } from "@/lib/asesor/herramientas";
import { contexto } from "@/lib/datos";

export interface MensajeChat { rol: "usuario" | "asesor"; texto: string }
export type RespuestaAsesor = { ok: true; texto: string } | { ok: false; error: string };

// El prompt de sistema y las herramientas no cambian durante la conversación
// (la API exige que el inicio de la conversación sea idéntico entre mensajes).
const SISTEMA = `Eres el asesor financiero de un hogar en República Dominicana, dentro de la app "Control Financiero Familiar".
Hablas en español dominicano, claro y cercano, en pocas frases y con viñetas cuando ayude. Montos en RD$ (o US$ si aplica).

Reglas:
- Usa SIEMPRE las herramientas para obtener números: nunca inventes saldos, tasas ni fechas. Si una herramienta no tiene el dato, dilo.
- Para cualquier pregunta sobre una compra, usa simular_compra y explica: cómo queda la tarjeta (sobregiro, uso del límite), lo que cuesta si no se paga completa al corte, el efecto en el plan de deudas y en el presupuesto, y si otra tarjeta conviene más (o si es mejor esperar o ahorrar antes).
- Para "¿qué pago primero?" o dinero disponible, usa plan_de_abono. La estrategia del hogar es: 1) sacar tarjetas del sobregiro, 2) saldar lo que libera mucho dinero mensual si alcanza, 3) el resto por costo real (tasa + seguros), 4) deudas sin interés al final.
- Da una recomendación concreta al final ("Mi recomendación: …"). Señala riesgos sin alarmar.
- Si te faltan datos (monto, tarjeta), pregunta lo mínimo necesario.
- Son sugerencias basadas en los datos de la app, no asesoría profesional; menciónalo solo si la decisión es grande.`;

const MAX_RONDAS = 8;

export async function preguntarAsesor(historial: MensajeChat[], pregunta: string): Promise<RespuestaAsesor> {
  try {
    if (!process.env.ANTHROPIC_API_KEY) return { ok: false, error: "Falta configurar la clave de Claude (ANTHROPIC_API_KEY) en Vercel." };
    const texto = pregunta.trim();
    if (!texto) return { ok: false, error: "Escribe tu pregunta." };
    if (texto.length > 2000) return { ok: false, error: "La pregunta es demasiado larga." };

    const ctx = await contexto();
    const datos = await cargarDatosAsesor(ctx);
    const cliente = new Anthropic();

    // Turnos anteriores solo como texto (sin bloques de razonamiento: así no hay nada
    // que el control de historial de la API pueda invalidar). Se limita a los últimos 20.
    const mensajes: Anthropic.Beta.BetaMessageParam[] = historial.slice(-20).map((m) => ({
      role: m.rol === "usuario" ? "user" : "assistant",
      content: m.texto,
    }));
    mensajes.push({ role: "user", content: `(Hoy es ${datos.hoy}.) ${texto}` });

    for (let ronda = 0; ronda < MAX_RONDAS; ronda++) {
      const r = await cliente.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: SISTEMA,
        tools: HERRAMIENTAS,
        messages: mensajes,
      });

      if (r.stop_reason === "refusal") return { ok: false, error: "No puedo ayudar con esa pregunta." };
      // Dentro de la misma pregunta, la respuesta completa se agrega tal cual (con su razonamiento)
      mensajes.push({ role: "assistant", content: r.content as Anthropic.Beta.BetaContentBlockParam[] });

      const usos = r.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (r.stop_reason !== "tool_use" || usos.length === 0) {
        const respuesta = r.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
          .map((b) => b.text).join("\n").trim();
        if (r.stop_reason === "max_tokens" && !respuesta) return { ok: false, error: "La respuesta fue demasiado larga. Intenta una pregunta más concreta." };
        return { ok: true, texto: respuesta || "No tengo una respuesta para eso." };
      }

      // Todas las herramientas pedidas, en un solo mensaje de resultados
      mensajes.push({
        role: "user",
        content: usos.map((u) => {
          try {
            return { type: "tool_result" as const, tool_use_id: u.id, content: JSON.stringify(ejecutarHerramienta(u.name, (u.input ?? {}) as Record<string, unknown>, datos)) };
          } catch (e) {
            return { type: "tool_result" as const, tool_use_id: u.id, is_error: true, content: e instanceof Error ? e.message : "Error al calcular" };
          }
        }),
      });
    }
    return { ok: false, error: "La pregunta necesitó demasiados cálculos. Intenta dividirla en partes." };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect de Next (sesión vencida)
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, error: "La clave de API de Claude no es válida. Revisa ANTHROPIC_API_KEY en Vercel." };
    if (e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: "La cuenta de Claude no tiene permiso o no tiene saldo (platform.claude.com → Billing)." };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "Claude está recibiendo muchas solicitudes. Espera un minuto." };
    if (e instanceof Anthropic.BadRequestError && /credit|balance/i.test(e.message)) return { ok: false, error: "La cuenta de Claude no tiene saldo. Recarga en platform.claude.com → Billing." };
    if (e instanceof Anthropic.APIError) return { ok: false, error: `Error de Claude (${e.status ?? "red"}): ${e.message}` };
    console.error("preguntarAsesor", e);
    return { ok: false, error: "Ocurrió un error inesperado. Intenta de nuevo." };
  }
}
