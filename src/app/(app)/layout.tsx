import Link from "next/link";
import { cerrarSesion } from "@/app/acciones";
import { BarraInferior, Navegacion } from "@/components/Navegacion";
import { contexto } from "@/lib/datos";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const { hogar, user, personas, miPersonaId } = await contexto();
  const yo = personas.find((p) => p.id === miPersonaId)?.nombre ?? user.email;
  return (
    <div className="mx-auto max-w-7xl px-4 pb-28 md:pb-16">
      <header className="sticky top-0 z-20 -mx-4 mb-5 border-b border-borde bg-fondo/95 px-4 pt-3 pb-2 backdrop-blur md:mb-6">
        <div className="flex items-center justify-between gap-3 md:mb-2">
          <Link href="/" className="flex items-center gap-2 font-bold">
            <span aria-hidden className="flex size-7 items-center justify-center rounded-lg bg-marca text-sm text-white">RD</span>
            {hogar.nombre}
          </Link>
          <div className="flex items-center gap-3 text-sm text-tenue">
            <span className="hidden sm:inline">{yo}</span>
            <form action={cerrarSesion}>
              <button className="rounded px-1 hover:text-texto hover:underline">Salir</button>
            </form>
          </div>
        </div>
        <Navegacion />
      </header>
      <main>{children}</main>
      <BarraInferior />
    </div>
  );
}
