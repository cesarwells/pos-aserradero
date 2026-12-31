// Pantallas: fiados, caja del día, cierre con informe, ventas del día y menú.
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, me, can, segDeudas, toast, done, openSheet, closeSheet, go, render, moneyInput, avatar, confirmSheet, copy } from './ui.js';
import { clienteForm, elegirCliente, descuentoSheet } from './app.js';
import { AVISOS, correoCierre } from './notify.js';
import { prestarSheet } from './prestamos.js';
import { egresoSheet, deberiaHaberCard } from './finanzas.js';

const usuarioNombre = id => DB.get('usuarios', id)?.nombre || (DB.all('usuarios', true).find(u => u.id === id)?.nombre) || '¿?';
const telWa = t => { let d = String(t || '').replace(/\D/g, ''); if (d.length === 9 && d[0] === '9') d = '56' + d; if (d.length === 8) d = '569' + d; return d; };

// El vendedor ve la deuda ya descontando los pagos que él anotó (sin mostrar
// que esperan confirmación), así su pantalla es igual a la de cualquiera.
const deudaVista = id => { const d = M.deudaCliente(id); return can('pagos') ? d : { deuda: d.deuda - d.pendiente, pendiente: 0 }; };

// ---------- Fiados ----------
// Lo que falta pagar de pedidos que siguen abiertos. Se muestra en Fiados, pero aparte:
// no se suma a la deuda de fiado (se paga al cobrar el pedido; si ahí se fía, recién pasa a fiado).
const pedidosPorPagar = M.pedidosPorPagar;
const listaPedidosPorPagar = (lista, conNombre) => `<ul class="list">${lista.map(x => `<li class="tap" data-act="go" data-to="pedido" data-id="${x.p.id}"><div class="grow"><b>${conNombre ? esc(DB.get('clientes', x.p.clienteId)?.nombre || 'Cliente') : 'Pedido ' + (x.p.num ? '#' + x.p.num + ' · ' : '') + new Date(x.p.ts).toLocaleDateString('es-CL')}</b><div class="muted small">${conNombre ? 'Pedido ' + (x.p.num ? '#' + x.p.num + ' · ' : '') + new Date(x.p.ts).toLocaleDateString('es-CL') + ' · ' : ''}${esc(x.p.items.map(l => M.nombreLinea(l)).join(', '))}</div></div><b class="warn">${M.fmt$(x.falta)}</b><span class="muted">›</span></li>`).join('')}</ul>`;

SCREENS.fiados = () => {
  const q = (state.fBuscar || '').toLowerCase();
  // Lo que debe cada cliente = fiado + lo que falta pagar de sus pedidos
  const ocultos = DB.all('clientes').filter(c => c.oculto);
  const cs = DB.all('clientes').filter(c => !c.oculto).map(c => { const d = deudaVista(c.id); const ped = M.faltaPedidos(c.id); return { c, d, ped, tot: Math.max(0, d.deuda) + ped }; });
  const filt = cs.filter(x => !q || x.c.nombre.toLowerCase().includes(q) || (x.c.telefono || '').includes(q));
  const deben = filt.filter(x => x.tot > 0).sort((a, b) => b.tot - a.tot);
  const aldia = filt.filter(x => x.tot <= 0).sort((a, b) => a.c.nombre.localeCompare(b.c.nombre));
  const total = cs.reduce((s, x) => s + x.tot, 0);
  const pend = DB.all('abonos').filter(a => a.estado === 'pendiente').sort((a, b) => a.ts - b.ts);
  let html = segDeudas('fiados');
  if (pend.length && can('pagos')) {
    html += `<div class="card" style="border:3px solid #bbdefb"><h2>🔔 Pagos por confirmar</h2><p class="muted small" style="margin-top:0">Un vendedor avisó que estos clientes pagaron.</p><ul class="list">${pend.map(a => {
      const c = DB.get('clientes', a.clienteId);
      return `<li><div class="grow"><b>${esc(c?.nombre || 'Cliente')}</b> pagó <b>${M.fmt$(a.monto)}</b><div class="muted small">${M.PAGOS[a.medio]?.nombre || a.medio} · avisó ${esc(usuarioNombre(a.userId))} · ${new Date(a.ts).toLocaleDateString('es-CL')} ${M.hora(a.ts)}${a.nota ? ' · ' + esc(a.nota) : ''}</div></div>
        <button class="btn sm danger" data-act="rechazarAbono" data-id="${a.id}">No</button><button class="btn sm ok" data-act="confirmarAbono" data-id="${a.id}">Confirmar</button></li>`;
    }).join('')}</ul></div>`;
  }
  html += `<div class="kpis"><div class="kpi"><div class="l">Total que nos deben</div><div class="v warn">${M.fmt$(total)}</div></div><div class="kpi"><div class="l">Clientes que deben</div><div class="v">${cs.filter(x => x.tot > 0).length}</div></div></div>
    <div class="row mb"><input id="fBuscar" placeholder="Buscar cliente" value="${esc(state.fBuscar || '')}" autocomplete="off"><button class="btn primary" data-act="nuevoCliente" style="flex:none">＋ Nuevo</button></div>`;
  html += `<div class="card"><h2>Deben</h2><ul class="list">${deben.length ? deben.map(x => `<li class="tap" data-act="go" data-to="cliente" data-id="${x.c.id}"><div class="grow"><b>${esc(x.c.nombre)}</b><div class="muted small">${[esc(x.c.telefono), x.ped ? (x.d.deuda > 0 ? `fiado ${M.fmt$(x.d.deuda)} · pedido ${M.fmt$(x.ped)}` : `pedido por pagar`) : '', x.d.pendiente ? `<span class="warn">avisó pago ${M.fmt$(x.d.pendiente)}</span>` : ''].filter(Boolean).join(' · ')}</div></div><b class="warn" style="font-size:1.15rem">${M.fmt$(x.tot)}</b><span class="muted">›</span></li>`).join('') : '<li class="muted">Nadie debe</li>'}</ul></div>`;
  // Clientes con el mismo nombre (dos fichas): aviso para juntarlas
  const grupos = {};
  for (const x of cs) { const k = x.c.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); (grupos[k] = grupos[k] || []).push(x.c); }
  const rep = Object.values(grupos).filter(g => g.length > 1);
  if (rep.length && can('admin') && !q) html = html.replace('<div class="card"><h2>Deben</h2>', `<div class="card" style="border:3px solid #ffe082"><h2>⚠️ Clientes repetidos</h2><p class="small muted" style="margin-top:0">Hay más de una ficha con el mismo nombre. Por eso uno sale debiendo y otro al día.</p><ul class="list">${rep.map(g => `<li><div class="grow"><b>${esc(g[0].nombre)}</b><div class="small muted">${g.length} fichas</div></div><button class="btn sm primary" data-act="juntarClientes" data-ids="${g.map(c => c.id).join(',')}">Juntar</button></li>`).join('')}</ul></div><div class="card"><h2>Deben</h2>`);
  if (aldia.length) html += `<div class="card"><h2>Al día</h2><ul class="list">${aldia.map(x => `<li class="tap" data-act="go" data-to="cliente" data-id="${x.c.id}"><div class="grow"><b>${esc(x.c.nombre)}</b><div class="muted small">${esc(x.c.telefono)}</div></div><span class="pill ok">Al día</span><span class="muted">›</span></li>`).join('')}</ul></div>`;
  if (ocultos.length && can('admin')) html += `<details class="card"><summary style="cursor:pointer;font-weight:600">Clientes borrados (${ocultos.length})</summary><ul class="list mt">${ocultos.map(c => `<li><div class="grow"><b>${esc(c.nombre)}</b><div class="muted small">${c.juntadoEn ? 'juntado con ' + esc(DB.get('clientes', c.juntadoEn)?.nombre || 'otro') : 'borrado'} ${c.ocultoTs ? new Date(c.ocultoTs).toLocaleDateString('es-CL') : ''}</div></div><button class="btn sm" data-act="recuperarCliente" data-id="${c.id}">Recuperar</button></li>`).join('')}</ul></details>`;
  return {
    title: 'Fiados', html,
    mount: app => {
      const i = app.querySelector('#fBuscar');
      i.addEventListener('input', () => { state.fBuscar = i.value; const p = i.selectionStart; render(); const j = document.getElementById('fBuscar'); j.focus(); j.setSelectionRange(p, p); });
    },
  };
};
// Junta fichas repetidas en una: queda la que tiene más movimientos; lo de las otras pasa a esa (nada se borra: las otras quedan en "Clientes borrados")
ACT.juntarClientes = d => {
  const cs = d.ids.split(',').map(id => DB.get('clientes', id)).filter(Boolean);
  const usos = id => DB.COLS.reduce((n, col) => n + DB.all(col).filter(r => r.clienteId === id).length, 0);
  cs.sort((a, b) => usos(b.id) - usos(a.id) || (a.creado || 0) - (b.creado || 0));
  const [queda, ...otros] = cs;
  const deb = id => Math.max(0, M.deudaCliente(id).deuda) + M.faltaPedidos(id);
  confirmSheet(`¿Juntar a ${esc(queda.nombre)}?`, `Quedará una sola ficha con todo junto: ventas, fiados, pagos y pedidos. ${cs.map(c => `<br>• ${esc(c.nombre)}${c.telefono ? ' · ' + esc(c.telefono) : ''}: ${deb(c.id) > 0 ? 'debe ' + M.fmt$(deb(c.id)) : 'al día'}`).join('')}<br><br>Lo que se debía no cambia, solo se suma en una ficha.`, 'Juntar', () => {
    let fusion = { ...queda };
    for (const o of otros) {
      for (const col of DB.COLS) for (const r of DB.all(col)) if (r.clienteId === o.id) DB.put(col, { ...r, clienteId: queda.id, clienteAntes: o.id });
      for (const k of ['telefono', 'direccion', 'notas']) if (!fusion[k] && o[k]) fusion[k] = o[k];
      DB.put('clientes', { ...o, oculto: true, ocultoTs: Date.now(), ocultoPor: state.user, juntadoEn: queda.id });
    }
    DB.put('clientes', fusion);
    closeSheet(); render(); toast('Listo, quedó una sola ficha');
  });
};
ACT.nuevoCliente = () => clienteForm(null, c => go('cliente', { id: c.id }));
ACT.editarCliente = d => clienteForm(DB.get('clientes', d.id), () => render());
ACT.confirmarAbono = d => {
  const a = DB.get('abonos', d.id);
  DB.put('abonos', { ...a, estado: 'confirmado', confirmadoPor: state.user, confirmadoTs: Date.now() });
  render(); toast('Pago confirmado. La deuda bajó.');
};
ACT.rechazarAbono = d => {
  const a = DB.get('abonos', d.id);
  const c = DB.get('clientes', a.clienteId);
  confirmSheet('¿Rechazar este aviso?', `${esc(c?.nombre || '')} · ${M.fmt$(a.monto)}. Úsalo solo si el pago no fue real o quedó mal anotado.`, 'Rechazar', () => {
    DB.put('abonos', { ...a, estado: 'rechazado', confirmadoPor: state.user, confirmadoTs: Date.now() }); render();
  }, true);
};

