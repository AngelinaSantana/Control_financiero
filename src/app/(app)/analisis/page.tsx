import { AnalisisDeudas } from "@/components/AnalisisDeudas";
import { Encabezado } from "@/components/ui";
import { cargarAnio, cargarDeudas, construirDeudas, referenciaMensual } from "@/lib/cargas";
import { contexto, leerTodo } from "@/lib/datos";
import { hoyISO } from "@/lib/fechas";
import { saldosAhorro } from "@/lib/finanzas/resumen";
import { num, type FondoAhorro, type MovAhorro } from "@/lib/tipos";

export const metadata = { title: "Análisis de deudas" };

export default async function Analisis() {
  const ctx = await contexto();
  const { supabase, hogar, categorias } = ctx;
  const hoy = hoyISO();
  const anio = Number(hoy.slice(0, 4));

  const [{ estadosPrestamos, estadosTarjetas }, actual, anterior, fondos, movsAhorro] = await Promise.all([
    cargarDeudas(ctx),
    cargarAnio(ctx, anio),
    cargarAnio(ctx, anio - 1),
    leerTodo<FondoAhorro>(supabase, "fondos_ahorro", undefined, { columna: "orden" }),
    leerTodo<MovAhorro>(supabase, "ahorro_movimientos"),
  ]);

  const deudas = construirDeudas(estadosPrestamos, estadosTarjetas);

  // Ingreso y gasto de referencia: promedio de los últimos 3 meses con ingresos registrados
  const { ingresoMensual, gastoMensual } = referenciaMensual(anio, actual, anterior, categorias);

  const saldos = saldosAhorro(fondos, movsAhorro);
  const emergencia = fondos.find((f) => f.nombre.toLowerCase().includes("emergencia"));
  // Mientras haya deudas caras, el simulador propone un colchón inicial de 1 mes de gastos
  // (no la meta completa del fondo, que frenaría el pago de deudas durante años).
  const metaCompleta = num(emergencia?.meta) || num(hogar.meses_fondo_emergencia) * gastoMensual;
  const fondo = {
    saldo: emergencia ? saldos.get(emergencia.id)?.saldo ?? 0 : 0,
    meta: Math.round(Math.min(metaCompleta || gastoMensual, gastoMensual)),
  };

  return (
    <>
      <Encabezado
        titulo="Análisis de deudas"
        subtitulo="Diagnóstico de tus préstamos y tarjetas, y un simulador para decidir a qué abonar"
      />
      <AnalisisDeudas deudas={deudas} ingresoMensual={ingresoMensual} limiteDeuda={num(hogar.limite_deuda)} fondo={fondo} hoy={hoy} />
    </>
  );
}
