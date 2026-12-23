// Finanzas: egresos (toda la plata que sale), detalle de entradas y salidas,
// camionadas de madera (m³ y costo) y reporte del mes con meta de ventas.
//
// Para no contar nada dos veces:
// - Salida de caja = colección 'salidas'. Gasto pagado por otro medio = 'gastos'.
// - Camionada = 'compras'. Si se paga desde la caja se crea además una salida con compraId,
//   que en los totales se cuenta UNA vez (como camionada), no como egreso aparte.
// - Retiros del dueño y préstamos a trabajadores salen de la plata pero no son gastos.
// - Vendido ≠ entró en plata: lo fiado entra recién cuando lo pagan.
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, can, toast, done, openSheet, closeSheet, go, render, moneyInput, confirmSheet } from './ui.js';
import { AVISOS } from './notify.js';
import { prestarSheet } from './prestamos.js';
import { totales as totalesCub } from './cubicacion.js';
import { sueldosPeriodo, sueldosEnEgresos } from './costos.js';

// Cuánta plata debería haber por cada medio (mismo cálculo que la caja)
export function deberiaHaberCard(d, sinEfectivo = false) {
  const ef = d.caja ? (d.caja.cerrada ? d.contado : d.esperado) : null;
  const cli = id => DB.get('clientes', id)?.nombre || '';
  // Cada pago recibido por un medio: ventas, pagos de fiado y abonos de pedidos
  const lista = k => [
    ...d.ventas.filter(v => !v.anulada).map(v => ({ ts: v.ts, que: (M.esDev(v) ? 'Devolución ' : 'Venta ') + M.numVenta(v), quien: cli(v.clienteId), monto: M.montoPago(v, k) })).filter(x => x.monto),
    ...d.abonos.filter(a => a.medio === k).map(a => ({ ts: a.ts, que: 'Pago de fiado', quien: cli(a.clienteId), monto: a.monto })),
    ...d.senas.filter(x => x.medio === k).map(x => ({ ts: x.ts, que: 'Abono pedido' + (x.pedido.num ? ' #' + x.pedido.num : ''), quien: cli(x.pedido.clienteId), monto: x.monto })),
  ].sort((a, b) => a.ts - b.ts);
  const L = { efectivo: lista('efectivo'), transferencia: lista('transferencia'), tarjeta: lista('tarjeta'), fiado: lista('fiado') };
  const n = k => `<span class="muted small">(${L[k].length})</span>`;
  const det = (k, titulo) => L[k].length ? `<details class="mt"><summary style="cursor:pointer;font-weight:600">${M.PAGOS[k].icon} Ver ${titulo} (${L[k].length})</summary><ul class="list">${L[k].map(x => `<li><div class="grow"><b>${M.hora(x.ts)}</b> · ${esc(x.que)}${x.quien ? `<div class="muted small">${esc(x.quien)}</div>` : ''}</div><b>${M.fmt$(x.monto)}</b></li>`).join('')}</ul></details>` : '';
  return `<div class="card"><h2>💰 ${sinEfectivo ? 'Plata fuera de la caja' : 'Cuánto debería haber'}</h2><table class="t"><tbody>
    ${sinEfectivo ? '' : `<tr><td>${M.PAGOS.efectivo.icon} <b>Efectivo en caja</b>${d.caja && d.caja.cerrada ? ' <span class="muted small">(al cerrar)</span>' : ''}</td><td class="n"><b class="ok">${ef == null ? 'caja sin abrir' : M.fmt$(ef)}</b></td></tr>`}
    <tr><td>${M.PAGOS.transferencia.icon} <b>Transferencias</b> ${n('transferencia')}</td><td class="n"><b>${M.fmt$(d.recibido.transferencia)}</b></td></tr>
    <tr><td>${M.PAGOS.tarjeta.icon} <b>Tarjeta</b> ${n('tarjeta')}</td><td class="n"><b>${M.fmt$(d.recibido.tarjeta)}</b></td></tr>
    <tr><td>${M.PAGOS.fiado.icon} Fiado ${n('fiado')} <span class="muted small">no entró plata</span></td><td class="n warn">${M.fmt$(d.porPago.fiado)}</td></tr>
  </tbody></table>
  ${det('transferencia', 'transferencias')}
  ${det('tarjeta', 'pagos con tarjeta')}
  ${sinEfectivo ? '' : det('efectivo', 'pagos en efectivo')}
  <p class="small muted" style="margin:8px 0 0">Incluye ventas, pagos de fiado y abonos de pedidos. Entre paréntesis: cuántas fueron.</p></div>`;
}

