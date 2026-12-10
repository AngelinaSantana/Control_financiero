"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { interpretarMovimiento } from "@/app/(app)/movimientos/acciones";
import { Girando } from "@/components/BotonEnviar";
import { claseBoton, claseInput } from "@/components/ui";
import { BotonMicrofono, useDictado } from "@/components/voz";

/**
 * Registro rápido: dices o escribes el movimiento en una frase y se precarga el
 * formulario para revisarlo. No se guarda nada hasta presionar "Registrar".
 */
export function RegistroRapido({ tabla }: { tabla: "gastos" | "ingresos" }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const previo = useRef("");

  function interpretar(frase: string) {
    const f = frase.trim();
    if (!f || pendiente) return;
    setError(null);
    startTransition(async () => {
      const r = await interpretarMovimiento(f, tabla);
      if (!r.ok) { setError(r.error); return; }
      const m = r.movimiento;
      const q = new URLSearchParams({
        mes: m.fecha.slice(0, 7),
        tipo: m.tabla,
        nuevo: m.tabla === "gastos" ? "gasto" : "ingreso",
        v_t: String(Date.now()),
        v_texto: f,
        v_fecha: m.fecha,
        v_concepto: m.concepto,
      });
      if (m.monto !== null) q.set("v_monto", String(m.monto));
      if (m.categoria_id) q.set("v_cat", m.categoria_id);
      if (m.persona_id) q.set("v_persona", m.persona_id);
      if (m.pagado_con_tarjeta_id) q.set("v_tarjeta", m.pagado_con_tarjeta_id);
      if (m.notas) q.set("v_notas", m.notas);
      if (r.aviso) q.set("v_aviso", r.aviso);
      setTexto("");
      router.push(`/movimientos?${q}#nuevo-movimiento`);
    });
  }

  const dictado = useDictado({
    alEscuchar: (t) => setTexto(previo.current ? `${previo.current} ${t}` : t),
    alTerminar: (t) => interpretar(previo.current ? `${previo.current} ${t}` : t),
  });

  function microfono() {
    if (!dictado.escuchando) previo.current = texto.trim();
    dictado.iniciar();
  }

  const aviso = error ?? dictado.error;
  return (
    <section id="registro-rapido" className="mb-4 scroll-mt-28 rounded-2xl border border-marca/30 bg-marca/5 p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-sm font-semibold">Registro rápido</h2>
        <span className="text-xs text-tenue">Dilo o escríbelo en una frase; luego revisas y guardas.</span>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); interpretar(texto); }} className="flex items-center gap-2">
        <BotonMicrofono escuchando={dictado.escuchando} onClick={microfono} disabled={pendiente} />
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Movimiento en una frase"
          placeholder={tabla === "gastos" ? "Gasté 1,500 en el súper con la Visa" : "Me pagaron la quincena, 45,000"}
          className={`${claseInput} min-h-11`}
          enterKeyHint="go"
        />
        <button type="submit" disabled={pendiente || !texto.trim()} className={`${claseBoton} min-h-11 shrink-0`}>
          {pendiente && <Girando />}
          {pendiente ? "Leyendo…" : "Listo"}
        </button>
      </form>
      {dictado.escuchando && (
        <p className="mt-2 flex items-center gap-2 text-xs font-medium text-malo" aria-live="polite">
          <span aria-hidden className="size-2 animate-pulse rounded-full bg-malo" />
          Escuchando… di el gasto; al hacer una pausa se llena el formulario.
        </p>
      )}
      {aviso && <p role="alert" className="mt-2 text-xs text-malo">{aviso}</p>}
      {!dictado.disponible && !aviso && (
        <p className="mt-2 text-xs text-tenue">Para dictar en este navegador, toca el micrófono del teclado del celular y escribe con la voz.</p>
      )}
    </section>
  );
}
