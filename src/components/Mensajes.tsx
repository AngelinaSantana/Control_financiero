"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Aviso de éxito o error tras guardar. Quita ?ok= / ?error= de la dirección
 * (para que no reaparezca al recargar o compartir el enlace), oculta solo
 * los avisos de éxito a los pocos segundos y deja cerrar los de error.
 */
export function Mensajes({ error, ok }: { error?: string; ok?: string }) {
  const sp = useSearchParams();
  const [oculto, setOculto] = useState(false);
  const texto = error ?? ok;

  // Cada vez que llega un aviso nuevo por la URL: mostrarlo y limpiar la dirección
  useEffect(() => {
    if (!sp.has("ok") && !sp.has("error")) return;
    setOculto(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("ok");
    url.searchParams.delete("error");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [sp]);

  useEffect(() => {
    if (!ok || error || oculto) return;
    const t = setTimeout(() => setOculto(true), 6000);
    return () => clearTimeout(t);
  }, [ok, error, oculto, sp]);

  if (!texto || oculto) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      className={`aparecer mb-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${error ? "border-malo/30 bg-malo/10 text-malo" : "border-bueno/30 bg-bueno/10 text-bueno"}`}
    >
      <span aria-hidden className="mt-px font-bold">{error ? "!" : "✓"}</span>
      <span className="flex-1">{texto}</span>
      <button type="button" onClick={() => setOculto(true)} aria-label="Cerrar aviso" className="-my-1 -mr-2 rounded px-2 py-1 opacity-70 hover:opacity-100">×</button>
    </div>
  );
}
