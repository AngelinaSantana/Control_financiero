"use client";

import Link from "next/link";
import { useState } from "react";
import { ajustarSaldoTarjeta } from "@/app/acciones";
import { dinero } from "@/lib/formato";
import { BotonEnviar } from "@/components/BotonEnviar";

const MOTIVOS = ["Cargo por sobregiro", "Intereses del banco", "Comisión o cargo", "Pago no registrado", "Consumo no registrado", "Otro"];

/** Ajusta una tarjeta al saldo real que muestra el banco, con vista previa de la diferencia. */
export function AjusteSaldo({ tarjetaId, nombre, moneda, saldoApp, saldoConocido, fechaConocido, hoy, volver }: {
  tarjetaId: string;
  nombre: string;
  moneda: "DOP" | "USD";
  saldoApp: number;
  saldoConocido: number;
  fechaConocido: string;
  hoy: string;
  volver: string;
}) {
  const [real, setReal] = useState("");
  const [modo, setModo] = useState<"ajuste" | "reemplazar">("ajuste");
  const [motivoElegido, setMotivoElegido] = useState<string | null>(null);
  const valor = Number(real.replace(/,/g, ""));
  const diferencia = real && Number.isFinite(valor) ? Math.round((valor - saldoApp) * 100) / 100 : null;
  // Motivo sugerido según el signo de la diferencia, hasta que la persona elija uno
  const motivo = motivoElegido ?? (diferencia !== null && diferencia < 0 ? "Pago no registrado" : "Cargo por sobregiro");
  const campo = "w-full rounded-lg border border-borde bg-superficie px-3 py-2 text-sm";
  const [d, m, a] = fechaConocido.slice(0, 10).split("-").reverse();

  return (
    <section id="ajuste" className="mb-4 scroll-mt-28 rounded-2xl border border-marca/40 bg-marca/5 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Ajustar {nombre} al saldo real</h2>
          <p className="text-sm text-tenue">
            En la app: <strong className="text-texto">{dinero(saldoApp, moneda)}</strong> · último saldo conocido {dinero(saldoConocido, moneda)} al {d}/{m}/{a}
          </p>
        </div>
        <Link href="/tarjetas" className="text-sm text-tenue hover:underline">Cerrar</Link>
      </div>

      <form action={ajustarSaldoTarjeta} className="grid gap-3 md:grid-cols-4">
        <input type="hidden" name="tarjeta_id" value={tarjetaId} />
        <input type="hidden" name="volver" value={volver} />
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="font-medium text-tenue">Saldo real hoy ({moneda === "USD" ? "US$" : "RD$"})</span>
          <input name="saldo_real" required inputMode="decimal" value={real} onChange={(e) => setReal(e.target.value)} placeholder="54,200.00" className={campo} autoFocus />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="font-medium text-tenue">A la fecha</span>
          <input type="date" name="fecha" required defaultValue={hoy} className={campo} />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="font-medium text-tenue">Motivo de la diferencia</span>
          <select name="motivo" value={motivo} onChange={(e) => setMotivoElegido(e.target.value)} className={campo} disabled={modo === "reemplazar"}>
            {MOTIVOS.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="font-medium text-tenue">Nota (opcional)</span>
          <input name="nota" placeholder="Según la app del banco" className={campo} disabled={modo === "reemplazar"} />
        </label>

        <fieldset className="space-y-1 text-sm md:col-span-4">
          <label className="flex items-start gap-2">
            <input type="radio" name="modo" value="ajuste" checked={modo === "ajuste"} onChange={() => setModo("ajuste")} className="mt-0.5 accent-marca" />
            <span><strong>Registrar la diferencia como ajuste</strong> (recomendado): queda en el historial de la tarjeta con su motivo y se puede deshacer.</span>
          </label>
          <label className="flex items-start gap-2">
            <input type="radio" name="modo" value="reemplazar" checked={modo === "reemplazar"} onChange={() => setModo("reemplazar")} className="mt-0.5 accent-marca" />
            <span><strong>Reemplazar el saldo conocido</strong>: como si fuera un estado de cuenta nuevo a esa fecha (lo anterior a esa fecha deja de contar).</span>
          </label>
        </fieldset>

        {diferencia !== null && (
          <p className={`rounded-lg px-3 py-2 text-sm md:col-span-4 ${Math.abs(diferencia) < 0.01 ? "bg-bueno/10 text-bueno" : "bg-superficie"}`}>
            {Math.abs(diferencia) < 0.01
              ? "Ya coincide con lo que tiene la app."
              : modo === "ajuste"
                ? <>Se registrará un <strong>{diferencia > 0 ? "cargo" : "abono"} de {dinero(Math.abs(diferencia), moneda)}</strong> y la tarjeta quedará en <strong>{dinero(valor, moneda)}</strong>.</>
                : <>El saldo conocido pasará a <strong>{dinero(valor, moneda)}</strong> ({diferencia > 0 ? "+" : "−"}{dinero(Math.abs(diferencia), moneda)} frente a la app).</>}
          </p>
        )}
        <div className="md:col-span-4">
          <BotonEnviar className="rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro">Guardar ajuste</BotonEnviar>
        </div>
      </form>
    </section>
  );
}
