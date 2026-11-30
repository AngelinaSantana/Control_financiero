import { describe, expect, it } from "vitest";
import { leerConReglas, tarjetaDeNotificacion } from "./lector";

const encabezado = `Estimado (a) ANGELINA SANTANA

Gracias por utilizar su VISA ISI, terminada en 6785.

A continuación le informamos el detalle de su transacción:
`;
const pie = `
En caso de requerir mayor información, puede comunicarse con nosotros llamando al 809-544-5555.
Atentamente,
Banco Popular Dominicano`;
const correo = (cuerpo: string) => ({ id: "m1", de: "Banco Popular <notificaciones@popularenlinea.com>", asunto: "Notificación de Consumo", texto: encabezado + cuerpo + pie });

describe("notificación del Banco Popular", () => {
  it("tabla en una sola línea", () => {
    const r = leerConReglas(correo("Monto Moneda Fecha Comercio Estatus\nUS$5.00 Dólar estadounidense 23/11/2026 ANTHROPIC Aprobada"));
    expect(r).toEqual({
      es_consumo: true, banco: "Banco Popular", tarjeta_texto: "VISA ISI", ultimos4: "6785",
      fecha: "2026-11-23", monto: 5, moneda: "USD", comercio: "ANTHROPIC", estatus: "aprobada",
    });
  });
  it("una celda por línea, en pesos, comercio de varias palabras", () => {
    const r = leerConReglas(correo("Monto\nMoneda\nFecha\nComercio\nEstatus\nRD$1,250.50\nPeso dominicano\n05/12/2026\nSUPERMERCADO NACIONAL\nAprobada"));
    expect(r).toMatchObject({ monto: 1250.5, moneda: "DOP", fecha: "2026-12-05", comercio: "SUPERMERCADO NACIONAL", estatus: "aprobada" });
  });
  it("con tabuladores y rechazada", () => {
    const r = leerConReglas(correo("Monto\tMoneda\tFecha\tComercio\tEstatus\nRD$800.00\tPeso dominicano\t01/12/2026\tUBER TRIP\tRechazada"));
    expect(r).toMatchObject({ monto: 800, comercio: "UBER TRIP", estatus: "rechazada" });
  });
  it("ignora correos del Popular que no son consumos", () => {
    expect(leerConReglas({ id: "x", de: "notificaciones@popularenlinea.com", asunto: "Tu estado de cuenta está listo", texto: "Tu estado de cuenta de noviembre ya está disponible." })).toBeNull();
  });
  it("no reconoce otros bancos (los lee Claude)", () => {
    expect(leerConReglas({ id: "y", de: "alertas@otrobanco.com", asunto: "Consumo", texto: "Consumo de RD$100 en X" })).toBeNull();
  });
});

describe("tarjeta de la notificación", () => {
  const tarjetas = [
    { id: "isi", nombre: "Tarjeta Credito ISI", ultimos4: null },
    { id: "bsc", nombre: "Tarjeta Credito BSC Pesos", ultimos4: "1234" },
  ];
  it("por últimos 4 dígitos", () => expect(tarjetaDeNotificacion({ ultimos4: "1234", tarjeta_texto: "VISA" }, tarjetas)).toBe("bsc"));
  it("por nombre si la tarjeta aún no tiene dígitos guardados", () => expect(tarjetaDeNotificacion({ ultimos4: "6785", tarjeta_texto: "VISA ISI" }, tarjetas)).toBe("isi"));
  it("no adivina si no hay pistas", () => expect(tarjetaDeNotificacion({ ultimos4: "9999", tarjeta_texto: "VISA ORO" }, tarjetas)).toBeNull());
});

describe("script de Gmail", () => {
  it("es JavaScript válido y trae la dirección y el token", async () => {
    const { scriptGmail } = await import("./script");
    const codigo = scriptGmail("https://ejemplo.vercel.app/api/notificaciones", "a".repeat(64));
    expect(() => new Function(codigo)).not.toThrow();
    expect(codigo).toContain('"https://ejemplo.vercel.app/api/notificaciones"');
    expect(codigo).toContain("popularenlinea.com");
  });
});
