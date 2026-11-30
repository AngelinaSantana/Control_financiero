import { describe, expect, it } from "vitest";
import type { Tarjeta } from "../tipos";
import type { Deuda } from "./analisis";
import { proximaFecha, simularCompra } from "./compra";
import { estadoTarjeta } from "./tarjetas";

const tarjeta = (x: Partial<Tarjeta> & { id: string }): Tarjeta => ({
  nombre: x.id, persona_id: null, moneda: "DOP", limite: 52000, tasa_anual: 0.4, dia_corte: 10, dia_pago: 5,
  pago_minimo: 3581.74, pago_programado: 5000, saldo_referencia: 0, fecha_referencia: "2026-11-01", activa: true, ...x,
});
const isi = estadoTarjeta(tarjeta({ id: "isi", nombre: "ISI", saldo_referencia: 47896 }), [], [], 60.95);
const acap = estadoTarjeta(tarjeta({ id: "acap", nombre: "ACAP Pesos", limite: 68000, saldo_referencia: 10000, tasa_anual: 0.6, dia_corte: 20 }), [], [], 60.95);
const popular = estadoTarjeta(tarjeta({ id: "pop", nombre: "Popular Gold", limite: 100000, saldo_referencia: 5000, tasa_anual: 0.3, dia_corte: 25 }), [], [], 60.95);
const deudas: Deuda[] = [
  { id: "isi", nombre: "ISI", tipo: "tarjeta", saldo: 47896, tasaAnual: 0.4, pagoMinimo: 5000, seguroMensual: 0, limite: 52000, penalidad: 0 },
  { id: "acap", nombre: "ACAP Pesos", tipo: "tarjeta", saldo: 10000, tasaAnual: 0.6, pagoMinimo: 5000, seguroMensual: 0, limite: 68000, penalidad: 0 },
];

describe("próxima fecha de corte o pago", () => {
  it("este mes si aún no llega, si no el siguiente", () => {
    expect(proximaFecha("2026-11-30", 10)).toEqual({ fecha: "2026-12-10", dias: 10 });
    expect(proximaFecha("2026-11-05", 10)).toEqual({ fecha: "2026-11-10", dias: 5 });
    expect(proximaFecha("2026-02-10", 31)?.fecha).toBe("2026-02-28");
  });
});

describe("simular una compra", () => {
  const r = simularCompra({
    hoy: "2026-11-30", monto: 35000, moneda: "DOP", tasaCambio: 60.95, tarjeta: isi, todas: [isi, acap, popular], deudas,
    presupuesto: { categoria: "Hogar", planeado: 10000, gastado: 2000 },
  });
  it("calcula el nuevo saldo y el sobregiro", () => {
    expect(r.despues.saldo).toBe(82896);
    expect(r.despues.sobregiro).toBe(30896);
    expect(r.alertas.join(" ")).toContain("sobregiro");
  });
  it("calcula el interés de un mes si se financia (35,000 × 40 % ÷ 12)", () => {
    expect(r.interesMensualSiSeFinancia).toBeCloseTo(1166.67, 1);
  });
  it("alarga el plan de deudas y lo encarece", () => {
    expect(r.plan.mesesLibreDespues!).toBeGreaterThan(r.plan.mesesLibreAntes!);
    expect(r.plan.costoExtra).toBeGreaterThan(0);
  });
  it("avisa si te pasas del presupuesto", () => {
    expect(r.presupuesto?.despues).toBe(37000);
    expect(r.alertas.join(" ")).toContain("presupuesto de Hogar");
  });
  it("sugiere otras tarjetas donde cabe sin sobregiro, la de menor tasa primero", () => {
    expect(r.alternativas.map((a) => a.tarjeta)).toEqual(["Popular Gold", "ACAP Pesos"]);
    expect(r.alternativas[0].diasAlCorte).toBe(25);
  });
  it("compra en dólares con tarjeta en pesos se convierte", () => {
    const usd = simularCompra({ hoy: "2026-11-30", monto: 100, moneda: "USD", tasaCambio: 60.95, tarjeta: acap, todas: [acap], deudas });
    expect(usd.despues.saldo).toBe(16095);
  });
});
