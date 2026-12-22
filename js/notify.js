// Avisos por correo, gratis, usando un script de Google (Gmail de la cuenta
// que lo instala). La app manda cada aviso al script y este envía el correo.
// Si no hay internet, el aviso queda en cola y se manda después.
import * as DB from './db.js';
import * as M from './model.js';

const LS_COLA = 'pos_aserradero_correos_v1';
let cola = [];
try { cola = JSON.parse(localStorage.getItem(LS_COLA) || '[]'); } catch { cola = []; }
const guardar = () => { try { localStorage.setItem(LS_COLA, JSON.stringify(cola)); } catch {} };

const cfg = () => DB.get('config', 'config') || {};
const quien = () => DB.get('usuarios', localStorage.getItem('pos_aserradero_usuario'))?.nombre || '';

export function avisar(asunto, lineas) {
  const c = cfg();
  if (!c.correoUrl) return;
  const negocio = c.negocio || 'Aserradero';
  const ahora = new Date();
  const texto = [...lineas, '', `Anotado por: ${quien()}`, `Fecha: ${ahora.toLocaleDateString('es-CL')} ${ahora.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}`, '', `— ${negocio}`].join('\n');
  cola.push({ asunto: `[${negocio}] ${asunto}`, texto, ts: Date.now() });
  guardar();
  enviar();
}

let enviando = false;
export async function enviar() {
  const c = cfg();
  if (enviando || !cola.length || !c.correoUrl || !navigator.onLine) return;
  enviando = true;
  try {
    while (cola.length) {
      const m = cola[0];
      // text/plain + no-cors: el script de Google lo acepta sin permisos extra
      await fetch(c.correoUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ clave: c.correoClave, asunto: m.asunto, texto: m.texto, ...(m.pdf ? { pdf: m.pdf, pdfNombre: m.pdfNombre } : {}) }) });
      cola.shift();
      guardar();
    }
  } catch { /* sin conexión: se reintenta después */ }
  enviando = false;
}
window.addEventListener('online', enviar);
setInterval(enviar, 60000);
setTimeout(enviar, 3000);

export function scriptGoogle(correos, clave) {
  return `// Avisos por correo del aserradero. Pegar en script.google.com
const CLAVE = '${clave}';
const PARA = '${correos.replace(/'/g, '')}';

function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  if (d.clave !== CLAVE) return ContentService.createTextOutput('no');
  const op = { to: PARA, subject: d.asunto, body: d.texto };
  // El informe de cierre llega con el PDF adjunto
  if (d.pdf) op.attachments = [Utilities.newBlob(Utilities.base64Decode(d.pdf), 'application/pdf', d.pdfNombre || 'informe.pdf')];
  MailApp.sendEmail(op);
  return ContentService.createTextOutput('ok:' + PARA);
}

// Abrir la URL en el navegador muestra esto (sirve para revisar)
function doGet() {
  return ContentService.createTextOutput('Funciona. Los avisos van a: ' + PARA);
}

// Ejecuta esta función una vez para dar permiso de enviar correos
function probar() {
  MailApp.sendEmail({ to: PARA, subject: 'Prueba: avisos del aserradero', body: 'Si te llegó este correo, los avisos funcionan.' });
}`;
}

// Al cerrar la caja: manda el informe (texto) con el PDF ordenado adjunto
export async function correoCierre(dia) {
  const c = cfg();
  if (!c.correoUrl) return false;
  const P = await import('./informePdf.js');
  const blob = await P.pdfCierre(dia);
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
  const negocio = c.negocio || 'Aserradero';
  cola.push({ asunto: `[${negocio}] Cierre de caja ${M.fechaLarga(dia)}`, texto: M.informeTexto(dia).replace(/\*/g, '') + '\n\n(El informe ordenado va en el PDF adjunto.)', pdf: btoa(bin), pdfNombre: P.nombrePdf(dia), ts: Date.now() });
  guardar();
  enviar();
  return true;
}

// Prueba de verdad: espera la respuesta del script y dice qué pasó.
export async function probarCorreo() {
  const c = cfg();
  if (!c.correoUrl) return { ok: false, msg: 'Los avisos no están activados.' };
  let t = '';
  try {
    const r = await fetch(c.correoUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ clave: c.correoClave, asunto: `[${c.negocio || 'Aserradero'}] Prueba de avisos`, texto: 'Si te llegó este correo, los avisos de la app funcionan.' }) });
    t = (await r.text()).trim();
  } catch {
    return { ok: false, msg: 'Google no deja entrar a la app. En script.google.com toca <b>Implementar → Gestionar implementaciones</b>, toca el lápiz y revisa que "Quién tiene acceso" diga <b>Cualquier persona</b>. Si no, revisa que la URL pegada sea la de la aplicación web (termina en /exec).' };
  }
  if (t.startsWith('ok')) {
    const para = t.slice(3);
    return { ok: true, msg: `Google recibió la prueba y mandó el correo${para ? ` a <b>${para.replace(/</g, '')}</b>` : ''}. Si no lo ves en unos minutos, revisa la carpeta <b>Spam</b> o <b>Promociones</b>.` };
  }
  if (t === 'no') return { ok: false, msg: 'El código pegado en Google es de otra vez (la clave no coincide). Toca <b>Cambiar</b>, copia el código de nuevo, pégalo en Google reemplazando todo y haz una <b>Nueva implementación</b>.' };
  if (/MailApp|permis|authoriz|autoriz/i.test(t)) return { ok: false, msg: 'Falta darle permiso a Google para mandar correos. En script.google.com elige la función <b>probar</b>, toca <b>Ejecutar</b> y acepta los permisos.' };
  const err = (t.match(/(Exception|Error|TypeError|ReferenceError)[^<]{0,160}/) || [])[0];
  return { ok: false, msg: 'Google respondió con un problema' + (err ? `: <code>${err.replace(/</g, '')}</code>` : '.') + ' Lo más seguro es copiar el código otra vez (botón <b>Cambiar</b>), pegarlo en Google y hacer una <b>Nueva implementación</b>.' };
}

