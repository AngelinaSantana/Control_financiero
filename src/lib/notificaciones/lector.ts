/**
 * Lee notificaciones de consumo de los bancos.
 * Primero con reglas (rápido y gratis); si no las reconoce, el servidor usa Claude.
 */

export interface NotificacionLeida {
  es_consumo: boolean;
  banco: string | null;
  tarjeta_texto: string | null;
  ultimos4: string | null;
  fecha: string | null;    // YYYY-MM-DD
  monto: number | null;
  moneda: "DOP" | "USD" | null;
  comercio: string | null;
  estatus: "aprobada" | "rechazada" | "reverso" | "otro";
}

export interface CorreoBanco { id: string; de: string; asunto: string; fecha?: string; texto: string }

const limpio = (s: string) => s.replace(/ /g, " ").replace(/[ \t]+/g, " ").replace(/\r/g, "");
const aNumero = (s: string) => Number(s.replace(/,/g, ""));

function fechaISO(dmy: string): string | null {
  const m = dmy.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mes < 1 || mes > 12 || d < 1 || d > 31) return null;
  return `${a}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function estatusDe(s: string): NotificacionLeida["estatus"] {
  const t = s.toLowerCase();
  if (/aprobad/.test(t)) return "aprobada";
  if (/rechazad|declinad|denegad/.test(t)) return "rechazada";
  if (/revers|anulad|devoluci/.test(t)) return "reverso";
  return "otro";
}

/**
 * Banco Popular Dominicano — "Notificación de Consumo":
 *   Gracias por utilizar su VISA ISI, terminada en 6785.
 *   Monto | Moneda | Fecha | Comercio | Estatus
 *   US$5.00 | Dólar estadounidense | 23/11/2026 | ANTHROPIC | Aprobada
 */
export function leerPopular(correo: CorreoBanco): NotificacionLeida | null {
  const texto = limpio(correo.texto);
  const deVerdad = /popularenlinea\.com/i.test(correo.de) || /banco popular/i.test(texto);
  if (!deVerdad) return null;
  if (!/consumo|transacci[oó]n/i.test(correo.asunto + " " + texto)) return null;

  const tarjeta = texto.match(/utilizar\s+su\s+(.+?),?\s+terminada\s+en\s+(\d{4})/i);
  // Tabla: puede venir en una línea (con espacios o tabuladores) o una celda por línea
  const tabla = texto.slice(texto.search(/Estatus/i) >= 0 ? texto.search(/Estatus/i) + 7 : 0);
  const monto = tabla.match(/(US\$|RD\$|USD|DOP)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const fecha = tabla.match(/\d{1,2}\/\d{1,2}\/\d{4}/);
  if (!monto || !fecha) return null;

  // Comercio: lo que hay entre la fecha y el estatus
  const despuesFecha = tabla.slice(tabla.indexOf(fecha[0]) + fecha[0].length);
  const est = despuesFecha.match(/\b(Aprobad[ao]|Rechazad[ao]|Declinad[ao]|Denegad[ao]|Reversad[ao]|Anulad[ao])\b/i);
  const comercio = (est ? despuesFecha.slice(0, est.index) : despuesFecha.split("\n").find((l) => l.trim()) ?? "")
    .replace(/\s+/g, " ").trim();
  if (!comercio) return null;

  const simbolo = monto[1].toUpperCase();
  const moneda: "DOP" | "USD" = simbolo.startsWith("US") || /d[oó]lar/i.test(tabla.slice(0, 200)) ? "USD" : "DOP";
  return {
    es_consumo: true,
    banco: "Banco Popular",
    tarjeta_texto: tarjeta ? tarjeta[1].trim() : null,
    ultimos4: tarjeta ? tarjeta[2] : texto.match(/terminada\s+en\s+(\d{4})/i)?.[1] ?? null,
    fecha: fechaISO(fecha[0]),
    monto: aNumero(monto[2]),
    moneda,
    comercio: comercio.slice(0, 120),
    estatus: est ? estatusDe(est[1]) : "aprobada",
  };
}

/** Intenta todas las reglas conocidas. Devuelve null si ninguna reconoce el correo. */
export function leerConReglas(correo: CorreoBanco): NotificacionLeida | null {
  for (const lector of [leerPopular]) {
    const r = lector(correo);
    if (r) return r;
  }
  return null;
}

/** Tarjeta del hogar que corresponde a la notificación: por últimos 4 dígitos o por nombre. */
export function tarjetaDeNotificacion(
  n: Pick<NotificacionLeida, "ultimos4" | "tarjeta_texto">,
  tarjetas: { id: string; nombre: string; ultimos4: string | null }[],
): string | null {
  if (n.ultimos4) {
    const porDigitos = tarjetas.filter((t) => t.ultimos4 === n.ultimos4);
    if (porDigitos.length === 1) return porDigitos[0].id;
  }
  if (n.tarjeta_texto) {
    const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const palabras = norm(n.tarjeta_texto).split(/\s+/).filter((p) => p.length > 2 && !["visa", "mastercard", "credito", "tarjeta"].includes(p));
    const candidatas = tarjetas.filter((t) => !t.ultimos4 && palabras.some((p) => norm(t.nombre).includes(p)));
    if (candidatas.length === 1) return candidatas[0].id;
  }
  return null;
}
