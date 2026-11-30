import type Anthropic from "@anthropic-ai/sdk";
import { cargarAnio, cargarDeudas, construirDeudas, prioridadesDelPlan } from "../cargas";
import { contexto, leerTodo, mapaNombres } from "../datos";
import { anioDe, hoyISO, mesDe } from "../fechas";
import { costoEfectivoAnual, diagnosticar, planDeAbono, simularActual } from "../finanzas/analisis";
import { simularCompra } from "../finanzas/compra";
import { resumenAnual, saldosAhorro } from "../finanzas/resumen";
import { esPagoTarjeta, num, type ConceptoPresupuesto, type FondoAhorro, type MontoPresupuesto, type MovAhorro } from "../tipos";

type Ctx = Awaited<ReturnType<typeof contexto>>;
const r0 = (n: number) => Math.round(n);
const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Datos del hogar que usan las herramientas. Se cargan una vez por pregunta. */
export async function cargarDatosAsesor(ctx: Ctx) {
  const hoy = hoyISO();
  const anio = anioDe(hoy);
  const [{ estadosPrestamos, estadosTarjetas }, actual, anterior, conceptos, montos, fondos, movsAhorro] = await Promise.all([
    cargarDeudas(ctx),
    cargarAnio(ctx, anio),
    cargarAnio(ctx, anio - 1),
    leerTodo<ConceptoPresupuesto>(ctx.supabase, "presupuesto_conceptos"),
    leerTodo<MontoPresupuesto>(ctx.supabase, "presupuesto_montos", (q) => q.eq("anio", anio)),
    leerTodo<FondoAhorro>(ctx.supabase, "fondos_ahorro"),
    leerTodo<MovAhorro>(ctx.supabase, "ahorro_movimientos"),
  ]);
  const plan = prioridadesDelPlan(estadosPrestamos, estadosTarjetas);
  const deudas = construirDeudas(estadosPrestamos, estadosTarjetas);
  const meses = [
    ...resumenAnual(anio - 1, anterior.ingresos, anterior.gastos, anterior.ahorros, ctx.categorias).meses,
    ...resumenAnual(anio, actual.ingresos, actual.gastos, actual.ahorros, ctx.categorias).meses,
  ].filter((m) => m.ingresos > 0).slice(-3);
  const ingresoMensual = meses.length ? meses.reduce((s, m) => s + m.ingresos, 0) / meses.length : 0;
  return { ctx, hoy, anio, estadosPrestamos, estadosTarjetas, plan, deudas, actual, conceptos, montos, fondos, movsAhorro, ingresoMensual };
}
export type DatosAsesor = Awaited<ReturnType<typeof cargarDatosAsesor>>;

const sObj = (props: Record<string, unknown>) => ({
  type: "object" as const, properties: props, required: Object.keys(props), additionalProperties: false,
});

