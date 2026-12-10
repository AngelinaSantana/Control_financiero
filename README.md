# Control_financiero

Control financiero familiar: una app web donde llevan las finanzas en pareja: presupuesto mensual, gastos, ingresos, préstamos, tarjetas, ahorros y préstamos personales.
Cada persona entra con su propia cuenta y las dos ven el mismo presupuesto.

Está basada en el libro `Control_Financiero_Familiar.xlsx` y reproduce sus hojas y fórmulas.

| Hoja del Excel | En la app |
|---|---|
| Config | **Configuración**: año, meta de ahorro, límite de deuda, tasa US$, listas |
| Presupuesto | **Presupuesto**: cuadrícula concepto × mes que se guarda al escribir; también copia un mes a otro |
| Ingresos / Gastos | **Movimientos**: registro, filtros, edición |
| Prestamos + Amort_n | **Préstamos**: interés por días, seguro, amortización y simulador de abonos extra |
| Calendario_Deuda | **Reportes**: pago total por mes y mes en que se libera cada cuota |
| Tarjetas | **Tarjetas**: saldo, utilización, sobregiro, interés y meses para saldar (RD$ y US$) |
| Ahorros | **Ahorros**: fondos, aportes y retiros, meta del fondo de emergencia |
| Resumen / Desviaciones | **Inicio** y **Reportes**: flujo neto, indicadores, planeado vs. real |
| — (nuevo) | **Personales**: lo que te deben y lo que debes a otras personas |
| — (nuevo) | **Análisis**: diagnóstico de préstamos y tarjetas, orden recomendado para abonar y simulador de estrategias |
| — (nuevo) | **Asesor**: chat con Claude que responde con tus datos reales (¿qué pasa si compro esto con esta tarjeta?, ¿qué pago primero?) |
| — (nuevo) | **Conciliación**: las notificaciones de consumo de Gmail cuadradas con tus gastos |
| — (nuevo) | **Importar**: sube el PDF del estado de cuenta; Claude extrae los movimientos y tú los revisas antes de registrarlos |
| — (nuevo) | **Voz**: dicta un gasto en una frase ("Gasté 1,500 en el súper con la Visa") o una pregunta al Asesor, y escucha sus respuestas |

## Tecnología

- **Next.js 15** (React 19, TypeScript, Server Actions) + **Tailwind CSS 4**
- **Supabase**: PostgreSQL, inicio de sesión y seguridad por filas (RLS); cada usuario solo ve los datos de su hogar
- **Recharts** para las gráficas, **Vitest** para las pruebas de los cálculos

```
src/
  app/
    (app)/             pantallas con sesión: inicio, movimientos, presupuesto, préstamos…
    (app)/importar/    importación de estados de cuenta (PDF → Claude → revisión)
    (app)/asesor/      chat con Claude y herramientas sobre los datos
    (app)/conciliacion/ notificaciones de consumo vs. gastos
    api/notificaciones/ recibe los correos del script de Gmail (token del hogar)
    login/  hogar/     inicio de sesión; crear hogar o unirse a uno
    acciones.ts        todas las escrituras (Server Actions)
  components/          interfaz reutilizable
  lib/
    finanzas/          cálculos puros (amortización, tarjetas, resumen) + pruebas
    importacion/       lectura de PDF, extracción con Claude y propuestas + pruebas
    asesor/            herramientas del chat
    notificaciones/    lector de notificaciones, conciliación y script de Gmail + pruebas
    datos.ts cargas.ts lectura desde Supabase
supabase/migrations/   esquema SQL completo (tablas, RLS, funciones)
scripts/importar_excel.py   importación de tu Excel
```

## Puesta en marcha

