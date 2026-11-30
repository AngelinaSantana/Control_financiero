"use client";

import { useState } from "react";

/** Copia un texto al portapapeles. */
export function BotonCopiar({ texto, etiqueta = "Copiar" }: { texto: string; etiqueta?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 2500);
        } catch {
          setCopiado(false);
          alert("No se pudo copiar automáticamente: selecciona el texto y cópialo.");
        }
      }}
      className="rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro"
    >
      {copiado ? "✓ Copiado" : etiqueta}
    </button>
  );
}
