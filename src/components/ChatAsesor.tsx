"use client";

import { Fragment, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { preguntarAsesor, type MensajeChat } from "@/app/(app)/asesor/acciones";

const SUGERENCIAS = [
  "Quiero comprar una nevera de RD$35,000 con la tarjeta ISI. ¿En qué me afecta?",
  "¿Cómo voy este mes?",
  "Me entraron RD$20,000 extra, ¿qué pago primero?",
  "¿Qué tarjeta me conviene usar para una compra de RD$5,000?",
  "¿En qué se me fue el dinero este mes?",
];
const CLAVE = "asesor-conversacion";

/** Markdown mínimo: **negrita**, listas con - o 1., títulos con #, párrafos. */
function Formato({ texto }: { texto: string }) {
  const enLinea = (s: string): ReactNode[] =>
    s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>));
  const bloques: ReactNode[] = [];
  let lista: { tipo: "ul" | "ol"; items: string[] } | null = null;
  const cerrar = () => {
    if (!lista) return;
    const Tag = lista.tipo;
    bloques.push(<Tag key={bloques.length} className={`${Tag === "ul" ? "list-disc" : "list-decimal"} space-y-1 pl-5`}>{lista.items.map((it, i) => <li key={i}>{enLinea(it)}</li>)}</Tag>);
    lista = null;
  };
  for (const linea of texto.split("\n")) {
    const l = linea.trim();
    const ul = l.match(/^[-•*]\s+(.*)/), ol = l.match(/^\d+[.)]\s+(.*)/), h = l.match(/^#{1,4}\s+(.*)/);
    if (ul || ol) {
      const tipo = ul ? "ul" : "ol";
      if (lista && lista.tipo !== tipo) cerrar();
      lista ??= { tipo, items: [] };
      lista.items.push((ul ?? ol)![1]);
      continue;
    }
    cerrar();
    if (!l) continue;
    bloques.push(h ? <p key={bloques.length} className="font-semibold">{enLinea(h[1])}</p> : <p key={bloques.length}>{enLinea(l)}</p>);
  }
  cerrar();
  return <div className="space-y-2">{bloques}</div>;
}

export function ChatAsesor() {
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pensando, startTransition] = useTransition();
  const fin = useRef<HTMLDivElement>(null);

  // Conservar la conversación mientras la pestaña esté abierta (solo en este navegador)
  useEffect(() => {
    try { const g = sessionStorage.getItem(CLAVE); if (g) setMensajes(JSON.parse(g)); } catch { /* sin almacenamiento */ }
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(CLAVE, JSON.stringify(mensajes)); } catch { /* sin almacenamiento */ }
    fin.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensajes, pensando]);

  function enviar(pregunta: string) {
    const p = pregunta.trim();
    if (!p || pensando) return;
    setError(null);
    const historial = mensajes;
    setMensajes([...historial, { rol: "usuario", texto: p }]);
    setTexto("");
    startTransition(async () => {
      const r = await preguntarAsesor(historial, p);
      if (r.ok) setMensajes((m) => [...m, { rol: "asesor", texto: r.texto }]);
      else { setError(r.error); setMensajes(historial); setTexto(p); }
    });
  }

  return (
    <div className="flex min-h-[60vh] flex-col rounded-2xl border border-borde bg-superficie shadow-sm">
      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
        {mensajes.length === 0 && (
          <div className="py-6 text-center">
            <p className="mb-1 text-base font-semibold">¿En qué te ayudo?</p>
            <p className="mb-4 text-sm text-tenue">Pregúntame por una compra, tus deudas o tu presupuesto. Uso los datos reales de la app.</p>
            <div className="mx-auto flex max-w-2xl flex-wrap justify-center gap-2">
              {SUGERENCIAS.map((s) => (
                <button key={s} type="button" onClick={() => enviar(s)} className="rounded-full border border-borde px-3 py-1.5 text-left text-sm hover:border-marca hover:bg-marca/5">{s}</button>
              ))}
            </div>
          </div>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={`flex ${m.rol === "usuario" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${m.rol === "usuario" ? "bg-marca text-white" : "bg-fondo"}`}>
              {m.rol === "usuario" ? m.texto : <Formato texto={m.texto} />}
            </div>
          </div>
        ))}
        {pensando && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-fondo px-4 py-3 text-sm text-tenue">Revisando tus números…</div>
          </div>
        )}
        <div ref={fin} />
      </div>

      {error && <p role="alert" className="mx-4 mb-2 rounded-lg bg-malo/10 px-3 py-2 text-sm text-malo">{error}</p>}
      <form
        onSubmit={(e) => { e.preventDefault(); enviar(texto); }}
        className="flex items-end gap-2 border-t border-borde p-3"
      >
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(texto); } }}
          rows={2}
          placeholder="Ej.: ¿Me conviene comprar un celular de RD$25,000 con la BSC?"
          aria-label="Tu pregunta"
          className="min-h-11 flex-1 resize-none rounded-xl border border-borde bg-superficie px-3 py-2 text-sm outline-none focus:border-marca"
        />
        <button disabled={pensando || !texto.trim()} className="rounded-xl bg-marca px-4 py-2.5 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50">Enviar</button>
        {mensajes.length > 0 && (
          <button type="button" onClick={() => { setMensajes([]); setError(null); }} className="px-2 py-2.5 text-xs text-tenue hover:underline">Nueva conversación</button>
        )}
      </form>
    </div>
  );
}
