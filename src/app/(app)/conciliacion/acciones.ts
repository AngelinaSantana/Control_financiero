"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { contexto } from "@/lib/datos";
import { partes } from "@/lib/fechas";
import { conceptoDe, patronDe } from "@/lib/importacion/propuestas";
import { montoNotificacionRD } from "@/lib/notificaciones/conciliacion";
import { num } from "@/lib/tipos";

const txt = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function volverCon(fd: FormData, clave: "ok" | "error", mensaje: string): never {
  const v = txt(fd, "volver");
  const url = new URL(v.startsWith("/") ? v : "/conciliacion", "http://x");
  url.searchParams.delete("ok");
  url.searchParams.delete("error");
  url.searchParams.set(clave, mensaje);
  redirect(url.pathname + url.search);
}

async function ejecutar(fd: FormData, fn: () => Promise<string>) {
  let mensaje: string;
  try {
    mensaje = await fn();
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    volverCon(fd, "error", e instanceof Error ? e.message : "Error inesperado");
  }
  revalidatePath("/", "layout");
  volverCon(fd, "ok", mensaje);
}

const revisar = <T extends { error: { message: string } | null }>(r: T) => {
  if (r.error) throw new Error(r.error.message);
  return r;
};

/** Crea el gasto a partir de la notificación (compra con tarjeta) y recuerda la categoría del comercio. */
export async function registrarNotificacion(fd: FormData) {
  await ejecutar(fd, async () => {
    const { supabase, hogarId, hogar, miPersonaId } = await contexto();
    const { data: no } = revisar(await supabase.from("notificaciones_consumo").select("*").eq("id", txt(fd, "id")).single());
    if (!no) throw new Error("No se encontró la notificación");
    const tarjetaId = txt(fd, "tarjeta_id") || no.tarjeta_id;
    if (!tarjetaId) throw new Error("Elige la tarjeta del consumo");
    const { data: tarjeta } = await supabase.from("tarjetas").select("persona_id").eq("id", tarjetaId).maybeSingle();
    const categoria = txt(fd, "categoria_id") || null;
    const tasa = num(hogar.tasa_cambio_usd);
    const fecha = String(no.fecha ?? new Date().toISOString().slice(0, 10));
    const { data: gasto } = revisar(await supabase.from("gastos").insert({
      hogar_id: hogarId,
      fecha,
      concepto: txt(fd, "concepto") || conceptoDe(no.comercio ?? "Consumo con tarjeta"),
      monto: montoNotificacionRD(no, tasa),
      categoria_id: categoria,
      persona_id: tarjeta?.persona_id ?? miPersonaId,
      tipo: "Variable",
      quincena: partes(fecha)[2] <= 15 ? "Q1" : "Q2",
      pagado_con_tarjeta_id: tarjetaId,
      notas: `Desde notificación${no.banco ? ` de ${no.banco}` : ""}${no.moneda === "USD" ? ` · US$${num(no.monto).toFixed(2)} a ${tasa}` : ""}`,
    }).select("id").single());
    revisar(await supabase.from("notificaciones_consumo").update({ estado: "registrada", gasto_id: gasto!.id, tarjeta_id: tarjetaId }).eq("id", no.id));
    // Recordar la categoría para este comercio (la misma memoria que la importación de PDF)
    const patron = patronDe(no.comercio ?? "");
    if (patron && categoria) {
      await supabase.from("reglas_importacion").upsert(
        { hogar_id: hogarId, patron, accion: "gasto_tarjeta", categoria_id: categoria, updated_at: new Date().toISOString() },
        { onConflict: "hogar_id,patron" },
      );
    }
    return "Gasto registrado";
  });
}

/** Enlaza la notificación con el gasto que ya existía. */
export async function confirmarCoincidencia(fd: FormData) {
  await ejecutar(fd, async () => {
    const { supabase } = await contexto();
    revisar(await supabase.from("notificaciones_consumo").update({ estado: "coincide", gasto_id: txt(fd, "gasto_id") }).eq("id", txt(fd, "id")));
    return "Coincidencia confirmada";
  });
}

/** Confirma de una vez todas las coincidencias sugeridas (pares id:gasto_id). */
export async function confirmarTodas(fd: FormData) {
  await ejecutar(fd, async () => {
    const { supabase } = await contexto();
    const pares = txt(fd, "pares").split(",").map((p) => p.split(":")).filter((p) => p.length === 2 && p[0] && p[1]);
    for (const [id, gastoId] of pares) {
      revisar(await supabase.from("notificaciones_consumo").update({ estado: "coincide", gasto_id: gastoId }).eq("id", id).eq("estado", "pendiente"));
    }
    return `${pares.length} coincidencia(s) confirmada(s)`;
  });
}

export async function ignorarNotificacion(fd: FormData) {
  await ejecutar(fd, async () => {
    const { supabase } = await contexto();
    revisar(await supabase.from("notificaciones_consumo").update({ estado: "ignorada", gasto_id: null }).eq("id", txt(fd, "id")));
    return "Notificación ignorada";
  });
}

/** Vuelve a dejarla pendiente (el gasto creado, si lo hubo, no se borra). */
export async function deshacerNotificacion(fd: FormData) {
  await ejecutar(fd, async () => {
    const { supabase } = await contexto();
    revisar(await supabase.from("notificaciones_consumo").update({ estado: "pendiente", gasto_id: null }).eq("id", txt(fd, "id")));
    return "Vuelve a estar pendiente";
  });
}

/** Asigna la tarjeta y, si se pide, guarda sus últimos 4 dígitos para las próximas. */
export async function asignarTarjeta(fd: FormData) {
  await ejecutar(fd, async () => {
    const { supabase } = await contexto();
    const id = txt(fd, "id");
    const tarjetaId = txt(fd, "tarjeta_id");
    if (!tarjetaId) throw new Error("Elige una tarjeta");
    const { data: no } = revisar(await supabase.from("notificaciones_consumo").select("ultimos4").eq("id", id).single());
    revisar(await supabase.from("notificaciones_consumo").update({ tarjeta_id: tarjetaId }).eq("id", id));
    if (fd.get("recordar") === "on" && no?.ultimos4) {
      revisar(await supabase.from("tarjetas").update({ ultimos4: no.ultimos4 }).eq("id", tarjetaId));
      // Las demás pendientes con esos dígitos también
      revisar(await supabase.from("notificaciones_consumo").update({ tarjeta_id: tarjetaId }).eq("ultimos4", no.ultimos4).is("tarjeta_id", null));
      return `Tarjeta asignada y guardados los dígitos ${no.ultimos4}`;
    }
    return "Tarjeta asignada";
  });
}
