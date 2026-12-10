/**
 * Lógica de voz que no depende del navegador (se prueba con Vitest):
 * - textoParaLeer: deja una respuesta lista para leerla en voz alta.
 * - interpretarFrase: convierte "Gasté 1,500 en el súper con la Visa" en un movimiento,
 *   con reglas sencillas (se usa si Claude no está disponible).
 */
import { sumarDias } from "./fechas";
import { aRD, normalizarTexto } from "./numeros";

/** Quita el formato markdown y escribe los montos como se dicen ("RD$1,500" → "1,500 pesos"). */
export function textoParaLeer(texto: string): string {
  return texto
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-•*]\s+/gm, "")
    .replace(/^\s*(\d+)[.)]\s+/gm, "$1. ")
    .replace(/RD\$\s?(-?[\d,]+(?:\.\d+)?)/g, "$1 pesos")
    .replace(/US\$\s?(-?[\d,]+(?:\.\d+)?)/g, "$1 dólares")
    .replace(/\s*·\s*/g, ", ")
    .replace(/→/g, " a ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export interface Opcion { id: string; nombre: string }

export interface ContextoFrase {
  hoy: string; // YYYY-MM-DD
  categorias: (Opcion & { tipo: "gasto" | "ingreso" })[];
  personas: Opcion[];
  tarjetas: Opcion[];
  miPersonaId: string | null;
  tasa: number;
}

/** Movimiento listo para precargar el formulario (el usuario lo revisa antes de guardar). */
export interface MovimientoDictado {
  tabla: "gastos" | "ingresos";
  fecha: string;
  monto: number | null; // en RD$
  concepto: string;
  categoria_id: string | null;
  persona_id: string | null;
  pagado_con_tarjeta_id: string | null;
  notas: string | null;
}

const VERBOS_INGRESO = /\b(cobre|recibi|me pagaron|me depositaron|me transfirieron|me entr[oa]|entraron|ingreso|salario|sueldo|quincena|gane|vendi)\b/;
const GENERICAS = new Set(["tarjeta", "credito", "debito", "de", "del", "la", "el", "los", "las", "y", "mi", "cuenta", "banco"]);

/** Palabras de comercios comunes → fragmentos del nombre de la categoría. */
const PISTAS_CATEGORIA: [RegExp, string[]][] = [
  [/\b(super|supermercado|colmado|mercado|compra|comida|carniceria|pan|frutas)\b/, ["supermercado", "comida", "alimenta", "mercado"]],
  [/\b(gasolina|combustible|bomba|gas)\b/, ["combustible", "gasolina"]],
  [/\b(luz|edesur|edenorte|edeeste|electricidad|energia)\b/, ["luz", "electric", "energia"]],
  [/\b(agua|caasd|inapa|coraasan)\b/, ["agua"]],
  [/\b(internet|claro|altice|wind|telefono|celular|recarga|cable)\b/, ["internet", "telefon", "comunica", "celular", "cable"]],
  [/\b(farmacia|medicina|medicinas|doctor|medico|clinica|consulta|laboratorio|seguro medico)\b/, ["salud", "medic", "farmacia"]],
  [/\b(restaurante|cena|almuerzo|desayuno|pizza|delivery|pedidosya|cafe|helado)\b/, ["restaurante", "comida fuera", "salida", "diversion", "entreten"]],
  [/\b(uber|taxi|pasaje|peaje|guagua|metro|parqueo|transporte)\b/, ["transporte"]],
  [/\b(colegio|escuela|universidad|libros|utiles|inscripcion|clases)\b/, ["educa", "colegio", "escuela"]],
  [/\b(ropa|zapatos|tienda|vestido|camisa)\b/, ["ropa", "vestimenta"]],
  [/\b(alquiler|renta|apartamento|casa|mantenimiento)\b/, ["vivienda", "alquiler", "renta", "mantenimiento"]],
  [/\b(netflix|spotify|disney|suscripcion|youtube)\b/, ["suscrip", "entreten", "streaming"]],
];

const NUMERO = /(?:(?:rd|us)?\$\s?)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*mil\b)?/i;

/** "1,500" / "1.500" / "1500.50" / "5 mil" → número. */
export function leerMonto(texto: string): number | null {
  const m = texto.match(NUMERO);
  if (!m) return /\bmil\b/i.test(texto) ? 1000 : null;
  let s = m[1];
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, ""); // separadores de miles
  else if (/^\d{1,3}([.,]\d{3})+[.,]\d{1,2}$/.test(s)) s = s.slice(0, -3).replace(/[.,]/g, "") + "." + s.slice(-2).replace(/\D/g, "");
  else s = s.replace(",", ".");
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return m[2] ? n * 1000 : n;
}

/** La opción cuyo nombre comparte más palabras con el texto (solo si no hay empate). */
function mejorCoincidencia<T extends Opcion>(texto: string, opciones: T[]): T | null {
  const palabras = new Set(texto.split(/[^a-z0-9ñ]+/).filter(Boolean));
  let mejor: T | null = null, puntos = 0, empate = false;
  for (const o of opciones) {
    const p = normalizarTexto(o.nombre).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2 && !GENERICAS.has(w) && palabras.has(w)).length;
    if (p > puntos) { mejor = o; puntos = p; empate = false; } else if (p === puntos && p > 0) empate = true;
  }
  return puntos > 0 && !empate ? mejor : null;
}

function categoriaDe(t: string, categorias: ContextoFrase["categorias"]): string | null {
  const directa = mejorCoincidencia(t, categorias);
  if (directa) return directa.id;
  for (const [patron, fragmentos] of PISTAS_CATEGORIA) {
    if (!patron.test(t)) continue;
    const c = categorias.find((x) => fragmentos.some((f) => normalizarTexto(x.nombre).includes(f)));
    if (c) return c.id;
  }
  return null;
}

