const rd = new Intl.NumberFormat("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const entero = new Intl.NumberFormat("es-DO", { maximumFractionDigits: 0 });
const corto = new Intl.NumberFormat("es-DO", { notation: "compact", maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat("es-DO", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

const simbolo = (moneda: "DOP" | "USD" = "DOP") => (moneda === "USD" ? "US$" : "RD$");

/** RD$1,234.56 (o US$ si la moneda es USD). */
export function dinero(n: number, moneda: "DOP" | "USD" = "DOP"): string {
  return `${n < 0 ? "-" : ""}${simbolo(moneda)}${rd.format(Math.abs(n))}`;
}

/** RD$1,235 — sin decimales, para resúmenes y simulaciones. */
export function dineroEntero(n: number, moneda: "DOP" | "USD" = "DOP"): string {
  return `${n < 0 ? "-" : ""}${simbolo(moneda)}${entero.format(Math.abs(Math.round(n)))}`;
}

/** 1,234.56 */
export function numero(n: number): string {
  return rd.format(n);
}

/** 1,235 */
export function numeroEntero(n: number): string {
  return entero.format(Math.round(n));
}

/** 1.2 M, 950 k — para ejes de gráficas. */
export function compacto(n: number): string {
  return corto.format(n);
}

export function porcentaje(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return pct.format(n);
}
