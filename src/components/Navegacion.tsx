"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type Icono = keyof typeof ICONOS;
interface Enlace { href: string; texto: string; icono: Icono }

const GRUPOS: { titulo: string; enlaces: Enlace[] }[] = [
  {
    titulo: "Día a día",
    enlaces: [
      { href: "/", texto: "Inicio", icono: "inicio" },
      { href: "/movimientos", texto: "Movimientos", icono: "movimientos" },
      { href: "/importar", texto: "Importar", icono: "importar" },
      { href: "/conciliacion", texto: "Conciliación", icono: "conciliacion" },
    ],
  },
  {
    titulo: "Plan",
    enlaces: [
      { href: "/presupuesto", texto: "Presupuesto", icono: "presupuesto" },
      { href: "/ahorros", texto: "Ahorros", icono: "ahorros" },
      { href: "/reportes", texto: "Reportes", icono: "reportes" },
    ],
  },
  {
    titulo: "Deudas",
    enlaces: [
      { href: "/prestamos", texto: "Préstamos", icono: "prestamos" },
      { href: "/tarjetas", texto: "Tarjetas", icono: "tarjetas" },
      { href: "/personales", texto: "Personales", icono: "personales" },
      { href: "/analisis", texto: "Análisis", icono: "analisis" },
    ],
  },
  {
    titulo: "Ayuda",
    enlaces: [
      { href: "/asesor", texto: "Asesor", icono: "asesor" },
      { href: "/configuracion", texto: "Configuración", icono: "configuracion" },
    ],
  },
];

const ICONOS = {
  inicio: "M3 11l9-8 9 8M5 9.5V20h5v-6h4v6h5V9.5",
  movimientos: "M7 4v16M7 4L3 8M7 4l4 4M17 20V4M17 20l-4-4M17 20l4-4",
  importar: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M12 12v6M9 15l3 3 3-3",
  conciliacion: "M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4",
  presupuesto: "M12 3v9h9M20.5 15A9 9 0 1 1 9 3.5",
  ahorros: "M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  reportes: "M4 20V11M10 20V5M16 20v-6M2 20h20",
  prestamos: "M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18M12 3l9 5H3z",
  tarjetas: "M3 6h18v12H3zM3 10h18M7 15h3",
  personales: "M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 20v-2a4 4 0 0 0-3-3.9M16 2.1a4 4 0 0 1 0 7.8",
  analisis: "M3 3v18h18M7 14l4-4 3 3 5-6",
  asesor: "M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12zM8 12h.01M12 12h.01M16 12h.01",
  configuracion: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
  mas: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  agregar: "M12 5v14M5 12h14",
};

export function Svg({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d={d} />
    </svg>
  );
}

const esActivo = (ruta: string, href: string) => (href === "/" ? ruta === "/" : ruta === href || ruta.startsWith(`${href}/`));

/** Barra superior (computadora): todas las secciones, agrupadas. */
export function Navegacion() {
  const ruta = usePathname();
  return (
    <nav className="-mx-4 hidden overflow-x-auto px-4 md:block lg:mx-0 lg:px-0" aria-label="Secciones">
      <ul className="flex items-center gap-1 whitespace-nowrap">
        {GRUPOS.map((g, i) => (
          <li key={g.titulo} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden className="mx-1 h-5 w-px bg-borde" />}
            <ul className="flex gap-1" aria-label={g.titulo}>
              {g.enlaces.map((e) => {
                const activo = esActivo(ruta, e.href);
                return (
                  <li key={e.href}>
                    <Link
                      href={e.href}
                      aria-current={activo ? "page" : undefined}
                      className={`block rounded-lg px-3 py-2 text-sm font-medium ${activo ? "bg-marca text-white" : "text-tenue hover:bg-superficie hover:text-texto"}`}
                    >
                      {e.texto}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const BARRA: Enlace[] = [
  { href: "/", texto: "Inicio", icono: "inicio" },
  { href: "/movimientos", texto: "Movimientos", icono: "movimientos" },
  { href: "/asesor", texto: "Asesor", icono: "asesor" },
];

/** Barra inferior (celular): lo más usado a un toque, el botón de registrar y "Más". */
export function BarraInferior() {
  const ruta = usePathname();
  const [abierta, setAbierta] = useState(false);

  useEffect(() => setAbierta(false), [ruta]);
  useEffect(() => {
    if (!abierta) return;
    const cerrar = (e: KeyboardEvent) => e.key === "Escape" && setAbierta(false);
    document.addEventListener("keydown", cerrar);
    const desborde = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", cerrar); document.body.style.overflow = desborde; };
  }, [abierta]);

  const enBarra = BARRA.some((e) => esActivo(ruta, e.href));
  const item = (activo: boolean) =>
    `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${activo ? "text-marca" : "text-tenue"}`;

  return (
    <>
      {abierta && (
        <div className="fixed inset-0 z-30 md:hidden" role="dialog" aria-modal="true" aria-label="Todas las secciones">
          <button type="button" aria-label="Cerrar" onClick={() => setAbierta(false)} className="absolute inset-0 bg-black/40" />
          <div className="subir pie-seguro absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl border-t border-borde bg-superficie px-4 pt-3 pb-20 shadow-2xl">
            <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-borde" />
            {GRUPOS.map((g) => (
              <section key={g.titulo} className="mb-4">
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-tenue">{g.titulo}</h2>
                <ul className="grid grid-cols-3 gap-2">
                  {g.enlaces.map((e) => {
                    const activo = esActivo(ruta, e.href);
                    return (
                      <li key={e.href}>
                        <Link
                          href={e.href}
                          onClick={() => setAbierta(false)}
                          aria-current={activo ? "page" : undefined}
                          className={`flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-xs font-medium ${activo ? "border-marca bg-marca/10 text-marca" : "border-borde text-texto"}`}
                        >
                          <Svg d={ICONOS[e.icono]} className="size-6" />
                          {e.texto}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}

      <nav aria-label="Navegación principal" className="pie-seguro fixed inset-x-0 bottom-0 z-40 border-t border-borde bg-superficie/95 backdrop-blur md:hidden">
        <ul className="mx-auto flex max-w-md items-stretch">
          {BARRA.slice(0, 2).map((e) => (
            <li key={e.href} className="flex flex-1">
              <Link href={e.href} aria-current={esActivo(ruta, e.href) ? "page" : undefined} className={item(esActivo(ruta, e.href) && !abierta)}>
                <Svg d={ICONOS[e.icono]} className="size-6" />
                {e.texto}
              </Link>
            </li>
          ))}
          <li className="flex flex-1 justify-center">
            <Link
              href="/movimientos?nuevo=gasto#registro-rapido"
              aria-label="Registrar un gasto (escrito o por voz)"
              className="-mt-5 flex size-14 items-center justify-center rounded-full bg-marca text-white shadow-lg ring-4 ring-fondo active:scale-95"
            >
              <Svg d={ICONOS.agregar} className="size-7" />
            </Link>
          </li>
          {BARRA.slice(2).map((e) => (
            <li key={e.href} className="flex flex-1">
              <Link href={e.href} aria-current={esActivo(ruta, e.href) ? "page" : undefined} className={item(esActivo(ruta, e.href) && !abierta)}>
                <Svg d={ICONOS[e.icono]} className="size-6" />
                {e.texto}
              </Link>
            </li>
          ))}
          <li className="flex flex-1">
            <button type="button" onClick={() => setAbierta((a) => !a)} aria-expanded={abierta} className={item(abierta || !enBarra)}>
              <Svg d={ICONOS.mas} className="size-6" />
              Más
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