const usuarioNombre = id => DB.get('usuarios', id)?.nombre || '';
const fechaCorta = dia => dia ? dia.split('-').reverse().slice(0, 2).join('-') : '';
const tsDe = dia => { if (dia === M.hoy()) return Date.now(); const [y, m, d] = dia.split('-').map(Number); return new Date(y, m - 1, d, 12, 0).getTime(); };
const nombreMes = ym => { const [y, m] = ym.split('-').map(Number); const s = new Date(y, m - 1, 1).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const ORIGEN = { caja: 'De la caja', transferencia: 'Transferencia', tarjeta: 'Tarjeta u otro', afuera: 'Plata de afuera' };
const m3txt = v => (Math.round((v || 0) * 1000) / 1000).toLocaleString('es-CL', { maximumFractionDigits: 3 });

// ---------- Períodos ----------
function rangoDe(per, mes) {
  const d = new Date(), H = M.hoy(d);
  if (per === 'hoy') return [H, H];
  if (per === 'semana') { const s = new Date(d); s.setDate(d.getDate() - (d.getDay() + 6) % 7); return [M.hoy(s), H]; }
  if (per === 'mesant') { const s = new Date(d.getFullYear(), d.getMonth() - 1, 1), e = new Date(d.getFullYear(), d.getMonth(), 0); return [M.hoy(s), M.hoy(e)]; }
  if (per === 'elegir' && mes) { const [y, m] = mes.split('-').map(Number); return [mes + '-01', M.hoy(new Date(y, m, 0))]; }
  return [H.slice(0, 8) + '01', H];
}
const PERIODOS = [['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Este mes'], ['mesant', 'Mes pasado']];
const segPeriodo = (per, act) => `<div class="seg">${PERIODOS.map(([k, n]) => `<button class="${per === k ? 'on' : ''}" data-act="${act}" data-v="${k}">${n}</button>`).join('')}</div>`;

// ---------- Todo lo que sale ----------
export function salidasPeriodo(desde, hasta) {
  M.cargarMotivos();
  const r = [];
  for (const s of DB.all('salidas')) {
    if (s.dia < desde || s.dia > hasta || s.compraId) continue; // la camionada se cuenta abajo
    const mo = M.MOTIVOS_SALIDA[s.motivo] || { nombre: s.motivo, gasto: true };
    r.push({ ts: s.ts, dia: s.dia, cat: mo.nombre, gasto: mo.gasto !== false, aparte: mo.gasto === false, monto: s.monto, origen: s.fueraCaja ? 'afuera' : 'caja', detalle: s.detalle || '', userId: s.userId, col: 'salidas', id: s.id, pagado: true });
  }
  for (const g of DB.all('gastos')) {
    const f = g.fecha || ''; if (f < desde || f > hasta) continue;
    const cat = g.catKey && M.MOTIVOS_SALIDA[g.catKey] ? M.MOTIVOS_SALIDA[g.catKey].nombre : (g.categoria || 'Otro');
    r.push({ ts: g.ts || tsDe(f), dia: f, cat, gasto: true, monto: g.monto, origen: g.medio || 'transferencia', detalle: g.detalle || '', userId: g.userId, col: 'gastos', id: g.id, pagado: true });
  }
  // Cosas entregadas a trabajadores (Configuración → Costos): costo del negocio, no sale de la caja
  for (const x of DB.all('entregas')) {
    if (x.dia < desde || x.dia > hasta) continue;
    r.push({ ts: x.ts, dia: x.dia, cat: 'Entregas a trabajadores', gasto: true, monto: x.total, origen: 'afuera', detalle: `${M.fmtN(x.cantidad)} ${x.nombre}${x.trabajadorId ? ' · ' + (DB.get('trabajadores', x.trabajadorId)?.nombre || '') : ''}`, userId: x.userId, col: 'entregas', id: x.id, pagado: true });
  }
  // Sueldos según días trabajados (Configuración → Costos), menos lo ya anotado como egreso de sueldos
  const su = sueldosPeriodo(desde, hasta).reduce((a, x) => a + x.monto, 0) - sueldosEnEgresos(desde, hasta);
  if (su > 0) r.push({ ts: tsDe(hasta > M.hoy() ? M.hoy() : hasta), dia: hasta > M.hoy() ? M.hoy() : hasta, cat: 'Sueldos (según días trabajados)', gasto: true, monto: su, origen: 'afuera', detalle: 'Calculado en Costos fuera de caja', col: 'sueldos', id: 'sueldos', pagado: true });
  for (const c of DB.all('compras')) {
    const f = c.fecha || ''; if (f < desde || f > hasta) continue;
    r.push({ ts: c.ts || tsDe(f), dia: f, cat: 'Camionadas de madera', gasto: true, madera: true, monto: c.monto, origen: c.pagado === false ? 'pendiente' : (c.origen || 'transferencia'), detalle: [c.proveedor, c.m3 ? m3txt(c.m3) + ' m³' : c.cantidad, c.detalle].filter(Boolean).join(' · '), userId: c.userId, col: 'compras', id: c.id, pagado: c.pagado !== false, m3: c.m3 || 0 });
  }
  return r.sort((a, b) => b.ts - a.ts);
}

// ---------- Todo lo que entra (plata real) ----------
export function entradasPeriodo(desde, hasta) {
  const r = [];
  for (const v of DB.all('ventas')) {
    if (v.anulada || v.dia < desde || v.dia > hasta) continue;
    for (const p of M.partes(v)) if (p.medio !== 'fiado' && p.monto) r.push({ ts: v.ts, dia: v.dia, cat: M.esDev(v) ? 'Devolución de venta' : 'Ventas', medio: p.medio, monto: p.monto, userId: v.userId, detalle: v.items.map(M.nombreLinea).join(', ') });
  }
  for (const a of DB.all('abonos')) if (a.estado !== 'rechazado' && a.dia >= desde && a.dia <= hasta) r.push({ ts: a.ts, dia: a.dia, cat: 'Pagos de fiado', medio: a.medio, monto: a.monto, userId: a.userId, detalle: DB.get('clientes', a.clienteId)?.nombre || '' });
  for (const p of DB.all('pedidos')) for (const s of p.senas || []) if (s.dia >= desde && s.dia <= hasta) r.push({ ts: s.ts, dia: s.dia, cat: 'Abonos de pedidos', medio: s.medio, monto: s.monto, userId: s.userId, detalle: DB.get('clientes', p.clienteId)?.nombre || '' });
  for (const x of DB.all('devprestamos')) if (x.medio === 'efectivo' && x.dia >= desde && x.dia <= hasta) r.push({ ts: x.ts, dia: x.dia, cat: 'Devoluciones de anticipos', medio: 'efectivo', monto: x.monto, userId: x.userId, detalle: DB.get('trabajadores', x.trabajadorId)?.nombre || '' });
  return r.sort((a, b) => b.ts - a.ts);
}

function agruparCat(lista) {
  const g = {};
  for (const x of lista) { const k = x.cat; (g[k] = g[k] || { cat: k, total: 0, n: 0 }); g[k].total += x.monto; g[k].n++; }
  return Object.values(g).sort((a, b) => b.total - a.total);
}
const barras = (grupos, clase = 'bad') => {
  const max = Math.max(1, ...grupos.map(x => x.total));
  return `<ul class="list">${grupos.map(x => `<li style="display:block"><div class="row"><span class="grow"><b>${esc(x.cat)}</b> <span class="muted small">${x.n}</span></span><b class="${clase}">${M.fmt$(x.total)}</b></div><div style="height:6px;background:#eee7da;border-radius:4px;margin-top:6px"><div style="height:6px;width:${Math.max(2, Math.round(x.total / max * 100))}%;background:${clase === 'ok' ? '#2f6b3a' : '#a84d16'};border-radius:4px"></div></div></li>`).join('')}</ul>`;
};

// ---------- Anotar egreso ----------
export function egresoSheet(pre = null) {
  M.cargarMotivos();
  const admin = can('gastos');
  const cats = Object.entries(M.MOTIVOS_SALIDA).filter(([k]) => k !== 'anticipo');
  openSheet('Anotar egreso de plata', `
    <label style="margin-top:0">¿En qué se gastó?</label>
    <div class="chips" id="egCat">${cats.map(([k, x], i) => `<button class="${(pre ? k === pre : i === 0) ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:12px 14px">${esc(x.nombre)}</button>`).join('')}
      <button data-act="egPrestamo" style="padding:12px 14px">Anticipo a trabajador ›</button>
      ${admin ? '<button data-act="egCamionada" style="padding:12px 14px">Camionada de madera ›</button>' : ''}</div>
    <label>¿Cuánto?</label>${moneyInput('egMonto', '')}
    <label>Detalle <small>(opcional)</small></label><input id="egDet" placeholder="Ej: cadena motosierra, bencina camioneta…">
    ${admin ? `<label>¿De dónde salió la plata?</label><div class="chips" id="egOrig">${Object.entries(ORIGEN).map(([k, n], i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:12px 14px">${n}</button>`).join('')}</div>` : ''}
    <label>Fecha <small>(cámbiala si fue otro día)</small></label><input id="egFecha" type="date" value="${M.hoy()}" max="${M.hoy()}">
    <button class="btn primary block mt" id="egOk" style="min-height:60px">Guardar egreso</button>`, {
    mount: el => el.querySelector('#egOk').addEventListener('click', () => {
      const monto = num('egMonto');
      if (!(monto > 0)) return toast('Escribe el monto');
      const dia = val('egFecha') || M.hoy();
      if (dia > M.hoy()) return toast('La fecha no puede ser después de hoy');
      const k = el.querySelector('#egCat .on')?.dataset.v || 'otro';
      const origen = el.querySelector('#egOrig .on')?.dataset.v || 'caja';
      const extra = dia !== M.hoy() ? { otraFecha: true, anotadaTs: Date.now() } : {};
      if (origen === 'caja') AVISOS.salida(DB.put('salidas', { ts: tsDe(dia), dia, motivo: k, monto, detalle: val('egDet'), userId: state.user, ...extra }));
      else AVISOS.gasto(DB.put('gastos', { ts: tsDe(dia), fecha: dia, catKey: k, categoria: M.MOTIVOS_SALIDA[k].nombre, monto, detalle: val('egDet'), medio: origen, userId: state.user, ...extra }));
      closeSheet(); render(); done('Egreso anotado', `${M.MOTIVOS_SALIDA[k].nombre} · ${M.fmt$(monto)}`);
    }),
  });
}
ACT.egreso = d => egresoSheet(d && d.v || null);
ACT.egPrestamo = () => { closeSheet(); prestarSheet(); };
ACT.egCamionada = () => { closeSheet(); ACT.compra(); };

// ---------- Pantalla Egresos ----------
SCREENS.egresos = () => {
  if (!can('gastos')) return { title: 'Egresos', html: '' };
  const per = state.egPer || 'mes';
  const [desde, hasta] = rangoDe(per);
  const todo = salidasPeriodo(desde, hasta);
  const gastos = todo.filter(x => x.gasto);
  const aparte = todo.filter(x => x.aparte);
  const tG = gastos.reduce((a, x) => a + x.monto, 0);
  const tCaja = todo.filter(x => x.origen === 'caja').reduce((a, x) => a + x.monto, 0);
  const tOtro = todo.filter(x => x.origen !== 'caja' && x.origen !== 'pendiente').reduce((a, x) => a + x.monto, 0);
  const tPend = todo.filter(x => x.origen === 'pendiente').reduce((a, x) => a + x.monto, 0);
  const html = `
    <button class="btn primary block" data-act="egreso" style="min-height:66px;font-size:1.2rem">💸 Anotar egreso</button>
    <div class="btns mt mb"><button class="btn" data-act="go" data-to="compras" style="flex:1">🌲 Camionadas</button><button class="btn" data-act="go" data-to="prestamos" style="flex:1">Anticipos</button><button class="btn" data-act="go" data-to="movimientos" style="flex:1">Entradas y salidas</button></div>
    ${segPeriodo(per, 'egPer')}
    <p class="muted" style="margin:0 4px 10px">${desde === hasta ? M.fechaLarga(desde) : `Del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`}</p>
    <div class="kpis">
      <div class="kpi"><div class="l">Gastos del negocio</div><div class="v bad">${M.fmt$(tG)}</div></div>
      <div class="kpi"><div class="l">Cómo salió la plata</div><div class="small">De la caja <b>${M.fmt$(tCaja)}</b></div><div class="small">Otro medio <b>${M.fmt$(tOtro)}</b></div>${tPend ? `<div class="small warn">Por pagar <b>${M.fmt$(tPend)}</b></div>` : ''}</div>
    </div>
    <div class="card"><h2>Por tipo de gasto</h2>${gastos.length ? barras(agruparCat(gastos)) : '<p class="muted">Nada anotado en este período.</p>'}</div>
    ${aparte.length ? `<div class="card"><h2>Aparte (no son gastos)</h2>${barras(agruparCat(aparte))}</div>` : ''}
    <div class="card"><h2>Detalle en orden</h2><ul class="list">${todo.length ? todo.map(x => `<li${x.col === 'gastos' || x.col === 'compras' ? ` class="tap" data-act="${x.col === 'compras' ? 'compra' : 'gasto'}" data-id="${x.id}"` : ''}><div class="grow"><b>${esc(x.cat)}</b>${x.detalle ? ' · ' + esc(x.detalle) : ''}<div class="muted small">${fechaCorta(x.dia)} · ${x.origen === 'pendiente' ? '<span class="warn">por pagar</span>' : ORIGEN[x.origen] || x.origen} · ${esc(usuarioNombre(x.userId))}</div></div><b class="${x.aparte ? '' : 'bad'}">${M.fmt$(x.monto)}</b>${x.col === 'salidas' && can('admin') ? `<button class="btn sm danger" data-act="egBorrarSalida" data-id="${x.id}" aria-label="Borrar">✕</button>` : ''}</li>`).join('') : '<li class="muted">Nada anotado.</li>'}</ul></div>
    ${can('admin') ? `<div class="card"><h2>Tipos de egreso</h2><p class="muted small" style="margin-top:0">Agrega los tuyos y aparecerán al anotar un egreso.</p><div class="chips">${Object.entries(M.MOTIVOS_SALIDA).filter(([, x]) => x.extra).map(([k, x]) => `<button data-act="egQuitarTipo" data-v="${k}">${esc(x.nombre)} ✕</button>`).join('')}</div><button class="btn block mt" data-act="egNuevoTipo">＋ Agregar tipo de egreso</button></div>` : ''}`;
  return { title: 'Egresos', html };
};
ACT.egPer = d => { state.egPer = d.v; render(); };
ACT.egBorrarSalida = d => confirmSheet('¿Borrar este egreso?', 'Si salió de la caja, se quitará del cuadre de ese día.', 'Borrar', () => { DB.remove('salidas', d.id); render(); }, true);
ACT.egNuevoTipo = () => openSheet('Nuevo tipo de egreso', `
    <label style="margin-top:0">Nombre</label><input id="ntN" placeholder="Ej: Arriendo de máquina">
    <label class="row" style="font-weight:600;margin-top:12px"><input type="checkbox" id="ntG" checked style="width:26px;height:26px"> Es un gasto del negocio</label>
    <button class="btn primary block mt" id="ntOk">Agregar</button>`, {
  focus: 'ntN',
  mount: el => el.querySelector('#ntOk').addEventListener('click', () => {
    const nombre = val('ntN'); if (!nombre) return toast('Escribe el nombre');
    const cfg = DB.get('config', 'config') || { id: 'config' };
    const k = 'x' + nombre.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').slice(0, 20);
    if (M.MOTIVOS_SALIDA[k] && !M.MOTIVOS_SALIDA[k].extra) return toast('Ese tipo ya existe');
    DB.put('config', { ...cfg, id: 'config', motivosExtra: [...(cfg.motivosExtra || []).filter(x => x.k !== k), { k, nombre, gasto: el.querySelector('#ntG').checked }] });
    M.cargarMotivos(); closeSheet(); render(); toast('Tipo agregado');
  }),
});
ACT.egQuitarTipo = d => confirmSheet('¿Quitar este tipo?', 'Lo ya anotado se mantiene.', 'Quitar', () => {
  const cfg = DB.get('config', 'config') || { id: 'config' };
  DB.put('config', { ...cfg, id: 'config', motivosExtra: (cfg.motivosExtra || []).filter(x => x.k !== d.v) });
  render();
}, true);

// ---------- Entradas y salidas ----------
SCREENS.movimientos = () => {
  if (!can('gastos')) return { title: 'Entradas y salidas', html: '' };
  const per = state.mvPer || 'mes';
  const [desde, hasta] = rangoDe(per);
  const ent = entradasPeriodo(desde, hasta);
  const sal = salidasPeriodo(desde, hasta).filter(x => x.pagado);
  const tE = ent.reduce((a, x) => a + x.monto, 0), tS = sal.reduce((a, x) => a + x.monto, 0);
  const vend = DB.all('ventas').filter(v => !v.anulada && v.dia >= desde && v.dia <= hasta).reduce((a, v) => a + v.total, 0);
  const fiado = DB.all('ventas').filter(v => !v.anulada && v.dia >= desde && v.dia <= hasta).reduce((a, v) => a + M.montoPago(v, 'fiado'), 0);
  const porMedio = {}; for (const x of ent) porMedio[x.medio] = (porMedio[x.medio] || 0) + x.monto;
  const lista = [...ent.map(x => ({ ...x, e: true })), ...sal.map(x => ({ ...x, e: false }))].sort((a, b) => b.ts - a.ts);
  const html = `
    ${segPeriodo(per, 'mvPer')}
    <p class="muted" style="margin:0 4px 10px">${desde === hasta ? M.fechaLarga(desde) : `Del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`}</p>
    <div class="kpis">
      <div class="kpi"><div class="l">Entró</div><div class="v ok">${M.fmt$(tE)}</div></div>
      <div class="kpi"><div class="l">Salió</div><div class="v bad">${M.fmt$(tS)}</div></div>
    </div>
    <div class="card"><div class="row"><span class="grow"><b>Quedó (entró − salió)</b></span><b class="${tE - tS >= 0 ? 'ok' : 'bad'}" style="font-size:1.2rem">${M.fmt$(tE - tS)}</b></div>
      <p class="muted small" style="margin:8px 0 0">Vendido en el período: ${M.fmt$(vend)}${fiado ? ` (de eso, ${M.fmt$(fiado)} quedó fiado y entra cuando lo paguen)` : ''}.</p></div>
    <div class="card"><h2>Lo que entró</h2>${ent.length ? barras(agruparCat(ent), 'ok') : '<p class="muted">Nada.</p>'}
      <div class="small muted mt">${Object.entries(porMedio).map(([k, v]) => `${M.PAGOS[k]?.nombre || k}: <b>${M.fmt$(v)}</b>`).join(' · ')}</div></div>
    <div class="card"><h2>Lo que salió</h2>${sal.length ? barras(agruparCat(sal)) : '<p class="muted">Nada.</p>'}</div>
    <div class="card"><h2>Detalle en orden</h2><ul class="list">${lista.length ? lista.slice(0, 400).map(x => `<li><div class="grow"><b>${esc(x.cat)}</b>${x.detalle ? ' · <span class="small">' + esc(x.detalle.slice(0, 80)) + '</span>' : ''}<div class="muted small">${fechaCorta(x.dia)} ${M.hora(x.ts)} · ${x.e ? (M.PAGOS[x.medio]?.nombre || x.medio) : (ORIGEN[x.origen] || x.origen)} · ${esc(usuarioNombre(x.userId))}</div></div><b class="${x.e ? 'ok' : 'bad'}">${x.e ? '+' : '−'}${M.fmt$(Math.abs(x.monto))}</b></li>`).join('') : '<li class="muted">Nada en este período.</li>'}</ul></div>`;
  return { title: 'Entradas y salidas', html };
};
ACT.mvPer = d => { state.mvPer = d.v; render(); };

// ---------- Reporte del mes (con meta) ----------
// Meta del mes = gastos del negocio + camionadas (la misma cuenta del Reporte del mes)
export function metaDelMes(desde, hasta) {
  const sal = salidasPeriodo(desde, hasta);
  return sal.filter(x => x.gasto).reduce((a, x) => a + x.monto, 0);
}
const diaTrabajo = d => d.getDay() !== 0; // lunes a sábado
// Meta de hoy: lo que falta para la meta del mes, repartido en los días de trabajo que quedan (hoy incluido).
// Se calcula con lo anotado hasta ayer, así no se mueve durante el día.
export function metaHoy() {
  const hoyD = new Date(), hoy = M.hoy(hoyD), mes = hoy.slice(0, 7);
  const desde = mes + '-01', ayer = M.hoy(new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate() - 1));
  const finMes = new Date(hoyD.getFullYear(), hoyD.getMonth() + 1, 0);
  const ant = rangoDe('mesant');
  const metaAnt = metaDelMes(ant[0], ant[1]);
  const hastaAyer = ayer >= desde ? metaDelMes(desde, ayer) : 0;
  // Al empezar el mes hay pocos gastos anotados: se usa el mes pasado como piso
  const meta = Math.max(hastaAyer, metaAnt);
  const vendAntes = DB.all('ventas').filter(v => !v.anulada && v.dia >= desde && v.dia < hoy).reduce((a, v) => a + v.total, 0);
  let quedan = 0;
  for (let d = new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate()); d <= finMes; d.setDate(d.getDate() + 1)) if (diaTrabajo(d)) quedan++;
  const falta = Math.max(0, meta - vendAntes);
  const metaDia = quedan ? Math.ceil(falta / quedan / 1000) * 1000 : falta;
  const aprox = !metaAnt || Number(hoy.slice(8)) < 10;
  return { meta, metaDia, quedan, vendAntes, aprox, hayDatos: meta > 0 };
}
function metaHoyCard() {
  const m = metaHoy();
  if (!m.hayDatos) return '';
  const hoy = M.hoy();
  const vendHoy = DB.all('ventas').filter(v => !v.anulada && v.dia === hoy).reduce((a, v) => a + v.total, 0);
  const falta = Math.max(0, m.metaDia - vendHoy), pct = m.metaDia ? Math.min(100, Math.round(vendHoy / m.metaDia * 100)) : 100;
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">🎯 Meta de hoy${m.aprox ? ' <span class="muted small">(aproximada)</span>' : ''}</h2><b style="font-size:1.3rem">${M.fmt$(m.metaDia)}</b></div>
    <div style="height:12px;background:#eee6da;border-radius:6px;margin:10px 0 6px;overflow:hidden"><div style="height:100%;width:${pct}%;background:${pct >= 100 ? 'var(--ok, #2f6b3b)' : 'var(--saw, #e2a72e)'}"></div></div>
    <div class="row small"><span class="grow">Llevamos <b>${M.fmt$(vendHoy)}</b></span>${falta ? `<span>Faltan <b class="warn">${M.fmt$(falta)}</b></span>` : '<b class="ok">¡Meta cumplida! 🎉</b>'}</div>
    <p class="muted small" style="margin:6px 0 0">Sale de los gastos y camionadas del mes, repartido en los ${m.quedan} días de trabajo que quedan (lunes a sábado).</p></div>`;
}
SCREENS.mes = () => {
  if (!can('reportes')) return { title: 'Reporte del mes', html: '' };
  const mes = state.rmMes || M.hoy().slice(0, 7);
  const [desde, hasta] = rangoDe('elegir', mes);
  const ventas = DB.all('ventas').filter(v => !v.anulada && v.dia >= desde && v.dia <= hasta);
  const vend = ventas.reduce((a, v) => a + v.total, 0);
  const sal = salidasPeriodo(desde, hasta);
  const gastos = sal.filter(x => x.gasto && !x.madera), madera = sal.filter(x => x.madera), aparte = sal.filter(x => x.aparte);
  const tG = gastos.reduce((a, x) => a + x.monto, 0), tM = madera.reduce((a, x) => a + x.monto, 0), tA = aparte.reduce((a, x) => a + x.monto, 0);
  const m3 = madera.reduce((a, x) => a + (x.m3 || 0), 0);
  const ent = entradasPeriodo(desde, hasta).reduce((a, x) => a + x.monto, 0);
  // Meta = lo que hay que vender para cubrir los gastos del negocio y la madera del mes.
  // Sube sola a medida que se anotan gastos (retiros y préstamos no cuentan).
  const meta = tG + tM;
  const [y0, m0] = mes.split('-').map(Number);
  const mesAnt = M.hoy(new Date(y0, m0 - 2, 1)).slice(0, 7);
  const [da, ha] = rangoDe('elegir', mesAnt);
  const metaAnt = salidasPeriodo(da, ha).filter(x => x.gasto).reduce((a, x) => a + x.monto, 0);
  const g = M.agrupar(ventas);
  // Avance de la meta
  const hoy = M.hoy(), ultimo = Number(hasta.slice(8));
  const esActual = mes === hoy.slice(0, 7);
  const diaHoy = esActual ? Number(hoy.slice(8)) : ultimo;
  const quedan = esActual ? ultimo - diaHoy : 0;
  const pct = meta ? Math.min(100, Math.round(vend / meta * 100)) : 0;
  const ritmo = diaHoy ? vend / diaHoy : 0;
  const proyeccion = Math.round(ritmo * ultimo);
  const faltaMeta = Math.max(0, meta - vend);
  const meses = [...new Set([hoy.slice(0, 7), ...DB.all('ventas').map(v => (v.dia || '').slice(0, 7)).filter(Boolean)])].sort().reverse().slice(0, 12);
  const html = `
    <div class="chips mb">${meses.map(m => `<button class="${m === mes ? 'on' : ''}" data-act="rmMes" data-v="${m}">${nombreMes(m)}</button>`).join('')}</div>
    <div class="card"><h2>Meta del mes · ${nombreMes(mes)}</h2>
      <p class="muted small" style="margin-top:0">La meta es lo que hay que vender para cubrir los gastos y la madera del mes. Sube sola a medida que anotas egresos.</p>
      ${meta ? `<div class="row"><span class="grow">Vendido <b>${M.fmt$(vend)}</b> de ${M.fmt$(meta)}</span><b class="${vend >= meta ? 'ok' : ''}">${Math.round(vend / meta * 100)}%</b></div>
        <div style="height:14px;background:#eee7da;border-radius:8px;margin:10px 0"><div style="height:14px;width:${Math.max(2, pct)}%;background:${vend >= meta ? '#2f6b3a' : '#e2a72e'};border-radius:8px"></div></div>
        ${vend >= meta ? `<p class="ok" style="margin:0"><b>✅ Ya se cubrieron los gastos.</b> Van ${M.fmt$(vend - meta)} por encima.</p>` : esActual ? `<p style="margin:0">Faltan <b>${M.fmt$(faltaMeta)}</b> para cubrir los gastos. ${quedan ? `Quedan ${quedan} días: hay que vender <b>${M.fmt$(Math.ceil(faltaMeta / quedan))}</b> por día.` : 'Es el último día del mes.'}</p>` : `<p class="bad" style="margin:0">Faltaron ${M.fmt$(faltaMeta)} para cubrir los gastos.</p>`}
        ${esActual ? `<p class="muted small" style="margin:6px 0 0">A este ritmo (${M.fmt$(Math.round(ritmo))} por día) el mes cerraría en ${M.fmt$(proyeccion)}.</p>` : ''}`
      : '<p style="margin:0">Todavía no hay gastos anotados este mes, así que no hay meta. Anota los egresos y camionadas y aquí verás cuánto hay que vender.</p>'}
      ${metaAnt ? `<p class="muted small" style="margin:8px 0 0">El mes pasado los gastos y la madera sumaron ${M.fmt$(metaAnt)}.</p>` : esActual ? '<p class="muted small" style="margin:8px 0 0">Es el primer mes con egresos en la app: la meta va a estar incompleta hasta que se anoten todos los gastos del mes (sueldos, luz, combustible, etc.).</p>' : ''}
    </div>
    <div class="card"><h2>Resultado del mes</h2><table class="t"><tbody>
      <tr><td>Vendido</td><td class="n"><b>${M.fmt$(vend)}</b></td></tr>
      <tr><td>− Gastos del negocio</td><td class="n bad">${M.fmt$(tG)}</td></tr>
      <tr><td>− Camionadas de madera${m3 ? ` (${m3txt(m3)} m³)` : ''}</td><td class="n bad">${M.fmt$(tM)}</td></tr>
      <tr><td><b>= Resultado</b></td><td class="n"><b class="${vend - tG - tM >= 0 ? 'ok' : 'bad'}">${M.fmt$(vend - tG - tM)}</b></td></tr>
    </tbody></table>
    <p class="muted small" style="margin:8px 0 0">Plata que realmente entró: ${M.fmt$(ent)}. ${tA ? `Retiros y anticipos (aparte): ${M.fmt$(tA)}.` : ''} Fiado pendiente hoy: ${M.fmt$(M.deudaTotal())}.</p></div>
    <div class="card"><h2>Lo vendido por largo</h2>${g.bloques.length ? g.bloques.map(b => `<div class="row"><span class="grow"><b>${b.largo} m</b> · ${M.fmtN(b.piezas)} piezas</span><span>${M.fmtN(b.pulgadas)} pulg. · <b>${M.fmt$(b.total)}</b></span></div>`).join('') : '<p class="muted">Sin ventas de madera.</p>'}
      ${g.otros.length ? `<div class="muted small mt">${g.otros.map(o => esc(M.nombreLinea(o))).join(' · ')}</div>` : ''}</div>
    <div class="card"><h2>Gastos por tipo</h2>${gastos.length ? barras(agruparCat(gastos)) : '<p class="muted">Sin gastos anotados.</p>'}</div>
    ${madera.length ? `<div class="card"><h2>Camionadas</h2><p style="margin-top:0">${madera.length} ${madera.length === 1 ? "camionada" : "camionadas"} · ${m3 ? m3txt(m3) + ' m³ · ' : ''}${M.fmt$(tM)}${m3 ? ` · <b>${M.fmt$(Math.round(tM / m3))} por m³</b>` : ''}</p></div>` : ''}
    <div class="btns"><button class="btn" data-act="go" data-to="movimientos" style="flex:1">Entradas y salidas</button><button class="btn" data-act="go" data-to="egresos" style="flex:1">Egresos</button></div>`;
  return { title: 'Reporte del mes', html };
};
ACT.rmMes = d => { state.rmMes = d.v; render(); };
// Cubicaciones para elegir al anotar una camionada (con su total de m³)
export function opcionesCubicacion(sel) {
  return DB.all('cubicaciones').sort((a, b) => b.ts - a.ts).slice(0, 40).map(c => { const t = totalesCub(c); return `<option value="${c.id}" data-m3="${t.vol}" ${c.id === sel ? 'selected' : ''}>${esc(c.nombre)} · ${fechaCorta(c.fecha)} · ${m3txt(t.vol)} m³</option>`; }).join('');
}

// ---------- Ingreso de plata a la caja (que no es venta) ----------
export function ingresoSheet() {
  const cj = DB.get('cajas', M.hoy());
  if (cj && cj.cerrada) return confirmSheet('La caja está cerrada', 'Para que el ingreso entre a la caja de hoy, primero ábrela de nuevo.', 'Abrir la caja de nuevo', () => ACT.reabrir());
  openSheet('Ingreso de plata', `
    <label style="margin-top:0">¿Qué plata entró?</label>
    <div class="chips" id="inMot">${['Se puso sencillo', 'Devolución de un proveedor', 'Préstamo al negocio', 'Otro ingreso'].map((x, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${x}" style="padding:12px 14px">${x}</button>`).join('')}</div>
    <label>¿Cuánto?</label>${moneyInput('inMonto', '')}
    <label>Detalle <small>(opcional)</small></label><input id="inDet">
    <label>Fecha <small>(cámbiala si fue otro día)</small></label><input id="inFecha" type="date" value="${M.hoy()}" max="${M.hoy()}">
    ${M.pedidosPorPagar().length ? `<div class="card" style="padding:10px 12px;margin-top:12px"><b>¿Es el pago de un pedido?</b> Anótalo en el pedido para que se descuente:<div class="chips mt">${M.pedidosPorPagar().map(x => `<button data-act="inPedido" data-id="${x.p.id}">#${x.p.num || ''} ${esc(DB.get('clientes', x.p.clienteId)?.nombre || '')} · falta ${M.fmt$(x.falta)}</button>`).join('')}</div></div>` : ''}
    <p class="muted small" style="margin:8px 0 0">Entra a la caja. Para ventas, pagos de fiado o abonos usa sus botones.</p>
    <button class="btn ok block mt" id="inOk" style="min-height:60px">Guardar ingreso</button>`, {
    mount: el => el.querySelector('#inOk').addEventListener('click', () => {
      const monto = num('inMonto'); if (!(monto > 0)) return toast('Escribe el monto');
      const dia = val('inFecha') || M.hoy(); if (dia > M.hoy()) return toast('La fecha no puede ser después de hoy');
      const det = val('inDet');
      const motivo = el.querySelector('#inMot .on').dataset.v + (det ? ' · ' + det : '');
      DB.put('ingresos', { ts: tsDe(dia), dia, motivo, monto, userId: state.user, ...(dia !== M.hoy() ? { otraFecha: true, anotadaTs: Date.now() } : {}) });
      AVISOS.ingreso && AVISOS.ingreso(motivo, monto);
      closeSheet(); render(); done('Ingreso anotado', M.fmt$(monto));
    }),
  });
}
ACT.ingreso = () => ingresoSheet();
ACT.inPedido = d => { closeSheet(); ACT.agregarSena({ id: d.id }); };
ACT.diaPrestamo = () => prestarSheet();
ACT.borrarIngreso = d => confirmSheet('¿Borrar este ingreso?', 'Se quitará del cuadre de caja.', 'Borrar', () => { DB.remove('ingresos', d.id); render(); }, true);

// ---------- "$ Ventas": todos los movimientos del día, en orden ----------
SCREENS.dia = () => {
  const hoy = M.hoy();
  const dia = (can('historial') && state.diaVer) || hoy;
  const d = M.datosDia(dia);
  const verBorradas = can('historial');
  const ventas = DB.all('ventas', true).filter(v => v.dia === dia && !v._del && (verBorradas || !v.anulada));
  const nombreC = id => DB.get('clientes', id)?.nombre || '';
  const L = [];
  for (const v of ventas) L.push({ ts: v.ts, tipo: (M.esDev(v) ? 'Devolución ' : 'Venta ') + M.numVenta(v), esVenta: true, det: v.items.map(it => M.nombreLinea({ ...it, cantidad: Math.abs(it.cantidad) })).join(', '), sub: M.pagoTexto(v, false) + (v.clienteId ? ' · ' + nombreC(v.clienteId) : ''), monto: v.total, signo: v.total < 0 ? '−' : '+', cls: v.anulada ? 'muted' : 'ok', act: `data-act="verVenta" data-id="${v.id}"`, tachar: v.anulada, quien: v.userId, pill: v.anulada ? 'borrada' : '' });
  for (const a of d.abonos) L.push({ ts: a.ts, tipo: 'Pago de fiado', det: nombreC(a.clienteId), sub: (M.PAGOS[a.medio]?.nombre || a.medio) + (a.estado === 'pendiente' ? ' · por confirmar' : ''), monto: a.monto, signo: '+', cls: 'ok', quien: a.userId });
  for (const s2 of d.senas) L.push({ ts: s2.ts, tipo: 'Abono de pedido' + (s2.pedido.num ? ' #' + s2.pedido.num : ''), det: nombreC(s2.pedido.clienteId), sub: M.PAGOS[s2.medio]?.nombre || s2.medio, monto: s2.monto, signo: '+', cls: 'ok', quien: s2.userId });
  for (const x of d.ingresos) L.push({ ts: x.ts, tipo: 'Ingreso', det: x.motivo, sub: 'Entró a la caja', monto: x.monto, signo: '+', cls: 'ok', quien: x.userId, borrar: can('admin') ? `borrarIngreso" data-id="${x.id}` : '' });
  for (const x of d.devPrestamos) L.push({ ts: x.ts, tipo: 'Devolución de anticipo', det: DB.get('trabajadores', x.trabajadorId)?.nombre || '', sub: x.medio === 'sueldo' ? 'Descontado del sueldo' : 'En efectivo', monto: x.monto, signo: x.medio === 'sueldo' ? '' : '+', cls: x.medio === 'sueldo' ? 'muted' : 'ok', quien: x.userId });
  for (const s2 of d.salidas) L.push({ ts: s2.ts, tipo: M.MOTIVOS_SALIDA[s2.motivo]?.nombre || s2.motivo, det: s2.detalle || '', sub: 'Salió de la caja', monto: s2.monto, signo: '−', cls: 'bad', quien: s2.userId, borrar: can('admin') || s2.userId === state.user ? `egBorrarSalida" data-id="${s2.id}` : '' });
  if (can('gastos')) for (const x of salidasPeriodo(dia, dia)) if (x.col !== 'salidas' && x.origen !== 'caja' && x.origen !== 'afuera') L.push({ ts: x.ts, tipo: x.cat, det: x.detalle, sub: x.origen === 'pendiente' ? 'Por pagar' : (ORIGEN[x.origen] || x.origen), monto: x.monto, signo: '−', cls: 'bad', quien: x.userId, act: `data-act="${x.col === 'compras' ? 'compra' : 'gasto'}" data-id="${x.id}"` });
  L.sort((a, b) => b.ts - a.ts);
  const entro = L.filter(x => x.signo === '+' && !x.esVenta).reduce((a, x) => a + x.monto, 0) + ventas.filter(v => !v.anulada).reduce((a, v) => a + M.partes(v).filter(p => p.medio !== 'fiado').reduce((t, p) => t + p.monto, 0), 0);
  const salio = L.filter(x => x.signo === '−' && !x.tachar && !x.esVenta).reduce((a, x) => a + x.monto, 0);
  const nav = can('historial') ? `<div class="row mb" style="justify-content:space-between"><button class="btn sm" data-act="diaMover" data-v="-1">‹ Día anterior</button><b>${dia === hoy ? 'Hoy' : M.fechaLarga(dia)}</b><button class="btn sm" data-act="diaMover" data-v="1" ${dia >= hoy ? 'disabled' : ''}>Día siguiente ›</button></div>` : `<p class="muted" style="margin:0 4px 10px">${M.fechaLarga(dia)}</p>`;
  const html = `
    ${nav}
    <div class="kpis">
      <div class="kpi"><div class="l">Vendido ${dia === hoy ? 'hoy' : ''}</div><div class="v">${M.fmt$(d.total)}</div><div class="small muted">${M.nVentas(d.ventas)} ventas</div></div>
      <div class="kpi"><div class="l">Entró / salió</div><div class="small">Entró <b class="ok">${M.fmt$(entro)}</b></div><div class="small">Salió <b class="bad">${M.fmt$(salio)}</b></div></div>
    </div>
    ${dia === hoy && can('admin') ? metaHoyCard() : ''}
    ${deberiaHaberCard(d)}
    ${dia === hoy ? `<div class="movgrid">
      <button class="btn ok" data-act="ingreso">＋ Ingreso</button>
      <button class="btn" data-act="egreso">💸 Egreso</button>
      <button class="btn" data-act="egreso" data-v="retiro">Retiro</button>
      <button class="btn" data-act="diaPrestamo">Anticipo</button>
    </div>` : ''}
    <input id="diaBuscar" type="text" inputmode="numeric" placeholder="🔍 Buscar por número (venta o pedido)" autocomplete="off" style="margin-bottom:8px">
    <ul class="list card" id="diaRes" style="display:none;margin-bottom:12px"></ul>
    <div class="card"><h2>Movimientos ${dia === hoy ? 'de hoy' : 'del día'}</h2><ul class="list">${L.length ? L.map(x => `<li ${x.act ? 'class="tap" ' + x.act : ''} style="${x.tachar ? 'opacity:.5' : ''}"><div class="grow"><div><b>${M.hora(x.ts)}</b> · <b>${esc(x.tipo)}</b> ${x.pill ? `<span class="pill bad">${x.pill}</span>` : ''}</div>${x.det ? `<div class="small">${esc(x.det)}</div>` : ''}<div class="small muted">${x.sub ? esc(x.sub.replace(/<[^>]+>/g, '')) + ' · ' : ''}${esc(usuarioNombre(x.quien))}</div></div><b class="${x.cls}" style="${x.tachar ? 'text-decoration:line-through' : ''}">${x.signo}${M.fmt$(Math.abs(x.monto))}</b>${x.borrar && dia === hoy ? `<button class="btn sm danger" data-act="${x.borrar}" aria-label="Borrar">✕</button>` : ''}</li>`).join('') : '<li class="muted">Todavía no hay movimientos hoy.</li>'}</ul></div>`;
  return {
    title: 'Ventas del día', html,
    mount: app => {
      const i = app.querySelector('#diaBuscar'), res = app.querySelector('#diaRes');
      i.addEventListener('input', () => {
        const n = Number(i.value.replace(/\D/g, ''));
        if (!n) { res.style.display = 'none'; return; }
        const vs = DB.all('ventas').filter(v => v.num === n && (can('historial') || (v.dia === hoy && !v.anulada)));
        const ps = DB.all('pedidos').filter(p => p.num === n);
        res.innerHTML = [...vs.map(v => `<li class="tap" data-act="verVenta" data-id="${v.id}"><div class="grow"><b>Venta #${v.num}</b>${v.anulada ? ' <span class="pill bad">borrada</span>' : ''}<div class="small muted">${fechaCorta(v.dia)} ${M.hora(v.ts)} · ${esc(M.pagoTexto(v, false))}</div></div><b>${M.fmt$(v.total)}</b></li>`),
          ...ps.map(p => `<li class="tap" data-act="go" data-to="pedido" data-id="${p.id}"><div class="grow"><b>Pedido #${p.num}</b><div class="small muted">${esc(DB.get('clientes', p.clienteId)?.nombre || '')} · ${new Date(p.ts).toLocaleDateString('es-CL')}</div></div><b>${M.fmt$(p.items.reduce((t, l) => t + l.total, 0))}</b></li>`)].join('') || '<li class="muted">No hay ventas ni pedidos con ese número.</li>';
        res.style.display = '';
      });
    },
  };
};
ACT.diaMover = d => {
  const cur = state.diaVer || M.hoy();
  const [y, m, dd] = cur.split('-').map(Number);
  const n = M.hoy(new Date(y, m - 1, dd + Number(d.v)));
  state.diaVer = n > M.hoy() ? M.hoy() : n; render();
};
