import { diasEntre } from "../fechas";
import { redondear as r2 } from "../numeros";
import { aRD } from "../numeros";

/**
 * Cuadre entre las notificaciones del banco y los gastos de la app.
 * Una notificación coincide con un gasto si es de la misma tarjeta (o el gasto no
 * dice tarjeta), la fecha está a ±3 días y el monto es igual (en US$ se tolera el
 * redondeo de la tasa: 2 %). Si la tarjeta y la fecha cuadran pero el monto difiere
 * hasta 15 %, se marca como diferencia.
 */

export interface NotificacionRow {
  id: string;
  fecha: string | null;
  monto: number | string | null;
  moneda: "DOP" | "USD" | null;
  comercio: string | null;
  tarjeta_id: string | null;
  estatus: "aprobada" | "rechazada" | "reverso" | "otro";
  estado: "pendiente" | "registrada" | "coincide" | "ignorada";
  gasto_id: string | null;
}

export interface GastoConciliable {
  id: string;
  fecha: string;
  monto: number | string;
  concepto: string;
  pagado_con_tarjeta_id?: string | null;
}

export type EstadoConciliacion =
  | "coincide"        // sugerida: encontramos el gasto
  | "diferencia"      // mismo consumo probable, monto distinto
  | "sin_registrar"   // no hay gasto: registrar
  | "confirmada"      // el usuario la enlazó con un gasto
  | "registrada"      // se creó el gasto desde la notificación
  | "ignorada"
  | "rechazada";      // el banco la rechazó: no hay nada que registrar

export interface FilaConciliacion {
  notificacion: NotificacionRow;
  estado: EstadoConciliacion;
  montoRD: number;
  gasto: GastoConciliable | null;
  diferencia: number;   // gasto − notificación, en RD$
}

const n = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? 0 : Number(v));

export function montoNotificacionRD(no: Pick<NotificacionRow, "monto" | "moneda">, tasa: number) {
  return aRD(n(no.monto), no.moneda, tasa);
}

export function conciliar(notificaciones: NotificacionRow[], gastos: GastoConciliable[], tasa: number) {
  const porId = new Map(gastos.map((g) => [g.id, g]));
  const usados = new Set(notificaciones.map((x) => x.gasto_id).filter(Boolean) as string[]);
  const filas: FilaConciliacion[] = [];

  // Primero las que el usuario ya resolvió
  for (const no of notificaciones) {
    const montoRD = montoNotificacionRD(no, tasa);
    if (no.estado === "registrada" || no.estado === "coincide") {
      const g = no.gasto_id ? porId.get(no.gasto_id) ?? null : null;
      filas.push({ notificacion: no, estado: no.estado === "registrada" ? "registrada" : "confirmada", montoRD, gasto: g, diferencia: g ? r2(n(g.monto) - montoRD) : 0 });
    } else if (no.estado === "ignorada") {
      filas.push({ notificacion: no, estado: "ignorada", montoRD, gasto: null, diferencia: 0 });
    }
  }

  // Luego las pendientes, buscando el mejor gasto disponible
  const pendientes = notificaciones
    .filter((x) => x.estado === "pendiente")
    .sort((a, b) => (a.fecha ?? "").localeCompare(b.fecha ?? ""));
  for (const no of pendientes) {
    const montoRD = montoNotificacionRD(no, tasa);
    if (no.estatus === "rechazada") {
      filas.push({ notificacion: no, estado: "rechazada", montoRD, gasto: null, diferencia: 0 });
      continue;
    }
    const tolerancia = no.moneda === "USD" ? Math.max(1, montoRD * 0.02) : 0.5;
    const candidatos = gastos
      .filter((g) => !usados.has(g.id) && no.fecha && Math.abs(diasEntre(no.fecha, g.fecha)) <= 3)
      .filter((g) => !no.tarjeta_id || !g.pagado_con_tarjeta_id || g.pagado_con_tarjeta_id === no.tarjeta_id)
      .map((g) => ({ g, dif: Math.abs(n(g.monto) - montoRD), dias: Math.abs(diasEntre(no.fecha!, g.fecha)) }))
      .sort((a, b) => a.dif - b.dif || a.dias - b.dias);

    const exacto = candidatos.find((c) => c.dif <= tolerancia);
    const parecido = candidatos.find((c) =>
      c.dias <= 1 && no.tarjeta_id && c.g.pagado_con_tarjeta_id === no.tarjeta_id && c.dif <= montoRD * 0.15);
    const elegido = exacto ?? parecido;
    if (elegido) usados.add(elegido.g.id);
    filas.push({
      notificacion: no,
      estado: exacto ? "coincide" : parecido ? "diferencia" : "sin_registrar",
      montoRD,
      gasto: elegido?.g ?? null,
      diferencia: elegido ? r2(n(elegido.g.monto) - montoRD) : 0,
    });
  }

  filas.sort((a, b) => (b.notificacion.fecha ?? "").localeCompare(a.notificacion.fecha ?? ""));
  return { filas, gastosUsados: usados };
}

/**
 * Gastos con tarjeta que no tienen notificación: solo de tarjetas que sí envían
 * notificaciones (las que aparecen en alguna) y dentro del período revisado.
 */
export function gastosSinNotificacion(
  gastos: GastoConciliable[],
  usados: Set<string>,
  tarjetasConNotificaciones: Set<string>,
  desde: string,
  hasta: string,
) {
  return gastos.filter((g) =>
    !usados.has(g.id) && g.pagado_con_tarjeta_id && tarjetasConNotificaciones.has(g.pagado_con_tarjeta_id) &&
    g.fecha >= desde && g.fecha <= hasta);
}