/** Definición de las herramientas (fija durante la conversación). */
export const HERRAMIENTAS: Anthropic.Beta.BetaTool[] = [
  {
    name: "estado_financiero",
    description: "Resumen del mes actual del hogar: ingresos, gastos, flujo neto, presupuesto planeado vs. gastado por categoría, y diagnóstico de deudas (deuda total, costo mensual en intereses y seguros, pagos mínimos frente al ingreso, uso de tarjetas, alertas), fondo de emergencia e ingreso mensual de referencia. Úsala para preguntas generales como “¿cómo voy?”.",
    input_schema: sObj({}),
    strict: true,
  },
  {
    name: "listar_tarjetas",
    description: "Lista las tarjetas de crédito con saldo, límite, disponible, uso, sobregiro, tasa, pago mínimo y programado, días de corte y pago, y su prioridad en el plan de deudas.",
    input_schema: sObj({}),
    strict: true,
  },
  {
    name: "listar_prestamos",
    description: "Lista los préstamos con saldo, cuota, tasa, costo real (tasa + seguros), próxima cuota, fecha de fin y su prioridad en el plan de deudas.",
    input_schema: sObj({}),
    strict: true,
  },
  {
    name: "simular_compra",
    description: "Simula una compra con una tarjeta: nuevo saldo, uso del límite, sobregiro, interés si no se paga completa al corte, meses para saldar, días al próximo corte y pago, impacto en el plan de deudas y en el presupuesto de la categoría, y otras tarjetas donde cabría sin sobregiro. Úsala siempre que pregunten por una compra.",
    input_schema: sObj({
      monto: { type: "number", description: "Monto de la compra (positivo)" },
      moneda: { type: "string", enum: ["DOP", "USD"] },
      tarjeta: { type: "string", description: "Nombre (o parte del nombre) o últimos 4 dígitos de la tarjeta" },
      categoria: { type: ["string", "null"], description: "Categoría de gasto del presupuesto, si se conoce (p. ej. Alimentación)" },
    }),
    strict: true,
  },
  {
    name: "plan_de_abono",
    description: "Con un monto de dinero disponible (abono único), dice a qué deudas ir según la estrategia recomendada: qué se saca del sobregiro, qué se salda, cuánto dinero mensual se libera, cuánto se ahorra en intereses, y qué deudas alcanzaría para saldar completas.",
    input_schema: sObj({ monto: { type: "number", description: "Dinero disponible para abonar, en RD$" } }),
    strict: true,
  },
  {
    name: "gastos_del_mes",
    description: "Gastos de un mes por categoría y los más grandes. Úsala para preguntas como “¿en qué se me fue el dinero?” o “¿por qué gasté más?”.",
    input_schema: sObj({
      mes: { type: ["string", "null"], description: "Mes en formato YYYY-MM; null = mes actual" },
      categoria: { type: ["string", "null"], description: "Filtrar por categoría; null = todas" },
    }),
    strict: true,
  },
];

function buscarTarjeta(d: DatosAsesor, texto: string) {
  const t = sinAcentos(texto).trim();
  const activas = d.estadosTarjetas.filter((e) => e.tarjeta.activa);
  const ultimos = t.match(/\d{4}/)?.[0];
  if (ultimos) {
    const porDigitos = activas.find((e) => (e.tarjeta as { ultimos4?: string | null }).ultimos4 === ultimos);
    if (porDigitos) return porDigitos;
  }
  const palabras = t.split(/\s+/).filter((p) => p.length > 1 && !["tarjeta", "credito", "de", "la", "mi"].includes(p));
  const puntaje = (nombre: string) => palabras.filter((p) => sinAcentos(nombre).includes(p)).length;
  const ordenadas = [...activas].sort((a, b) => puntaje(b.tarjeta.nombre) - puntaje(a.tarjeta.nombre));
  return ordenadas[0] && puntaje(ordenadas[0].tarjeta.nombre) > 0 ? ordenadas[0] : null;
}

