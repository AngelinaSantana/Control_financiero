"use client";

/**
 * Voz en el navegador, sin costo ni servidores extra:
 * - Dictado (voz → texto) con la Web Speech API (Chrome, Edge, Safari).
 * - Lectura en voz alta (texto → voz) con speechSynthesis.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { textoParaLeer, unirTranscripcion } from "@/lib/voz";

// ---------------------------------------------------------------------
// Dictado
// ---------------------------------------------------------------------
interface ResultadoVoz { isFinal: boolean; 0: { transcript: string } }
interface EventoVoz { results: ArrayLike<ResultadoVoz> }
interface Reconocedor {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: EventoVoz) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type ClaseReconocedor = new () => Reconocedor;

function claseReconocedor(): ClaseReconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: ClaseReconocedor; webkitSpeechRecognition?: ClaseReconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** iPhone, iPad y Mac con Safari (también Chrome en iPhone/iPad, que usa el mismo motor). */
const esApple = () => typeof navigator !== "undefined" && /apple/i.test(navigator.vendor ?? "");

/**
 * Idioma del dictado. Safari usa el dictado de Siri, que no tiene "español de República Dominicana":
 * ahí se usa español de EE. UU. (el más cercano); Chrome sí tiene es-DO.
 */
const idiomaDictado = () => (esApple() ? "es-US" : "es-DO");

const ERRORES_APPLE: Record<string, string> = {
  "not-allowed": "Permite el micrófono: en el iPad, Ajustes → Safari → Micrófono → Permitir, y vuelve a tocar el micrófono.",
  "service-not-allowed": "Activa el dictado: Ajustes → General → Teclado → Activar dictado (y Siri). Luego vuelve a intentarlo.",
};

const ERRORES: Record<string, string> = {
  "not-allowed": "Permite el uso del micrófono en el navegador para poder dictar.",
  "service-not-allowed": "El navegador no permite dictar aquí. Usa el micrófono del teclado del celular.",
  "no-speech": "No te escuché. Toca el micrófono y habla cerca del teléfono.",
  "audio-capture": "No se encontró un micrófono.",
  network: "El dictado necesita conexión a internet.",
  "language-not-supported": "Tu navegador no tiene dictado en español.",
};

export const SIN_DICTADO = "Este navegador no permite dictar. Usa Chrome o Safari, o el micrófono del teclado del celular.";

interface Sesion {
  r: Reconocedor;
  terminado: boolean;
  base: string; // lo dicho en partes anteriores (si el navegador cortó y se reanudó)
  texto: string;
  parado: boolean;
  fallo: boolean;
  reanudaciones: number;
  reloj?: ReturnType<typeof setTimeout>;
}

/**
 * Dicta en español de forma continua: escribe mientras hablas y termina solo
 * cuando haces una pausa (`silencioMs`), o al tocar el botón otra vez.
 * Si el navegador corta antes (pasa en Android), sigue escuchando sin que hagas nada.
 * `alEscuchar` recibe el texto mientras hablas; `alTerminar`, el texto final.
 */
export function useDictado({ alEscuchar, alTerminar, silencioMs = 2500, esperaMs = 10000 }: {
  alEscuchar?: (texto: string) => void;
  alTerminar?: (texto: string) => void;
  /** Pausa que da por terminado el dictado. */
  silencioMs?: number;
  /** Tiempo máximo esperando a que empieces a hablar. */
  esperaMs?: number;
} = {}) {
  const [disponible, setDisponible] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sesion = useRef<Sesion | null>(null);
  const opciones = useRef({ alEscuchar, alTerminar, silencioMs, esperaMs });
  useEffect(() => { opciones.current = { alEscuchar, alTerminar, silencioMs, esperaMs }; });

  useEffect(() => {
    setDisponible(claseReconocedor() !== null);
    return () => {
      const s = sesion.current;
      if (!s) return;
      s.parado = true;
      clearTimeout(s.reloj);
      s.r.abort();
    };
  }, []);

  /** Entrega el texto una sola vez y deja el micrófono listo para otra vez. */
  const finalizar = (s: Sesion) => {
    if (s.terminado) return;
    s.terminado = true;
    clearTimeout(s.reloj);
    if (sesion.current === s) sesion.current = null;
    setEscuchando(false);
    const final = s.texto.trim();
    if (final) opciones.current.alTerminar?.(final);
    else if (!s.fallo) setError("No te escuché. Toca el micrófono y habla cerca del micrófono.");
  };

  /** Deja de escuchar. Si el navegador no avisa que terminó (pasa en Safari), se entrega igual. */
  const cerrar = (s: Sesion) => {
    s.parado = true;
    clearTimeout(s.reloj);
    try { s.r.stop(); } catch { /* ya estaba detenido */ }
    s.reloj = setTimeout(() => {
      try { s.r.abort(); } catch { /* ya estaba detenido */ }
      finalizar(s);
    }, 1500);
  };

  /** Termina en `ms` milisegundos si no llega más voz. */
  const programarFin = (s: Sesion, ms: number) => {
    clearTimeout(s.reloj);
    s.reloj = setTimeout(() => cerrar(s), ms);
  };

  const escuchar = (s: Sesion, Clase: ClaseReconocedor) => {
    const r = new Clase();
    r.lang = idiomaDictado();
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      if (s.terminado) return;
      const ahora = unirTranscripcion(Array.from(e.results).map((x) => x[0].transcript));
      if (!ahora) return;
      s.texto = [s.base, ahora].filter(Boolean).join(" ");
      opciones.current.alEscuchar?.(s.texto);
      if (!s.parado) programarFin(s, opciones.current.silencioMs);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return; // se reanuda o ya terminó
      s.parado = true;
      // Al reanudar sin tocar la pantalla, Safari puede negarse: se entrega lo ya dicho sin mostrar error
      if (s.reanudaciones > 0 && s.texto.trim()) return;
      s.fallo = true;
      setError((esApple() && ERRORES_APPLE[e.error]) || ERRORES[e.error] || `No se pudo dictar (${e.error}).`);
    };
    r.onend = () => {
      // El navegador cortó solo (pausa larga o límite de tiempo): seguir escuchando
      if (!s.parado && !s.terminado && s.reanudaciones < 30) {
        s.base = s.texto;
        s.reanudaciones++;
        try { escuchar(s, Clase); return; } catch { /* no se pudo reanudar: terminar */ }
      }
      finalizar(s);
    };
    s.r = r;
    r.start();
  };

  const detener = useCallback(() => {
    const s = sesion.current;
    if (s && !s.parado) cerrar(s);
  }, []);

  const iniciar = useCallback(() => {
    if (sesion.current) { detener(); return; }
    const Clase = claseReconocedor();
    if (!Clase) { setError(SIN_DICTADO); return; }
    const s = { base: "", texto: "", parado: false, fallo: false, terminado: false, reanudaciones: 0 } as Sesion;
    sesion.current = s;
    setError(null);
    setEscuchando(true);
    try {
      escuchar(s, Clase);
      programarFin(s, opciones.current.esperaMs);
    } catch {
      sesion.current = null;
      setEscuchando(false);
      setError(SIN_DICTADO);
    }
  }, [detener]);

  return { disponible, escuchando, error, iniciar, detener, limpiarError: () => setError(null) };
}

