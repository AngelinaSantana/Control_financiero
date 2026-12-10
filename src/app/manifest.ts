import type { MetadataRoute } from "next";

/** Permite "Agregar a pantalla de inicio" en el celular y abrirla como una app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Control Financiero Familiar",
    short_name: "Finanzas",
    description: "Presupuesto, gastos, préstamos, tarjetas y ahorros del hogar",
    lang: "es-DO",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f6f8",
    theme_color: "#0f766e",
    icons: [
      { src: "/icono-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icono-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icono-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Registrar gasto", url: "/movimientos?nuevo=gasto#registro-rapido" },
      { name: "Asesor", url: "/asesor" },
    ],
  };
}