### 1. Crear la base de datos en Supabase
1. Crea un proyecto gratis en [supabase.com](https://supabase.com).
2. Ve a **SQL Editor**, pega el contenido de `supabase/migrations/0001_esquema.sql` y pulsa **Run**.
   Si ya lo habías ejecutado antes de esta versión, ejecuta también, en orden, `0002_permisos.sql`, `0003_pagado_con_tarjeta.sql`, `0004_reglas_importacion.sql`, `0005_penalidad_prestamos.sql` y `0006_notificaciones.sql`. El 0002 da a la app permiso para leer y escribir las tablas (si falta, la app se queda en la pantalla de bienvenida).
3. En **Authentication → Providers → Email**, deja activado Email. Si no quieres confirmar el correo al registrarte, desactiva "Confirm email".
4. En **Project Settings → API** copia la *Project URL* y la *anon public key*.

### 2. Correr la app
```bash
cp .env.example .env.local      # pega la URL y la anon key
npm install
npm run dev                     # http://localhost:3000
```

### 3. Crear el hogar e invitar a tu pareja
1. Crea tu cuenta y elige **Crear un hogar nuevo**. Escribe tu nombre tal como aparece en el Excel (por ejemplo `Wife`).
2. En **Configuración** verás el **código de invitación**.
3. Tu pareja crea su cuenta, elige **Unirme a un hogar**, escribe el código y su nombre (`Husband`). Si ya existe una persona con ese nombre (por la importación), se enlaza con ella.

### 4. Importar los datos del Excel
```bash
pip install openpyxl
python3 scripts/importar_excel.py Control_Financiero_Familiar.xlsx \
    --codigo TU_CODIGO --wife "Wife" --husband "Husband" > importar.sql
```
Pega `importar.sql` en el SQL Editor de Supabase y ejecútalo. El script:
- carga las listas de Config, el presupuesto, los ingresos, los gastos, los préstamos, las tarjetas y los ahorros;
- toma los saldos de préstamos y tarjetas como una **foto** del 31-oct-2026 (cámbiala con `--fecha-foto`). A partir de esa fecha, lo que registres en la app actualiza los saldos;
- convierte a US$ las tarjetas en dólares (con `--tasa 60.95`, la tasa que usaba el Excel);
- se niega a correr dos veces sobre el mismo hogar.

> `importar.sql` y el `.xlsx` contienen tus datos personales: están en `.gitignore` y no deben subirse al repositorio.

### 5. Importar estados de cuenta en PDF (opcional)
La pantalla **Importar** usa la API de Claude para leer los PDF de los bancos.
1. Crea una cuenta en [platform.claude.com](https://platform.claude.com), agrega saldo en **Billing** y crea una clave en **API Keys**.
2. En Vercel → Settings → Environment Variables agrega `ANTHROPIC_API_KEY` con esa clave y vuelve a desplegar.
3. Ejecuta `supabase/migrations/0004_reglas_importacion.sql` en Supabase (guarda lo que la app aprende de tus correcciones).

Cómo funciona: la app abre el PDF (también con contraseña, que no se guarda), extrae el texto y se lo envía a Claude
(`claude-opus-5-5`, salida estructurada validada). Cada movimiento llega con una propuesta (compra con tarjeta, pago a tarjeta,
cargo/interés, gasto, ingreso, cuota de préstamo o ignorar) que se puede corregir. Los ya registrados (mismo monto y fecha ±3 días)
vienen marcados para ignorar, y al importar un estado de tarjeta se puede actualizar su saldo conocido al saldo del corte.
Costo aproximado: unos centavos de dólar por estado de cuenta.

### 6. Asesor (opcional)
La pantalla **Asesor** usa la misma clave `ANTHROPIC_API_KEY`. Claude responde llamando a herramientas que calculan con los datos
reales de la app (estado del mes, tarjetas, préstamos, simular una compra, plan de abono, gastos del mes); nunca inventa números.
Las conversaciones no se guardan en la base de datos. Unos centavos de dólar por pregunta.

### 6b. Voz y uso en el celular
- **Registro rápido** (en Movimientos y con el botón **+** de la barra inferior del celular): toca el micrófono y di el movimiento,
  o escríbelo en una frase. Se precarga el formulario (fecha, monto, concepto, categoría, responsable y tarjeta) y tú confirmas con
  **Registrar**: nada se guarda sin revisarlo. Entiende "ayer", "en dólares" (usa la tasa de Configuración) y "en efectivo".
  Con `ANTHROPIC_API_KEY` lo interpreta Claude (≈1 centavo); sin clave, con reglas sencillas.
- **Asesor**: toca el micrófono una vez y habla: el texto se escribe mientras hablas y, al hacer una pausa (unos 2 segundos),
  la pregunta se envía sola (toca ■ para enviarla antes). Se puede desmarcar "Enviar sola al terminar de hablar" para revisarla
  primero. Botón **Escuchar** en cada respuesta y opción para leerlas en voz alta.
- El dictado y la lectura usan las funciones de voz del navegador (Chrome, Edge o Safari; gratis). Si el navegador no las tiene,
  usa el micrófono del teclado del celular.
- **iPad / iPhone (Safari)**: usa el dictado de Siri en español (EE. UU.). Requiere Ajustes → General → Teclado → Activar dictado,
  y permitir el micrófono (Ajustes → Safari → Micrófono). La lectura en voz alta se activa al tocar el micrófono o Enviar.
- **Agregar a la pantalla de inicio**: en el celular, menú del navegador → "Agregar a pantalla de inicio" para abrirla como una app.

### 7. Notificaciones de consumo por correo (opcional)
1. Ejecuta `supabase/migrations/0006_notificaciones.sql` en Supabase.
2. En **Tarjetas**, escribe los **últimos 4 dígitos** de cada tarjeta.
3. En **Configuración → Notificaciones de consumo por correo**, copia el script y pégalo en script.google.com (cada persona en su Gmail);
   ejecuta la función `instalar`. Cada 10 minutos envía a `/api/notificaciones` los correos de los bancos de la lista `REMITENTES`.
4. En **Conciliación** cada notificación aparece cuadrada con tus gastos (misma tarjeta, fecha ±3 días, mismo monto; en US$ se tolera el
   redondeo de la tasa): confirmar, registrar como gasto (con la categoría aprendida del comercio), asignar tarjeta o ignorar.

El Banco Popular se lee con reglas (gratis); otros bancos con Claude (≈1 centavo por correo). El script se identifica con una clave
secreta del hogar (se puede regenerar en Configuración).

### 8. Publicar (opcional)
Importa el repositorio en [Vercel](https://vercel.com), agrega las variables `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`, y despliega.
En Supabase → Authentication → URL Configuration, pon la URL de Vercel como *Site URL*.

## Cómo se calculan las cosas

- **Préstamos**: interés = saldo × (tasa anual ÷ base de días) × días reales del período. Capital = cuota total − interés − seguro. En la última cuota pactada se liquida el saldo restante.
  Si registras un gasto y eliges "¿Es cuota de un préstamo?", el saldo baja solo. Se suman los montos, así que una cuota pagada en dos quincenas cuenta como una.
- **Tarjetas**: saldo = saldo conocido + consumos + cargos − pagos. Un gasto con **"Pagado con: tarjeta"** cuenta como gasto de su categoría y sube la deuda;
  un gasto marcado **"Pago A una tarjeta"** baja la deuda y es una transferencia: no se suma otra vez en los gastos (sí en el servicio de deuda). El interés estimado sale del saldo que queda después del pago programado.
- **Resumen**: el servicio de deuda es la suma de los gastos en categorías que empiezan con "Deuda". La tasa de ahorro es aportes menos retiros, dividido entre los ingresos.
- **Préstamos personales**: no cuentan como ingreso ni como gasto, para no inflar los ingresos reales.
- **Estrategia Recomendada** (la misma en Inicio, Préstamos, Tarjetas y Análisis; todo se calcula en la app, sin costo).
  Cada mes se pagan primero las cuotas y mínimos normales; el dinero extra se reparte así:
  1. **Sacar del sobregiro**: a cada tarjeta por encima de su límite se le abona solo lo necesario para bajarla al límite
     (mayor tasa primero; si empatan, el sobregiro más pequeño). Después compite como las demás.
  2. **Saldar ya**: con lo que quede, se saldan las deudas cuyo pago mensual es ≥ 8 % del saldo, si alcanza para dejarlas en cero
     (la que más libera por peso primero); ese pago queda libre para las demás.
  3. **Por costo real**: tasa + seguros y cargos fijos, menos la penalidad por pago anticipado.
  4. **Sin interés** al final.
  El simulador usa interés mensual (tasa ÷ 12) y compara con Avalancha, Bola de nieve y un orden propio.

## Desarrollo
Utilidades compartidas: `lib/numeros` (redondeo, acentos, conversión a RD$), `lib/fechas`, `lib/formato` (montos y porcentajes),
`lib/formularios` (lectura y validación de formularios en las Server Actions), `lib/claude` (modelo y errores de Claude) y
`lib/voz` (lectura en voz alta e interpretación de frases).
```bash
npm test          # pruebas de los cálculos (validadas contra las cifras del Excel)
npm run lint      # verificación de tipos
npm run build
```
