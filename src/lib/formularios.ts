/**
 * Utilidades compartidas por las Server Actions de formularios:
 * leer campos, validar, traducir errores de la base y volver con ?ok= / ?error=.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mensajeBase } from "@/lib/datos";

export const txt = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
export const opc = (fd: FormData, k: string) => txt(fd, k) || null;
export const numero = (fd: FormData, k: string) => {
  const v = txt(fd, k).replace(/,/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
export const req = (fd: FormData, k: string, etiqueta: string) => {
  const v = txt(fd, k);
  if (!v) throw new ErrorUsuario(`Falta ${etiqueta}`);
  return v;
};
export const reqNum = (fd: FormData, k: string, etiqueta: string) => {
  const v = numero(fd, k);
  if (v === null) throw new ErrorUsuario(`${etiqueta} debe ser un número`);
  return v;
};
export const pct = (fd: FormData, k: string) => {
  const v = numero(fd, k);
  return v === null ? null : v / 100;
};

export class ErrorUsuario extends Error {}

export function destino(fd: FormData, porDefecto = "/") {
  const v = txt(fd, "volver");
  return v.startsWith("/") ? v : porDefecto;
}

export function conParam(ruta: string, clave: string, valor: string, extra: Record<string, string> = {}) {
  const url = new URL(ruta, "http://x");
  for (const k of ["editar", "error", "ok", "sugerir", "nuevo"]) url.searchParams.delete(k);
  url.searchParams.set(clave, valor);
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
  return url.pathname + url.search;
}

export type Resultado = string | void | { mensaje: string; params: Record<string, string> };

/** Ejecuta la acción; ante error vuelve con ?error=, si no, con ?ok=. */
export async function ejecutar(fd: FormData, fn: () => Promise<Resultado>, porDefecto = "/") {
  const volver = destino(fd, porDefecto);
  let resultado: Resultado;
  try {
    resultado = await fn();
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect interno de Next
    const msg = e instanceof Error ? e.message : "Error inesperado";
    redirect(conParam(volver, "error", msg));
  }
  revalidatePath("/", "layout");
  if (resultado && typeof resultado === "object") redirect(conParam(volver, "ok", resultado.mensaje, resultado.params));
  redirect(conParam(volver, "ok", resultado || "Guardado"));
}

export function revisar<T extends { error: { message: string } | null }>(r: T): T {
  if (r.error) throw new Error(traducirError(r.error.message));
  return r;
}

export function traducirError(m: string) {
  if (m.includes("ultimos4") || m.includes("notif_")) return "Falta actualizar la base de datos: en Supabase → SQL Editor ejecuta supabase/migrations/0006_notificaciones.sql.";
  if (m.includes("pagado_con_tarjeta_id") || m.includes("penalidad_pago_anticipado")) return mensajeBase(m);
  if (m.includes("violates foreign key") || m.includes("restrict")) return "No se puede borrar: está en uso.";
  if (m.includes("duplicate key")) return "Ya existe un registro con ese nombre.";
  if (m.includes("Invalid login credentials")) return "Correo o contraseña incorrectos.";
  if (m.includes("Email not confirmed")) return "Confirma tu correo antes de entrar (revisa tu bandeja).";
  return m;
}