SCREENS.cliente = ({ id }) => {
  const c = DB.get('clientes', id);
  if (!c) return { title: 'Cliente', html: '<div class="card">No encontrado.</div>' };
  const d = deudaVista(id);
  const pedDebe = M.faltaPedidos(id), totDebe = Math.max(0, d.deuda) + pedDebe;
  const mov = [
    ...DB.all('ventas').filter(v => v.clienteId === id && M.montoPago(v, 'fiado') && !v.anulada).map(v => ({ ts: v.ts, tipo: 'v', v })),
    ...DB.all('abonos').filter(a => a.clienteId === id).map(a => ({ ts: a.ts, tipo: 'a', a })),
  ].sort((x, y) => y.ts - x.ts);
  const tel = telWa(c.telefono);
  const msgCobro = encodeURIComponent(`Hola ${c.nombre.split(' ')[0]}, le escribimos del ${(DB.get('config', 'config') || {}).negocio || 'aserradero'}. Le recordamos que tiene un saldo pendiente de ${M.fmt$(totDebe)}. ¡Muchas gracias!`);
  const html = `
    <div class="card">
      <div class="row"><div class="grow"><h2 style="margin:0">${esc(c.nombre)}</h2><div class="muted">${esc(c.telefono)}${c.direccion ? ' · ' + esc(c.direccion) : ''}</div>${c.notas ? `<div class="small muted">${esc(c.notas)}</div>` : ''}</div>
      <button class="btn sm" data-act="editarCliente" data-id="${c.id}">Editar</button>${can('admin') ? `<button class="btn sm danger" data-act="borrarCliente" data-id="${c.id}" style="margin-left:6px">🗑 Borrar</button>` : ''}</div>
      <div class="center mt"><div class="muted">Debe</div><div class="huge ${totDebe > 0 ? 'warn' : 'ok'}">${M.fmt$(totDebe)}</div>
      ${pedDebe ? `<div class="muted">${d.deuda > 0 ? `Fiado ${M.fmt$(d.deuda)} · ` : ''}Pedido ${M.fmt$(pedDebe)}</div>` : ''}
      ${d.deuda < 0 ? `<div class="ok">Tiene saldo a favor de ${M.fmt$(-d.deuda)}</div>` : ''}
      ${d.pendiente ? `<div class="pill warn mt">Pago avisado por confirmar: ${M.fmt$(d.pendiente)}</div>` : ''}</div>
      <div class="btns mt">
        <button class="btn ok" data-act="abono" data-id="${c.id}">💵 Registrar pago</button>
      </div>
      <div class="btns mt">
        ${c.telefono ? `<a class="btn sm" href="tel:${esc(c.telefono.replace(/\s/g, ''))}">📞 Llamar</a>` : ''}
        ${tel ? `<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${tel}${totDebe > 0 ? '?text=' + msgCobro : ''}">💬 WhatsApp</a>` : ''}
      </div>
    </div>
    ${pedidosPorPagar(id).length ? `<div class="card"><h2>📋 Falta pagar en pedidos</h2><p class="muted small" style="margin-top:0">Se cobra al entregar el pedido.</p>${listaPedidosPorPagar(pedidosPorPagar(id), false)}</div>` : ''}
    ${(() => { const cp = DB.all('ventas').filter(v => v.clienteId === id && !v.anulada && !M.montoPago(v, 'fiado')).sort((a, b) => b.ts - a.ts); return cp.length ? `<div class="card"><h2>🧾 Compras pagadas (${cp.length})</h2><ul class="list">${cp.slice(0, 30).map(v => `<li class="tap" data-act="verVenta" data-id="${v.id}"><div class="grow"><b>${M.numVenta(v)}</b> <span class="muted small">${new Date(v.ts).toLocaleDateString('es-CL')} ${M.hora(v.ts)} · ${M.pagoTexto(v, false)}</span><div class="small">${v.items.map(it => esc(M.nombreLinea({ ...it, cantidad: Math.abs(it.cantidad) }))).join(', ')}</div></div><b>${M.fmt$(v.total)}</b></li>`).join('')}</ul></div>` : ''; })()}
    <div class="card"><h2>Movimientos</h2><ul class="list">${mov.length ? mov.map(m => m.tipo === 'v'
      ? `<li><div class="grow"><b>${M.esDev(m.v) ? 'Devolvió' : 'Llevó fiado'} ${M.numVenta(m.v)}</b> <span class="muted small">${new Date(m.ts).toLocaleDateString('es-CL')} ${M.hora(m.ts)} · ${esc(usuarioNombre(m.v.userId))}</span><div class="small">${m.v.items.map(it => esc(M.nombreLinea({ ...it, cantidad: Math.abs(it.cantidad) })) + (it.kind === 'madera' ? ` (${it.largo} m)` : '')).join(', ')}</div></div>${m.v.pagos ? `<div class="small muted">Compra de ${M.fmt$(m.v.total)} · ${M.pagoTexto(m.v, false)}</div>` : ''}<b class="${M.montoPago(m.v, 'fiado') < 0 ? 'ok' : 'warn'}">${M.montoPago(m.v, 'fiado') < 0 ? '' : '+'}${M.fmt$(M.montoPago(m.v, 'fiado'))}</b></li>`
      : `<li><div class="grow"><b>Pagó</b> ${m.a.estado === 'pendiente' && can('pagos') ? '<span class="pill warn">por confirmar</span>' : m.a.estado === 'rechazado' ? '<span class="pill bad">rechazado</span>' : ''} <span class="muted small">${new Date(m.ts).toLocaleDateString('es-CL')} ${M.hora(m.ts)} · ${M.PAGOS[m.a.medio]?.nombre || ''} · ${esc(usuarioNombre(m.a.userId))}</span>${m.a.nota ? `<div class="small muted">${esc(m.a.nota)}</div>` : ''}</div>${m.a.medio === 'efectivo' && m.a.otraFecha && can('pagos') ? `<button class="btn sm" data-act="abCaja" data-id="${m.a.id}">${m.a.fueraCaja ? 'Sin caja' : (m.a.cajaDia || m.a.dia) === M.hoy() ? 'Caja de hoy' : 'Caja ' + new Date((m.a.cajaDia || m.a.dia) + 'T12:00').toLocaleDateString('es-CL')} ✎</button>` : ''}<b class="ok" style="${m.a.estado === 'rechazado' ? 'text-decoration:line-through;opacity:.5' : ''}">−${M.fmt$(m.a.monto)}</b>${can('admin') ? `<button class="btn sm danger" data-act="borrarAbono" data-id="${m.a.id}" aria-label="Borrar">✕</button>` : ''}</li>`).join('') : '<li class="muted">Sin movimientos.</li>'}</ul></div>
    ${can('admin') ? `<button class="btn danger block" data-act="borrarCliente" data-id="${c.id}">Borrar cliente</button>` : ''}`;
  return { title: 'Cliente', html };
};
// Borrar = ocultarlo de Fiados (sus ventas, pagos y pedidos quedan igual en caja e informes).
// Se puede recuperar desde "Clientes borrados".
ACT.borrarCliente = d => {
  const c = DB.get('clientes', d.id);
  const debe = Math.max(0, M.deudaCliente(c.id).deuda) + M.faltaPedidos(c.id);
  confirmSheet(`¿Borrar a ${esc(c.nombre)}?`, `${debe ? `<b class="bad">Todavía debe ${M.fmt$(debe)}.</b> Si lo borras, esa deuda deja de contarse en "Total que nos deben".<br><br>` : ''}Sus ventas y pagos ya hechos no cambian. Si te equivocas, lo puedes recuperar en "Clientes borrados" (en Fiados o en Más → Clientes).`, 'Borrar', () => { DB.put('clientes', { ...c, oculto: true, ocultoTs: Date.now(), ocultoPor: state.user }); go('fiados', {}, false); toast('Cliente borrado'); }, true);
};
ACT.recuperarCliente = d => { const c = DB.get('clientes', d.id); DB.put('clientes', { ...c, oculto: false }); render(); toast('Cliente recuperado'); };
ACT.borrarAbono = d => confirmSheet('¿Borrar este pago?', 'La deuda volverá a subir por este monto.', 'Borrar', () => { DB.remove('abonos', d.id); render(); }, true);

ACT.abono = d => {
  const c = DB.get('clientes', d.id);
  const deuda = Math.max(0, deudaVista(c.id).deuda);
  const peds = pedidosPorPagar(c.id);
  const admin = can('pagos');
  // A qué se abona: al fiado o a un pedido (si debe por pedidos)
  const destinos = [...(deuda || !peds.length ? [{ k: 'fiado', n: 'Fiado', falta: deuda }] : []), ...peds.map(x => ({ k: x.p.id, n: 'Pedido ' + (x.p.num ? '#' + x.p.num + ' · ' : '') + new Date(x.p.ts).toLocaleDateString('es-CL'), falta: x.falta }))];
  const totalDebe = destinos.reduce((t, x) => t + x.falta, 0);
  openSheet('Registrar pago', `
    <p style="margin-top:0"><b>${esc(c.nombre)}</b> debe <b class="warn">${M.fmt$(totalDebe)}</b></p>
    ${destinos.length > 1 ? `<label>¿A qué abona?</label><div class="chips" id="abDest">${destinos.map((x, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="abDest" data-v="${x.k}" data-falta="${x.falta}" style="padding:12px 14px">${esc(x.n)} · ${M.fmt$(x.falta)}</button>`).join('')}</div>` : ''}
    <label>¿Cuánto pagó?</label>${moneyInput('abMonto', '')}
    <button class="btn sm mt ${destinos[0].falta ? '' : 'hidden'}" id="abTodoBtn" data-act="abTodo" data-v="${destinos[0].falta}">Pagó todo (${M.fmt$(destinos[0].falta)})</button>
    <label>¿Cómo pagó?</label>
    <div class="chips" id="abMedio">${['efectivo', 'transferencia', 'tarjeta'].map((k, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:12px 16px">${M.PAGOS[k].icon} ${M.PAGOS[k].nombre}</button>`).join('')}</div>
    <label>¿Qué día pagó? <small>(cámbialo si pagó otro día)</small></label>
    <input id="abFecha" type="date" value="${M.hoy()}" max="${M.hoy()}">
    <div id="abCajaBox" class="hidden">
      <label>¿En qué caja quedó la plata?</label>
      <div class="chips" id="abCaja"><button class="on" data-act="chip" data-v="hoy" style="padding:12px 14px">En la de hoy</button><button data-act="chip" data-v="ese" style="padding:12px 14px">En la de ese día</button><button data-act="chip" data-v="no" style="padding:12px 14px">En ninguna</button></div>
      <p class="small muted" id="abCajaNota" style="margin:6px 0 0"></p>
    </div>
    <label>Nota <small>(opcional)</small></label><input id="abNota">
    <button class="btn ok block mt" id="abOk">Guardar pago</button>`, {
    focus: 'abMonto',
    mount: el => { const fe = el.querySelector('#abFecha'); const updF = () => { const f = fe.value || M.hoy(); const ef = el.querySelector('#abMedio .on')?.dataset.v === 'efectivo'; el.querySelector('#abCajaBox').classList.toggle('hidden', f === M.hoy() || !ef); const cj = DB.get('cajas', f); el.querySelector('#abCajaNota').textContent = cj && cj.cerrada ? 'Si eliges "la de ese día": esa caja ya está cerrada; si la plata estaba ahí cuando se contó, ese cierre cuadra.' : ''; }; fe.addEventListener('change', updF); el.querySelector('#abMedio').addEventListener('click', () => setTimeout(updF, 0)); updF(); el.querySelector('#abOk').addEventListener('click', () => {
      const monto = num('abMonto');
      if (!(monto > 0)) return toast('Escribe el monto');
      const medio = el.querySelector('#abMedio .on').dataset.v;
      const dia = fe.value || M.hoy();
      if (dia > M.hoy()) return toast('La fecha no puede ser después de hoy');
      const otro = dia !== M.hoy();
      const [yy, mm, dd] = dia.split('-').map(Number);
      const ts = otro ? new Date(yy, mm - 1, dd, 12, 0).getTime() : Date.now();
      const cajaV = el.querySelector('#abCaja .on')?.dataset.v || 'hoy';
      const extra = otro ? { otraFecha: true, anotadaTs: Date.now(), ...(medio === 'efectivo' ? (cajaV === 'no' ? { fueraCaja: true } : cajaV === 'hoy' ? { cajaDia: M.hoy() } : {}) : {}) } : {};
      const dest = el.querySelector('#abDest .on')?.dataset.v || destinos[0].k;
      if (dest !== 'fiado') {
        const p = DB.get('pedidos', dest);
        const falta = destinos.find(x => x.k === dest).falta;
        if (monto > falta) return toast('Es más de lo que falta del pedido');
        DB.put('pedidos', { ...p, senas: [...(p.senas || []), { ts, dia, monto, medio, userId: state.user, nota: val('abNota'), ...extra }] });
        AVISOS.sena(p, monto, medio);
        closeSheet(); render();
        return done('Abono al pedido guardado', `${c.nombre} · ${M.fmt$(monto)}`);
      }
      const ab = DB.put('abonos', { ts, dia, ...extra, clienteId: c.id, monto, medio, nota: val('abNota'), userId: state.user, estado: admin ? 'confirmado' : 'pendiente', ...(admin ? { confirmadoPor: state.user, confirmadoTs: Date.now() } : {}) });
      AVISOS.abono(ab);
      closeSheet(); render();
      done('Pago guardado', `${c.nombre} · ${M.fmt$(monto)}${otro ? ' · ' + M.fechaLarga(dia).toLowerCase() : ''}`);
    }); },
  });
};
// Cambiar en qué caja quedó la plata de un pago anotado con otra fecha (no cambia la deuda)
ACT.abCaja = d => {
  const a = DB.get('abonos', d.id);
  const actual = a.fueraCaja ? 'no' : (a.cajaDia || a.dia) === a.dia && a.dia !== M.hoy() ? 'ese' : 'hoy';
  openSheet('¿En qué caja quedó la plata?', `<p style="margin-top:0">Pago de ${M.fmt$(a.monto)} del ${M.fechaLarga(a.dia).toLowerCase()}.</p>
    <div class="chips" id="acC">${[['hoy', 'En la de hoy'], ['ese', 'En la de ese día'], ['no', 'En ninguna']].map(([k, n]) => `<button class="${k === actual ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:12px 14px">${n}</button>`).join('')}</div>
    <p class="small muted">La deuda no cambia: solo dónde se cuenta la plata.</p>
    <button class="btn primary block mt" id="acOk" style="min-height:58px">Guardar</button>`, {
    mount: el => el.querySelector('#acOk').addEventListener('click', () => {
      const v = el.querySelector('#acC .on').dataset.v;
      const { fueraCaja, cajaDia, ...resto } = a;
      DB.put('abonos', { ...resto, ...(v === 'no' ? { fueraCaja: true } : v === 'hoy' ? { cajaDia: M.hoy() } : {}) });
      closeSheet(); render(); toast('Listo');
    }),
  });
};
ACT.abDest = (d, el) => {
  ACT.chip(d, el);
  const b = document.getElementById('abTodoBtn'), f = Number(d.falta) || 0;
  b.dataset.v = f; b.textContent = `Pagó todo (${M.fmt$(f)})`; b.classList.toggle('hidden', !f);
};
ACT.abTodo = d => { const i = document.getElementById('abMonto'); i.value = Number(d.v).toLocaleString('es-CL'); };
ACT.chip = (d, el) => { el.parentElement.querySelectorAll('button').forEach(b => b.classList.remove('on')); el.classList.add('on'); };

// ---------- Caja ----------
ACT.abrirCaja = () => {
  const dia = M.hoy();
  // Lo que quedó en caja el último día trabajado (lo contado al cerrar)
  const ant = DB.all('cajas').filter(c => c.dia < dia).sort((x, y) => y.dia.localeCompare(x.dia))[0];
  let quedo = null;
  if (ant) quedo = ant.sencilloManana != null ? Number(ant.sencilloManana) || 0 : ant.cerrada ? Number(ant.conteo) || 0 : M.datosDia(ant.dia).esperado;
  openSheet('Abrir la caja', `
    <p style="margin-top:0">¿Con cuánta plata parte la caja hoy?</p>
    ${quedo != null ? `<div class="banner info" style="margin-bottom:10px"><div class="grow">${ant.cerrada || ant.sencilloManana != null ? `El ${M.fechaLarga(ant.dia).toLowerCase()} se dejaron <b>${M.fmt$(quedo)}</b> de sencillo` : `Según el sistema, el ${M.fechaLarga(ant.dia).toLowerCase()} quedaron <b>${M.fmt$(quedo)}</b> en caja`}. Ya viene puesto; cámbialo solo si no es lo que hay.</div></div>` : ''}
    ${moneyInput('cjSen', quedo ?? '')}
    <button class="btn primary block mt" id="cjOk">Abrir caja</button>`, {
    focus: 'cjSen',
    mount: el => el.querySelector('#cjOk').addEventListener('click', () => {
      const s = num('cjSen');
      DB.put('cajas', { id: dia, dia, sencillo: isNaN(s) ? 0 : s, abiertaPor: state.user, ts: Date.now(), cerrada: false });
      closeSheet(); render(); toast('Caja abierta');
    }),
  });
};
ACT.editarSencillo = () => {
  const dia = state.params.dia || M.hoy();
  const c = DB.get('cajas', dia);
  openSheet('Cambiar sencillo inicial', `${moneyInput('cjSen', c.sencillo)}<button class="btn primary block mt" id="cjOk">Guardar</button>`, {
    focus: 'cjSen',
    mount: el => el.querySelector('#cjOk').addEventListener('click', () => { DB.put('cajas', { ...c, sencillo: num('cjSen') || 0 }); closeSheet(); render(); }),
  });
};

// ---------- Sencillo para mañana ----------
// Es el mismo dato que "Sencillo que dejas" del cierre. Se puede cambiar antes o después de cerrar.
// Después de cerrar, cambiarlo ajusta lo que se llevó (salida de retiro del cierre), así no queda diferencia falsa.
function sencilloMananaCard(d) {
  const c = d.caja;
  const v = c.sencilloManana != null ? Number(c.sencilloManana) : c.cerrada ? Number(c.conteo) || 0 : null;
  const ult = (c.cambiosSencillo || []).slice(-1)[0];
  return `<div class="card"><div class="row" style="gap:10px;align-items:center">
    <div class="grow"><h2 style="margin:0">🪙 Sencillo para mañana</h2>
      <div class="muted small">${v == null ? 'Todavía no se pone. Puedes ponerlo ahora o al cerrar.' : 'Mañana la caja parte con este monto.'}${ult ? `<br>Lo cambió ${esc(usuarioNombre(ult.por))} a las ${M.hora(ult.ts)}` : ''}</div></div>
    ${v != null ? `<b style="font-size:1.4rem;white-space:nowrap">${M.fmt$(v)}</b>` : ''}</div>
    <button class="btn block mt" data-act="sencilloManana" style="min-height:56px">${v == null ? 'Poner sencillo para mañana' : 'Cambiar sencillo para mañana'}</button></div>`;
}
ACT.sencilloManana = () => {
  const dia = M.hoy();
  const c = DB.get('cajas', dia); if (!c) return;
  const cierres = c.cierres || [];
  const ult = cierres[cierres.length - 1];
  const actual = c.sencilloManana != null ? Number(c.sencilloManana) : c.cerrada ? Number(c.conteo) || 0 : '';
  const cerradaContada = c.cerrada && ult && !ult.auto;
  openSheet('Sencillo para mañana', `
    <p style="margin-top:0">¿Con cuánta plata parte la caja mañana?</p>
    ${moneyInput('smV', actual)}
    ${c.cerrada ? `<div class="card mt" style="padding:12px 14px" id="smInfo"></div>` : ''}
    <button class="btn primary block mt" id="smOk" style="min-height:60px">Guardar</button>`, {
    focus: 'smV',
    mount: el => {
      const contado = ult ? Number(ult.contado) || 0 : 0;
      const info = () => {
        const box = el.querySelector('#smInfo'); if (!box) return;
        const v = num('smV');
        if (!cerradaContada) { box.innerHTML = '<span class="muted small">La caja ya está cerrada. Mañana parte con este monto.</span>'; return; }
        box.innerHTML = isNaN(v) ? '' : v > contado ? `<b class="bad">Al cerrar se contaron ${M.fmt$(contado)}. No puedes dejar más que eso.</b>` : `<div class="row"><span class="grow">Se contó al cerrar</span><b>${M.fmt$(contado)}</b></div><div class="row"><span class="grow">Plata que te llevas</span><b>${M.fmt$(contado - v)}</b></div>`;
      };
      el.querySelector('#smV').addEventListener('input', () => setTimeout(info, 0)); info();
      el.querySelector('#smOk').addEventListener('click', () => {
        const v = num('smV');
        if (isNaN(v) || v < 0) return toast('Escribe el monto');
        const cc = DB.get('cajas', dia);
        const cambio = { ts: Date.now(), por: state.user, de: cc.sencilloManana ?? (cc.cerrada ? cc.conteo : null), a: v };
        const nuevo = { ...cc, sencilloManana: v, cambiosSencillo: [...(cc.cambiosSencillo || []), cambio] };
        if (cerradaContada) {
          if (v > contado) return toast('No puedes dejar más de lo que se contó');
          const lleva = contado - v;
          const cs = [...(cc.cierres || [])];
          const u = cs[cs.length - 1];
          cs[cs.length - 1] = { ...u, seLleva: lleva, queda: v };
          nuevo.cierres = cs; nuevo.conteo = v;
          // La plata que se lleva es la salida "retiro" anotada en ese cierre
          const ret = DB.all('salidas').find(s => s.dia === dia && s.motivo === 'retiro' && s.ts === u.ts);
          if (ret && lleva) DB.put('salidas', { ...ret, monto: lleva });
          else if (ret && !lleva) DB.remove('salidas', ret.id);
          else if (!ret && lleva) DB.put('salidas', { ts: u.ts, dia, motivo: 'retiro', monto: lleva, detalle: 'Se llevó al cerrar caja', userId: state.user });
        }
        DB.put('cajas', nuevo);
        closeSheet(); render(); toast('Sencillo para mañana guardado');
      });
    },
  });
};

ACT.salida = () => egresoSheet();
ACT.saPrestamo = () => { closeSheet(); prestarSheet(); };
ACT.borrarSalida = d => confirmSheet('¿Borrar esta salida?', 'Se quitará del cuadre de caja.', 'Borrar', () => { DB.remove('salidas', d.id); render(); }, true);

SCREENS.caja = () => {
  const dia = M.hoy();
  const d = M.datosDia(dia);
  if (!d.caja) {
    return { title: 'Caja de hoy', html: `<div class="card center" style="padding:28px"><div style="font-size:3rem">🔓</div><h2>La caja de hoy no está abierta</h2><p class="muted">${M.fechaLarga(dia)}</p><button class="btn primary block" data-act="abrirCaja">Abrir caja</button></div>
      ${d.ventas.length ? `<div class="card"><p style="margin:0">Hay ${M.nVentas(d.ventas)} ventas hoy por ${M.fmt$(d.total)}.</p></div>` : ''}` };
  }
  const html = `
    <p class="muted" style="margin:0 4px 10px">${M.fechaLarga(dia)} · abrió ${esc(usuarioNombre(d.caja.abiertaPor))} a las ${M.hora(d.caja.ts)}</p>
    ${d.caja.cerrada ? `<div class="banner ${d.caja.auto || d.diferencia === 0 ? 'ok' : 'warn'}"><span style="font-size:1.6rem">🔒</span><div class="grow">${d.caja.auto ? 'Nadie cerró la caja: se cerró sola a las 22:00 con lo que debería haber (no se contó la plata).' : `Caja cerrada por ${esc(usuarioNombre(d.caja.cerradaPor))} a las ${M.hora(d.caja.tsCierre)} · ${d.diferencia === 0 ? 'Cuadró perfecto.' : (d.diferencia > 0 ? 'Sobraron ' : 'Faltaron ') + M.fmt$(Math.abs(d.diferencia)) + '.'} Quedaron <b>${M.fmt$(d.contado)}</b> en caja para mañana.`}<div class="small" style="margin-top:4px">¿Llegó alguien? Ábrela de nuevo y sigue vendiendo.</div></div><div style="display:flex;flex-direction:column;gap:6px"><button class="btn sm primary" data-act="reabrir">Abrir de nuevo</button><button class="btn sm" data-act="sencilloManana">✏️ Modificar</button></div></div>` : ''}
    <div class="card">
      <h2>💵 Efectivo en caja ${d.caja.cerrada ? '(al cerrar)' : 'ahora'}</h2>
      <div class="huge ok" style="margin:2px 0 10px">${M.fmt$(d.caja.cerrada ? d.contado : d.esperado)}</div>
      <table class="t"><tbody>
        <tr><td>Sencillo inicial ${!d.caja.cerrada ? '<button class="btn sm ghost" data-act="editarSencillo">cambiar</button>' : ''}</td><td class="n">${M.fmt$(d.sencillo)}</td></tr>
        <tr><td>+ Ventas en efectivo</td><td class="n">${M.fmt$(d.porPago.efectivo)}</td></tr>
        ${d.efFuera ? `<tr><td>− Ventas atrasadas que no tocan la caja</td><td class="n">${M.fmt$(d.efFuera)}</td></tr>` : ''}
        ${d.abonoEf ? `<tr><td>+ Pagos de fiado en efectivo</td><td class="n">${M.fmt$(d.abonoEf)}</td></tr>` : ''}
        ${d.senaEf ? `<tr><td>+ Abonos de pedidos en efectivo</td><td class="n">${M.fmt$(d.senaEf)}</td></tr>` : ''}
        ${d.devEf ? `<tr><td>+ Devoluciones de anticipos</td><td class="n">${M.fmt$(d.devEf)}</td></tr>` : ''}
        ${d.totalIngresos ? `<tr><td>+ Otros ingresos</td><td class="n">${M.fmt$(d.totalIngresos)}</td></tr>` : ''}
        <tr><td>− Egresos y retiros</td><td class="n bad">${M.fmt$(d.totalSalidas)}</td></tr>
        ${d.ajuste ? `<tr><td>${d.ajuste > 0 ? '+ Sobró' : '− Faltó'} en cierres anteriores</td><td class="n ${d.ajuste < 0 ? 'bad' : ''}">${M.fmt$(Math.abs(d.ajuste))}</td></tr>` : ''}
        ${d.ajusteApertura ? `<tr><td>${d.ajusteApertura > 0 ? '+ Se puso' : '− Se sacó'} al abrir de nuevo</td><td class="n ${d.ajusteApertura < 0 ? 'bad' : ''}">${M.fmt$(Math.abs(d.ajusteApertura))}</td></tr>` : ''}
        <tr><td><b>= Debería haber</b></td><td class="n"><b>${M.fmt$(d.esperado)}</b></td></tr>
        ${d.contado != null ? `<tr><td>${d.cierres.length && d.cierres[d.cierres.length - 1].seLleva ? 'Quedó en caja (contado)' : 'Se contó'}</td><td class="n">${M.fmt$(d.contado)}</td></tr>` : ''}
      </tbody></table>
    </div>
    ${deberiaHaberCard(d, true)}
    <div class="card">
      <h2>🧾 Vendido hoy</h2>
      <div class="huge" style="margin:2px 0 10px">${M.fmt$(d.total)}</div>
      <table class="t"><tbody>
        ${['efectivo', 'transferencia', 'tarjeta', 'fiado'].map(k => `<tr><td>${M.PAGOS[k].icon} ${k === 'fiado' ? 'Fiado (quedó debiendo)' : M.PAGOS[k].nombre}</td><td class="n">${M.fmt$(d.porPago[k])}</td></tr>`).join('')}
        <tr><td class="muted">${M.nVentas(d.ventas)} ventas</td><td></td></tr>
      </tbody></table>
      ${d.abonoOtros || d.senaOtros || d.abonoEf || d.senaEf ? `<p class="small muted" style="margin:8px 0 0">Además entraron: ${[d.abonoEf + d.abonoOtros ? `pagos de fiado ${M.fmt$(d.abonoEf + d.abonoOtros)}` : '', d.senaEf + d.senaOtros ? `abonos de pedidos ${M.fmt$(d.senaEf + d.senaOtros)}` : ''].filter(Boolean).join(' · ')}${d.abonoOtros + d.senaOtros ? ` (${M.fmt$(d.abonoOtros + d.senaOtros)} por transferencia o tarjeta)` : ''}.</p>` : ''}
      <p class="small muted" style="margin:6px 0 0">Solo el efectivo queda en la caja.</p>
    </div>
    ${d.caja.cerrada
      ? `<button class="btn primary block mb" data-act="go" data-to="cierre" style="min-height:68px;font-size:1.25rem">📤 Enviar informe</button><button class="btn block mb" data-act="reabrir" style="min-height:60px">🔓 Abrir la caja de nuevo</button>`
      : '<button class="btn primary block mb" data-act="cerrarDia" style="min-height:68px;font-size:1.25rem">🔒 Cerrar caja</button>'}
    ${sencilloMananaCard(d)}
    <div class="btns mb"><button class="btn ok" data-act="ingreso" style="flex:1;min-height:58px">＋ Anotar ingreso</button><button class="btn" data-act="salida" style="flex:1;min-height:58px">💸 Anotar egreso</button></div>
    <button class="btn ghost block mb" data-act="tab" data-to="dia">🧾 Ver todos los movimientos del día</button>
    ${d.ingresos.length ? `<div class="card"><h2>Ingresos de hoy</h2><ul class="list">${d.ingresos.map(x => `<li><div class="grow"><b>${esc(x.motivo)}</b><div class="muted small">${M.hora(x.ts)} · ${esc(usuarioNombre(x.userId))}</div></div><b class="ok">+${M.fmt$(x.monto)}</b>${can('admin') ? `<button class="btn sm danger" data-act="borrarIngreso" data-id="${x.id}" aria-label="Borrar">✕</button>` : ''}</li>`).join('')}</ul></div>` : ''}
    <div class="card"><h2>Egresos y retiros de hoy</h2><ul class="list">${d.salidas.length ? d.salidas.map(s => `<li><div class="grow"><b>${M.MOTIVOS_SALIDA[s.motivo]?.nombre || s.motivo}</b>${s.detalle ? ' · ' + esc(s.detalle) : ''}<div class="muted small">${M.hora(s.ts)} · ${esc(usuarioNombre(s.userId))}</div></div><b class="bad">−${M.fmt$(s.monto)}</b>${(can('admin') || s.userId === state.user) && !d.caja.cerrada && !(d.cierres.length && s.ts <= d.cierres[d.cierres.length - 1].ts) ? `<button class="btn sm danger" data-act="borrarSalida" data-id="${s.id}" aria-label="Borrar">✕</button>` : ''}</li>`).join('') : '<li class="muted">No ha salido plata hoy.</li>'}</ul></div>
    ${d.cierres.length ? `<div class="card"><h2>Cierres de hoy</h2><ul class="list">${d.cierres.map((x, i) => `<li><div class="grow"><b>${i + 1}º cierre · ${M.hora(x.ts)}</b> · ${x.auto ? 'automático' : esc(usuarioNombre(x.por))}<div class="muted small">${x.auto ? 'No se contó la plata' : `Contó ${M.fmt$(x.contado)}${x.seLleva ? ` · se llevó ${M.fmt$(x.seLleva)} · quedó ${M.fmt$(x.queda)}` : ''}`}${x.reabre ? ` · se abrió de nuevo a las ${M.hora(x.reabre.ts)} con ${M.fmt$(x.reabre.monto ?? x.queda ?? x.contado)} (${esc(usuarioNombre(x.reabre.por))})` : ''}</div></div>${x.auto ? '' : x.diferencia ? `<b class="${x.diferencia > 0 ? 'ok' : 'bad'}">${x.diferencia > 0 ? '+' : '−'}${M.fmt$(Math.abs(x.diferencia))}</b>` : '<b class="ok">cuadró</b>'}</li>`).join('')}</ul></div>` : ''}
    <button class="btn ghost block" data-act="go" data-to="ventas">🧾 Ver ventas de hoy</button>`;
  return { title: 'Caja de hoy', html };
};
// Cualquiera puede volver a abrir la caja (llegó alguien, segundo turno). Pregunta con cuánto parte,
// con lo que quedó al cerrar ya escrito.
ACT.reabrir = () => {
  const c = DB.get('cajas', M.hoy());
  if (!c) return;
  const quedo = Number(c.conteo) || 0;
  openSheet('Abrir la caja de nuevo', `
    <p style="margin-top:0">¿Con cuánta plata parte la caja ahora?</p>
    <div class="banner info" style="margin-bottom:10px"><div class="grow">Al cerrar quedaron <b>${M.fmt$(quedo)}</b> en caja. Si pusiste o sacaste plata, cambia el monto.</div></div>
    ${moneyInput('rjSen', quedo)}
    <button class="btn primary block mt" id="rjOk" style="min-height:60px">Abrir caja</button>`, {
    focus: 'rjSen',
    mount: el => el.querySelector('#rjOk').addEventListener('click', () => {
      const s = num('rjSen');
      if (isNaN(s)) return toast('Escribe con cuánta plata parte');
      const c2 = DB.get('cajas', M.hoy());
      const cierres = (c2.cierres || []).slice();
      if (cierres.length) cierres[cierres.length - 1] = { ...cierres[cierres.length - 1], reabre: { ts: Date.now(), por: state.user, monto: s } };
      DB.put('cajas', { ...c2, cerrada: false, auto: false, cierres, conteo: cierres.length ? c2.conteo : s });
      closeSheet(); render(); done('Caja abierta de nuevo', `Parte con ${M.fmt$(s)}`);
    }),
  });
};

// ---- Conteo rápido de billetes y monedas (se guarda en este celular para no perderlo) ----
const DENOM = [[100000, 'Fardo $100.000', 'fardo'], [20000, '$20.000', 'b'], [10000, '$10.000', 'b'], [5000, '$5.000', 'b'], [2000, '$2.000', 'b'], [1000, '$1.000', 'b'], [500, '$500', 'm'], [100, '$100', 'm'], [50, '$50', 'm'], [10, '$10', 'm']];
// Dibujos de los billetes y monedas (colores de cada uno; no son imágenes reales)
const COLOR_BILLETE = { 1000: ['#2e7d32', '#9fd88f'], 2000: ['#7a4c9c', '#dccbea'], 5000: ['#c23b6e', '#f3c9d8'], 10000: ['#2f4f9a', '#c7d1ef'], 20000: ['#d77b23', '#f7d9b8'] };
function dibujoPlata(v, k) {
  if (k === 'm') {
    const bi = v >= 100, ext = v === 500 ? '#d9b24a' : v === 100 ? '#bfc3c7' : '#c98a4b', inn = v === 500 ? '#c6cacd' : v === 100 ? '#d9b24a' : ext;
    return `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="${ext}" stroke="#00000033"/>${bi ? `<circle cx="20" cy="20" r="12" fill="${inn}"/>` : '<circle cx="20" cy="20" r="14" fill="none" stroke="#00000022"/>'}<text x="20" y="24.5" font-size="${v >= 100 ? 11 : 12}" font-weight="700" text-anchor="middle" fill="#3a2a10">${v}</text></svg>`;
  }
  const b = (x, y, col) => `<g transform="translate(${x},${y})"><rect width="64" height="32" rx="3" fill="${col[1]}" stroke="${col[0]}" stroke-width="1.5"/><rect x="4" y="4" width="18" height="24" rx="2" fill="${col[0]}" opacity=".55"/><circle cx="44" cy="16" r="11" fill="#ffffff66"/><text x="44" y="20" font-size="11" font-weight="800" text-anchor="middle" fill="${col[0]}">${v >= 1000 ? v / 1000 + 'mil' : v}</text></g>`;
  if (k === 'fardo') { const col = COLOR_BILLETE[20000]; return `<svg width="70" height="46" viewBox="0 0 70 46" aria-hidden="true"><g transform="translate(3,12)"><rect width="64" height="32" rx="3" fill="${COLOR_BILLETE[10000][1]}" stroke="${COLOR_BILLETE[10000][0]}"/></g><g transform="translate(1.5,6)"><rect width="64" height="32" rx="3" fill="${col[1]}" stroke="${col[0]}"/></g><g transform="translate(0,0)"><rect width="64" height="32" rx="3" fill="${col[1]}" stroke="${col[0]}" stroke-width="1.5"/><rect x="26" y="0" width="12" height="32" fill="#8a5a2b"/><text x="32" y="20" font-size="8" font-weight="800" text-anchor="middle" fill="#fff">100</text></g></svg>`; }
  return `<svg width="66" height="34" viewBox="0 0 66 34" aria-hidden="true">${b(1, 1, COLOR_BILLETE[v])}</svg>`;
}
const LS_CONTEO = () => 'pos_conteo_' + M.hoy();
const leerConteo = () => { try { return JSON.parse(localStorage.getItem(LS_CONTEO()) || '{}'); } catch { return {}; } };
// Dejar presionada una moneda suma varias de una vez (pedido del usuario).
const LP_MONEDA = { 10: 10, 50: 10, 100: 10, 500: 2 };
const conteoTotal = () => { const c = leerConteo(); return DENOM.reduce((a, [v]) => a + v * (Number(c[v]) || 0), 0); };
ACT.contarPlata = () => {
  const c = leerConteo();
  const fila = ([v, n, k]) => `<div class="row" style="gap:6px;margin-bottom:8px">
      <b id="cs${v}" style="flex:none;display:inline-block;width:76px;text-align:left;font-size:.95rem">${c[v] ? M.fmt$(v * c[v]) : ''}</b>
      <input id="cn${v}" type="text" inputmode="numeric" value="${c[v] || ''}" placeholder="0" style="flex:none;width:58px;text-align:center;font-size:1.2rem;font-weight:700;padding:8px 4px">
      <button class="btn" data-act="cnMas" data-v="${v}" data-d="-1" style="flex:none;width:46px;min-height:60px;font-size:1.5rem">−</button>
      <button class="btn" data-act="cnMas" data-v="${v}" data-d="1"${LP_MONEDA[v] ? ` data-lp="${LP_MONEDA[v]}"` : ''} style="flex:1;min-width:0;min-height:60px;padding:4px 8px;gap:8px;justify-content:flex-end;background:#fff;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none">${dibujoPlata(v, k)}<b style="font-size:1.15rem;white-space:nowrap">${k === 'fardo' ? 'Fardo<br>' : ''}${M.fmt$(v)}</b></button></div>`;
  openSheet('Contar la plata', `<div class="conteo">
    <div class="total-line" style="position:sticky;top:-10px;background:var(--bg);z-index:2;margin-top:0;padding:6px 0"><span>Total contado</span><b id="cnTot">${M.fmt$(conteoTotal())}</b></div>
    <p class="muted small" style="margin:0 0 10px">Toca el billete o la moneda una vez por cada uno, o escribe cuántos hay. Si dejas presionada una moneda, suma varias de una vez: 10 de $10, 50 o 100, o 2 de $500.</p>
    ${DENOM.map(fila).join('')}
    <div class="btns mt"><button class="btn danger" data-act="cnBorrar">Borrar conteo</button><button class="btn primary" data-act="cnUsar" style="flex:1.6;min-height:60px">Usar este total ›</button></div></div>`, {
    mount: el => { el.addEventListener('input', e => { if (e.target.id && e.target.id.startsWith('cn')) guardarConteo(); }); presionLarga(el); },
  });
};
function presionLarga(el) {
  // Con el dedo se usan eventos touch (en iPhone siguen llegando aunque la hoja se mueva un poco).
  let t = null, x0 = 0, y0 = 0, hecho = false, btn = null;
  const parar = () => { clearTimeout(t); t = null; };
  const empezar = (b, x, y) => {
    hecho = false; btn = b; x0 = x; y0 = y; parar();
    t = setTimeout(() => {
      t = null; hecho = true;
      const n = Number(b.dataset.lp); ACT.cnMas({ v: b.dataset.v, d: n });
      navigator.vibrate?.(40);
      const o = b.style.background; b.style.background = '#cdebc2';
      const s = document.createElement('b'); s.textContent = `+${n}`; s.style.cssText = 'position:absolute;left:10px;top:6px;color:#2e7d32;font-size:1.3rem;pointer-events:none';
      b.style.position = 'relative'; b.appendChild(s);
      setTimeout(() => { b.style.background = o; s.remove(); }, 700);
    }, 500);
  };
  const mover = (x, y) => { if (t && (Math.abs(x - x0) > 25 || Math.abs(y - y0) > 25)) parar(); };
  el.addEventListener('touchstart', e => { const b = e.target.closest('[data-lp]'); if (b && e.touches.length === 1) empezar(b, e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  el.addEventListener('touchmove', e => mover(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  el.addEventListener('touchend', e => { parar(); if (hecho && btn) e.preventDefault(); }, { passive: false });
  el.addEventListener('touchcancel', parar);
  el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; const b = e.target.closest('[data-lp]'); if (b) empezar(b, e.clientX, e.clientY); });
  el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') mover(e.clientX, e.clientY); });
  el.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') parar(); });
  el.addEventListener('contextmenu', e => { if (e.target.closest('[data-lp]')) e.preventDefault(); });
  el.addEventListener('selectstart', e => { if (e.target.closest?.('[data-lp]')) e.preventDefault(); });
  // Después de sumar al dejar presionado, el toque no suma otra vez.
  el.addEventListener('click', e => { if (hecho && e.target.closest('[data-lp]')) { hecho = false; e.stopPropagation(); e.preventDefault(); } }, true);
}
function guardarConteo() {
  const c = {};
  for (const [v] of DENOM) { const n = parseInt((document.getElementById('cn' + v)?.value || '').replace(/\D/g, ''), 10); if (n > 0) c[v] = n; const s = document.getElementById('cs' + v); if (s) s.textContent = n > 0 ? M.fmt$(v * n) : ''; }
  localStorage.setItem(LS_CONTEO(), JSON.stringify(c));
  const t = document.getElementById('cnTot'); if (t) t.textContent = M.fmt$(conteoTotal());
}
ACT.cnMas = d => { const i = document.getElementById('cn' + d.v); const n = Math.max(0, (parseInt(i.value, 10) || 0) + Number(d.d)); i.value = n || ''; guardarConteo(); };
ACT.cnBorrar = () => { for (const [v] of DENOM) { const i = document.getElementById('cn' + v); if (i) i.value = ''; } guardarConteo(); };
ACT.cnUsar = () => ACT.cerrarDia({ pre: conteoTotal() });

ACT.cerrarDia = (dd = {}) => {
  const pre = dd && dd.pre > 0 ? Number(dd.pre) : null;
  const d = M.datosDia(M.hoy());
  openSheet('Cerrar caja', `
    <p style="margin-top:0;font-size:1.1rem">Cuenta toda la plata en efectivo que hay en la caja y escríbela aquí.</p>
    <label>¿Cuánta plata hay?</label>${moneyInput('ciCont', pre ?? '')}
    <button class="btn block mt" data-act="contarPlata" style="min-height:56px">🧮 Contar billetes y monedas${conteoTotal() ? ` <small class="muted">(llevas ${M.fmt$(conteoTotal())})</small>` : ''}</button>
    <div class="card mt" id="ciRes" style="padding:12px 14px"><div class="row"><span class="grow">Debería haber</span><b>${M.fmt$(d.esperado)}</b></div><div class="row" id="ciDif"></div></div>
    <div class="card mt" style="padding:12px 14px">
      <div class="row" style="gap:10px;align-items:flex-end">
        <div class="grow"><label style="margin-top:0">Plata que te llevas</label>${moneyInput('ciLleva', '')}</div>
        <div class="grow"><label style="margin-top:0">Sencillo que dejas</label>${moneyInput('ciQueda', d.caja && d.caja.sencilloManana != null ? Number(d.caja.sencilloManana) : '')}</div>
      </div>
      <p class="muted small" style="margin:6px 0 0">Escribe uno y el otro se calcula solo. Mañana la caja parte con el sencillo que dejas.</p>
    </div>
    <button class="btn primary block mt" id="ciOk" style="min-height:64px">Cerrar caja</button>
    <p class="muted small center" style="margin-bottom:0">Si después llega alguien, la puedes abrir de nuevo.</p>`, {
    focus: pre ? null : 'ciCont',
    mount: el => {
      const i = el.querySelector('#ciCont');
      if (pre) setTimeout(() => i.dispatchEvent(new Event('input', { bubbles: true })), 0);
      const upd = () => {
        const v = num('ciCont');
        const box = el.querySelector('#ciDif');
        if (isNaN(v)) { box.innerHTML = ''; return; }
        const dif = v - d.esperado;
        // Diferencia chica (menos de $1.000): seguro son monedas que no se cuentan
        const chica = Math.abs(dif) < 1000;
        box.innerHTML = dif === 0 ? '<span class="grow ok"><b>✅ Cuadra perfecto</b></span>' : `<span class="grow ${dif > 0 || chica ? 'ok' : 'bad'}"><b>${dif > 0 ? 'Sobran' : 'Faltan'}</b>${chica ? ' <small class="muted">(pueden ser monedas)</small>' : ''}</span><b class="${dif > 0 || chica ? 'ok' : 'bad'}">${M.fmt$(Math.abs(dif))}</b>`;
      };
      const fmtIn = (id, x) => { el.querySelector('#' + id).value = x > 0 ? Number(x).toLocaleString('es-CL') : x === 0 ? '0' : ''; };
      // Llevas + dejas = lo contado: al escribir uno se calcula el otro
      let ultimo = d.caja && d.caja.sencilloManana != null ? 'ciQueda' : null;
      const recalc = () => {
        const v = num('ciCont'); if (isNaN(v)) return;
        if (ultimo === 'ciQueda') { const q = num('ciQueda'); if (!isNaN(q)) fmtIn('ciLleva', Math.max(0, v - q)); }
        else if (ultimo === 'ciLleva') { const l = num('ciLleva'); fmtIn('ciQueda', Math.max(0, v - (isNaN(l) ? 0 : l))); }
      };
      i.addEventListener('input', () => setTimeout(() => { upd(); if (!ultimo) fmtIn('ciQueda', num('ciCont')); else recalc(); }, 0));
      for (const id of ['ciLleva', 'ciQueda']) el.querySelector('#' + id).addEventListener('input', () => setTimeout(() => { ultimo = id; recalc(); }, 0));
      el.querySelector('#ciOk').addEventListener('click', () => {
        const v = num('ciCont');
        if (isNaN(v)) return toast('Escribe cuánta plata contaste');
        const qq = num('ciQueda');
        const lleva = !isNaN(qq) && ultimo !== 'ciLleva' ? Math.max(0, v - qq) : Math.max(0, num('ciLleva') || 0);
        if (lleva > v) return toast('No te puedes llevar más de lo que hay');
        if (!isNaN(qq) && qq > v) return toast('No puedes dejar más de lo que contaste');
        const ts = Date.now();
        // Lo que se lleva queda como salida "Retiro del dueño", así el turno siguiente cuadra
        if (lleva) AVISOS.salida(DB.put('salidas', { ts, dia: M.hoy(), motivo: 'retiro', monto: lleva, detalle: 'Se llevó al cerrar caja', userId: state.user }));
        const c = DB.get('cajas', M.hoy());
        const cierre = { ts, por: state.user, contado: v, seLleva: lleva, queda: v - lleva, esperado: d.esperado, diferencia: v - d.esperado };
        localStorage.removeItem(LS_CONTEO()); // el conteo ya se usó
        DB.put('cajas', { ...c, sencilloManana: v - lleva, cerrada: true, auto: false, conteo: v - lleva, cerradaPor: state.user, tsCierre: ts, correoCierre: true, cierres: [...(c.cierres || []), cierre] });
        correoCierre(M.hoy()).catch(e => console.error(e));
        closeSheet();
        go('cierre');
      });
    },
  });
};

// ---------- Informe ----------
SCREENS.cierre = () => {
  const dia = state.params.dia || M.hoy();
  const texto = M.informeTexto(dia);
  const cfg = DB.get('config', 'config') || {};
  const dest = (cfg.destinatarios || []).filter(x => x.telefono);
  const enc = encodeURIComponent(texto);
  state._informe = texto;
  const html = `
    <div class="banner ok"><span style="font-size:1.6rem">📤</span><div class="grow">Toca <b>Enviar informe (PDF)</b> y elige WhatsApp: se manda un documento con el resumen, la caja y cada venta en orden con su hora.</div></div>
    <div class="btns" style="flex-direction:column">
      <button class="btn ok block" data-act="pdfCompartir" data-dia="${dia}" style="min-height:70px;font-size:1.25rem">📤 Enviar informe (PDF)</button>
      <button class="btn block" data-act="pdfVer" data-dia="${dia}">⬇️ Descargar o ver el PDF</button>
      ${cfg.correoUrl ? `<button class="btn block" data-act="pdfCorreo" data-dia="${dia}">✉ Mandarlo por correo</button>` : ''}
    </div>
    <details class="card mt"><summary style="cursor:pointer;font-weight:600">Enviar como texto (como antes)</summary>
    <div class="btns mt" style="flex-direction:column">
      ${dest.map(x => `<a class="btn block" target="_blank" rel="noopener" href="https://wa.me/${telWa(x.telefono)}?text=${enc}">💬 Texto a ${esc(x.nombre)}</a>`).join('')}
      <a class="btn block" target="_blank" rel="noopener" href="https://wa.me/?text=${enc}">💬 Elegir contacto o grupo</a>
      <button class="btn block" data-act="copiarInforme">📋 Copiar texto</button>
    </div>
    <pre class="report mt">${esc(texto)}</pre></details>
    ${!dest.length && can('admin') ? '<p class="muted small">Consejo: en Más → Configuración puedes guardar a quiénes se les manda el informe, para que aparezca un botón por persona. O crea un grupo de WhatsApp y elígelo aquí.</p>' : ''}