export function ejecutarHerramienta(nombre: string, input: Record<string, unknown>, d: DatosAsesor): unknown {
  const { ctx } = d;
  const tasa = num(ctx.hogar.tasa_cambio_usd);
  const nCat = mapaNombres(ctx.categorias);
  const mesActual = mesDe(d.hoy);

  switch (nombre) {
    case "estado_financiero": {
      const r = resumenAnual(d.anio, d.actual.ingresos, d.actual.gastos, d.actual.ahorros, ctx.categorias).meses[mesActual - 1];
      const dx = diagnosticar(d.deudas, d.ingresoMensual, num(ctx.hogar.limite_deuda));
      const base = simularActual(d.deudas);
      const planeadoPorCat = new Map<string, number>();
      for (const c of d.conceptos) {
        const m = num(d.montos.find((x) => x.concepto_id === c.id && x.mes === mesActual)?.monto);
        planeadoPorCat.set(c.categoria_id, (planeadoPorCat.get(c.categoria_id) ?? 0) + m);
      }
      const gastadoPorCat = new Map<string, number>();
      for (const g of d.actual.gastos) {
        if (mesDe(g.fecha) !== mesActual || esPagoTarjeta(g)) continue;
        gastadoPorCat.set(g.categoria_id ?? "", (gastadoPorCat.get(g.categoria_id ?? "") ?? 0) + num(g.monto));
      }
      const saldos = saldosAhorro(d.fondos, d.movsAhorro);
      return {
        fecha_hoy: d.hoy,
        mes: { ingresos: r0(r.ingresos), gastos: r0(r.gastos), flujo_neto: r0(r.flujoNeto), ahorro: r0(r.ahorro), servicio_deuda: r0(r.servicioDeuda) },
        presupuesto_por_categoria: [...new Set([...planeadoPorCat.keys(), ...gastadoPorCat.keys()])]
          .map((id) => ({ categoria: nCat.get(id) ?? "Sin categoría", planeado: r0(planeadoPorCat.get(id) ?? 0), gastado: r0(gastadoPorCat.get(id) ?? 0) }))
          .filter((x) => x.planeado || x.gastado),
        ingreso_mensual_referencia: r0(d.ingresoMensual),
        deudas: {
          total: r0(dx.deudaTotal), costo_mensual_intereses_y_seguros: r0(dx.costoMensual), pagos_minimos_mes: r0(dx.pagosMinimos),
          pagos_sobre_ingreso: dx.pctPagos, uso_tarjetas: dx.utilizacionTarjetas, limite_deuda_sobre_ingreso: num(ctx.hogar.limite_deuda),
          meses_para_quedar_libre_pagando_minimos: base.mesLibre, alertas: dx.alertas.map((a) => a.texto),
          primeras_prioridades: d.plan.orden.slice(0, 5).map((p) => ({ deuda: d.deudas.find((x) => x.id === p.id)?.nombre, paso: p.paso, motivo: p.motivo })),
        },
        ahorros: d.fondos.map((f) => ({ fondo: f.nombre, saldo: r0(saldos.get(f.id)?.saldo ?? 0) })),
      };
    }
    case "listar_tarjetas":
      return d.estadosTarjetas.filter((e) => e.tarjeta.activa).map((e) => ({
        tarjeta: e.tarjeta.nombre, moneda: e.tarjeta.moneda, saldo: e.saldo, limite: e.limite, disponible: e.disponible,
        uso: e.utilizacion, sobregiro: e.sobregiro, tasa_anual: num(e.tarjeta.tasa_anual), pago_minimo: num(e.tarjeta.pago_minimo),
        pago_programado: num(e.tarjeta.pago_programado), dia_corte: e.tarjeta.dia_corte, dia_pago: e.tarjeta.dia_pago,
        interes_estimado_mes: e.interesEstimado, prioridad: d.plan.porId.get(e.tarjeta.id) ?? null,
      }));
    case "listar_prestamos":
      return d.estadosPrestamos.filter((e) => e.prestamo.activo && e.saldoActual > 0.5).map((e) => {
        const deuda = d.deudas.find((x) => x.id === e.prestamo.id);
        return {
          prestamo: `${e.prestamo.acreedor} – ${e.prestamo.descripcion}`, saldo: e.saldoActual, cuota: num(e.prestamo.cuota_total),
          tasa_anual: num(e.prestamo.tasa_anual), costo_real_anual: deuda ? costoEfectivoAnual(deuda) : null,
          proxima_cuota: e.proxima ? { fecha: e.proxima.fecha, monto: e.proxima.cuota } : null, termina: e.fechaFin,
          cuotas_restantes: e.cuotasRestantes, penalidad_pago_anticipado: num(e.prestamo.penalidad_pago_anticipado),
          alertas: e.alertas, prioridad: d.plan.porId.get(e.prestamo.id) ?? null,
        };
      });
    case "simular_compra": {
      const monto = Number(input.monto);
      if (!(monto > 0)) return { error: "El monto debe ser mayor que cero." };
      const e = buscarTarjeta(d, String(input.tarjeta ?? ""));
      if (!e) return { error: `No encontré la tarjeta “${input.tarjeta}”. Tarjetas: ${d.estadosTarjetas.map((x) => x.tarjeta.nombre).join(", ")}` };
      let presupuesto: { categoria: string; planeado: number; gastado: number } | null = null;
      if (input.categoria) {
        const cat = ctx.categorias.find((c) => c.tipo === "gasto" && sinAcentos(c.nombre).includes(sinAcentos(String(input.categoria))));
        if (cat) {
          const planeado = d.conceptos.filter((c) => c.categoria_id === cat.id)
            .reduce((s, c) => s + num(d.montos.find((x) => x.concepto_id === c.id && x.mes === mesActual)?.monto), 0);
          const gastado = d.actual.gastos.filter((g) => g.categoria_id === cat.id && mesDe(g.fecha) === mesActual && !esPagoTarjeta(g))
            .reduce((s, g) => s + num(g.monto), 0);
          presupuesto = { categoria: cat.nombre, planeado, gastado };
        }
      }
      return simularCompra({
        hoy: d.hoy, monto, moneda: input.moneda === "USD" ? "USD" : "DOP", tasaCambio: tasa,
        tarjeta: e, todas: d.estadosTarjetas, deudas: d.deudas, presupuesto,
      });
    }
    case "plan_de_abono": {
      const monto = Number(input.monto);
      if (!(monto > 0)) return { error: "El monto debe ser mayor que cero." };
      const p = planDeAbono(d.deudas, monto, { estrategia: "recomendada", extraMensual: 0, reinvertirLiberado: true });
      return {
        pasos: p.acciones.map((a) => ({ deuda: a.nombre, monto: a.aplicado, accion: a.saldada ? "saldar" : a.salioDeSobregiro ? "sacar del sobregiro" : "abonar", saldo_antes: a.saldoAntes, saldo_despues: a.saldoDespues, libera_al_mes: a.libera })),
        libera_total_al_mes: p.liberaTotal, ahorro_intereses: p.ahorroCostos, meses_menos: p.mesesMenos, sobrante: p.sobrante,
        alcanzaria_para_saldar_completas: p.alcanzaPara.map((x) => ({ deuda: x.nombre, necesita: x.monto, libera_al_mes: x.libera })),
        mas_cercana_si_no_alcanza: p.masCercana,
      };
    }
    case "gastos_del_mes": {
      const clave = typeof input.mes === "string" && /^\d{4}-\d{2}$/.test(input.mes) ? input.mes : d.hoy.slice(0, 7);
      const gastos = d.actual.gastos.filter((g) => g.fecha.startsWith(clave) && !esPagoTarjeta(g))
        .filter((g) => !input.categoria || sinAcentos(nCat.get(g.categoria_id ?? "") ?? "").includes(sinAcentos(String(input.categoria))));
      const porCat = new Map<string, number>();
      for (const g of gastos) porCat.set(nCat.get(g.categoria_id ?? "") ?? "Sin categoría", (porCat.get(nCat.get(g.categoria_id ?? "") ?? "Sin categoría") ?? 0) + num(g.monto));
      return {
        mes: clave,
        nota: clave.slice(0, 4) !== String(d.anio) ? "Solo hay datos cargados del año actual." : undefined,
        total: r0(gastos.reduce((s, g) => s + num(g.monto), 0)),
        por_categoria: [...porCat.entries()].sort((a, b) => b[1] - a[1]).map(([categoria, total]) => ({ categoria, total: r0(total) })),
        mas_grandes: [...gastos].sort((a, b) => num(b.monto) - num(a.monto)).slice(0, 10)
          .map((g) => ({ fecha: g.fecha, concepto: g.concepto, monto: num(g.monto), categoria: nCat.get(g.categoria_id ?? "") ?? null })),
      };
    }
    default:
      return { error: `Herramienta desconocida: ${nombre}` };
  }
}
