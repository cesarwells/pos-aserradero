// Préstamos y anticipos a trabajadores.
// - Prestar = salida de caja (motivo 'anticipo') con trabajadorId. Sale de la caja del día elegido.
// - Devolución (colección 'devprestamos'): en efectivo entra a la caja de ese día; descontada del sueldo no toca la caja.
// - Lo que no se devuelve en el mes sigue pendiente: la deuda es la suma de todo.
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, can, segDeudas, toast, done, openSheet, closeSheet, go, render, moneyInput, confirmSheet } from './ui.js';
import { AVISOS } from './notify.js';

const nombreT = id => DB.get('trabajadores', id)?.nombre || 'Trabajador';
const prestamosDe = id => DB.all('salidas').filter(s => s.motivo === 'anticipo' && s.trabajadorId === id);
const devolucionesDe = id => DB.all('devprestamos').filter(x => x.trabajadorId === id);
export function deudaTrabajador(id) {
  const p = prestamosDe(id).reduce((t, s) => t + s.monto, 0);
  const d = devolucionesDe(id).reduce((t, x) => t + x.monto, 0);
  return { prestado: p, devuelto: d, debe: p - d };
}
const mesDe = dia => dia.slice(0, 7);
const nombreMes = ym => { const [y, m] = ym.split('-').map(Number); const s = new Date(y, m - 1, 1).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const fechaCorta = dia => { const [y, m, d] = dia.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('es-CL'); };
const tsDe = dia => { if (dia === M.hoy()) return Date.now(); const [y, m, d] = dia.split('-').map(Number); return new Date(y, m - 1, d, 12, 0).getTime(); };

function campoFecha(id) {
  const h = M.hoy();
  return `<label>Fecha <small>(cámbiala si fue otro día)</small></label><input id="${id}" type="date" value="${h}" max="${h}">`;
}
function elegirTrabajador(sel) {
  const ts = DB.all('trabajadores').sort((a, b) => a.nombre.localeCompare(b.nombre));
  return `<label>¿A qué trabajador?</label>
    <div class="chips" id="ptT">${ts.map(t => `<button class="${t.id === sel ? 'on' : ''}" data-act="chip" data-v="${t.id}" style="padding:12px 14px">${esc(t.nombre)}</button>`).join('')}</div>
    <input id="ptNuevo" placeholder="${ts.length ? 'O escribe otro nombre' : 'Nombre del trabajador'}" autocomplete="off" style="margin-top:8px">`;
}
function trabajadorElegido(el) {
  const nuevo = val('ptNuevo');
  if (nuevo) {
    const ya = DB.all('trabajadores').find(t => t.nombre.toLowerCase() === nuevo.toLowerCase());
    return ya ? ya.id : DB.put('trabajadores', { nombre: nuevo, creado: Date.now() }).id;
  }
  return el.querySelector('#ptT .on')?.dataset.v || null;
}
function fechaElegida(id) {
  const f = val(id) || M.hoy();
  if (f > M.hoy()) { toast('La fecha no puede ser después de hoy'); return null; }
  return f;
}

// Prestar plata: sale de la caja
export function prestarSheet(trabajadorId = null) {
  openSheet('Préstamo a trabajador', `
    ${elegirTrabajador(trabajadorId)}
    <label>¿Cuánto se le prestó?</label>${moneyInput('ptMonto', '')}
    ${campoFecha('ptFecha')}
    <label>Nota <small>(opcional)</small></label><input id="ptNota" placeholder="Ej: anticipo de sueldo">
    <p class="muted small" style="margin:8px 0 0">La plata sale de la caja.</p>
    <button class="btn primary block mt" id="ptOk" style="min-height:60px">Guardar préstamo</button>`, {
    mount: el => el.querySelector('#ptOk').addEventListener('click', () => {
      const monto = num('ptMonto');
      if (!(monto > 0)) return toast('Escribe el monto');
      const tid = trabajadorElegido(el);
      if (!tid) return toast('Elige o escribe el trabajador');
      const dia = fechaElegida('ptFecha'); if (!dia) return;
      const nota = val('ptNota');
      const s = DB.put('salidas', { ts: tsDe(dia), dia, motivo: 'anticipo', monto, trabajadorId: tid, detalle: nombreT(tid) + (nota ? ' · ' + nota : ''), userId: state.user, ...(dia !== M.hoy() ? { otraFecha: true, anotadaTs: Date.now() } : {}) });
      AVISOS.salida(s);
      closeSheet(); render(); done('Préstamo anotado', `${nombreT(tid)} · ${M.fmt$(monto)}`);
    }),
  });
}
ACT.prestar = d => prestarSheet(d.id || null);

// Devolución: en efectivo (entra a la caja) o descontada del sueldo
export function devolucionSheet(trabajadorId = null) {
  openSheet('Devolución de préstamo', `
    ${elegirTrabajador(trabajadorId)}
    <label>¿Cuánto devolvió?</label>${moneyInput('dvMonto', '')}
    <label>¿Cómo?</label>
    <div class="chips" id="dvMedio"><button class="on" data-act="chip" data-v="efectivo" style="padding:12px 14px">💵 En efectivo</button><button data-act="chip" data-v="sueldo" style="padding:12px 14px">Descontado del sueldo</button></div>
    ${campoFecha('dvFecha')}
    <label>Nota <small>(opcional)</small></label><input id="dvNota">
    <p class="muted small" style="margin:8px 0 0">En efectivo, la plata entra a la caja. Descontado del sueldo no toca la caja.</p>
    <button class="btn ok block mt" id="dvOk" style="min-height:60px">Guardar devolución</button>`, {
    mount: el => el.querySelector('#dvOk').addEventListener('click', () => {
      const monto = num('dvMonto');
      if (!(monto > 0)) return toast('Escribe el monto');
      const tid = trabajadorElegido(el);
      if (!tid) return toast('Elige o escribe el trabajador');
      const dia = fechaElegida('dvFecha'); if (!dia) return;
      const medio = el.querySelector('#dvMedio .on').dataset.v;
      DB.put('devprestamos', { ts: tsDe(dia), dia, trabajadorId: tid, monto, medio, nota: val('dvNota'), userId: state.user, ...(dia !== M.hoy() ? { otraFecha: true, anotadaTs: Date.now() } : {}) });
      AVISOS.devPrestamo && AVISOS.devPrestamo(nombreT(tid), monto, medio, deudaTrabajador(tid).debe);
      closeSheet(); render(); done('Devolución anotada', `${nombreT(tid)} · ${M.fmt$(monto)}`);
    }),
  });
}
ACT.devolverPrestamo = d => devolucionSheet(d.id || null);

SCREENS.prestamos = () => {
  if (!can('prestamos')) return { title: 'Préstamos', html: '' };
  const mes = state.prMes || mesDe(M.hoy());
  const ts = DB.all('trabajadores').map(t => {
    const d = deudaTrabajador(t.id);
    const pm = prestamosDe(t.id).filter(s => mesDe(s.dia) === mes).reduce((a, s) => a + s.monto, 0);
    const dm = devolucionesDe(t.id).filter(x => mesDe(x.dia) === mes).reduce((a, x) => a + x.monto, 0);
    return { t, d, pm, dm };
  }).sort((a, b) => b.d.debe - a.d.debe || a.t.nombre.localeCompare(b.t.nombre));
  const meses = [...new Set([mesDe(M.hoy()), ...DB.all('salidas').filter(s => s.motivo === 'anticipo' && s.trabajadorId).map(s => mesDe(s.dia)), ...DB.all('devprestamos').map(x => mesDe(x.dia))])].sort().reverse();
  const total = ts.reduce((a, x) => a + Math.max(0, x.d.debe), 0);
  const totMes = ts.reduce((a, x) => a + x.pm, 0), devMes = ts.reduce((a, x) => a + x.dm, 0);
  const html = `
    ${segDeudas('prestamos')}
    <div class="kpis"><div class="kpi"><div class="l">Nos deben los trabajadores</div><div class="v warn">${M.fmt$(total)}</div></div><div class="kpi"><div class="l">Prestado en el mes</div><div class="v">${M.fmt$(totMes)}</div><div class="small muted">devolvieron ${M.fmt$(devMes)}</div></div></div>
    <div class="btns mb"><button class="btn primary" data-act="prestar" style="flex:1;min-height:60px">💸 Prestar plata</button><button class="btn ok" data-act="devolverPrestamo" style="flex:1;min-height:60px">💵 Anotar devolución</button></div>
    <label>Mes</label><div class="chips mb">${meses.map(m => `<button class="${m === mes ? 'on' : ''}" data-act="prMes" data-v="${m}">${nombreMes(m)}</button>`).join('')}</div>
    <div class="card"><h2>Trabajadores</h2><ul class="list">${ts.length ? ts.map(x => `<li class="tap" data-act="go" data-to="trabajador" data-id="${x.t.id}"><div class="grow"><b>${esc(x.t.nombre)}</b><div class="muted small">${nombreMes(mes)}: se le prestó ${M.fmt$(x.pm)} · devolvió ${M.fmt$(x.dm)}</div></div>${x.d.debe > 0 ? `<b class="warn">${M.fmt$(x.d.debe)}</b>` : '<span class="pill ok">Al día</span>'}<span class="muted">›</span></li>`).join('') : '<li class="muted">Todavía no hay préstamos. Toca "Prestar plata" para anotar el primero.</li>'}</ul></div>`;
  return { title: 'Préstamos a trabajadores', html };
};
ACT.prMes = d => { state.prMes = d.v; render(); };

SCREENS.trabajador = ({ id }) => {
  const t = DB.get('trabajadores', id);
  if (!t || !can('prestamos')) return { title: 'Trabajador', html: '<div class="card">No encontrado.</div>' };
  const d = deudaTrabajador(id);
  const mov = [
    ...prestamosDe(id).map(s => ({ dia: s.dia, ts: s.ts, tipo: 'p', x: s })),
    ...devolucionesDe(id).map(x => ({ dia: x.dia, ts: x.ts, tipo: 'd', x })),
  ].sort((a, b) => b.ts - a.ts);
  const porMes = {};
  for (const m of mov) (porMes[mesDe(m.dia)] = porMes[mesDe(m.dia)] || []).push(m);
  const html = `
    <div class="card center"><h2 style="margin:0">${esc(t.nombre)}</h2>
      <div class="muted mt">Debe</div><div class="huge ${d.debe > 0 ? 'warn' : 'ok'}">${M.fmt$(Math.max(0, d.debe))}</div>
      <div class="muted small">Prestado en total ${M.fmt$(d.prestado)} · devolvió ${M.fmt$(d.devuelto)}</div>
      <div class="btns mt"><button class="btn primary" data-act="prestar" data-id="${id}" style="flex:1">💸 Prestar</button><button class="btn ok" data-act="devolverPrestamo" data-id="${id}" style="flex:1">💵 Devolución</button></div>
    </div>
    ${Object.keys(porMes).sort().reverse().map(m => {
      const l = porMes[m];
      const p = l.filter(x => x.tipo === 'p').reduce((a, x) => a + x.x.monto, 0), dv = l.filter(x => x.tipo === 'd').reduce((a, x) => a + x.x.monto, 0);
      return `<div class="card"><h2>${nombreMes(m)}</h2><p class="muted small" style="margin-top:0">Se le prestó ${M.fmt$(p)} · devolvió ${M.fmt$(dv)}</p><ul class="list">${l.map(x => x.tipo === 'p'
        ? `<li><div class="grow"><b>Préstamo</b><div class="muted small">${fechaCorta(x.dia)} · ${esc(usuarioNombre(x.x.userId))}${x.x.detalle && x.x.detalle.includes(' · ') ? ' · ' + esc(x.x.detalle.split(' · ').slice(1).join(' · ')) : ''}</div></div><b class="bad">${M.fmt$(x.x.monto)}</b></li>`
        : `<li><div class="grow"><b>Devolvió</b> <span class="muted small">${x.x.medio === 'sueldo' ? 'descontado del sueldo' : 'en efectivo'}</span><div class="muted small">${fechaCorta(x.dia)} · ${esc(usuarioNombre(x.x.userId))}${x.x.nota ? ' · ' + esc(x.x.nota) : ''}</div></div><b class="ok">−${M.fmt$(x.x.monto)}</b>${can('admin') ? `<button class="btn sm danger" data-act="borrarDevPrestamo" data-id="${x.x.id}" aria-label="Borrar">✕</button>` : ''}</li>`).join('')}</ul></div>`;
    }).join('') || '<div class="card muted">Sin movimientos.</div>'}
    ${can('admin') ? `<button class="btn ghost block" data-act="renombrarTrabajador" data-id="${id}">Cambiar nombre</button>` : ''}`;
  return { title: 'Préstamos', html };
};
const usuarioNombre = id => DB.get('usuarios', id)?.nombre || '';
ACT.borrarDevPrestamo = d => confirmSheet('¿Borrar esta devolución?', 'La deuda del trabajador volverá a subir.', 'Borrar', () => { DB.remove('devprestamos', d.id); render(); }, true);
ACT.renombrarTrabajador = d => {
  const t = DB.get('trabajadores', d.id);
  openSheet('Cambiar nombre', `<input id="rtN" value="${esc(t.nombre)}"><button class="btn primary block mt" id="rtOk">Guardar</button>`, {
    focus: 'rtN',
    mount: el => el.querySelector('#rtOk').addEventListener('click', () => { const n = val('rtN'); if (!n) return toast('Escribe el nombre'); DB.put('trabajadores', { ...t, nombre: n }); closeSheet(); render(); }),
  });
};
