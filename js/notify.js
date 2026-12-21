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
      await fetch(c.correoUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ clave: c.correoClave, asunto: m.asunto, texto: m.texto }) });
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
  MailApp.sendEmail({ to: PARA, subject: d.asunto, body: d.texto });
  return ContentService.createTextOutput('ok');
}

// Ejecuta esta función una vez para dar permiso de enviar correos
function probar() {
  MailApp.sendEmail({ to: PARA, subject: 'Prueba: avisos del aserradero', body: 'Si te llegó este correo, los avisos funcionan.' });
}`;
}

// Textos de cada aviso
const cli = id => DB.get('clientes', id)?.nombre || 'Cliente';
const lineasItems = items => items.map(it => '• ' + M.nombreLinea(it) + (it.kind === 'madera' ? ` (${it.largo} m)` : '') + ' — ' + M.fmt$(it.total));

export const AVISOS = {
  fiado(v) {
    avisar(`Fiado: ${cli(v.clienteId)} ${M.fmt$(v.total)}`, [`Se le fió a ${cli(v.clienteId)} por ${M.fmt$(v.total)}.`, '', ...lineasItems(v.items), '', `Ahora debe en total: ${M.fmt$(Math.max(0, M.deudaCliente(v.clienteId).deuda))}`]);
  },
  pedido(p) {
    const total = p.items.reduce((s, l) => s + l.total, 0);
    const sena = (p.senas || []).reduce((s, x) => s + x.monto, 0);
    avisar(`Pedido nuevo: ${cli(p.clienteId)} ${M.fmt$(total)}`, [`Pedido de ${cli(p.clienteId)} para el ${p.entrega ? M.fechaLarga(p.entrega) : '(sin fecha)'}.`, '', ...lineasItems(p.items), '', `Total: ${M.fmt$(total)}`, sena ? `Seña: ${M.fmt$(sena)}` : 'Sin seña', p.nota ? `Nota: ${p.nota}` : ''].filter(x => x !== ''));
  },
  pedidoEntregado(p, v) {
    avisar(`Pedido entregado: ${cli(p.clienteId)}`, [`Se entregó el pedido de ${cli(p.clienteId)}.`, `Cobrado al entregar: ${M.fmt$(v.total)} (${M.PAGOS[v.pago]?.nombre})`]);
  },
  sena(p, monto, medio) {
    avisar(`Seña de pedido: ${cli(p.clienteId)} ${M.fmt$(monto)}`, [`${cli(p.clienteId)} dejó ${M.fmt$(monto)} de seña (${M.PAGOS[medio]?.nombre}).`]);
  },
  abono(a) {
    avisar(`Pago de fiado: ${cli(a.clienteId)} ${M.fmt$(a.monto)}`, [`${cli(a.clienteId)} pagó ${M.fmt$(a.monto)} de su deuda (${M.PAGOS[a.medio]?.nombre}).`, a.estado === 'pendiente' ? 'Falta confirmarlo en la app (Fiados → Pagos por confirmar).' : '', a.nota ? `Nota: ${a.nota}` : '', `Le queda por pagar: ${M.fmt$(Math.max(0, M.deudaCliente(a.clienteId).deuda - (a.estado === 'pendiente' ? a.monto : 0)))}`].filter(Boolean));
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
