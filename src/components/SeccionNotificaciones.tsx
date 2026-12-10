import { headers } from "next/headers";
import Link from "next/link";
import { regenerarTokenNotificaciones } from "@/app/acciones";
import { BotonCopiar } from "@/components/BotonCopiar";
import { Panel, claseBotonSec } from "@/components/ui";
import { scriptGmail } from "@/lib/notificaciones/script";
import { BotonEnviar } from "@/components/BotonEnviar";

/** Configuración del envío automático de notificaciones de consumo desde Gmail. */
export async function SeccionNotificaciones({ token, volver }: { token: string | null | undefined; volver: string }) {
  if (!token) {
    return (
      <Panel titulo="Notificaciones de consumo por correo" className="mb-4">
        <p className="text-sm">
          Para activarlas, ejecuta <code>supabase/migrations/0006_notificaciones.sql</code> en Supabase → SQL Editor y recarga esta página.
        </p>
      </Panel>
    );
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocolo = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const codigo = scriptGmail(`${protocolo}://${host}/api/notificaciones`, token);

  return (
    <Panel titulo="Notificaciones de consumo por correo (Gmail)" className="mb-4">
      <p className="mb-3 text-sm text-tenue">
        Un pequeño script en tu Gmail envía a la app las notificaciones de consumo de tus bancos cada 10 minutos. Quedan pendientes de confirmar en{" "}
        <Link href="/conciliacion" className="font-semibold text-marca">Conciliación</Link>. Solo salen de Gmail los correos de los bancos que coinciden con la búsqueda.
        Cada uno (tú y tu pareja) lo instala en su propia cuenta.
      </p>
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm">
        <li>Pulsa <strong>Copiar script</strong>.</li>
        <li>En la computadora, abre <strong>script.google.com</strong> con tu cuenta de Gmail y pulsa <strong>Nuevo proyecto</strong>.</li>
        <li>Borra lo que aparece, pega el script y pulsa el ícono de <strong>guardar</strong>.</li>
        <li>Arriba, en la lista de funciones, elige <strong>instalar</strong> y pulsa <strong>Ejecutar</strong>.</li>
        <li>Google pedirá permisos: elige tu cuenta → <strong>Configuración avanzada</strong> → <strong>Ir a … (no seguro)</strong> → <strong>Permitir</strong>. Es tu propio script; nadie más lo ve.</li>
        <li>Listo: envía las notificaciones de los últimos 30 días y después cada 10 minutos.</li>
      </ol>
      <p className="mb-3 text-sm">
        Importante: en <Link href="/tarjetas" className="font-semibold text-marca">Tarjetas</Link>, edita cada tarjeta y escribe sus <strong>últimos 4 dígitos</strong> para que la app reconozca a cuál pertenece cada consumo.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <BotonCopiar texto={codigo} etiqueta="Copiar script" />
        <form action={regenerarTokenNotificaciones}>
          <input type="hidden" name="volver" value={volver} />
          <BotonEnviar className={claseBotonSec} title="Si compartiste el script por error: crea una clave nueva (el script anterior deja de funcionar)">Crear clave nueva</BotonEnviar>
        </form>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-tenue">Ver el script</summary>
        <textarea readOnly value={codigo} rows={14} className="mt-2 w-full rounded-lg border border-borde bg-fondo p-2 font-mono text-xs" aria-label="Script de Gmail" />
      </details>
      <p className="mt-2 text-xs text-tenue">
        El script incluye una clave secreta de tu hogar: no lo compartas. Hoy reconoce las notificaciones del Banco Popular;
        las de otros bancos se leen con Claude (≈1 centavo de dólar cada una) y se pueden agregar más remitentes en la lista <code>REMITENTES</code> del script.
      </p>
    </Panel>
  );
}
