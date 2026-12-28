// Pedidos: madera que se corta a pedido y se entrega otro día.
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, can, toast, done, openSheet, closeSheet, go, render, moneyInput, confirmSheet } from './ui.js';
import { elegirCliente, entregarPagado } from './app.js';
import { AVISOS } from './notify.js';
import { precioPieza, valorPulgada } from './catalogo.js';

export const ESTADOS = {
  pendiente: { nombre: 'Pendiente', pill: 'warn' },
  listo: { nombre: 'Listo para retirar', pill: 'ok' },
  entregado: { nombre: 'Entregado', pill: '' },
  cancelado: { nombre: 'Cancelado', pill: 'bad' },
};
export const senaDe = p => (p.senas || []).reduce((s, x) => s + x.monto, 0);
const totalDe = p => p.items.reduce((s, l) => s + l.total, 0);
// Retiros por partes: p.retiros = [{ ts, userId, items: [{ i, cantidad }] }]
export function retirado(p) { const r = {}; for (const x of p.retiros || []) for (const it of x.items) r[it.i] = (r[it.i] || 0) + it.cantidad; return r; }
export function faltaRetirar(p) {
  if (p.estado === 'cancelado') return [];
  const r = retirado(p);
  // Pedidos entregados antes de que existieran los retiros: se cuentan como retirados completos
  if (p.estado === 'entregado' && !p.retiros) return [];
  return p.items.map((l, i) => ({ i, l, falta: Math.max(0, l.cantidad - (r[i] || 0)) })).filter(x => x.falta > 0);
}
const pendienteRetiro = p => p.estado === 'entregado' && faltaRetirar(p).length > 0;
const nomCli = p => DB.get('clientes', p.clienteId)?.nombre || 'Cliente';
const telWa = t => { let d = String(t || '').replace(/\D/g, ''); if (d.length === 9 && d[0] === '9') d = '56' + d; if (d.length === 8) d = '569' + d; return d; };
const fechaCorta = f => f ? new Date(f + 'T12:00').toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Sin fecha';
function masDias(n) { const d = new Date(); d.setDate(d.getDate() + n); return M.hoy(d); }

// Del carro de venta a un pedido
export function pedidoDesdeCarro() {
  if (!state.cart.length) return;
  elegirCliente(clienteId => pedidoForm({ clienteId, items: state.cart }), '¿Para quién es el pedido?', false);
}