// Textos de cada aviso
const cli = id => DB.get('clientes', id)?.nombre || 'Cliente';
const lineasItems = items => items.map(it => '• ' + M.nombreLinea(it) + (it.kind === 'madera' ? ` (${it.largo} m)` : '') + ' — ' + M.fmt$(it.total));

export const AVISOS = {
  ventaCambio(v, que) {
    avisar(`Cambio en una venta: ${que.split(':')[0].split(' (')[0]}`, [que, '', `Venta de las ${M.hora(v.ts)} del ${new Date(v.ts).toLocaleDateString('es-CL')}, la hizo ${DB.get('usuarios', v.userId)?.nombre || ''}.`, ...lineasItems(v.items.map(it => ({ ...it, cantidad: Math.abs(it.cantidad) }))), `Total: ${M.fmt$(v.total)} (${M.pagoTexto(v, false)})`]);
  },
  fiado(v) {
    const f = M.montoPago(v, 'fiado');
    avisar(`Fiado: ${cli(v.clienteId)} ${M.fmt$(f)}`, [`Se le fió a ${cli(v.clienteId)} por ${M.fmt$(f)}.`, ...(v.otraFecha ? [`Fecha del fiado: ${M.fechaLarga(v.dia)} (anotado hoy).`] : []), f !== v.total ? `Compra de ${M.fmt$(v.total)}: ${M.pagoTexto(v, false)}.` : '', '', ...lineasItems(v.items), '', `Ahora debe en total: ${M.fmt$(Math.max(0, M.deudaCliente(v.clienteId).deuda))}`]);
  },
  pedido(p) {
    const total = p.items.reduce((s, l) => s + l.total, 0);
    const sena = (p.senas || []).reduce((s, x) => s + x.monto, 0);
    avisar(`Pedido nuevo: ${cli(p.clienteId)} ${M.fmt$(total)}`, [`Pedido de ${cli(p.clienteId)} para el ${p.entrega ? M.fechaLarga(p.entrega) : '(sin fecha)'}.`, '', ...lineasItems(p.items), '', `Total: ${M.fmt$(total)}`, sena ? `Abono: ${M.fmt$(sena)}` : 'Sin abono', p.nota ? `Nota: ${p.nota}` : ''].filter(x => x !== ''));
  },
  pedidoEntregado(p, v) {
    avisar(`Pedido entregado: ${cli(p.clienteId)}`, [`Se entregó el pedido de ${cli(p.clienteId)}.`, `Cobrado al entregar: ${M.fmt$(v.total)} (${M.pagoTexto(v, false)})`]);
  },
  sena(p, monto, medio) {
    avisar(`Abono de pedido: ${cli(p.clienteId)} ${M.fmt$(monto)}`, [`${cli(p.clienteId)} dejó ${M.fmt$(monto)} de abono (${M.PAGOS[medio]?.nombre}).`]);
  },
  abono(a) {
    avisar(`Pago de fiado: ${cli(a.clienteId)} ${M.fmt$(a.monto)}`, [`${cli(a.clienteId)} pagó ${M.fmt$(a.monto)} de su deuda (${M.PAGOS[a.medio]?.nombre}).`, a.estado === 'pendiente' ? 'Falta confirmarlo en la app (Fiados → Pagos por confirmar).' : '', a.nota ? `Nota: ${a.nota}` : '', `Le queda por pagar: ${M.fmt$(Math.max(0, M.deudaCliente(a.clienteId).deuda - (a.estado === 'pendiente' ? a.monto : 0)))}`].filter(Boolean));
  },
  devPrestamo(nombre, monto, medio, debe) {
    avisar(`Devolución de préstamo: ${nombre} ${M.fmt$(monto)}`, [`${nombre} devolvió ${M.fmt$(monto)} (${medio === 'sueldo' ? 'descontado del sueldo' : 'en efectivo, entró a la caja'}).`, `Le queda por devolver: ${M.fmt$(Math.max(0, debe))}`]);
  },
  ingreso(motivo, monto) {
    avisar(`Ingreso de plata: ${M.fmt$(monto)}`, [`Entraron ${M.fmt$(monto)} a la caja.`, `Motivo: ${motivo}`]);
  },
  salida(s) {
    avisar(`Salida de plata: ${M.MOTIVOS_SALIDA[s.motivo]?.nombre || s.motivo} ${M.fmt$(s.monto)}`, [`Se sacaron ${M.fmt$(s.monto)} de la caja.`, `Motivo: ${M.MOTIVOS_SALIDA[s.motivo]?.nombre || s.motivo}`, s.detalle ? `Detalle: ${s.detalle}` : ''].filter(Boolean));
  },
  gasto(g) {
    avisar(`Gasto: ${g.categoria} ${M.fmt$(g.monto)}`, [`Se anotó un gasto de ${M.fmt$(g.monto)}.`, `Tipo: ${g.categoria}`, g.detalle ? `Detalle: ${g.detalle}` : ''].filter(Boolean));
  },
  compra(c) {
    avisar(`Compra de madera: ${c.proveedor || ''} ${M.fmt$(c.monto)}`, [`Compra de madera por ${M.fmt$(c.monto)}${c.pagado === false ? ' (todavía no se paga)' : ''}.`, c.proveedor ? `Proveedor: ${c.proveedor}` : '', c.detalle ? `Qué: ${c.detalle}` : '', c.cantidad ? `Cantidad: ${c.cantidad}` : ''].filter(Boolean));
  },
};
