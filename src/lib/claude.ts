/**
 * Ajustes y mensajes comunes para todas las llamadas a Claude
 * (estados de cuenta, notificaciones, asesor y gastos por voz).
 */
import Anthropic from "@anthropic-ai/sdk";

export const MODELO_CLAUDE = "claude-opus-5-5";

/** Opciones que comparten todas las llamadas: respaldo automático si el modelo no está disponible. */
export const OPCIONES_CLAUDE = {
  model: MODELO_CLAUDE,
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
} satisfies Pick<Anthropic.Beta.MessageCreateParamsNonStreaming, "model" | "betas" | "fallbacks">;

export const FALTA_CLAVE_CLAUDE = "Falta configurar la clave de Claude (ANTHROPIC_API_KEY) en Vercel.";

export const hayClaveClaude = () => Boolean(process.env.ANTHROPIC_API_KEY);

/**
 * Traduce un error de la API de Claude a un mensaje para el usuario.
 * Devuelve null si no es un error de la API (para que quien llama decida).
 */
export function mensajeErrorClaude(e: unknown): string | null {
  if (e instanceof Anthropic.AuthenticationError) return "La clave de API de Claude no es válida. Revisa ANTHROPIC_API_KEY en Vercel.";
  if (e instanceof Anthropic.PermissionDeniedError) return "La cuenta de Claude no tiene permiso o no tiene saldo. Revisa platform.claude.com → Billing.";
  if (e instanceof Anthropic.RateLimitError) return "Claude está recibiendo muchas solicitudes. Espera un minuto y vuelve a intentar.";
  if (e instanceof Anthropic.BadRequestError && /credit|balance/i.test(e.message)) {
    return "La cuenta de Claude no tiene saldo. Recarga en platform.claude.com → Billing.";
  }
  if (e instanceof Anthropic.APIError) return `Error de Claude (${e.status ?? "red"}): ${e.message}`;
  return null;
}