function pedidoForm(base, editar = false) {
  const total = totalDe(base);
  const c = DB.get('clientes', base.clienteId);
  openSheet(editar ? 'Editar pedido' : 'Nuevo pedido', `
    <div class="card" style="padding:12px 14px"><b>${esc(c?.nombre || '')}</b> · ${esc(c?.telefono || '')}
      ${base.items.map(l => `<div class="row small"><span class="grow">${esc(M.nombreLinea(l))}${l.kind === 'madera' ? ` · ${l.largo} m` : ''}</span><b>${M.fmt$(l.total)}</b></div>`).join('')}
      <div class="row"><span class="grow"><b>Total</b></span><b>${M.fmt$(total)}</b></div></div>
    <label>¿Para cuándo?</label>
    <div class="chips" id="pfQ">${[['Hoy', 0], ['Mañana', 1], ['En 2 días', 2], ['En 1 semana', 7]].map(([n, d]) => `<button data-act="pfDia" data-v="${masDias(d)}">${n}</button>`).join('')}</div>
    <input type="date" id="pfF" value="${base.entrega || masDias(1)}">
    ${editar ? '' : `<label>Abono <small>(si dejó plata adelantada)</small></label>${moneyInput('pfS', '', 'Sin abono')}
    <div class="chips mt" id="pfM">${['efectivo', 'transferencia', 'tarjeta'].map((k, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${k}">${M.PAGOS[k].icon} ${M.PAGOS[k].nombre}</button>`).join('')}</div>`}
    ${editar ? '' : `<label>¿Cómo queda?</label>
    <div class="chips" id="pfE">${[['pendiente', 'Hay que hacerlo'], ['listo', 'Ya está listo para retirar'], ['fiado', 'Se lo lleva ahora y queda fiado']].map(([k, n], i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:12px 14px">${n}</button>`).join('')}</div>`}
    <label>Nota <small>(opcional: dirección, cómo lo quiere, etc.)</small></label><input id="pfN" value="${esc(base.nota || '')}">
    <button class="btn primary block mt" id="pfOk" style="min-height:64px">${editar ? 'Guardar' : '📋 Guardar pedido'}</button>`, {
    mount: el => el.querySelector('#pfOk').addEventListener('click', () => {
      const entrega = val('pfF');
      if (!entrega) return toast('Elige la fecha de entrega');
      if (editar) {
        DB.put('pedidos', { ...base, entrega, nota: val('pfN') });
        closeSheet(); render(); return toast('Pedido guardado');
      }
      const sena = num('pfS');
      if (sena > total) return toast('El abono no puede ser mayor que el total');
      const senas = sena > 0 ? [{ ts: Date.now(), dia: M.hoy(), monto: sena, medio: el.querySelector('#pfM .on').dataset.v, userId: state.user }] : [];
      const modo = el.querySelector('#pfE .on')?.dataset.v || 'pendiente';
      const p = DB.put('pedidos', M.conNumero('pedidos', { ts: Date.now(), userId: state.user, clienteId: base.clienteId, items: base.items, entrega, nota: val('pfN'), estado: modo === 'pendiente' ? 'pendiente' : 'listo', ...(modo !== 'pendiente' ? { listoTs: Date.now() } : {}), senas }));
      AVISOS.pedido(p);
      state.cart = [];
      state.armandoPedido = false;
      closeSheet();
      go('pedido', { id: p.id });
      if (modo === 'fiado') return setTimeout(() => ACT.pedidoFiado({ id: p.id }), 50);
      done(`Pedido #${p.num} guardado`, `${nomCli(p)} · para el ${fechaCorta(entrega)}`);
    }),
  });
}
ACT.pfDia = d => { document.getElementById('pfF').value = d.v; };

// Lista de pedidos
SCREENS.pedidos = () => {
  const f = state.pedFiltro || 'activos';
  const H = M.hoy();
  const all = DB.all('pedidos');
  const activos = all.filter(p => p.estado === 'pendiente' || p.estado === 'listo').sort((a, b) => (a.entrega || '9').localeCompare(b.entrega || '9'));
  const porRetirar = all.filter(pendienteRetiro).sort((a, b) => (a.entregadoTs || 0) - (b.entregadoTs || 0));
  const fila = p => {
    const atras = (p.estado === 'pendiente' || p.estado === 'listo') && p.entrega && p.entrega < H;
    const saldo = totalDe(p) - senaDe(p);
    return `<li class="tap" data-act="go" data-to="pedido" data-id="${p.id}"><div class="grow"><b>${p.num ? `#${p.num} · ` : ''}${esc(nomCli(p))}</b> ${pendienteRetiro(p) ? '<span class="pill warn">Pagado · falta retirar</span>' : (p.estado === 'pendiente' || p.estado === 'listo') && saldo <= 0 ? '<span class="pill ok">Pagado · falta entregar</span>' : `<span class="pill ${ESTADOS[p.estado].pill}">${ESTADOS[p.estado].nombre}</span>`}${p.retiros && p.estado !== 'entregado' ? ' <span class="pill">retirando</span>' : ''}
      <div class="small">${p.items.map(l => esc(M.nombreLinea(l)) + (l.kind === 'madera' ? ` (${l.largo})` : '')).join(', ')}</div>
      <div class="small ${atras ? 'bad' : 'muted'}">${atras ? '⚠️ Atrasado · ' : ''}📅 ${fechaCorta(p.entrega)}${senaDe(p) ? ` · abonó ${M.fmt$(senaDe(p))}` : ''}</div></div>
      <div class="right"><b>${M.fmt$(totalDe(p))}</b>${p.estado !== 'entregado' && p.estado !== 'cancelado' && senaDe(p) ? `<div class="small muted">falta ${M.fmt$(saldo)}</div>` : ''}</div></li>`;
  };
  let html = `<button class="btn primary block mb" data-act="nuevoPedido" style="min-height:64px">＋ Nuevo pedido</button>
    <div class="seg">${[['activos', `Por entregar (${activos.length + porRetirar.length})`], ['entregados', 'Entregados'], ['cancelados', 'Cancelados']].map(([k, n]) => `<button class="${f === k ? 'on' : ''}" data-act="pedFiltro" data-v="${k}">${n}</button>`).join('')}</div>`;
  if (f === 'activos') {
    const grupos = [
      ['⚠️ Atrasados', activos.filter(p => p.entrega && p.entrega < H)],
      ['📅 Para hoy', activos.filter(p => p.entrega === H)],
      ['🗓️ Próximos', activos.filter(p => !p.entrega || p.entrega > H)],
    ];
    grupos.push(['📦 Pagados, falta que retiren', porRetirar]);
    if (!activos.length && !porRetirar.length) html += '<div class="card muted">No hay pedidos por entregar.</div>';
    for (const [t, g] of grupos) if (g.length) html += `<div class="card"><h2>${t}</h2><ul class="list">${g.map(fila).join('')}</ul></div>`;
  } else {
    const est = f === 'entregados' ? 'entregado' : 'cancelado';
    const g = all.filter(p => p.estado === est).sort((a, b) => (b.entregadoTs || b.ts) - (a.entregadoTs || a.ts)).slice(0, 100);
    html += `<div class="card"><ul class="list">${g.length ? g.map(fila).join('') : '<li class="muted">No hay.</li>'}</ul></div>`;
  }
  return { title: 'Pedidos', html };
};
ACT.pedFiltro = d => { state.pedFiltro = d.v; render(); };
ACT.nuevoPedido = () => {
  state.cart = [];
  state.armandoPedido = true;
  go('vender', {}, false);
  toast('Elige los productos del pedido y toca Cobrar → "Es un pedido"', 4500);
};

// Detalle
SCREENS.pedido = ({ id }) => {
  const p = DB.get('pedidos', id);
  if (!p) return { title: 'Pedido', html: '<div class="card">No encontrado.</div>' };
  const c = DB.get('clientes', p.clienteId);
  const total = totalDe(p), sena = senaDe(p);
  const activo = p.estado === 'pendiente' || p.estado === 'listo';
  const atras = activo && p.entrega && p.entrega < M.hoy();
  const cfg = DB.get('config', 'config') || {};
  const msgListo = encodeURIComponent(`Hola ${(c?.nombre || '').split(' ')[0]}, le escribimos del ${cfg.negocio || 'aserradero'}. Su pedido ya está listo para retirar.${total - sena > 0 ? ` Saldo por pagar: ${M.fmt$(total - sena)}.` : ''} ¡Gracias!`);
  const usuario = id => DB.all('usuarios', true).find(u => u.id === id)?.nombre || '';
  const ret = retirado(p);
  const falta = faltaRetirar(p);
  const pulg = {};
  for (const l of p.items) if (l.kind === 'madera') pulg[l.largo] = (pulg[l.largo] || 0) + M.pulgLinea(l);
  const html = `
    <div class="card">
      <div class="row"><div class="grow"><h2 style="margin:0">${esc(c?.nombre || 'Cliente')}</h2><div class="muted">${esc(c?.telefono || '')}${c?.direccion ? ' · ' + esc(c.direccion) : ''}</div></div><span class="pill ${ESTADOS[p.estado].pill}">${ESTADOS[p.estado].nombre}</span></div>
      <p class="${atras ? 'bad' : ''}" style="font-size:1.15rem;margin:12px 0 0">${atras ? '⚠️ Atrasado · ' : ''}📅 Entrega: <b>${p.entrega ? M.fechaLarga(p.entrega) : 'sin fecha'}</b></p>
      ${p.nota ? `<p class="muted" style="margin:6px 0 0">📝 ${esc(p.nota)}</p>` : ''}
      <p class="small muted" style="margin:6px 0 0">Anotado por ${esc(usuario(p.userId))} el ${new Date(p.ts).toLocaleDateString('es-CL')}</p>
    </div>
    <div class="card"><h2>Qué lleva</h2>
      <ul class="list">${p.items.map((l, i) => { const ya = ret[i] || 0; const f = Math.max(0, l.cantidad - ya); return `<li><div class="grow"><b>${esc(M.nombreLinea(l))}</b>${l.kind === 'madera' ? ` <span class="pill">${l.largo} m</span>` : ''}<div class="small muted">${M.fmt$(l.precio)} c/u${l.despacho ? ' + despacho ' + M.fmt$(l.despacho) : ''}</div>${p.retiros ? `<div class="small"><b class="ok">Se llevó ${M.fmtN(ya)}</b> · ${f ? `<b class="warn">faltan ${M.fmtN(f)}</b>` : '<b class="ok">completo ✓</b>'}</div>` : ''}</div><b>${M.fmt$(l.total)}</b></li>`; }).join('')}</ul>
      ${Object.keys(pulg).length ? `<p class="small muted">${Object.entries(pulg).map(([L, v]) => `${M.fmtN(v)} pulgadas de ${L} m`).join(' · ')}</p>` : ''}
      <table class="t"><tbody>
        <tr><td>Total</td><td class="n"><b>${M.fmt$(total)}</b></td></tr>
        ${(p.senas || []).map(s => `<tr><td class="ok">Abono ${new Date(s.ts).toLocaleDateString('es-CL')} (${M.PAGOS[s.medio]?.nombre})</td><td class="n ok">−${M.fmt$(s.monto)}</td></tr>`).join('')}
        ${sena ? `<tr><td><b>Falta pagar</b></td><td class="n"><b>${M.fmt$(Math.max(0, total - sena))}</b></td></tr>` : ''}
      </tbody></table>
    </div>
    ${(p.retiros || []).length ? `<div class="card"><h2>Retiros</h2><ul class="list small">${p.retiros.map(x => `<li><div class="grow"><b>${new Date(x.ts).toLocaleDateString('es-CL')} ${M.hora(x.ts)}</b> · ${esc(usuario(x.userId))}<div>${x.items.map(it => esc(M.nombreLinea({ ...p.items[it.i], cantidad: it.cantidad }))).join(', ')}</div></div></li>`).join('')}</ul></div>` : ''}
    ${falta.length && (activo || p.estado === 'entregado') ? `<button class="btn block mb" data-act="retiroPedido" data-id="${p.id}" style="min-height:64px;font-size:1.15rem">🚚 Anotar lo que se lleva hoy</button>` : ''}
    ${activo ? `
      <button class="btn ok block mb" data-act="entregarPedido" data-id="${p.id}" style="min-height:70px;font-size:1.25rem">${total - sena <= 0 ? '✅ Entregar (ya está pagado)' : '💵 Cobrar el pedido'}</button>
      ${total - sena > 0 ? `<button class="btn block mb" data-act="pedidoFiado" data-id="${p.id}" style="min-height:60px">📒 Se lo llevó y queda fiado</button>` : ''}
      <div class="btns mb">
        ${p.estado === 'pendiente' ? `<button class="btn" data-act="pedidoListo" data-id="${p.id}">✅ Marcar listo</button>` : `<button class="btn" data-act="pedidoPendiente" data-id="${p.id}">↩️ Volver a pendiente</button>`}
        <button class="btn" data-act="agregarSena" data-id="${p.id}">💵 Agregar abono</button>
      </div>
      <button class="btn block mb" data-act="pedidoYaVendido" data-id="${p.id}">🧾 Ya lo cobré como venta</button>
      <div class="btns mb">
        ${telWa(c?.telefono) ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${telWa(c.telefono)}?text=${msgListo}">💬 Avisar al cliente que está listo</a>` : ''}
        ${c?.telefono ? `<a class="btn" href="tel:${esc(c.telefono.replace(/\s/g, ''))}">📞 Llamar</a>` : ''}
      </div>
      <div class="btns"><button class="btn sm" data-act="editarPedido" data-id="${p.id}">✏️ Cambiar fecha o nota</button><button class="btn sm danger" data-act="cancelarPedido" data-id="${p.id}">Cancelar pedido</button></div>`
    : p.estado === 'entregado' ? `<div class="banner ${falta.length ? 'warn' : 'ok'}">${falta.length ? '💵 Pagado' : '📦 Entregado'} el ${new Date(p.entregadoTs).toLocaleDateString('es-CL')} a las ${M.hora(p.entregadoTs)} por ${esc(usuario(p.entregadoPor))}${falta.length ? '. Falta que retire lo de arriba.' : ''}</div>`
    : `<div class="banner warn">Cancelado${p.canceladoTs ? ' el ' + new Date(p.canceladoTs).toLocaleDateString('es-CL') : ''}${p.senaDevuelta ? ' · se devolvió el abono' : ''}</div>${can('admin') ? `<button class="btn block" data-act="pedidoPendiente" data-id="${p.id}">Reactivar pedido</button>` : ''}`}`;
  return { title: 'Pedido' + (p.num ? ' #' + p.num : ''), html };
};
ACT.pedidoListo = d => {
  const p = DB.get('pedidos', d.id);
  openSheet('Listo para retirar', `
    <label style="margin-top:0">¿Desde cuándo lo puede retirar?</label>
    <div class="chips" id="plQ">${[['Hoy', 0], ['Mañana', 1], ['En 2 días', 2]].map(([n, x], i) => `<button class="${i === 0 ? 'on' : ''}" data-act="plDia" data-v="${masDias(x)}" style="padding:12px 16px">${n}</button>`).join('')}</div>
    <input type="date" id="plF" value="${masDias(0)}">
    <button class="btn ok block mt" id="plOk" style="min-height:60px">✅ Marcar listo</button>`, {
    mount: el => el.querySelector('#plOk').addEventListener('click', () => {
      const f = val('plF') || masDias(0);
      DB.put('pedidos', { ...p, estado: 'listo', listoTs: Date.now(), entrega: f });
      closeSheet(); render(); toast('Listo para retirar. Puedes avisarle al cliente.');
    }),
  });
};
ACT.plDia = d => { document.querySelectorAll('#plQ button').forEach(b => b.classList.toggle('on', b.dataset.v === d.v)); document.getElementById('plF').value = d.v; };
ACT.pedidoPendiente = d => { const p = DB.get('pedidos', d.id); DB.put('pedidos', { ...p, estado: 'pendiente', reabierto: true }); render(); };
ACT.editarPedido = d => pedidoForm(DB.get('pedidos', d.id), true);
ACT.agregarSena = d => {
  const p = DB.get('pedidos', d.id);
  const falta = totalDe(p) - senaDe(p);
  openSheet('Agregar abono', `
    <p style="margin-top:0">Falta pagar <b>${M.fmt$(falta)}</b></p>
    <label>¿Cuánto dejó?</label>${moneyInput('asM', '')}
    <div class="chips mt" id="asMe">${['efectivo', 'transferencia', 'tarjeta'].map((k, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${k}">${M.PAGOS[k].icon} ${M.PAGOS[k].nombre}</button>`).join('')}</div>
    <button class="btn ok block mt" id="asOk">Guardar</button>`, {
    focus: 'asM',
    mount: el => el.querySelector('#asOk').addEventListener('click', () => {
      const m = num('asM');
      if (!(m > 0)) return toast('Escribe el monto');
      if (m > falta) return toast('Es más de lo que falta');
      const medio = el.querySelector('#asMe .on').dataset.v;
      DB.put('pedidos', { ...p, senas: [...(p.senas || []), { ts: Date.now(), dia: M.hoy(), monto: m, medio, userId: state.user }] });
      AVISOS.sena(p, m, medio);
      closeSheet(); render(); done('Abono guardado', M.fmt$(m));
    }),
  });
};
ACT.cancelarPedido = d => {
  const p = DB.get('pedidos', d.id);
  const sena = senaDe(p);
  openSheet('¿Cancelar el pedido?', `
    <p style="margin-top:0">${esc(nomCli(p))} · ${M.fmt$(totalDe(p))}</p>
    ${sena ? `<p>Dejó un abono de <b>${M.fmt$(sena)}</b>. ¿Qué pasa con esa plata?</p>
      <button class="btn block mb" id="cpDev">Se le devolvió (sale de la caja de hoy)</button>
      <button class="btn block mb" id="cpQueda">Se queda con nosotros</button>`
    : '<button class="btn danger block" id="cpQueda">Sí, cancelar</button>'}
    <button class="btn ghost block" data-act="closeSheet">Volver</button>`, {
    mount: el => {
      const cancelar = dev => {
        DB.put('pedidos', { ...p, estado: 'cancelado', canceladoTs: Date.now(), canceladoPor: state.user, senaDevuelta: dev });
        if (dev) DB.put('salidas', { ts: Date.now(), dia: M.hoy(), motivo: 'otro', monto: sena, detalle: 'Devolución abono pedido ' + nomCli(p), userId: state.user });
        closeSheet(); render(); toast('Pedido cancelado');
      };
      el.querySelector('#cpDev')?.addEventListener('click', () => cancelar(true));
      el.querySelector('#cpQueda').addEventListener('click', () => cancelar(false));
    },
  });
};
// Anotar un retiro parcial
ACT.retiroPedido = d => retiroSheet(DB.get('pedidos', d.id));
function retiroSheet(p, luego) {
  const falta = faltaRetirar(p);
  openSheet('¿Qué se lleva hoy?', `
    <button class="btn ok block mb" id="rtTodo" style="min-height:60px">Se lleva todo lo que falta</button>
    <p class="muted" style="margin:0 0 6px">O escribe cuánto se lleva de cada cosa:</p>
    <ul class="list">${falta.map(x => `<li><div class="grow"><b>${esc(M.nombreProducto(x.l))}</b>${x.l.kind === 'madera' ? ` <span class="pill">${x.l.largo} m</span>` : ''}<div class="small muted">Faltan ${M.fmtN(x.falta)}</div></div><input id="rt${x.i}" inputmode="decimal" placeholder="0" style="width:74px;text-align:center"></li>`).join('')}</ul>
    <button class="btn primary block mt" id="rtOk">Guardar</button>`, {
    mount: el => {
      const guardar = items => {
        if (!items.length) return toast('Escribe cuánto se lleva');
        const p2 = DB.get('pedidos', p.id);
        DB.put('pedidos', { ...p2, retiros: [...(p2.retiros || []), { ts: Date.now(), userId: state.user, items }] });
        const quedan = faltaRetirar(DB.get('pedidos', p.id)).length;
        closeSheet();
        if (luego) return luego();
        render(); done('Retiro anotado', quedan ? 'Todavía le quedan cosas por retirar' : 'Ya se llevó todo');
      };
      el.querySelector('#rtTodo').addEventListener('click', () => guardar(falta.map(x => ({ i: x.i, cantidad: x.falta }))));
      el.querySelector('#rtOk').addEventListener('click', () => {
        const items = [];
        for (const x of falta) { const n = num('rt' + x.i); if (n > 0) { if (n > x.falta) return toast(`De ${M.nombreProducto(x.l)} solo faltan ${M.fmtN(x.falta)}`); items.push({ i: x.i, cantidad: n }); } }
        guardar(items);
      });
    },
  });
}
ACT.entregarPedido = d => {
  const p = DB.get('pedidos', d.id);
  // Si todavía no se anota ningún retiro, preguntar si se lo lleva todo o una parte
  if (!p.retiros) {
    return openSheet('¿Se lo lleva todo ahora?', `
      <button class="btn ok block mb" data-act="entregarTodo" data-id="${p.id}" style="min-height:64px">Sí, se lleva todo</button>
      <button class="btn block mb" data-act="entregarParte" data-id="${p.id}" style="min-height:64px">No, solo una parte (el resto lo retira después)</button>
      <button class="btn ghost block" data-act="closeSheet">Volver</button>`);
  }
  cobrarPedido(p);
};
ACT.entregarTodo = d => { const p = DB.get('pedidos', d.id); DB.put('pedidos', { ...p, retiros: [{ ts: Date.now(), userId: state.user, items: p.items.map((l, i) => ({ i, cantidad: l.cantidad })) }] }); closeSheet(); cobrarPedido(DB.get('pedidos', d.id)); };
ACT.entregarParte = d => retiroSheet(DB.get('pedidos', d.id), () => cobrarPedido(DB.get('pedidos', d.id)));
function cobrarPedido(p) {
  state.cart = p.items.map(l => ({ ...l }));
  state.pedidoEntrega = p.id;
  state.armandoPedido = false;
  if (totalDe(p) - senaDe(p) <= 0) { state.descuento = 0; state.conIva = false; go('vender', {}, false); return entregarPagado(); }
  go('vender', {}, false);
  const fiar = state._fiadoDirecto; state._fiadoDirecto = false;
  setTimeout(() => fiar ? ACT.pagar({ m: 'fiado' }) : ACT.cobrar(), 50);
};
// "Se lo llevó y queda fiado": se entrega (todo o una parte) y lo que falta pagar pasa a fiado del cliente
ACT.pedidoFiado = d => { state._fiadoDirecto = true; ACT.entregarPedido(d); };

// Medida especial (madera que no está en la lista)
// Medida especial: la app calcula el precio por pulgada; se puede cambiar.
// Por defecto NO queda guardada en la lista de productos.
ACT.especial = d => {
  const largo = d.largo || M.LARGOS[0];
  const chips = (id, opts, on) => `<div class="chips" id="${id}">${opts.map(([k, n]) => `<button class="${k === on ? 'on' : ''}" data-act="chip" data-v="${k}">${n}</button>`).join('')}</div>`;
  openSheet('Pedido especial', `
    <p class="muted" style="margin-top:0">Para una medida que no está en la lista. El precio se calcula solo.</p>
    <div class="row"><div class="grow"><label>Grosor</label><input id="esG" inputmode="decimal" placeholder="1,5"></div><div style="padding-top:40px;font-size:1.4rem">×</div><div class="grow"><label>Ancho</label><input id="esA" inputmode="decimal" placeholder="6"></div></div>
    <label>Largo</label>${chips('esL', M.LARGOS.map(l => [l, l + ' m']), largo)}
    <label>Tipo</label>${chips('esT', Object.entries(M.TIPOS), 'tabla')}
    <div class="row"><div style="width:120px"><label>Cantidad</label><input id="esQ" inputmode="numeric" value="1"></div><div class="grow"><label>Precio c/u <small id="esInfo"></small></label>${moneyInput('esP', '')}</div></div>
    <div class="total-line"><span>Total</span><b id="esTot">$0</b></div>
    ${can('productos') ? `<label>¿Guardar esta medida en la lista de productos?</label>${chips('esS', [['no', 'No, solo esta vez'], ['si', 'Sí, guardarla']], 'no')}` : ''}
    <button class="btn primary block mt" id="esOk">Agregar a la venta</button>`, {
    focus: 'esG',
    mount: el => {
      let manual = false, tipoTocado = false;
      const sel = id => el.querySelector(`#${id} .on`)?.dataset.v;
      const upd = () => {
        const g = num('esG'), a = num('esA'), L = sel('esL');
        if (!tipoTocado && g > 0) el.querySelectorAll('#esT button').forEach(b => b.classList.toggle('on', b.dataset.v === (g >= 2 ? 'palo' : 'tabla')));
        const pi = g > 0 && a > 0 ? g * a / 10 : 0;
        if (!manual) { const i = el.querySelector('#esP'); const pr = pi ? precioPieza(g, a, L) : 0; i.value = pr ? pr.toLocaleString('es-CL') : ''; }
        el.querySelector('#esInfo').textContent = pi ? `(${M.fmtN(pi)} pulg. × ${M.fmt$(valorPulgada(Math.max(g, a), L))})` : '';
        el.querySelector('#esTot').textContent = M.fmt$((num('esQ') || 0) * (num('esP') || 0));
      };
      el.addEventListener('input', e => { if (e.target.id === 'esP') manual = true; upd(); });
      el.addEventListener('click', e => { const c = e.target.closest('[data-act=chip]'); if (c) { if (c.closest('#esT')) tipoTocado = true; setTimeout(upd, 0); } });
      el.querySelector('#esOk').addEventListener('click', () => {
        const g = num('esG'), a = num('esA'), q = num('esQ'), pr = num('esP');
        if (!(g > 0 && a > 0)) return toast('Escribe la medida');
        if (!(q > 0)) return toast('Escribe la cantidad');
        if (!(pr > 0)) return toast('Escribe el precio');
        let prod = { id: null, kind: 'madera', tipo: sel('esT'), grosor: g, ancho: a, largo: sel('esL'), calidad: '' };
        const existe = DB.all('productos').find(x => x.kind === 'madera' && x.activo !== false && x.tipo === prod.tipo && Number(x.grosor) === g && Number(x.ancho) === a && x.largo === prod.largo && !x.calidad);
        if (existe) prod = existe;
        else if (sel('esS') === 'si') prod = DB.put('productos', { ...prod, id: undefined, precio: pr, activo: true, destacado: false, orden: 900 });
        state.cart.push({ ...M.lineaDesdeProducto(prod, q, pr), especial: !prod.id });
        closeSheet(); render(); toast(existe ? 'Esa medida ya estaba en la lista: agregada' : sel('esS') === 'si' ? 'Agregado y guardado en la lista' : 'Agregado');
      });
    },
  });
};

