import { describe, expect, it } from "vitest";
import { buscarPorNombre, interpretarFrase, leerMonto, textoParaLeer, unirTranscripcion, type ContextoFrase } from "./voz";
import { aRD, normalizarTexto, redondear, sinAcentos } from "./numeros";
import { dmyAISO, sumarDias } from "./fechas";

const ctx: ContextoFrase = {
  hoy: "2026-12-10",
  tasa: 63.5,
  miPersonaId: "p-ange",
  personas: [{ id: "p-ange", nombre: "Angelina" }, { id: "p-fer", nombre: "Fernando" }],
  tarjetas: [
    { id: "t-visa", nombre: "Visa Popular" },
    { id: "t-ps", nombre: "Pricesmart BHD" },
    { id: "t-isi", nombre: "ISI Gold" },
  ],
  categorias: [
    { id: "c-super", nombre: "Supermercado", tipo: "gasto" },
    { id: "c-comb", nombre: "Combustible", tipo: "gasto" },
    { id: "c-luz", nombre: "Luz", tipo: "gasto" },
    { id: "c-salud", nombre: "Salud y farmacia", tipo: "gasto" },
    { id: "c-sal", nombre: "Salario", tipo: "ingreso" },
    { id: "c-otros", nombre: "Otros ingresos", tipo: "ingreso" },
  ],
};

describe("utilidades compartidas", () => {
  it("redondea, quita acentos y convierte a RD$", () => {
    expect(redondear(1234.5678)).toBe(1234.57);
    expect(redondear(2.345, 1)).toBe(2.3);
    expect(sinAcentos("Préstamo Ñame")).toBe("Prestamo Name");
    expect(normalizarTexto("Conciliación")).toBe("conciliacion");
    expect(aRD(10, "USD", 63.5)).toBe(635);
    expect(aRD(10, "DOP", 63.5)).toBe(10);
    expect(aRD(10, "USD", 0)).toBe(10);
  });
  it("suma días y lee fechas día/mes/año", () => {
    expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(dmyAISO("Fecha: 5/12/2026 10:22")).toBe("2026-12-05");
    expect(dmyAISO("31/13/2026")).toBeNull();
  });
});

describe("leerMonto", () => {
  it.each([
    ["gasté 1,500 en el súper", 1500],
    ["1.500 pesos", 1500],
    ["RD$2,350.75", 2350.75],
    ["450.50", 450.5],
    ["5 mil pesos", 5000],
    ["mil pesos de luz", 1000],
    ["12,345,678", 12345678],
    ["sin monto", null],
  ])("%s → %s", (texto, esperado) => {
    expect(leerMonto(texto)).toBe(esperado);
  });
});

describe("interpretarFrase (sin Claude)", () => {
  it("gasto con tarjeta y categoría por comercio", () => {
    const m = interpretarFrase("Gasté 1,500 en el súper con la Visa", ctx);
    expect(m).toMatchObject({
      tabla: "gastos", fecha: "2026-12-10", monto: 1500, concepto: "Súper",
      categoria_id: "c-super", pagado_con_tarjeta_id: "t-visa", persona_id: "p-ange", notas: null,
    });
  });
  it("ayer, en dólares y con otra persona", () => {
    const m = interpretarFrase("Fernando pagó ayer 20 dólares de gasolina con la Pricesmart", ctx);
    expect(m.fecha).toBe("2026-12-09");
    expect(m.monto).toBe(1270);
    expect(m.notas).toBe("US$20.00 a 63.5");
    expect(m.persona_id).toBe("p-fer");
    expect(m.pagado_con_tarjeta_id).toBe("t-ps");
    expect(m.categoria_id).toBe("c-comb");
  });
  it("ingreso por el verbo, aunque esté en la pestaña de gastos", () => {
    const m = interpretarFrase("Me pagaron el salario de 45,000", ctx, "gastos");
    expect(m).toMatchObject({ tabla: "ingresos", monto: 45000, categoria_id: "c-sal", pagado_con_tarjeta_id: null });
  });
  it("en efectivo no asigna tarjeta y conserva el concepto", () => {
    const m = interpretarFrase("compré medicinas en la farmacia por 850 en efectivo", ctx);
    expect(m.pagado_con_tarjeta_id).toBeNull();
    expect(m.categoria_id).toBe("c-salud");
    expect(m.monto).toBe(850);
    expect(m.concepto.toLowerCase()).toContain("medicinas");
  });
  it("conserva 'con' dentro del concepto y quita solo la tarjeta", () => {
    const m = interpretarFrase("pan con queso 300 con la ISI", ctx);
    expect(m.concepto).toBe("Pan con queso");
    expect(m.pagado_con_tarjeta_id).toBe("t-isi");
  });
  it("sin monto ni pistas usa la pestaña preferida y un concepto genérico", () => {
    const m = interpretarFrase("anota un gasto", ctx, "ingresos");
    expect(m.monto).toBeNull();
    expect(m.tabla).toBe("gastos");
    expect(m.concepto).toBe("Gasto");
  });
});

describe("textoParaLeer", () => {
  it("quita el formato y dice los montos", () => {
    const t = textoParaLeer("**Recomendación**\n- Paga RD$12,500 a la Visa · luego US$40\n1. Saldo: RD$5,000 → RD$0");
    expect(t).toBe("Recomendación\nPaga 12,500 pesos a la Visa, luego 40 dólares\n1. Saldo: 5,000 pesos a 0 pesos");
  });
});

describe("buscarPorNombre", () => {
  it("encuentra por nombre exacto o parcial, sin acentos", () => {
    expect(buscarPorNombre("supermercado", ctx.categorias)?.id).toBe("c-super");
    expect(buscarPorNombre("Salud", ctx.categorias)?.id).toBe("c-salud");
    expect(buscarPorNombre("Pricesmart", ctx.tarjetas)?.id).toBe("t-ps");
    expect(buscarPorNombre(null, ctx.tarjetas)).toBeNull();
    expect(buscarPorNombre("Banreservas", ctx.tarjetas)).toBeNull();
  });
});

describe("unirTranscripcion", () => {
  it("computadora: cada trozo es nuevo", () => {
    expect(unirTranscripcion(["Quiero comprar una nevera", " de 35,000 con la ISI"])).toBe("Quiero comprar una nevera de 35,000 con la ISI");
  });
  it("Android: cada trozo repite lo anterior", () => {
    expect(unirTranscripcion(["quiero", "quiero comprar", "quiero comprar una nevera", "Quiero comprar una nevera de 35,000"]))
      .toBe("Quiero comprar una nevera de 35,000");
  });
  it("ignora vacíos y repetidos", () => {
    expect(unirTranscripcion(["", "cómo voy", "  ", "como voy", "este mes"])).toBe("cómo voy este mes");
  });
});