/** Expresión con límites de palabra que respetan acentos (\b no los reconoce). */
const palabras = (alternativas: string, flags = "giu") => new RegExp(`(?<![\\p{L}\\d])(?:${alternativas})(?![\\p{L}\\d])`, flags);

const QUITAR_CONCEPTO = [
  palabras("pesos|peso|dólares|dolares|dólar|dolar|rd|usd"),
  palabras("hoy|ayer|anteayer|antier"),
  palabras("en efectivo"),
  palabras("gasté|gaste|pagué|pague|compré|compre|cobré|cobre|recibí|recibi|me pagaron|me depositaron|me transfirieron|me entró|me entro|gané|gane|vendí|vendi"),
];
const ORDEN_INICIAL = new RegExp(`^\\s*(?:anota|anotar|registra|registrar|agrega|agregar|pon)(?![\\p{L}\\d])(?:\\s+(?:un|el))?(?:\\s+(?:gasto|ingreso))?(?:\\s+de)?`, "iu");
const CLAUSULA_TARJETA = palabras("con|usando");

/** Concepto legible: la frase sin el monto, los verbos, la fecha ni la tarjeta. */
function conceptoDe(texto: string, conTarjeta: boolean): string {
  let s = ` ${texto} `.replace(NUMERO, " ").replace(ORDEN_INICIAL, " ");
  for (const r of QUITAR_CONCEPTO) s = s.replace(r, " ");
  if (conTarjeta) {
    const ultima = [...s.matchAll(CLAUSULA_TARJETA)].at(-1); // "pan con queso con la Visa" → "pan con queso"
    if (ultima?.index !== undefined) s = s.slice(0, ultima.index);
  }
  s = s.replace(/\s+/g, " ").trim()
    .replace(/^(?:en|de|del|por|para|a|al)\s+(?:(?:el|la|los|las|un|una)\s+)?/iu, "")
    .replace(/[.,;:]+$/, "")
    .trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

/** Interpreta una frase dicha o escrita con reglas sencillas. */
export function interpretarFrase(texto: string, ctx: ContextoFrase, preferida: "gastos" | "ingresos" = "gastos"): MovimientoDictado {
  const t = normalizarTexto(texto);
  const tabla: MovimientoDictado["tabla"] = VERBOS_INGRESO.test(t) ? "ingresos" : /\b(gaste|pague|compre|gasto)\b/.test(t) ? "gastos" : preferida;
  const fecha = /\b(anteayer|antier)\b/.test(t) ? sumarDias(ctx.hoy, -2) : /\bayer\b/.test(t) ? sumarDias(ctx.hoy, -1) : ctx.hoy;
  const enDolares = /\b(dolar|dolares|usd)\b|us\$/.test(t);
  const montoLeido = leerMonto(texto);
  const tarjeta = tabla === "gastos" && !/\befectivo\b/.test(t) ? mejorCoincidencia(t, ctx.tarjetas) : null;
  const persona = ctx.personas.find((p) => {
    const nombre = normalizarTexto(p.nombre).split(/\s+/)[0];
    return nombre.length > 2 && new RegExp(`\\b${nombre}\\b`).test(t);
  });
  const categorias = ctx.categorias.filter((c) => c.tipo === (tabla === "gastos" ? "gasto" : "ingreso"));
  const categoria_id = categoriaDe(t, categorias);
  const concepto = conceptoDe(texto, !!tarjeta)
    || categorias.find((c) => c.id === categoria_id)?.nombre
    || (tabla === "gastos" ? "Gasto" : "Ingreso");
  return {
    tabla,
    fecha,
    monto: montoLeido === null ? null : aRD(montoLeido, enDolares ? "USD" : "DOP", ctx.tasa),
    concepto,
    categoria_id,
    persona_id: persona?.id ?? ctx.miPersonaId,
    pagado_con_tarjeta_id: tarjeta?.id ?? null,
    notas: enDolares && montoLeido !== null ? `US$${montoLeido.toFixed(2)} a ${ctx.tasa}` : null,
  };
}

/** Busca una opción por nombre (exacto sin acentos, o que lo contenga). */
export function buscarPorNombre<T extends Opcion>(nombre: string | null | undefined, opciones: T[]): T | null {
  if (!nombre) return null;
  const n = normalizarTexto(nombre).trim();
  return opciones.find((o) => normalizarTexto(o.nombre) === n)
    ?? opciones.find((o) => normalizarTexto(o.nombre).includes(n) || n.includes(normalizarTexto(o.nombre)))
    ?? null;
}

/**
 * Une los trozos que entrega el reconocimiento de voz en un solo texto.
 * Chrome en Android repite en cada trozo todo lo dicho antes ("quiero", "quiero comprar"…);
 * en computadora cada trozo es nuevo. Se cubren los dos casos.
 */
export function unirTranscripcion(trozos: string[]): string {
  const unidos: string[] = [];
  for (const crudo of trozos) {
    const t = crudo.replace(/\s+/g, " ").trim();
    if (!t) continue;
    const ultimo = unidos.at(-1);
    if (ultimo !== undefined) {
      const a = normalizarTexto(ultimo), b = normalizarTexto(t);
      if (a.startsWith(b)) continue; // repetido
      if (b.startsWith(a)) { unidos[unidos.length - 1] = t; continue; } // amplía el anterior
    }
    unidos.push(t);
  }
  return unidos.join(" ");
}