// ---------------------------------------------------------------------
// Lectura en voz alta
// ---------------------------------------------------------------------
function vozEnEspanol(): SpeechSynthesisVoice | null {
  const voces = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es"));
  for (const pref of ["es-do", "es-us", "es-419", "es-mx", "es-co", "es-es"]) {
    const v = voces.find((x) => x.lang.toLowerCase().replace("_", "-") === pref);
    if (v) return v;
  }
  return voces[0] ?? null;
}

/** Trozos cortos: algunos navegadores cortan la lectura de textos largos. */
function enTrozos(texto: string, max = 220): string[] {
  const frases = texto.match(/[^.!?\n]+[.!?]*\s*/g) ?? [texto];
  const trozos: string[] = [];
  let actual = "";
  for (const f of frases) {
    if ((actual + f).length > max && actual) { trozos.push(actual.trim()); actual = ""; }
    actual += f;
  }
  if (actual.trim()) trozos.push(actual.trim());
  return trozos;
}

/** Lee textos en voz alta. `leyendo` es el id de lo que se está leyendo. */
export function useLectura() {
  const [disponible, setDisponible] = useState(false);
  const [leyendo, setLeyendo] = useState<string | null>(null);
  const desbloqueado = useRef(false);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    setDisponible(true);
    window.speechSynthesis.getVoices(); // algunos navegadores cargan las voces al pedirlas
    return () => window.speechSynthesis.cancel();
  }, []);

  const detener = useCallback(() => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    setLeyendo(null);
  }, []);

  /**
   * Safari solo deja hablar en voz alta después de que la persona toca la pantalla.
   * Llamar al tocar un botón (micrófono, Enviar) para que luego la respuesta se lea sola.
   */
  const desbloquear = useCallback(() => {
    if (!("speechSynthesis" in window) || desbloqueado.current) return;
    desbloqueado.current = true;
    try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      window.speechSynthesis.speak(u);
    } catch { /* sin lectura en voz alta */ }
  }, []);

  const leer = useCallback((id: string, texto: string) => {
    if (!("speechSynthesis" in window)) return;
    const s = window.speechSynthesis;
    desbloqueado.current = true;
    if (s.speaking || s.pending) s.cancel();
    const trozos = enTrozos(textoParaLeer(texto));
    if (!trozos.length) return;
    const voz = vozEnEspanol();
    trozos.forEach((t, i) => {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = voz?.lang ?? "es-DO";
      if (voz) u.voice = voz;
      u.rate = 1.02;
      if (i === trozos.length - 1) u.onend = () => setLeyendo((l) => (l === id ? null : l));
      u.onerror = () => setLeyendo((l) => (l === id ? null : l));
      s.speak(u);
    });
    setLeyendo(id);
  }, []);

  return { disponible, leyendo, leer, detener, desbloquear };
}

// ---------------------------------------------------------------------
// Botones
// ---------------------------------------------------------------------
const MICROFONO = "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8";
const BOCINA = "M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12";
const PARAR = "M7 7h10v10H7z";

function Icono({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d={d} />
    </svg>
  );
}

export function BotonMicrofono({ escuchando, onClick, className = "", disabled }: {
  escuchando: boolean; onClick: () => void; className?: string; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={escuchando}
      aria-label={escuchando ? "Dejar de dictar" : "Dictar con la voz"}
      title={escuchando ? "Escuchando… toca para terminar" : "Dictar con la voz"}
      className={`relative inline-flex size-11 shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-50 ${
        escuchando ? "border-malo bg-malo text-white" : "border-borde bg-superficie text-texto hover:border-marca hover:text-marca"} ${className}`}
    >
      {escuchando && <span aria-hidden className="absolute inset-0 animate-ping rounded-xl bg-malo/40" />}
      <Icono d={escuchando ? PARAR : MICROFONO} className="relative size-5" />
    </button>
  );
}

export function BotonEscuchar({ leyendo, onClick }: { leyendo: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={leyendo ? "Detener la lectura" : "Escuchar la respuesta"}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-tenue hover:bg-superficie hover:text-marca"
    >
      <Icono d={leyendo ? PARAR : BOCINA} className="size-4" />
      {leyendo ? "Detener" : "Escuchar"}
    </button>
  );
}
