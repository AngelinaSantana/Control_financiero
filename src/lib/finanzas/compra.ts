import { partes, iso, diasEnMes, diasEntre } from "../fechas";
import { mesesParaSaldar, type EstadoTarjeta } from "./tarjetas";
import { simular, type Deuda } from "./analisis";

/**
 * "¿Qué pasa si hago esta compra con esta tarjeta?"
 * Todo en RD$ salvo lo que se indica en la moneda de la tarjeta.
 */

export interface ResultadoCompra {
  tarjeta: string;
  moneda: "DOP" | "USD";
  montoEnMonedaTarjeta: number;
  antes: { saldo: number; disponible: number; utilizacion: number | null; sobregiro: number };
  despues: { saldo: number; disponible: number; utilizacion: number | null; sobregiro: number };
  /** Interés de un mes si la compra no se paga completa al corte. */
  interesMensualSiSeFinancia: number;
  /** Meses para saldar la tarjeta con el pago programado, antes y después (null = sin pago; Infinity = no alcanza). */
  mesesParaSaldar: { antes: number | null; despues: number | null };
  /** Días hasta el próximo corte y hasta el próximo pago (si la tarjeta los tiene). */
  proximoCorte: { fecha: string; dias: number } | null;
  proximoPago: { fecha: string; dias: number } | null;
  /** Impacto en el plan de deudas con la estrategia recomendada, sin dinero extra. */
  plan: { mesesLibreAntes: number | null; mesesLibreDespues: number | null; costoExtra: number };
  presupuesto: { categoria: string; planeado: number; gastado: number; despues: number } | null;
  alertas: string[];
  alternativas: { tarjeta: string; disponible: number; tasaAnual: number; diasAlCorte: number | null; motivo: string }[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Próxima fecha (hoy o después) para un día del mes, ajustando a fin de mes. */
export function proximaFecha(hoy: string, dia: number | null): { fecha: string; dias: number } | null {
  if (!dia) return null;
  const [a, m, d] = partes(hoy);
  const enMes = (aa: number, mm: number) => iso(aa, mm, Math.min(dia, diasEnMes(aa, mm)));
  let fecha = enMes(a, m);
  if (Math.min(dia, diasEnMes(a, m)) < d) fecha = m === 12 ? enMes(a + 1, 1) : enMes(a, m + 1);
  return { fecha, dias: diasEntre(hoy, fecha) };
}

export function simularCompra(entrada: {
  hoy: string;
  monto: number;
  moneda: "DOP" | "USD";
  tasaCambio: number;
  tarjeta: EstadoTarjeta;
  todas: EstadoTarjeta[];
  deudas: Deuda[];
  presupuesto?: { categoria: string; planeado: number; gastado: number } | null;
}): ResultadoCompra {
  const { tarjeta: e, hoy, tasaCambio } = entrada;
  const t = e.tarjeta;
  const montoRD = entrada.moneda === "USD" ? entrada.monto * (tasaCambio || 1) : entrada.monto;
  const montoTarjeta = r2(montoRD / e.aRD);

  const despuesSaldo = r2(e.saldo + montoTarjeta);
  const sobregiroDespues = r2(Math.max(despuesSaldo - e.limite, 0));
  const tasaMensual = e.tasaMensual;

  // Plan de deudas: misma deuda con el saldo aumentado
  const conCompra = entrada.deudas.some((d) => d.id === t.id)
    ? entrada.deudas.map((d) => (d.id === t.id ? { ...d, saldo: d.saldo + montoRD } : d))
    : [...entrada.deudas, {
        id: t.id, nombre: t.nombre, tipo: "tarjeta" as const, saldo: montoRD, tasaAnual: e.tasaMensual * 12,
        pagoMinimo: e.pagoPlaneado * e.aRD, seguroMensual: 0, limite: e.limite * e.aRD, penalidad: 0,
      }];
  const op = { estrategia: "recomendada" as const, extraMensual: 0, abonoInicial: 0, reinvertirLiberado: true };
  const antesPlan = simular(entrada.deudas, op);
  const despuesPlan = simular(conCompra, op);

  const alertas: string[] = [];
  if (sobregiroDespues > 0) alertas.push(`La tarjeta quedaría en sobregiro por ${sobregiroDespues.toFixed(2)} (${t.moneda === "USD" ? "US$" : "RD$"}): cargos extra y daño al historial.`);
  else if (e.limite > 0 && despuesSaldo / e.limite > 0.8) alertas.push("La tarjeta quedaría por encima del 80 % de su límite.");
  if (e.pagoPlaneado > 0 && mesesParaSaldar(despuesSaldo, e.pagoPlaneado, tasaMensual) === Infinity) {
    alertas.push("Con el pago programado actual la tarjeta ya no bajaría: el pago no cubriría los intereses.");
  }
  const pres = entrada.presupuesto
    ? { ...entrada.presupuesto, despues: r2(entrada.presupuesto.gastado + montoRD) }
    : null;
  if (pres && pres.planeado > 0 && pres.despues > pres.planeado) {
    alertas.push(`Te pasarías del presupuesto de ${pres.categoria} por RD$${Math.round(pres.despues - pres.planeado).toLocaleString("es-DO")}.`);
  }

  // Otras tarjetas donde cabe sin sobregiro: menor tasa, más disponible y corte más lejano primero
  const alternativas = entrada.todas
    .filter((x) => x.tarjeta.id !== t.id && x.tarjeta.activa && x.limite > 0)
    .map((x) => {
      const disponibleRD = (x.limite - x.saldo) * x.aRD;
      const corte = proximaFecha(hoy, x.tarjeta.dia_corte);
      return { x, disponibleRD, corte };
    })
    .filter(({ disponibleRD }) => disponibleRD >= montoRD)
    .sort((a, b) => a.x.tasaMensual - b.x.tasaMensual || b.disponibleRD - a.disponibleRD)
    .slice(0, 3)
    .map(({ x, disponibleRD, corte }) => ({
      tarjeta: x.tarjeta.nombre,
      disponible: r2(disponibleRD),
      tasaAnual: r2(x.tasaMensual * 12),
      diasAlCorte: corte?.dias ?? null,
      motivo: `Le caben RD$${Math.round(disponibleRD).toLocaleString("es-DO")} sin sobregiro, tasa ${(x.tasaMensual * 1200).toFixed(0)} %${corte ? `, corte en ${corte.dias} días` : ""}.`,
    }));

  return {
    tarjeta: t.nombre,
    moneda: t.moneda,
    montoEnMonedaTarjeta: montoTarjeta,
    antes: { saldo: r2(e.saldo), disponible: r2(e.limite - e.saldo), utilizacion: e.utilizacion, sobregiro: e.sobregiro },
    despues: {
      saldo: despuesSaldo,
      disponible: r2(e.limite - despuesSaldo),
      utilizacion: e.limite > 0 ? despuesSaldo / e.limite : null,
      sobregiro: sobregiroDespues,
    },
    interesMensualSiSeFinancia: r2(montoTarjeta * tasaMensual * e.aRD),
    mesesParaSaldar: {
      antes: mesesParaSaldar(e.saldo, e.pagoPlaneado, tasaMensual),
      despues: mesesParaSaldar(despuesSaldo, e.pagoPlaneado, tasaMensual),
    },
    proximoCorte: proximaFecha(hoy, t.dia_corte),
    proximoPago: proximaFecha(hoy, t.dia_pago),
    plan: {
      mesesLibreAntes: antesPlan.mesLibre,
      mesesLibreDespues: despuesPlan.mesLibre,
      costoExtra: antesPlan.mesLibre !== null && despuesPlan.mesLibre !== null ? r2(despuesPlan.totalCostos - antesPlan.totalCostos) : 0,
    },
    presupuesto: pres,
    alertas,
    alternativas,
  };
}
