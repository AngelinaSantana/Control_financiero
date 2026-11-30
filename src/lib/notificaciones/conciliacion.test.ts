import { describe, expect, it } from "vitest";
import { conciliar, gastosSinNotificacion, type GastoConciliable, type NotificacionRow } from "./conciliacion";

const no = (x: Partial<NotificacionRow> & { id: string }): NotificacionRow => ({
  fecha: "2026-11-05", monto: 1000, moneda: "DOP", comercio: "X", tarjeta_id: "isi", estatus: "aprobada", estado: "pendiente", gasto_id: null, ...x,
});
const ga = (x: Partial<GastoConciliable> & { id: string }): GastoConciliable => ({ fecha: "2026-11-05", monto: 1000, concepto: "x", pagado_con_tarjeta_id: "isi", ...x });

describe("conciliación de notificaciones con gastos", () => {
  const notifs = [
    no({ id: "n1", monto: 6432.1, comercio: "SUPERMERCADO NACIONAL" }),
    no({ id: "n2", monto: 350, comercio: "UBER", fecha: "2026-11-08" }),
    no({ id: "n3", monto: 1010, comercio: "FARMACIA", fecha: "2026-11-10" }),
    no({ id: "n4", monto: 5, moneda: "USD", comercio: "ANTHROPIC", fecha: "2026-11-23" }),
    no({ id: "n5", monto: 800, estatus: "rechazada" }),
    no({ id: "n6", monto: 2000, estado: "ignorada" }),
    no({ id: "n7", monto: 400, estado: "registrada", gasto_id: "g7" }),
  ];
  const gastos = [
    ga({ id: "g1", monto: 6432.1, fecha: "2026-11-06", concepto: "Supermercado" }),
    ga({ id: "g3", monto: 1100, fecha: "2026-11-10", concepto: "Farmacia" }),
    ga({ id: "g4", monto: 305.5, fecha: "2026-11-24", concepto: "Claude", pagado_con_tarjeta_id: null }),
    ga({ id: "g7", monto: 400, concepto: "Netflix" }),
    ga({ id: "g8", monto: 999, fecha: "2026-11-15", concepto: "Ropa" }),
    ga({ id: "g9", monto: 350, fecha: "2026-11-08", concepto: "Uber BSC", pagado_con_tarjeta_id: "bsc" }),
  ];
  const { filas, gastosUsados } = conciliar(notifs, gastos, 60.95);
  const estado = (id: string) => filas.find((f) => f.notificacion.id === id)!;

  it("mismo monto, fecha cercana y misma tarjeta → coincide", () => {
    expect(estado("n1")).toMatchObject({ estado: "coincide", gasto: { id: "g1" } });
  });
  it("no la cuadra con un gasto de OTRA tarjeta", () => {
    expect(estado("n2").estado).toBe("sin_registrar");
  });
  it("misma tarjeta y fecha pero monto distinto → diferencia", () => {
    expect(estado("n3")).toMatchObject({ estado: "diferencia", diferencia: 90 });
  });
  it("en dólares tolera el redondeo de la tasa (5 × 60.95 = 304.75 ≈ 305.50)", () => {
    expect(estado("n4")).toMatchObject({ estado: "coincide", montoRD: 304.75, gasto: { id: "g4" } });
  });
  it("respeta lo rechazado, ignorado y ya registrado", () => {
    expect(estado("n5").estado).toBe("rechazada");
    expect(estado("n6").estado).toBe("ignorada");
    expect(estado("n7")).toMatchObject({ estado: "registrada", gasto: { id: "g7" } });
  });
  it("lista los gastos con tarjeta que no tienen notificación", () => {
    const sin = gastosSinNotificacion(gastos, gastosUsados, new Set(["isi"]), "2026-11-01", "2026-11-30");
    expect(sin.map((g) => g.id)).toEqual(["g8"]);
  });
});
