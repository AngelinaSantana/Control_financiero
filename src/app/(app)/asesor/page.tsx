import { ChatAsesor } from "@/components/ChatAsesor";
import { Encabezado, Panel } from "@/components/ui";
import { contexto } from "@/lib/datos";

export const metadata = { title: "Asesor" };

// Una respuesta con varios cálculos puede tardar; Vercel corta antes por defecto.
export const maxDuration = 120;

export default async function Asesor() {
  await contexto();
  const configurado = !!process.env.ANTHROPIC_API_KEY;
  return (
    <>
      <Encabezado titulo="Asesor" subtitulo="Pregunta en tus palabras: compras, deudas, presupuesto. Responde con tus datos reales." />
      {configurado ? <ChatAsesor /> : (
        <Panel titulo="Falta conectar Claude">
          <p className="text-sm">Agrega <code>ANTHROPIC_API_KEY</code> en Vercel (Settings → Environment Variables) y vuelve a desplegar.</p>
        </Panel>
      )}
      <p className="mt-3 text-xs text-tenue">
        Cada pregunta envía a Claude un resumen de tus deudas, tarjetas y presupuesto para calcular la respuesta (unos centavos de dólar por pregunta).
        Las conversaciones no se guardan en la base de datos. Son sugerencias, no asesoría financiera profesional.
      </p>
    </>
  );
}
