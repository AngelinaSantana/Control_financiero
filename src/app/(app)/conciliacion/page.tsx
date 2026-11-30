import Link from "next/link";
import {
  asignarTarjeta, confirmarCoincidencia, confirmarTodas, deshacerNotificacion, ignorarNotificacion, registrarNotificacion,
} from "./acciones";
import { Dato, Encabezado, Insignia, Mensajes, Panel, SelectorMes, Vacio, leerMes } from "@/components/ui";
import { contexto, leerTodo, mapaNombres } from "@/lib/datos";
import { formatoFecha, iso, partes, rangoMes } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import { conceptoDe, patronDe } from "@/lib/importacion/propuestas";
import {
  conciliar, gastosSinNotificacion, type EstadoConciliacion, type GastoConciliable, type NotificacionRow,
} from "@/lib/notificaciones/conciliacion";
import { num, type Gasto, type Tarjeta } from "@/lib/tipos";

type SP = Record<string, string | undefined>;

const ESTADOS: Record<EstadoConciliacion, { texto: string; tono: "bueno" | "aviso" | "malo" | "normal" }> = {
  coincide: { texto: "Coincide · por confirmar", tono: "bueno" },
  diferencia: { texto: "Diferencia de monto", tono: "aviso" },
  sin_registrar: { texto: "No registrado", tono: "malo" },
  confirmada: { texto: "Confirmada", tono: "bueno" },
  registrada: { texto: "Registrada", tono: "bueno" },
  ignorada: { texto: "Ignorada", tono: "normal" },
  rechazada: { texto: "Rechazada por el banco", tono: "normal" },
};

const desplazar = (fecha: string, dias: number) => {
  const [a, m, d] = partes(fecha);
  const f = new Date(Date.UTC(a, m - 1, d + dias));
  return iso(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate());
};

