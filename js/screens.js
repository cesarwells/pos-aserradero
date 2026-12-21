// Pantallas: fiados, caja del día, cierre con informe, ventas del día y menú.
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, me, can, toast, done, openSheet, closeSheet, go, render, moneyInput, avatar, confirmSheet, copy } from './ui.js';
import { clienteForm } from './app.js';

const usuarioNombre = id => DB.get('usuarios', id)?.nombre || (DB.all('usuarios', true).find(u => u.id === id)?.nombre) || '¿?';
const telWa = t => { let d = String(t || '').replace(/\D/g, ''); if (d.length === 9 && d[0] === '9') d = '56' + d; if (d.length === 8) d = '569' + d; return d; };

// ---------- Fiados ----------
SCREENS.fiados = () => {
  const q = (state.fBuscar || '').toLowerCase();
  const cs = DB.all('clientes').map(c => ({ c, d: M.deudaCliente(c.id) }));
  const filt = cs.filter(x => !q || x.c.nombre.toLowerCase().includes(q) || (x.c.telefono || '').includes(q));
  const deben = filt.filter(x => x.d.deuda > 0).sort((a, b) => b.d.deuda - a.d.deuda);
  const aldia = filt.filter(x => x.d.deuda <= 0).sort((a, b) => a.c.nombre.localeCompare(b.c.nombre));
  const total = cs.reduce((s, x) => s + Math.max(0, x.d.deuda), 0);
  const pend = DB.all('abonos').filter(a => a.estado === 'pendiente').sort((a, b) => a.ts - b.ts);
  let html = '';
  if (pend.length && can('pagos')) {
    html += `<div class="card" style="border:3px solid #bbdefb"><h2>🔔 Pagos por confirmar</h2><p class="muted small" style="margin-top:0">Un vendedor avisó que estos clientes pagaron.</p><ul class="list">${pend.map(a => {
      const c = DB.get('clientes', a.clienteId);
      return `<li><div class="grow"><b>${esc(c?.nombre || 'Cliente')}</b> pagó <b>${M.fmt$(a.monto)}</b><div class="muted small">${M.PAGOS[a.medio]?.nombre || a.medio} · avisó ${esc(usuarioNombre(a.userId))} · ${new Date(a.ts).toLocaleDateString('es-CL')} ${M.hora(a.ts)}${a.nota ? ' · ' + esc(a.nota) : ''}</div></div>
        <button class="btn sm danger" data-act="rechazarAbono" data-id="${a.id}">No</button><button class="btn sm ok" data-act="confirmarAbono" data-id="${a.id}">Confirmar</button></li>`;
    }).join('')}</ul></div>`;
  } else if (pend.length) {
    html += `<div class="banner info"><span>⏳</span><div class="grow">${pend.length} ${pend.length === 1 ? 'pago avisado espera' : 'pagos avisados esperan'} confirmación del administrador.</div></div>`;
  }
  html += `<div class="kpis"><div class="kpi"><div class="l">Total que nos deben</div><div class="v warn">${M.fmt$(total)}</div></div><div class="kpi"><div class="l">Clientes que deben</div><div class="v">${cs.filter(x => x.d.deuda > 0).length}</div></div></div>
    <div class="row mb"><input id="fBuscar" placeholder="🔍 Buscar cliente" value="${esc(state.fBuscar || '')}" autocomplete="off"><button class="btn primary" data-act="nuevoCliente" style="flex:none">＋ Nuevo</button></div>`;
  html += `<div class="card"><h2>Deben</h2><ul class="list">${deben.length ? deben.map(x => `<li class="tap" data-act="go" data-to="cliente" data-id="${x.c.id}"><div class="grow"><b>${esc(x.c.nombre)}</b><div class="muted small">${esc(x.c.telefono)}${x.d.pendiente ? ` · <span class="warn">avisó pago ${M.fmt$(x.d.pendiente)}</span>` : ''}</div></div><b class="warn" style="font-size:1.15rem">${M.fmt$(x.d.deuda)}</b><span class="muted">›</span></li>`).join('') : '<li class="muted">Nadie debe</li>'}</ul></div>`;
  if (aldia.length) html += `<div class="card"><h2>Al día</h2><ul class="list">${aldia.map(x => `<li class="tap" data-act="go" data-to="cliente" data-id="${x.c.id}"><div class="grow"><b>${esc(x.c.nombre)}</b><div class="muted small">${esc(x.c.telefono)}</div></div><span class="pill ok">Al día</span><span class="muted">›</span></li>`).join('')}</ul></div>`;
  return {
    title: 'Fiados', html,
    mount: app => {
      const i = app.querySelector('#fBuscar');
      i.addEventListener('input', () => { state.fBuscar = i.value; const p = i.selectionStart; render(); const j = document.getElementById('fBuscar'); j.focus(); j.setSelectionRange(p, p); });
    },
  };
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
  const d = M.deudaCliente(id);
  const mov = [
    ...DB.all('ventas').filter(v => v.clienteId === id && v.pago === 'fiado' && !v.anulada).map(v => ({ ts: v.ts, tipo: 'v', v })),
    ...DB.all('abonos').filter(a => a.clienteId === id).map(a => ({ ts: a.ts, tipo: 'a', a })),
  ].sort((x, y) => y.ts - x.ts);
  const tel = telWa(c.telefono);
  const msgCobro = encodeURIComponent(`Hola ${c.nombre.split(' ')[0]}, le escribimos del ${(DB.get('config', 'config') || {}).negocio || 'aserradero'}. Le recordamos que tiene un saldo pendiente de ${M.fmt$(d.deuda)}. ¡Muchas gracias!`);
  const html = `
    <div class="card">
      <div class="row"><div class="grow"><h2 style="margin:0">${esc(c.nombre)}</h2><div class="muted">${esc(c.telefono)}${c.direccion ? ' · ' + esc(c.direccion) : ''}</div>${c.notas ? `<div class="small muted">${esc(c.notas)}</div>` : ''}</div>
      <button class="btn sm" data-act="editarCliente" data-id="${c.id}">Editar</button></div>
      <div class="center mt"><div class="muted">Debe</div><div class="huge ${d.deuda > 0 ? 'warn' : 'ok'}">${M.fmt$(Math.max(0, d.deuda))}</div>
      ${d.deuda < 0 ? `<div class="ok">Tiene saldo a favor de ${M.fmt$(-d.deuda)}</div>` : ''}
      ${d.pendiente ? `<div class="pill warn mt">Pago avisado por confirmar: ${M.fmt$(d.pendiente)}</div>` : ''}</div>
      <div class="btns mt">
        ${can('pagos') ? `<button class="btn ok" data-act="abono" data-id="${c.id}">💵 Registrar pago</button>` : `<button class="btn ok" data-act="abono" data-id="${c.id}">💵 Avisar que pagó</button>`}
      </div>
      <div class="btns mt">
        <a class="btn sm" href="tel:${esc(c.telefono.replace(/\s/g, ''))}">📞 Llamar</a>
        ${tel ? `<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${tel}${d.deuda > 0 ? '?text=' + msgCobro : ''}">💬 WhatsApp</a>` : ''}
      </div>
    </div>
    <div class="card"><h2>Movimientos</h2><ul class="list">${mov.length ? mov.map(m => m.tipo === 'v'
      ? `<li><div class="grow"><b>Llevó fiado</b> <span class="muted small">${new Date(m.ts).toLocaleDateString('es-CL')} ${M.hora(m.ts)} · ${esc(usuarioNombre(m.v.userId))}</span><div class="small">${m.v.items.map(it => esc(M.nombreLinea(it)) + (it.kind === 'madera' ? ` (${it.largo} m)` : '')).join(', ')}</div></div><b class="warn">+${M.fmt$(m.v.total)}</b></li>`
      : `<li><div class="grow"><b>Pagó</b> ${m.a.estado === 'pendiente' ? '<span class="pill warn">por confirmar</span>' : m.a.estado === 'rechazado' ? '<span class="pill bad">rechazado</span>' : ''} <span class="muted small">${new Date(m.ts).toLocaleDateString('es-CL')} ${M.hora(m.ts)} · ${M.PAGOS[m.a.medio]?.nombre || ''} · ${esc(usuarioNombre(m.a.userId))}</span>${m.a.nota ? `<div class="small muted">${esc(m.a.nota)}</div>` : ''}</div><b class="ok" style="${m.a.estado === 'rechazado' ? 'text-decoration:line-through;opacity:.5' : ''}">−${M.fmt$(m.a.monto)}</b>${can('admin') ? `<button class="btn sm danger" data-act="borrarAbono" data-id="${m.a.id}" aria-label="Borrar">✕</button>` : ''}</li>`).join('') : '<li class="muted">Sin movimientos.</li>'}</ul></div>
    ${can('admin') && !mov.length ? `<button class="btn danger block" data-act="borrarCliente" data-id="${c.id}">Borrar cliente</button>` : ''}`;
  return { title: 'Cliente', html };
};
ACT.borrarCliente = d => confirmSheet('¿Borrar cliente?', 'No tiene movimientos.', 'Borrar', () => { DB.remove('clientes', d.id); go('fiados', {}, false); }, true);
ACT.borrarAbono = d => confirmSheet('¿Borrar este pago?', 'La deuda volverá a subir por este monto.', 'Borrar', () => { DB.remove('abonos', d.id); render(); }, true);

ACT.abono = d => {
  const c = DB.get('clientes', d.id);
  const deuda = Math.max(0, M.deudaCliente(c.id).deuda);
  const admin = can('pagos');
  openSheet(admin ? 'Registrar pago' : 'Avisar que pagó', `
    <p style="margin-top:0"><b>${esc(c.nombre)}</b> debe <b class="warn">${M.fmt$(deuda)}</b></p>
    <label>¿Cuánto pagó?</label>${moneyInput('abMonto', '')}
    ${deuda ? `<button class="btn sm mt" data-act="abTodo" data-v="${deuda}">Pagó todo (${M.fmt$(deuda)})</button>` : ''}
    <label>¿Cómo pagó?</label>
    <div class="chips" id="abMedio">${['efectivo', 'transferencia', 'tarjeta'].map((k, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:12px 16px">${M.PAGOS[k].icon} ${M.PAGOS[k].nombre}</button>`).join('')}</div>
    <label>Nota <small>(opcional)</small></label><input id="abNota">
    ${admin ? '' : '<p class="muted small">El administrador recibirá el aviso y lo confirmará. Si es efectivo, la plata cuenta en la caja de hoy.</p>'}
    <button class="btn ok block mt" id="abOk">${admin ? 'Guardar pago' : 'Enviar aviso'}</button>`, {
    focus: 'abMonto',
    mount: el => el.querySelector('#abOk').addEventListener('click', () => {
      const monto = num('abMonto');
      if (!(monto > 0)) return toast('Escribe el monto');
      const medio = el.querySelector('#abMedio .on').dataset.v;
      DB.put('abonos', { ts: Date.now(), dia: M.hoy(), clienteId: c.id, monto, medio, nota: val('abNota'), userId: state.user, estado: admin ? 'confirmado' : 'pendiente', ...(admin ? { confirmadoPor: state.user, confirmadoTs: Date.now() } : {}) });
      closeSheet(); render();
      done(admin ? 'Pago guardado' : 'Aviso enviado', `${c.nombre} · ${M.fmt$(monto)}`);
    }),
  });
};
ACT.abTodo = d => { const i = document.getElementById('abMonto'); i.value = Number(d.v).toLocaleString('es-CL'); };
ACT.chip = (d, el) => { el.parentElement.querySelectorAll('button').forEach(b => b.classList.remove('on')); el.classList.add('on'); };

// ---------- Caja ----------
ACT.abrirCaja = () => {
  const dia = M.hoy();
  // Lo que quedó en caja el último día trabajado (lo contado al cerrar)
  const ant = DB.all('cajas').filter(c => c.dia < dia).sort((x, y) => y.dia.localeCompare(x.dia))[0];
  let quedo = null;
  if (ant) quedo = ant.cerrada ? Number(ant.conteo) || 0 : M.datosDia(ant.dia).esperado;
  openSheet('Abrir la caja', `
    <p style="margin-top:0">¿Con cuánta plata parte la caja hoy?</p>
    ${quedo != null ? `<div class="banner info" style="margin-bottom:10px"><div class="grow">${ant.cerrada ? 'Al cerrar' : 'Según el sistema'}, el ${M.fechaLarga(ant.dia).toLowerCase()} quedaron <b>${M.fmt$(quedo)}</b> en caja. Si alguien sacó plata, cambia el monto.</div></div>` : ''}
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

ACT.salida = () => {
  openSheet('Sacar plata de la caja', `
    <p style="margin-top:0" class="muted">¿Para qué se sacó la plata?</p>
    <div class="chips" id="saMot">${Object.entries(M.MOTIVOS_SALIDA).map(([k, x], i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:12px 14px">${x.nombre}</button>`).join('')}</div>
    <label>¿Cuánto?</label>${moneyInput('saMonto', '')}
    <label>Detalle o a quién <small>(opcional)</small></label><input id="saDet" placeholder="Ej: Juan, bencina camioneta…">
    <button class="btn primary block mt" id="saOk">Guardar salida</button>`, {
    mount: el => el.querySelector('#saOk').addEventListener('click', () => {
      const monto = num('saMonto');
      if (!(monto > 0)) return toast('Escribe el monto');
      DB.put('salidas', { ts: Date.now(), dia: M.hoy(), motivo: el.querySelector('#saMot .on').dataset.v, monto, detalle: val('saDet'), userId: state.user });
      closeSheet(); render(); done('Salida anotada', M.fmt$(monto));
    }),
  });
};
ACT.borrarSalida = d => confirmSheet('¿Borrar esta salida?', 'Se quitará del cuadre de caja.', 'Borrar', () => { DB.remove('salidas', d.id); render(); }, true);

SCREENS.caja = () => {
  const dia = M.hoy();
  const d = M.datosDia(dia);
  if (!d.caja) {
    return { title: 'Caja de hoy', html: `<div class="card center" style="padding:28px"><div style="font-size:3rem">🔓</div><h2>La caja de hoy no está abierta</h2><p class="muted">${M.fechaLarga(dia)}</p><button class="btn primary block" data-act="abrirCaja">Abrir caja</button></div>
      ${d.ventas.length ? `<div class="card"><p style="margin:0">Hay ${d.ventas.length} ventas hoy por ${M.fmt$(d.total)}.</p></div>` : ''}` };
  }
  const html = `
    <p class="muted" style="margin:0 4px 10px">${M.fechaLarga(dia)} · abrió ${esc(usuarioNombre(d.caja.abiertaPor))} a las ${M.hora(d.caja.ts)}</p>
    ${d.caja.cerrada ? `<div class="banner ${d.diferencia === 0 ? 'ok' : 'warn'}"><span style="font-size:1.6rem">🔒</span><div class="grow">Día cerrado por ${esc(usuarioNombre(d.caja.cerradaPor))} a las ${M.hora(d.caja.tsCierre)}. ${d.diferencia === 0 ? 'Cuadró perfecto.' : (d.diferencia > 0 ? 'Sobraron ' : 'Faltaron ') + M.fmt$(Math.abs(d.diferencia))}</div></div>` : ''}
    <div class="kpis">
      <div class="kpi"><div class="l">Vendido hoy</div><div class="v">${M.fmt$(d.total + d.senaEf + d.senaOtros)}</div><div class="small muted">${d.ventas.length} ventas</div></div>
      <div class="kpi"><div class="l">Debería haber en caja</div><div class="v ok">${M.fmt$(d.esperado)}</div><div class="small muted">en efectivo</div></div>
    </div>
    <div class="card">
      <h2>Efectivo</h2>
      <table class="t"><tbody>
        <tr><td>Sencillo inicial ${!d.caja.cerrada ? '<button class="btn sm ghost" data-act="editarSencillo">cambiar</button>' : ''}</td><td class="n">${M.fmt$(d.sencillo)}</td></tr>
        <tr><td>+ Ventas en efectivo</td><td class="n">${M.fmt$(d.porPago.efectivo)}</td></tr>
        ${d.abonoEf ? `<tr><td>+ Pagos de fiado en efectivo</td><td class="n">${M.fmt$(d.abonoEf)}</td></tr>` : ''}
        ${d.senaEf ? `<tr><td>+ Señas de pedidos en efectivo</td><td class="n">${M.fmt$(d.senaEf)}</td></tr>` : ''}
        <tr><td>− Salidas de plata</td><td class="n bad">${M.fmt$(d.totalSalidas)}</td></tr>
        <tr><td><b>= Debería haber</b></td><td class="n"><b>${M.fmt$(d.esperado)}</b></td></tr>
        ${d.contado != null ? `<tr><td>Se contó</td><td class="n">${M.fmt$(d.contado)}</td></tr>` : ''}
      </tbody></table>
    </div>
    <div class="card">
      <h2>Otros pagos</h2>
      <table class="t"><tbody>
        ${['transferencia', 'tarjeta', 'fiado'].map(k => `<tr><td>${M.PAGOS[k].icon} ${M.PAGOS[k].nombre}</td><td class="n">${M.fmt$(d.porPago[k])}</td></tr>`).join('')}
        ${d.abonoOtros ? `<tr><td>Pagos de fiado (transf./tarjeta)</td><td class="n">${M.fmt$(d.abonoOtros)}</td></tr>` : ''}
        ${d.senaOtros ? `<tr><td>Señas de pedidos (transf./tarjeta)</td><td class="n">${M.fmt$(d.senaOtros)}</td></tr>` : ''}
      </tbody></table>
    </div>
    <button class="btn block mb" data-act="salida" style="min-height:64px">💸 Anotar salida de plata</button>
    <div class="card"><h2>Salidas de hoy</h2><ul class="list">${d.salidas.length ? d.salidas.map(s => `<li><div class="grow"><b>${M.MOTIVOS_SALIDA[s.motivo]?.nombre || s.motivo}</b>${s.detalle ? ' · ' + esc(s.detalle) : ''}<div class="muted small">${M.hora(s.ts)} · ${esc(usuarioNombre(s.userId))}</div></div><b class="bad">−${M.fmt$(s.monto)}</b>${(can('admin') || s.userId === state.user) && !d.caja.cerrada ? `<button class="btn sm danger" data-act="borrarSalida" data-id="${s.id}" aria-label="Borrar">✕</button>` : ''}</li>`).join('') : '<li class="muted">No han sacado plata hoy.</li>'}</ul></div>
    <button class="btn block mb" data-act="go" data-to="ventas">🧾 Ver ventas de hoy</button>
    ${d.caja.cerrada
      ? `<button class="btn primary block" data-act="go" data-to="cierre" style="min-height:68px;font-size:1.25rem">📤 Enviar informe por WhatsApp</button>${can('admin') ? '<button class="btn ghost block mt" data-act="reabrir">Reabrir el día</button>' : ''}`
      : '<button class="btn primary block" data-act="cerrarDia" style="min-height:68px;font-size:1.25rem">🔒 Cerrar el día</button>'}`;
  return { title: 'Caja de hoy', html };
};
ACT.reabrir = () => { const c = DB.get('cajas', M.hoy()); DB.put('cajas', { ...c, cerrada: false }); render(); toast('Día reabierto'); };

ACT.cerrarDia = () => {
  const d = M.datosDia(M.hoy());
  openSheet('Cerrar el día', `
    <p style="margin-top:0;font-size:1.1rem">Cuenta toda la plata en efectivo que hay en la caja y escríbela aquí.</p>
    <label>¿Cuánta plata hay?</label>${moneyInput('ciCont', '')}
    <div class="card mt" id="ciRes" style="padding:12px 14px"><div class="row"><span class="grow">Debería haber</span><b>${M.fmt$(d.esperado)}</b></div><div class="row" id="ciDif"></div></div>
    <button class="btn primary block mt" id="ciOk" style="min-height:64px">Cerrar y preparar informe</button>`, {
    focus: 'ciCont',
    mount: el => {
      const i = el.querySelector('#ciCont');
      const upd = () => {
        const v = num('ciCont');
        const box = el.querySelector('#ciDif');
        if (isNaN(v)) { box.innerHTML = ''; return; }
        const dif = v - d.esperado;
        box.innerHTML = dif === 0 ? '<span class="grow ok"><b>✅ Cuadra perfecto</b></span>' : `<span class="grow ${dif > 0 ? 'ok' : 'bad'}"><b>${dif > 0 ? 'Sobran' : 'Faltan'}</b></span><b class="${dif > 0 ? 'ok' : 'bad'}">${M.fmt$(Math.abs(dif))}</b>`;
      };
      i.addEventListener('input', () => setTimeout(upd, 0));
      el.querySelector('#ciOk').addEventListener('click', () => {
        const v = num('ciCont');
        if (isNaN(v)) return toast('Escribe cuánta plata contaste');
        const c = DB.get('cajas', M.hoy());
        DB.put('cajas', { ...c, cerrada: true, conteo: v, cerradaPor: state.user, tsCierre: Date.now() });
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
    <div class="banner ok"><span style="font-size:1.6rem">📤</span><div class="grow">Toca un botón verde. Se abre WhatsApp con el informe escrito: solo aprieta <b>Enviar</b>.</div></div>
    <div class="btns" style="flex-direction:column">
      ${dest.map(x => `<a class="btn ok block" style="min-height:64px;font-size:1.2rem" target="_blank" rel="noopener" href="https://wa.me/${telWa(x.telefono)}?text=${enc}">💬 Enviar a ${esc(x.nombre)}</a>`).join('')}
      <a class="btn ${dest.length ? '' : 'ok'} block" style="min-height:60px" target="_blank" rel="noopener" href="https://wa.me/?text=${enc}">💬 Elegir contacto o grupo en WhatsApp</a>
      <button class="btn block" data-act="copiarInforme">📋 Copiar texto</button>
    </div>
    ${!dest.length && can('admin') ? '<p class="muted small">Consejo: en Más → Configuración puedes guardar a quiénes se les manda el informe, para que aparezca un botón por persona. O crea un grupo de WhatsApp y elígelo aquí.</p>' : ''}
    <h2 class="mt mb">Así se verá el informe</h2>
    <pre class="report">${esc(texto)}</pre>`;
  return { title: 'Informe del día', html };
};
ACT.copiarInforme = () => copy(state._informe || '');

// ---------- Ventas del día ----------
SCREENS.ventas = () => {
  const dia = state.params.dia || M.hoy();
  const vs = DB.all('ventas').filter(v => v.dia === dia).sort((a, b) => b.ts - a.ts);
  const activas = vs.filter(v => !v.anulada);
  const total = activas.reduce((s, v) => s + v.total, 0);
  const html = `
    ${can('reportes') ? `<div class="row mb"><input type="date" id="vDia" value="${dia}" max="${M.hoy()}"></div>` : ''}
    <div class="kpis"><div class="kpi"><div class="l">${dia === M.hoy() ? 'Hoy' : M.fechaLarga(dia)}</div><div class="v">${M.fmt$(total)}</div><div class="small muted">${activas.length} ventas</div></div></div>
    <div class="card"><ul class="list">${vs.length ? vs.map(v => {
      const c = v.clienteId ? DB.get('clientes', v.clienteId) : null;
      return `<li class="tap" data-act="verVenta" data-id="${v.id}" style="${v.anulada ? 'opacity:.45' : ''}"><div class="grow"><div><b>${M.hora(v.ts)}</b> · ${esc(usuarioNombre(v.userId))} ${v.anulada ? '<span class="pill bad">anulada</span>' : ''}</div><div class="small">${v.items.map(it => esc(M.nombreLinea(it)) + (it.kind === 'madera' ? ` (${it.largo})` : '')).join(', ')}</div><div class="small muted">${M.PAGOS[v.pago].icon} ${M.PAGOS[v.pago].nombre}${c ? ' · ' + esc(c.nombre) : ''}</div></div><b style="${v.anulada ? 'text-decoration:line-through' : ''}">${M.fmt$(v.total)}</b></li>`;
    }).join('') : '<li class="muted">No hay ventas.</li>'}</ul></div>`;
  return {
    title: 'Ventas del día', html,
    mount: app => { const i = app.querySelector('#vDia'); if (i) i.addEventListener('change', () => { state.params = { dia: i.value || M.hoy() }; render(); }); },
  };
};
ACT.verVenta = d => {
  const v = DB.get('ventas', d.id);
  const c = v.clienteId ? DB.get('clientes', v.clienteId) : null;
  const propia = v.userId === state.user && Date.now() - v.ts < 15 * 60000;
  const puede = !v.anulada && (can('admin') || propia);
  openSheet('Venta de las ' + M.hora(v.ts), `
    <p class="muted" style="margin-top:0">${new Date(v.ts).toLocaleDateString('es-CL')} · vendió ${esc(usuarioNombre(v.userId))}</p>
    <ul class="list">${v.items.map(it => `<li><div class="grow"><b>${esc(M.nombreLinea(it))}</b>${it.kind === 'madera' ? ` <span class="pill">${it.largo} m</span>` : ''}<div class="muted small">${M.fmt$(it.precio)} c/u${it.despacho ? ' + despacho ' + M.fmt$(it.despacho) : ''}${it.kind === 'madera' ? ' · ' + M.fmtN(it.pulgadas) + ' pulgadas' : ''}</div></div><b>${M.fmt$(it.total)}</b></li>`).join('')}</ul>
    ${v.iva ? `<div class="row small"><span class="grow">IVA 19%</span><b>+${M.fmt$(v.iva)}</b></div>` : ''}
    <div class="total-line"><span>${M.PAGOS[v.pago].icon} ${M.PAGOS[v.pago].nombre}${c ? ' · ' + esc(c.nombre) : ''}</span><b>${M.fmt$(v.total)}</b></div>
    ${v.anulada ? `<div class="banner warn">Anulada por ${esc(usuarioNombre(v.anuladaPor))}</div>` : ''}
    ${puede ? `<button class="btn danger block" data-act="anularVenta" data-id="${v.id}">Anular esta venta</button>${!can('admin') ? '<p class="small muted">Puedes anular tus ventas durante 15 minutos.</p>' : ''}` : ''}`);
};
ACT.anularVenta = d => {
  const v = DB.get('ventas', d.id);
  confirmSheet('¿Anular la venta?', `Venta de ${M.fmt$(v.total)}. Ya no contará en la caja ni en el informe.`, 'Sí, anular', () => {
    DB.put('ventas', { ...v, anulada: true, anuladaPor: state.user, anuladaTs: Date.now() });
    render(); toast('Venta anulada');
  }, true);
};

// ---------- Menú "Más" ----------
SCREENS.mas = () => {
  const u = me();
  const items = [
    ['ventas', '🧾', 'Ventas de hoy', 'Lista y anular', true],
    ['caja', '🔒', 'Cerrar el día', 'Contar caja e informe', true],
    ['reportes', '📊', 'Reportes', 'Semana, mes, pulgadas', can('reportes')],
    ['gastos', '🧮', 'Gastos', 'Luz, sueldos, otros', can('gastos')],
    ['compras', '🌲', 'Compras de madera', 'Trozos y proveedores', can('gastos')],
    ['productos', '🪵', 'Productos y precios', 'Agregar y editar', can('admin')],
    ['usuarios', '👥', 'Usuarios', 'Vendedores y claves', can('admin')],
    ['config', '⚙️', 'Configuración', 'Informe, nube, respaldo', can('admin')],
  ].filter(x => x[4]);
  const acabando = DB.all('productos').filter(p => p.acabando && p.activo !== false);
  const html = `
    <div class="card row">${avatar(u, true)}<div class="grow"><h2 style="margin:0">${esc(u.nombre)}</h2><div class="muted">${M.ROLES[u.rol]}</div></div><button class="btn danger" data-act="logout">Salir</button></div>
    <div class="menu">${items.map(([k, ic, n, s]) => `<button data-act="go" data-to="${k}"><span class="ic">${ic}</span>${n}<small>${s}</small></button>`).join('')}</div>
    ${acabando.length ? `<div class="card mt"><h2>⚠️ Se está acabando</h2><ul class="list">${acabando.map(p => `<li><div class="grow"><b>${esc(M.nombreProducto(p, true))}</b><div class="small muted">avisó ${esc(usuarioNombre(p.acabandoPor))} · ${p.acabandoTs ? new Date(p.acabandoTs).toLocaleDateString('es-CL') : ''}</div></div>${can('reportes') ? `<button class="btn sm" data-act="toggleAcabando2" data-id="${p.id}">Ya hay</button>` : ''}</li>`).join('')}</ul></div>` : ''}
    <p class="center small muted mt">Aserradero · Ventas v1.0</p>`;
  return { title: 'Más opciones', html };
};
ACT.toggleAcabando2 = d => { const p = DB.get('productos', d.id); DB.put('productos', { ...p, acabando: false }); render(); };