`;
  return { title: 'Informe del día', html };
};
ACT.copiarInforme = () => copy(state._informe || '');
ACT.pdfCompartir = async d => {
  toast('Preparando el documento…');
  try { const r = await (await import('./informePdf.js')).compartirPdf(d.dia || M.hoy()); if (r === 'descargado') toast('PDF descargado. Búscalo en Descargas y mándalo por WhatsApp.', 5000); }
  catch (e) { console.error(e); toast('No se pudo crear el PDF. Revisa la conexión e inténtalo de nuevo.'); }
};
ACT.pdfCorreo = async d => {
  toast('Preparando el correo…');
  try { await correoCierre(d.dia || M.hoy()); toast('Informe enviado por correo con el PDF', 3500); } catch (e) { console.error(e); toast('No se pudo preparar el correo.'); }
};
ACT.pdfVer = async d => {
  toast('Preparando el documento…');
  try {
    const P = await import('./informePdf.js'); const blob = await P.pdfCierre(d.dia || M.hoy());
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = P.nombrePdf(d.dia || M.hoy()); a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { console.error(e); toast('No se pudo crear el PDF.'); }
};

// ---------- Ventas del día ----------
// Lo que borra un vendedor desaparece de su lista, pero los administradores
// lo siguen viendo (tachado, con quién y cuándo) junto al historial de cambios.
SCREENS.ventas = () => {
  const dia = state.params.dia || M.hoy();
  const admin = can('historial');
  const vs = DB.all('ventas').filter(v => v.dia === dia && (admin || !v.anulada)).sort((a, b) => b.ts - a.ts);
  const activas = vs.filter(v => !v.anulada);
  const total = activas.reduce((s, v) => s + v.total, 0);
  const html = `
    ${can('historial') || can('reportes') ? `<div class="row mb"><input type="date" id="vDia" value="${dia}" max="${M.hoy()}"></div>` : ''}
    <div class="kpis"><div class="kpi"><div class="l">${dia === M.hoy() ? 'Hoy' : M.fechaLarga(dia)}</div><div class="v">${M.fmt$(total)}</div><div class="small muted">${M.nVentas(activas)} ${M.nVentas(activas) === 1 ? "venta" : "ventas"}</div></div></div>
    ${can('editarVentas') || can('historial') ? '<p class="muted small" style="margin:0 0 8px">Toca una venta para cambiar el pago, los precios, hacer una devolución o borrarla.</p>' : ''}
    <div class="card"><ul class="list">${vs.length ? vs.map(v => {
      const c = v.clienteId ? DB.get('clientes', v.clienteId) : null;
      const pills = (v.anulada ? `<span class="pill bad">borrada por ${esc(usuarioNombre(v.anuladaPor))}</span>` : '') + (M.esDev(v) ? '<span class="pill warn">devolución</span>' : '') + (v.otraFecha ? '<span class="pill">anotada después</span>' : '') + (admin && (v.cambios || []).length ? '<span class="pill">con cambios</span>' : '');
      return `<li class="tap" data-act="verVenta" data-id="${v.id}" style="${v.anulada ? 'opacity:.5' : ''}"><div class="grow"><div><b>${M.numVenta(v)}</b> · ${M.hora(v.ts)} · ${esc(usuarioNombre(v.userId))} ${pills}</div><div class="small">${v.items.map(it => (M.esDev(v) ? '' : '') + esc(M.nombreLinea({ ...it, cantidad: Math.abs(it.cantidad) })) + (it.kind === 'madera' ? ` (${it.largo})` : '')).join(', ')}</div><div class="small muted">${M.pagoTexto(v)}${c ? ' · ' + esc(c.nombre) : ''}</div></div><b style="${v.anulada ? 'text-decoration:line-through' : ''}">${M.fmt$(v.total)}</b></li>`;
    }).join('') : '<li class="muted">No hay ventas.</li>'}</ul></div>`;
  return {
    title: 'Ventas del día', html,
    mount: app => { const i = app.querySelector('#vDia'); if (i) i.addEventListener('change', () => { state.params = { dia: i.value || M.hoy() }; render(); }); },
  };
};

const puedeEditar = v => !v.anulada && (can('historial') || (can('editarVentas') && v.dia === M.hoy()));
function registrarCambio(v, que, extra = {}) {
  const nv = DB.put('ventas', { ...v, ...extra, cambios: [...(v.cambios || []), { ts: Date.now(), userId: state.user, que }] });
  AVISOS.ventaCambio(nv, que);
  return nv;
}
// Recalcula totales de una venta (respeta IVA y seña)
function recalcular(v, items) {
  const neto = items.reduce((s, it) => s + it.total, 0);
  const iva = v.iva ? Math.round(neto * 0.19) : 0;
  const bruto = neto + iva;
  const descuento = Math.min(Math.max(bruto, 0), v.descuento || 0);
  const sena = Math.min(Math.max(bruto - descuento, 0), v.sena || 0);
  const total = bruto - descuento - sena;
  return { items, neto, iva, bruto, descuento, sena, total, ...(v.pagos ? { pagos: M.escalarPagos(v.pagos, total) } : {}) };
}

ACT.verVenta = d => {
  const v = DB.get('ventas', d.id);
  const c = v.clienteId ? DB.get('clientes', v.clienteId) : null;
  const dev = M.esDev(v);
  const ya = dev ? {} : M.devuelto(v);
  const orig = dev ? DB.get('ventas', v.devolucionDe) : null;
  const hayDevolver = !dev && v.items.some((it, i) => it.cantidad - (ya[i] || 0) > 0);
  const ed = puedeEditar(v);
  const hist = can('historial') ? [...(v.cambios || []), ...(v.anulada ? [{ ts: v.anuladaTs, userId: v.anuladaPor, que: 'Borró la venta' }] : [])] : [];
  openSheet((dev ? 'Devolución ' : 'Venta ') + M.numVenta(v) + ' · ' + M.hora(v.ts), `
    <p class="muted" style="margin-top:0">${new Date(v.ts).toLocaleDateString('es-CL')} · ${dev ? 'la hizo' : 'vendió'} ${esc(usuarioNombre(v.userId))}${orig ? ` · de la venta de las ${M.hora(orig.ts)}${orig.dia !== v.dia ? ' del ' + new Date(orig.ts).toLocaleDateString('es-CL') : ''}` : ''}</p>
    <ul class="list">${v.items.map((it, i) => `<li><div class="grow"><b>${esc(M.nombreLinea({ ...it, cantidad: Math.abs(it.cantidad) }))}</b>${it.kind === 'madera' ? ` <span class="pill">${it.largo} m</span>` : ''}<div class="muted small">${M.fmt$(it.precio)} c/u${it.despacho ? ' + despacho ' + M.fmt$(it.despacho) : ''}${ya[i] ? ` · <b class="warn">devolvió ${M.fmtN(ya[i])}</b>` : ''}</div></div><b>${M.fmt$(it.total)}</b></li>`).join('')}</ul>
    ${v.iva ? `<div class="row small"><span class="grow">IVA 19%</span><b>${v.iva > 0 ? '+' : ''}${M.fmt$(v.iva)}</b></div>` : ''}
    ${v.descuento ? `<div class="row small"><span class="grow">Descuento</span><b class="ok">−${M.fmt$(v.descuento)}</b></div>` : ''}
    ${v.sena ? `<div class="row small"><span class="grow">Abono ya pagado</span><b>−${M.fmt$(v.sena)}</b></div>` : ''}
    <div class="total-line"><span>${M.pagoTexto(v)}${c ? ' · ' + esc(c.nombre) : ''}</span><b>${M.fmt$(v.total)}</b></div>
    ${v.anulada ? `<div class="banner warn">Borrada por ${esc(usuarioNombre(v.anuladaPor))}${v.anuladaTs ? ' · ' + new Date(v.anuladaTs).toLocaleDateString('es-CL') + ' ' + M.hora(v.anuladaTs) : ''}</div>` : ''}
    ${hist.length ? `<h3 class="mt" style="margin-bottom:4px">Historial</h3><ul class="list small">${hist.sort((a, b) => a.ts - b.ts).map(h => `<li><div class="grow">${esc(h.que)}<div class="muted">${esc(usuarioNombre(h.userId))} · ${new Date(h.ts).toLocaleDateString('es-CL')} ${M.hora(h.ts)}</div></div></li>`).join('')}</ul>` : ''}
    ${ed && !dev ? `<div class="btns mt">
      <button class="btn" data-act="ventaPago" data-id="${v.id}">💳 Cambiar pago</button>
      <button class="btn" data-act="ventaPrecios" data-id="${v.id}">✏️ Cambiar precios</button>
    </div>
    <div class="btns mt">
      <button class="btn" data-act="ventaDescuento" data-id="${v.id}">💲 ${v.descuento ? 'Cambiar descuento' : 'Descuento'}</button>
      ${!M.montoPago(v, 'fiado') && !v.pedidoId ? `<button class="btn" data-act="ventaCliente" data-id="${v.id}">👤 ${c ? 'Cambiar cliente' : 'Poner cliente'}</button>` : ''}
      <button class="btn" data-act="ventaIva" data-id="${v.id}">${v.iva ? '🧾 Quitar IVA' : '🧾 Agregar IVA'}</button>
      ${hayDevolver ? `<button class="btn" data-act="ventaDevolver" data-id="${v.id}">↩️ Devolución</button>` : ''}
    </div>` : ''}
    ${ed ? `<button class="btn danger block mt" data-act="anularVenta" data-id="${v.id}">Borrar ${dev ? 'esta devolución' : 'esta venta'}</button>` : ''}`);
};

// Poner o cambiar el cliente de una venta ya pagada (no cambia deudas: solo queda a su nombre)
ACT.ventaCliente = d => {
  const v = DB.get('ventas', d.id);
  state._eligiendoCliente = true;
  elegirCliente(id => {
    state._eligiendoCliente = false;
    const c = DB.get('clientes', id);
    const nv = registrarCambio(v, `Puso la venta a nombre de ${c?.nombre || 'un cliente'}`, { clienteId: id });
    closeSheet(); render(); ACT.verVenta({ id: nv.id }); toast('Cliente guardado');
  }, '¿A nombre de quién es la venta?', false);
};
// Poner o quitar el IVA en una venta ya hecha: al quitarlo vuelve al precio exacto sin IVA
ACT.ventaIva = d => {
  const v = DB.get('ventas', d.id);
  const on = !v.iva;
  const r = recalcular({ ...v, iva: on ? 1 : 0 }, v.items);
  confirmSheet(on ? '¿Agregar IVA a esta venta?' : '¿Quitar el IVA de esta venta?', `El total queda en ${M.fmt$(r.total)} (antes ${M.fmt$(v.total)}).`, on ? 'Sí, agregar IVA' : 'Sí, quitar IVA', () => {
    const nv = registrarCambio(v, on ? `Agregó IVA (${M.fmt$(v.total)} → ${M.fmt$(r.total)})` : `Quitó el IVA (${M.fmt$(v.total)} → ${M.fmt$(r.total)})`, r);
    closeSheet(); render(); ACT.verVenta({ id: nv.id }); toast(on ? 'IVA agregado' : 'IVA quitado');
  });
};
ACT.anularVenta = d => {
  const v = DB.get('ventas', d.id);
  const dev = M.esDev(v);
  confirmSheet(dev ? '¿Borrar la devolución?' : '¿Borrar la venta?', `${dev ? 'Devolución' : 'Venta'} de ${M.fmt$(v.total)}. Ya no contará en la caja ni en el informe.`, 'Sí, borrar', () => {
    const t = Date.now();
    DB.put('ventas', { ...v, anulada: true, anuladaPor: state.user, anuladaTs: t });
    if (!dev) for (const x of DB.all('ventas')) if (x.devolucionDe === v.id && !x.anulada) DB.put('ventas', { ...x, anulada: true, anuladaPor: state.user, anuladaTs: t });
    AVISOS.ventaCambio(v, dev ? 'Borró una devolución' : 'Borró la venta');
    closeSheet(); render(); toast(dev ? 'Devolución borrada' : 'Venta borrada');
  }, true);
};

ACT.ventaPago = d => {
  const v = DB.get('ventas', d.id);
  openSheet('¿Cómo se pagó?', `<div class="pay">${Object.entries(M.PAGOS).map(([k, p]) => `<button class="${k}" data-act="ventaPagoSet" data-id="${v.id}" data-p="${k}" style="${!v.pagos && k === v.pago ? 'outline:4px solid #e2a72e' : ''}">${p.icon} ${p.nombre}</button>`).join('')}</div>`);
};
ACT.ventaPagoSet = d => {
  const v = DB.get('ventas', d.id);
  if (!v.pagos && d.p === v.pago) return closeSheet();
  const aplicar = clienteId => {
    const cli = clienteId !== undefined ? clienteId : v.clienteId;
    const que = `Cambió el pago de ${M.pagoTexto(v, false)} a ${M.PAGOS[d.p].nombre}${d.p === 'fiado' && cli ? ' (' + (DB.get('clientes', cli)?.nombre || '') + ')' : ''}`;
    registrarCambio(v, que, { pago: d.p, pagos: undefined, clienteId: d.p === 'fiado' || v.pedidoId ? cli : null });
    // Las devoluciones de esta venta siguen el mismo medio de pago
    for (const x of DB.all('ventas')) if (x.devolucionDe === v.id) DB.put('ventas', { ...x, pago: d.p, pagos: undefined, clienteId: d.p === 'fiado' ? cli : x.clienteId });
    closeSheet(); render(); toast('Pago cambiado a ' + M.PAGOS[d.p].nombre);
  };
  if (d.p === 'fiado') return elegirCliente(id => aplicar(id), '¿A quién se le fió?', false);
  aplicar();
};

ACT.ventaPrecios = d => {
  const v = DB.get('ventas', d.id);
  openSheet('Cambiar precios', `
    <p class="muted" style="margin-top:0">Precio de cada una. El total se recalcula solo.</p>
    ${v.items.map((it, i) => `<label>${esc(M.nombreLinea(it))}${it.kind === 'madera' ? ` · ${it.largo} m` : ''}</label>${moneyInput('vp' + i, it.precio)}`).join('')}
    <div class="total-line"><span>Nuevo total</span><b id="vpTot">${M.fmt$(v.total)}</b></div>
    <button class="btn primary block" id="vpOk">Guardar</button>`, {
    mount: el => {
      const items = () => v.items.map((it, i) => { const pr = num('vp' + i) || 0; return { ...it, precio: pr, total: it.cantidad * pr + (it.despacho || 0) }; });
      el.addEventListener('input', () => { el.querySelector('#vpTot').textContent = M.fmt$(recalcular(v, items()).total); });
      el.querySelector('#vpOk').addEventListener('click', () => {
        const nuevos = items();
        const cambios = nuevos.map((it, i) => it.precio !== v.items[i].precio ? `${M.nombreProducto(it)}: ${M.fmt$(v.items[i].precio)} → ${M.fmt$(it.precio)}` : null).filter(Boolean);
        if (!cambios.length) return closeSheet();
        const r = recalcular(v, nuevos);
        registrarCambio(v, `Cambió precios (${cambios.join(', ')}). Total ${M.fmt$(v.total)} → ${M.fmt$(r.total)}`, r);
        closeSheet(); render(); toast('Precios cambiados');
      });
    },
  });
};

ACT.ventaDescuento = d => {
  const v = DB.get('ventas', d.id);
  const bruto = v.bruto != null ? v.bruto : v.total + (v.descuento || 0) + (v.sena || 0);
  descuentoSheet(bruto, v.descuento || 0, desc => {
    const v2 = DB.get('ventas', d.id);
    if (desc === (v2.descuento || 0)) return closeSheet();
    const r = recalcular({ ...v2, descuento: desc }, v2.items);
    registrarCambio(v2, desc ? `Descuento de ${M.fmt$(desc)}: total ${M.fmt$(v2.total)} → ${M.fmt$(r.total)}` : `Quitó el descuento: total ${M.fmt$(v2.total)} → ${M.fmt$(r.total)}`, r);
    closeSheet(); render(); toast(desc ? 'Descuento hecho' : 'Descuento quitado');
  });
};

ACT.ventaDevolver = d => {
  const v = DB.get('ventas', d.id);
  const ya = M.devuelto(v);
  const max = v.items.map((it, i) => Math.max(0, it.cantidad - (ya[i] || 0)));
  openSheet('Devolución', `
    <p class="muted" style="margin-top:0">¿Cuánto devuelve de cada cosa?</p>
    <ul class="list">${v.items.map((it, i) => max[i] ? `<li><div class="grow"><b>${esc(M.nombreProducto(it))}</b>${it.kind === 'madera' ? ` <span class="pill">${it.largo} m</span>` : ''}<div class="muted small">Llevó ${M.fmtN(it.cantidad)}${ya[i] ? `, ya devolvió ${M.fmtN(ya[i])}` : ''} · ${M.fmt$(it.precio)} c/u</div></div>
      <input id="dv${i}" type="text" inputmode="decimal" value="0" style="width:70px;text-align:center"><button class="btn sm" data-act="dvTodo" data-i="${i}" data-n="${max[i]}">Todo</button></li>` : '').join('')}</ul>
    <div class="total-line"><span>${v.pagos ? 'Se devuelve' : v.pago === 'fiado' ? 'Se le descuenta de la deuda' : `Se le devuelve (${M.PAGOS[v.pago].nombre})`}</span><b id="dvTot">$0</b></div>
    <button class="btn primary block" id="dvOk">Guardar devolución</button>`, {
    mount: el => {
      const lineas = () => v.items.map((it, i) => {
        const n = Math.min(max[i], Math.max(0, num('dv' + i) || 0));
        return n ? { ...it, i, cantidad: -n, pulgadas: it.pulgadas ? -(it.pulgadas / it.cantidad) * n : 0, despacho: 0, total: -n * it.precio } : null;
      }).filter(Boolean);
      const calc = () => { const its = lineas(); const neto = its.reduce((s, x) => s + x.total, 0); const iva = v.iva ? Math.round(neto * 0.19) : 0; return { its, neto, iva, total: neto + iva }; };
      const upd = () => { el.querySelector('#dvTot').textContent = M.fmt$(-calc().total); };
      state._dvUpd = upd;
      el.addEventListener('input', upd);
      el.querySelector('#dvOk').addEventListener('click', () => {
        const r = calc();
        if (!r.its.length) return toast('Escribe cuánto devuelve');
        DB.put('ventas', M.conNumero('ventas', { ts: Date.now(), dia: M.hoy(), userId: state.user, items: r.its, neto: r.neto, iva: r.iva, bruto: r.total, sena: 0, total: r.total, pago: v.pago, ...(v.pagos ? { pagos: M.escalarPagos(v.pagos, r.total) } : {}), clienteId: v.clienteId, devolucionDe: v.id }));
        const que = `Devolución: ${r.its.map(x => M.nombreLinea({ ...x, cantidad: -x.cantidad })).join(', ')} (${M.fmt$(-r.total)})`;
        registrarCambio(v, que);
        closeSheet(); render();
        done('Devolución guardada', v.pagos ? M.partes({ pagos: M.escalarPagos(v.pagos, -r.total) }).map(x => (x.medio === 'fiado' ? 'Baja deuda ' : 'Devolver ' + M.PAGOS[x.medio].nombre.toLowerCase() + ' ') + M.fmt$(x.monto)).join(' · ') : v.pago === 'fiado' ? `Se le bajó ${M.fmt$(-r.total)} de la deuda` : v.pago === 'efectivo' ? `Entrega ${M.fmt$(-r.total)} en efectivo` : `Devolver ${M.fmt$(-r.total)} por ${M.PAGOS[v.pago].nombre.toLowerCase()}`);
      });
    },
  });
};
ACT.dvTodo = d => { const i = document.getElementById('dv' + d.i); i.value = d.n; state._dvUpd && state._dvUpd(); };

// ---------- Menú "Más" ----------
SCREENS.mas = () => {
  const u = me();
  const items = [
    ['ventas', '🧾', 'Ventas de hoy', 'Cambiar, devolver o borrar', true],
    ['caja', '🔒', 'Cerrar el día', 'Contar caja e informe', true],
    ['reportes', '📊', 'Reportes', 'Semana, mes, pulgadas', can('reportes') && !can('admin')],
    ['mes', '📅', 'Reporte del mes', 'Meta, resultado y gastos', can('reportes') && !can('admin')],
    ['egresos', '💸', 'Egresos', 'Toda la plata que sale', can('gastos') && !can('admin')],
    ['movimientos', '🧮', 'Entradas y salidas', 'Todo lo que entra y sale', can('gastos') && !can('admin')],
    ['compras', '🌲', 'Camionadas de madera', 'm³ y costo por m³', can('gastos') && !can('admin')],
    ['clientes', '👥', 'Clientes', 'Anotar, editar y borrar', true],
    ['prestamos', '💸', 'Anticipos a trabajadores', 'Cuánto debe cada uno, por mes', can('prestamos') && !can('admin')],
    ['cubicacion', '📏', 'Cubicación', 'Contar trozos y m³', can('cubicacion')],
    ['productos', '🪵', 'Productos y precios', 'Agregar y editar', can('productos')],
    ['usuarios', '🔑', 'Usuarios', 'Vendedores y claves', can('admin')],
    ['finanzas', '💼', 'Finanzas', 'Trabajadores, gastos, reportes y costos', can('admin')],
    ['config', '⚙️', 'Configuración', 'Clientes, informe, nube, respaldo', can('admin')],
  ].filter(x => x[4]);
  const acabando = DB.all('productos').filter(p => p.acabando && p.activo !== false);
  const html = `
    <div class="card row">${avatar(u, true)}<div class="grow"><h2 style="margin:0">${esc(u.nombre)}</h2>${u.rol !== 'vendedor' ? `<div class="muted">${M.ROLES[u.rol]}</div>` : ''}</div><button class="btn danger" data-act="logout">Salir</button></div>
    <div class="menu">${items.map(([k, ic, n, s]) => `<button data-act="go" data-to="${k}"><span class="ic">${ic}</span>${n}<small>${s}</small></button>`).join('')}</div>
    ${acabando.length ? `<div class="card mt"><h2>⚠️ Se está acabando</h2><ul class="list">${acabando.map(p => `<li><div class="grow"><b>${esc(M.nombreProducto(p, true))}</b><div class="small muted">avisó ${esc(usuarioNombre(p.acabandoPor))} · ${p.acabandoTs ? new Date(p.acabandoTs).toLocaleDateString('es-CL') : ''}</div></div>${can('reportes') ? `<button class="btn sm" data-act="toggleAcabando2" data-id="${p.id}">Ya hay</button>` : ''}</li>`).join('')}</ul></div>` : ''}
    <p class="center small muted mt">Aserradero · Versión ${M.VERSION}<br>${!DB.cloudConfig() ? '⚠️ Este equipo no está conectado a la nube' : DB.syncState.error ? '⚠️ Conectado, pero la nube falla ahora' : DB.pendingCount() ? `☁️ Conectado · subiendo ${DB.pendingCount()} cambios` : DB.syncState.lastOk ? `☁️ Conectado a la nube · al día ${M.hora(DB.syncState.lastOk)}` : '☁️ Conectando a la nube…'}${DB.cloudConfig() && can('admin') ? `<br><span style="font-size:.85em">${DB.resumenNube()}</span>` : ''}</p>`;
  return { title: 'Más opciones', html };
};
ACT.toggleAcabando2 = d => { const p = DB.get('productos', d.id); DB.put('productos', { ...p, acabando: false }); render(); };

// Clientes (desde Configuración): la misma lista que usa Fiados, con todos, deban o no
SCREENS.clientes = () => {
  const adm = can('admin');
  const q = (state.clBuscar || '').toLowerCase();
  const todos = DB.all('clientes').sort((a, b) => a.nombre.localeCompare(b.nombre));
  const act = todos.filter(c => !c.oculto && (!q || c.nombre.toLowerCase().includes(q) || (c.telefono || '').includes(q)));
  const ocultos = adm ? todos.filter(c => c.oculto) : [];
  const html = `
    <div class="row mb"><input id="clBuscar" placeholder="Buscar cliente" value="${esc(state.clBuscar || '')}" autocomplete="off"><button class="btn primary" data-act="nuevoCliente" style="flex:none">＋ Nuevo</button></div>
    <p class="muted small" style="margin:0 4px 10px">${adm ? 'Para borrar toca 🗑. ' : ''}Es la misma lista de Fiados: lo que cambies aquí se ve allá.</p>
    <div class="card"><ul class="list">${act.length ? act.map(c => { const tot = Math.max(0, M.deudaCliente(c.id).deuda) + M.faltaPedidos(c.id); return `<li class="tap" data-act="go" data-to="cliente" data-id="${c.id}"><div class="grow"><b>${esc(c.nombre)}</b><div class="muted small">${esc(c.telefono || 'sin teléfono')}${c.direccion ? ' · ' + esc(c.direccion) : ''}</div></div>${tot > 0 ? `<span class="pill warn">debe ${M.fmt$(tot)}</span>` : ''}<button class="btn sm" data-act="editarCliente" data-id="${c.id}">Editar</button>${adm ? `<button class="btn sm danger" data-act="borrarCliente" data-id="${c.id}" aria-label="Borrar">🗑</button>` : ''}</li>`; }).join('') : '<li class="muted">No hay clientes.</li>'}</ul></div>
    ${ocultos.length ? `<details class="card"><summary style="cursor:pointer;font-weight:600">Clientes borrados (${ocultos.length})</summary><ul class="list mt">${ocultos.map(c => `<li><div class="grow"><b>${esc(c.nombre)}</b></div><button class="btn sm" data-act="recuperarCliente" data-id="${c.id}">Recuperar</button></li>`).join('')}</ul></details>` : ''}`;
  return {
    title: 'Clientes', html,
    mount: app => { const i = app.querySelector('#clBuscar'); i.addEventListener('input', () => { state.clBuscar = i.value; const p = i.selectionStart; render(); const j = document.getElementById('clBuscar'); j.focus(); j.setSelectionRange(p, p); }); },
  };
};