export default async function Conciliacion({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await contexto();
  const { supabase, categorias, hogar } = ctx;
  const [anio, mes] = leerMes(sp.mes);
  const [desde, hasta] = rangoMes(anio, mes);
  const claveMes = `${anio}-${String(mes).padStart(2, "0")}`;
  const volver = `/conciliacion?mes=${claveMes}`;

  let notifs: NotificacionRow[] = [];
  let sinTabla = false;
  try {
    notifs = await leerTodo<NotificacionRow & Record<string, unknown>>(
      supabase, "notificaciones_consumo", (q) => q.gte("fecha", desde).lte("fecha", hasta), { columna: "fecha", asc: false },
    );
  } catch {
    sinTabla = true;
  }

  if (sinTabla) {
    return (
      <>
        <Encabezado titulo="Conciliación" subtitulo="Cuadra las notificaciones de consumo del banco con tus gastos" />
        <Panel titulo="Falta un paso">
          <p className="text-sm">Ejecuta <code>supabase/migrations/0006_notificaciones.sql</code> en Supabase → SQL Editor y recarga esta página.</p>
        </Panel>
      </>
    );
  }

  const [gastos, tarjetas, reglas] = await Promise.all([
    leerTodo<Gasto>(supabase, "gastos", (q) => q.gte("fecha", desplazar(desde, -3)).lte("fecha", desplazar(hasta, 3)), { columna: "fecha" }),
    leerTodo<Tarjeta>(supabase, "tarjetas", (q) => q.eq("activa", true), { columna: "nombre" }),
    leerTodo<{ patron: string; categoria_id: string | null }>(supabase, "reglas_importacion").catch(() => []),
  ]);
  const conciliables: GastoConciliable[] = gastos.filter((g) => !g.tarjeta_id && !g.prestamo_id);
  const tasa = num(hogar.tasa_cambio_usd);
  const { filas, gastosUsados } = conciliar(notifs, conciliables, tasa);
  const tarjetasConNotif = new Set(notifs.map((x) => x.tarjeta_id).filter(Boolean) as string[]);
  const sinNotificacion = gastosSinNotificacion(conciliables, gastosUsados, tarjetasConNotif, desde, hasta);

  const nTarjeta = mapaNombres(tarjetas);
  const nCat = mapaNombres(categorias);
  const reglaDe = new Map(reglas.map((r) => [r.patron, r.categoria_id]));
  const catGasto = categorias.filter((c) => c.tipo === "gasto");
  const cuenta = (e: EstadoConciliacion) => filas.filter((f) => f.estado === e).length;
  const sugeridas = filas.filter((f) => f.estado === "coincide" && f.gasto);
  const campo = "rounded-lg border border-borde bg-superficie px-2 py-1.5 text-sm";
  const botonP = "rounded-lg bg-marca px-3 py-1.5 text-sm font-semibold text-white hover:bg-marca-oscuro";
  const botonS = "rounded-lg border border-borde px-3 py-1.5 text-sm hover:bg-fondo";

  const Ocultos = ({ id }: { id: string }) => (<><input type="hidden" name="id" value={id} /><input type="hidden" name="volver" value={volver} /></>);

  return (
    <>
      <Encabezado titulo="Conciliación" subtitulo="Las notificaciones de consumo de tu correo, cuadradas con los gastos de la app">
        <SelectorMes ruta="/conciliacion" anio={anio} mes={mes} />
      </Encabezado>
      <Mensajes error={sp.error} ok={sp.ok} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Dato etiqueta="Notificaciones" valor={String(notifs.length)} />
        <Dato etiqueta="Coinciden" valor={String(cuenta("coincide") + cuenta("confirmada") + cuenta("registrada"))} detalle={`${cuenta("coincide")} por confirmar`} tono="bueno" />
        <Dato etiqueta="Por registrar" valor={String(cuenta("sin_registrar"))} tono={cuenta("sin_registrar") ? "malo" : "normal"} />
        <Dato etiqueta="Diferencias" valor={String(cuenta("diferencia"))} tono={cuenta("diferencia") ? "aviso" : "normal"} />
        <Dato etiqueta="Gastos sin notificación" valor={String(sinNotificacion.length)} />
      </div>

      {notifs.length === 0 ? (
        <Panel>
          <Vacio>
            No hay notificaciones de consumo en este mes. Para recibirlas, instala el script de Gmail en{" "}
            <Link href="/configuracion" className="font-semibold text-marca">Configuración</Link>.
          </Vacio>
        </Panel>
      ) : (
        <Panel
          titulo="Notificaciones del banco"
          className="mb-4"
          accion={sugeridas.length > 0 && (
            <form action={confirmarTodas}>
              <input type="hidden" name="volver" value={volver} />
              <input type="hidden" name="pares" value={sugeridas.map((f) => `${f.notificacion.id}:${f.gasto!.id}`).join(",")} />
              <button className={botonP}>Confirmar las {sugeridas.length} coincidencias</button>
            </form>
          )}
        >
          <ul className="divide-y divide-borde">
            {filas.map((f) => {
              const no = f.notificacion as NotificacionRow & { banco?: string | null; tarjeta_texto?: string | null; ultimos4?: string | null };
              const e = ESTADOS[f.estado];
              const sugerida = reglaDe.get(patronDe(no.comercio ?? "")) ?? "";
              return (
                <li key={no.id} className={`py-3 ${f.estado === "ignorada" || f.estado === "rechazada" ? "opacity-60" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold">{no.comercio ?? "Consumo"}</div>
                      <div className="text-xs text-tenue">
                        {formatoFecha(no.fecha)} · {no.tarjeta_id ? nTarjeta.get(no.tarjeta_id) : `${no.tarjeta_texto ?? "Tarjeta"} ${no.ultimos4 ? `•••• ${no.ultimos4}` : ""} (sin asignar)`}
                        {no.banco ? ` · ${no.banco}` : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold tabular-nums">{no.moneda === "USD" ? `US$${num(no.monto).toFixed(2)}` : dinero(num(no.monto))}</div>
                      {no.moneda === "USD" && <div className="text-xs text-tenue">≈ {dinero(f.montoRD)}</div>}
                    </div>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    <Insignia tono={e.tono}>{e.texto}</Insignia>
                    {f.gasto && (
                      <span className="text-tenue">
                        ↔ {f.gasto.concepto} · {formatoFecha(f.gasto.fecha)} · {dinero(num(f.gasto.monto))}
                        {f.diferencia ? <span className="text-aviso"> (diferencia {f.diferencia > 0 ? "+" : ""}{dinero(f.diferencia)})</span> : null}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    {(f.estado === "coincide" || f.estado === "diferencia") && f.gasto && (
                      <form action={confirmarCoincidencia}>
                        <Ocultos id={no.id} /><input type="hidden" name="gasto_id" value={f.gasto.id} />
                        <button className={botonP}>{f.estado === "coincide" ? "Confirmar" : "Es el mismo gasto"}</button>
                      </form>
                    )}
                    {(f.estado === "sin_registrar" || f.estado === "diferencia") && (
                      <form action={registrarNotificacion} className="flex flex-wrap items-end gap-2">
                        <Ocultos id={no.id} />
                        <input name="concepto" defaultValue={conceptoDe(no.comercio ?? "Consumo")} aria-label="Concepto" className={`${campo} w-44`} />
                        <select name="categoria_id" defaultValue={sugerida} aria-label="Categoría" className={campo}>
                          <option value="">Sin categoría</option>
                          {catGasto.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                        </select>
                        {!no.tarjeta_id && (
                          <select name="tarjeta_id" required defaultValue="" aria-label="Tarjeta" className={campo}>
                            <option value="" disabled>Tarjeta…</option>
                            {tarjetas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                          </select>
                        )}
                        <button className={f.estado === "sin_registrar" ? botonP : botonS}>{f.estado === "sin_registrar" ? "Registrar gasto" : "Registrar aparte"}</button>
                      </form>
                    )}
                    {!no.tarjeta_id && f.estado !== "ignorada" && (
                      <form action={asignarTarjeta} className="flex flex-wrap items-center gap-2">
                        <Ocultos id={no.id} />
                        <select name="tarjeta_id" defaultValue="" aria-label="Asignar tarjeta" className={campo}>
                          <option value="" disabled>Asignar tarjeta…</option>
                          {tarjetas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                        </select>
                        {no.ultimos4 && (
                          <label className="flex items-center gap-1 text-xs text-tenue">
                            <input type="checkbox" name="recordar" defaultChecked className="accent-marca" /> recordar •••• {no.ultimos4}
                          </label>
                        )}
                        <button className={botonS}>Asignar</button>
                      </form>
                    )}
                    {["coincide", "diferencia", "sin_registrar", "rechazada"].includes(f.estado) && (
                      <form action={ignorarNotificacion}><Ocultos id={no.id} /><button className="px-2 py-1.5 text-sm text-tenue hover:underline">Ignorar</button></form>
                    )}
                    {["confirmada", "registrada", "ignorada"].includes(f.estado) && (
                      <form action={deshacerNotificacion}><Ocultos id={no.id} /><button className="px-2 py-1.5 text-sm text-tenue hover:underline">Deshacer</button></form>
                    )}
                    {f.estado === "sin_registrar" && sugerida && <span className="text-xs text-marca">Categoría sugerida por lo que elegiste antes: {nCat.get(sugerida)}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {sinNotificacion.length > 0 && (
        <Panel titulo="Gastos con tarjeta sin notificación" className="mb-4">
          <p className="mb-2 text-sm text-tenue">Registrados en la app con una tarjeta que sí envía notificaciones, pero no llegó correo. Puede ser un error de monto o fecha, un consumo de otra tarjeta, o una notificación que no llegó.</p>
          <ul className="divide-y divide-borde text-sm">
            {sinNotificacion.map((g) => (
              <li key={g.id} className="flex justify-between gap-2 py-2">
                <span>{g.concepto} <span className="text-xs text-tenue">· {formatoFecha(g.fecha)} · {nTarjeta.get(g.pagado_con_tarjeta_id ?? "")}</span></span>
                <span className="tabular-nums">{dinero(num(g.monto))}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <p className="text-xs text-tenue">
        Una notificación coincide con un gasto si es de la misma tarjeta, la fecha está a ±3 días y el monto es igual (en dólares se tolera el redondeo de la tasa, RD${tasa} por US$).
        Al registrar, el gasto queda como compra con esa tarjeta y la app recuerda la categoría del comercio.
      </p>
    </>
  );
}
