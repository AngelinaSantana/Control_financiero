/** Utilidades numéricas y de texto compartidas por toda la app. */

/** Redondea a 2 decimales (o a los que se indiquen). */
export function redondear(n: number, decimales = 2): number {
  const f = 10 ** decimales;
  return Math.round(n * f) / f;
}

/** Quita acentos y diéresis: "Préstamo" → "Prestamo". */
export const sinAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Texto para comparar: sin acentos y en minúsculas. */
export const normalizarTexto = (s: string) => sinAcentos(s).toLowerCase();

/** Lleva un monto a RD$ con la tasa del hogar (los US$ se multiplican por la tasa). */
export function aRD(monto: number, moneda: "DOP" | "USD" | null | undefined, tasa: number): number {
  return redondear(moneda === "USD" ? monto * (tasa || 1) : monto);
}
