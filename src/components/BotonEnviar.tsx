"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/**
 * Botón de envío que se desactiva y muestra un indicador mientras la acción
 * del formulario se procesa (evita guardar dos veces por tocar dos veces).
 */
export function BotonEnviar({ children, className = "", title }: { children: ReactNode; className?: string; title?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} title={title} className={`${className} ${pending ? "cursor-progress" : ""}`}>
      {pending && <Girando />}
      {children}
    </button>
  );
}

export function Girando({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`${className} shrink-0 animate-spin`}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
