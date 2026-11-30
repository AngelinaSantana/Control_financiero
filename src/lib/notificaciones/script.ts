/** Remitentes de bancos que se buscan en Gmail (se pueden agregar más en el script). */
export const REMITENTES_BANCOS = ["popularenlinea.com"];

/**
 * Script de Google Apps Script que cada persona pega en su cuenta de Gmail.
 * Busca las notificaciones de consumo de los bancos y las envía a la app.
 * Solo salen de Gmail los correos que coinciden con la búsqueda.
 */
export function scriptGmail(url: string, token: string): string {
  return `// ============================================================
// Control Financiero Familiar — envío de notificaciones de consumo
// 1) Pega este código en script.google.com (proyecto nuevo) y guarda.
// 2) Elige la función "instalar" arriba y pulsa Ejecutar. Acepta los permisos.
// Listo: cada 10 minutos se envían a la app las notificaciones nuevas.
// ============================================================

const URL_APP = ${JSON.stringify(url)};
const TOKEN = ${JSON.stringify(token)};

// Bancos que envían las notificaciones (agrega el dominio de otros bancos aquí)
const REMITENTES = ${JSON.stringify(REMITENTES_BANCOS)};
// Palabras del asunto de una notificación de consumo
const ASUNTO = '(consumo OR transacción OR transaccion OR compra OR cargo OR autorización OR autorizacion)';

function busqueda_(dias) {
  return 'from:(' + REMITENTES.join(' OR ') + ') subject:' + ASUNTO + ' newer_than:' + dias + 'd';
}

function enviar_(dias) {
  const props = PropertiesService.getUserProperties();
  const enviados = JSON.parse(props.getProperty('enviados') || '[]');
  const mensajes = [];
  GmailApp.search(busqueda_(dias), 0, 100).forEach(function (hilo) {
    hilo.getMessages().forEach(function (m) {
      const id = m.getId();
      if (enviados.indexOf(id) >= 0) return;
      mensajes.push({ id: id, de: m.getFrom(), asunto: m.getSubject(), fecha: m.getDate().toISOString(), texto: m.getPlainBody().slice(0, 8000) });
    });
  });
  if (!mensajes.length) return 'Sin notificaciones nuevas';
  const r = UrlFetchApp.fetch(URL_APP, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ token: TOKEN, mensajes: mensajes.slice(0, 100) }),
  });
  if (r.getResponseCode() !== 200) throw new Error('La app respondió ' + r.getResponseCode() + ': ' + r.getContentText());
  const respuesta = JSON.parse(r.getContentText());
  const reintentar = respuesta.reintentar || [];
  mensajes.slice(0, 100).forEach(function (m) { if (reintentar.indexOf(m.id) < 0) enviados.push(m.id); });
  props.setProperty('enviados', JSON.stringify(enviados.slice(-300)));
  return 'Enviadas: ' + respuesta.guardadas + ' · no eran consumos: ' + respuesta.no_consumos;
}

/** Se ejecuta cada 10 minutos: notificaciones de los últimos 3 días. */
function enviarNotificaciones() {
  Logger.log(enviar_(3));
}

/** Ejecútala una vez: instala el envío automático y manda las de los últimos 30 días. */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'enviarNotificaciones') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarNotificaciones').timeBased().everyMinutes(10).create();
  Logger.log(enviar_(30));
}

/** Para dejar de enviar: ejecútala y se quita el envío automático. */
function desinstalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  Logger.log('Envío automático desactivado');
}
`;
}