// Pedido que se cobró como una venta normal (no desde el pedido): se liga a esa venta,
// sin sumar plata ni madera otra vez. Si el pedido tenía abonos, se descuentan de la venta.
const parecido = (p, v) => { const k = l => l.productoId || (l.nombre || '') + (l.grosor || '') + 'x' + (l.ancho || '') + (l.largo || ''); const a = new Set(p.items.map(k)); return v.items.some(l => a.has(k(l))); };
ACT.pedidoYaVendido = d => {
  const p = DB.get('pedidos', d.id);
  const desde = M.hoy(new Date(Date.now() - 14 * 864e5));
  const vs = DB.all('ventas').filter(v => !v.anulada && !v.pedidoId && !M.esDev(v) && v.dia >= desde && v.ts >= (p.ts || 0) - 864e5)
    .sort((a, b) => (parecido(p, b) - parecido(p, a)) || b.ts - a.ts).slice(0, 30);
  openSheet('¿Con qué venta se cobró?', `
    <p class="muted" style="margin-top:0">Elige la venta. No se suma plata ni madera de nuevo.</p>
    <ul class="list">${vs.length ? vs.map(v => `<li class="tap" data-act="pedidoLigar" data-p="${p.id}" data-v="${v.id}"><div class="grow"><b>Venta ${M.numVenta(v)}</b> ${parecido(p, v) ? '<span class="pill ok">parece esta</span>' : ''}<div class="small">${esc(v.items.map(M.nombreLinea).join(', '))}</div><div class="small muted">${new Date(v.ts).toLocaleDateString('es-CL')} ${M.hora(v.ts)} · ${esc(M.pagoTexto(v, false))}</div></div><b>${M.fmt$(v.total)}</b></li>`).join('') : '<li class="muted">No hay ventas recientes.</li>'}</ul>`);
};
ACT.pedidoLigar = d => {
  const p = DB.get('pedidos', d.p), v = DB.get('ventas', d.v);
  const ab = senaDe(p);
  const cobroDeMas = ab > 0 && !v.sena && v.total >= totalDe(p);
  openSheet(`Pedido #${p.num || ''} con venta ${M.numVenta(v)}`, `
    <p style="margin-top:0">El pedido quedará pagado con la venta ${M.numVenta(v)} (${M.fmt$(v.total)}).</p>
    ${cobroDeMas ? `<label class="row" style="font-weight:600"><input type="checkbox" id="plAb" checked style="width:26px;height:26px"> Descontar de la venta los abonos que ya había pagado (${M.fmt$(ab)})</label><p class="muted small" style="margin-top:4px">Déjalo marcado si en la venta se cobró el total completo, para que esos ${M.fmt$(ab)} no se cuenten dos veces.</p>` : ''}
    <p><b>¿Ya se llevó toda la madera?</b></p>
    <button class="btn ok block mb" id="plTodo" style="min-height:60px">Sí, se llevó todo</button>
    <button class="btn block" id="plParte" style="min-height:60px">No, todavía falta que retire</button>`, {
    mount: el => {
      const ok = todo => {
        let nv = { ...v, pedidoId: p.id, cambios: [...(v.cambios || []), { ts: Date.now(), userId: state.user, que: `Se ligó al pedido #${p.num || ''}` }] };
        if (cobroDeMas && el.querySelector('#plAb')?.checked) {
          const sena = Math.min(ab, v.total), total = v.total - sena;
          nv = { ...nv, sena: (v.sena || 0) + sena, total, ...(v.pagos ? { pagos: M.escalarPagos(v.pagos, total) } : {}) };
        }
        DB.put('ventas', nv);
        DB.put('pedidos', { ...p, estado: 'entregado', reabierto: false, entregadoTs: v.ts, entregadoPor: state.user, ventaId: v.id, retiros: todo ? [{ ts: Date.now(), userId: state.user, items: p.items.map((l, i) => ({ i, cantidad: l.cantidad })) }] : (p.retiros || []) });
        if (state.pedidoEntrega === p.id) { state.pedidoEntrega = null; state.cart = []; state.descuento = 0; state.conIva = false; } // venía del cobro: no se cobra de nuevo
        closeSheet(); render(); done(`Pedido #${p.num || ''} pagado`, todo ? 'Ya se llevó todo' : 'Queda en "Pagados, falta que retiren"');
      };
      el.querySelector('#plTodo').addEventListener('click', () => ok(true));
      el.querySelector('#plParte').addEventListener('click', () => ok(false));
    },
  });
};
