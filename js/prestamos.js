// Préstamos y anticipos a trabajadores.
// - Prestar = salida de caja (motivo 'anticipo') con trabajadorId. Sale de la caja del día elegido.
// - Devolución (colección 'devprestamos'): en efectivo entra a la caja de ese día; descontada del sueldo no toca la caja.
// - Lo que no se devuelve en el mes sigue pendiente: la deuda es la suma de todo.
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, can, segDeudas, toast, done, openSheet, closeSheet, go, render, moneyInput, confirmSheet } from './ui.js';
import { AVISOS } from './notify.js';
import { fichaTrabajador } from './costos.js';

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
  openSheet('Anticipo a trabajador', `
    ${elegirTrabajador(trabajadorId)}
    <label>¿Cuánto se le adelantó?</label>${moneyInput('ptMonto', '')}
    ${campoFecha('ptFecha')}
    <label>¿Salió de la caja?</label>
    <div class="chips" id="ptCaja"><button class="on" data-act="chip" data-v="si" style="padding:12px 16px">Sí, de la caja</button><button data-act="chip" data-v="no" style="padding:12px 16px">No, de otra plata</button></div>
    <label>Nota <small>(opcional)</small></label><input id="ptNota" placeholder="Ej: anticipo de sueldo">
    <p class="muted small" style="margin:8px 0 0" id="ptInfo">La plata sale de la caja de ese día.</p>
    <button class="btn primary block mt" id="ptOk" style="min-height:60px">Guardar anticipo</button>`, {
    mount: el => {
      // Fecha pasada o caja cerrada: por defecto NO toca la caja (para no descuadrar cajas ya cerradas)
      const ajustar = () => { const f = val('ptFecha') || M.hoy(), cj = DB.get('cajas', f); const enCaja = f === M.hoy() && cj && !cj.cerrada; el.querySelectorAll('#ptCaja button').forEach(b => b.classList.toggle('on', b.dataset.v === (enCaja ? 'si' : 'no'))); };
      ajustar(); el.querySelector('#ptFecha').addEventListener('change', ajustar);
      el.querySelector('#ptOk').addEventListener('click', () => {
      const monto = num('ptMonto');
      if (!(monto > 0)) return toast('Escribe el monto');
      const tid = trabajadorElegido(el);
      if (!tid) return toast('Elige o escribe el trabajador');
      const dia = fechaElegida('ptFecha'); if (!dia) return;
      const nota = val('ptNota');
      const fuera = el.querySelector('#ptCaja .on')?.dataset.v === 'no';
      const s = DB.put('salidas', { ...(fuera ? { fueraCaja: true } : {}), ts: tsDe(dia), dia, motivo: 'anticipo', monto, trabajadorId: tid, detalle: nombreT(tid) + (nota ? ' · ' + nota : ''), userId: state.user, ...(dia !== M.hoy() ? { otraFecha: true, anotadaTs: Date.now() } : {}) });
      AVISOS.salida(s);
      closeSheet(); render(); done('Anticipo anotado', `${nombreT(tid)} · ${M.fmt$(monto)}${fuera ? ' · no tocó la caja' : ''}`);
      });
    },
  });
}
ACT.prestar = d => prestarSheet(d.id || null);

// Devolución: en efectivo (entra a la caja) o descontada del sueldo
export function devolucionSheet(trabajadorId = null) {
  openSheet('Devolución de anticipo', `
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
  if (!can('prestamos')) return { title: 'Anticipos', html: '' };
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
    <div class="kpis"><div class="kpi"><div class="l">Nos deben los trabajadores</div><div class="v warn">${M.fmt$(total)}</div></div><div class="kpi"><div class="l">Anticipos del mes</div><div class="v">${M.fmt$(totMes)}</div><div class="small muted">devolvieron ${M.fmt$(devMes)}</div></div></div>
    <div class="btns mb"><button class="btn primary" data-act="prestar" style="flex:1;min-height:60px">💸 Dar anticipo</button><button class="btn ok" data-act="devolverPrestamo" style="flex:1;min-height:60px">💵 Anotar devolución</button></div>
    <label>Mes</label><div class="chips mb">${meses.map(m => `<button class="${m === mes ? 'on' : ''}" data-act="prMes" data-v="${m}">${nombreMes(m)}</button>`).join('')}</div>
    <div class="card"><h2>Reporte de ${nombreMes(mes)}</h2>
      ${ts.length ? `<div style="overflow-x:auto"><table class="t" style="font-size:.82rem"><thead><tr><th>Nombre</th><th class="n">Venía</th><th class="n">Pidió</th><th class="n">Devolvió</th><th class="n">Debe</th></tr></thead><tbody>
        ${resumenMes(mes).map(r => `<tr class="tap" data-act="go" data-to="trabajador" data-id="${r.t.id}"><td><b>${esc(r.t.nombre)}</b></td><td class="n">${M.fmt$(r.antes)}</td><td class="n bad">${M.fmt$(r.pidio)}</td><td class="n ok">${M.fmt$(r.devolvio)}</td><td class="n"><b class="${r.cierre > 0 ? 'warn' : 'ok'}">${M.fmt$(r.cierre)}</b></td></tr>`).join('')}
        ${(() => { const R = resumenMes(mes); const t = k => R.reduce((a, r) => a + r[k], 0); return `<tr><td><b>Total</b></td><td class="n">${M.fmt$(t('antes'))}</td><td class="n bad"><b>${M.fmt$(t('pidio'))}</b></td><td class="n ok"><b>${M.fmt$(t('devolvio'))}</b></td><td class="n"><b>${M.fmt$(t('cierre'))}</b></td></tr>`; })()}
      </tbody></table></div>
      <p class="muted small" style="margin:8px 0 0">"Venía" es lo que debía al empezar el mes. "Debe" es lo que debe al final del mes (o hoy).</p>` : '<p class="muted">Todavía no hay anticipos. Toca "Dar anticipo" para anotar el primero.</p>'}
    </div>
    ${resumenMes(mes).filter(r => r.movs.length).map(r => `<div class="card"><h2>${esc(r.t.nombre)} · ${nombreMes(mes)}</h2><ul class="list">${r.movs.map(m => `<li><div class="grow"><b>${fechaCorta(m.dia)}</b> · ${m.tipo === 'p' ? 'Pidió plata' : 'Devolvió' + (m.x.medio === 'sueldo' ? ' (del sueldo)' : '')}${m.nota ? `<div class="muted small">${esc(m.nota)}</div>` : ''}</div><b class="${m.tipo === 'p' ? 'bad' : 'ok'}">${m.tipo === 'p' ? '' : '−'}${M.fmt$(m.x.monto)}</b></li>`).join('')}</ul><div class="row" style="margin-top:6px"><span class="grow muted">Debe al cierre</span><b>${M.fmt$(r.cierre)}</b></div></div>`).join('')}
    ${ts.length ? `<button class="btn block" data-act="pdfPrestamos" data-v="${mes}" style="min-height:58px">📤 Reporte de ${nombreMes(mes)} en PDF</button>` : ''}`;
  return { title: 'Anticipos a trabajadores', html };
};
ACT.prMes = d => { state.prMes = d.v; render(); };

// Resumen mensual por trabajador: lo que venía, lo que pidió y devolvió en el mes, y lo que debe al cierre
export function resumenMes(mes) {
  return DB.all('trabajadores').sort((a, b) => a.nombre.localeCompare(b.nombre)).map(t => {
    const ps = prestamosDe(t.id), ds = devolucionesDe(t.id);
    const antes = ps.filter(s => mesDe(s.dia) < mes).reduce((a, s) => a + s.monto, 0) - ds.filter(x => mesDe(x.dia) < mes).reduce((a, x) => a + x.monto, 0);
    const pm = ps.filter(s => mesDe(s.dia) === mes), dm = ds.filter(x => mesDe(x.dia) === mes);
    const pidio = pm.reduce((a, s) => a + s.monto, 0), devolvio = dm.reduce((a, x) => a + x.monto, 0);
    const movs = [...pm.map(x => ({ tipo: 'p', dia: x.dia, ts: x.ts, x, nota: x.detalle && x.detalle.includes(' · ') ? x.detalle.split(' · ').slice(1).join(' · ') : '' })), ...dm.map(x => ({ tipo: 'd', dia: x.dia, ts: x.ts, x, nota: x.nota || '' }))].sort((a, b) => a.ts - b.ts);
    return { t, antes, pidio, devolvio, cierre: antes + pidio - devolvio, movs };
  }).filter(r => r.antes || r.movs.length);
}

// Reporte mensual en PDF (para mandar por WhatsApp o guardar)
ACT.pdfPrestamos = async d => {
  const mes = d.v;
  const { cargarLibs } = await import('./informePdf.js');
  await cargarLibs();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const cfg = DB.get('config', 'config') || {};
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(35, 33, 30); doc.rect(0, 0, W, 24, 'F'); doc.setFillColor(226, 167, 46); doc.rect(0, 24, W, 1.5, 'F');
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(cfg.negocio || 'Aserradero', 14, 11);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text('Anticipos a trabajadores · ' + nombreMes(mes), 14, 19);
  const R = resumenMes(mes);
  const tot = k => R.reduce((a, r) => a + r[k], 0);
  const opts = { margin: { left: 14, right: 14 }, theme: 'grid', styles: { fontSize: 9.5, cellPadding: 2, textColor: [35, 33, 30], lineColor: [217, 213, 204], lineWidth: 0.2 }, headStyles: { fillColor: [241, 230, 216], textColor: [35, 33, 30], fontStyle: 'bold' } };
  doc.setTextColor(110, 63, 29); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text('Resumen del mes', 14, 34);
  doc.autoTable({ ...opts, startY: 37, head: [['Trabajador', 'Venía', 'Pidió', 'Devolvió', 'Debe al cierre']], body: [...R.map(r => [r.t.nombre, M.fmt$(r.antes), M.fmt$(r.pidio), M.fmt$(r.devolvio), M.fmt$(r.cierre)]), [{ content: 'Total', styles: { fontStyle: 'bold' } }, M.fmt$(tot('antes')), M.fmt$(tot('pidio')), M.fmt$(tot('devolvio')), { content: M.fmt$(tot('cierre')), styles: { fontStyle: 'bold' } }]], columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } } });
  let y = doc.lastAutoTable.finalY + 10;
  for (const r of R.filter(r => r.movs.length)) {
    if (y > 250) { doc.addPage(); y = 18; }
    doc.setTextColor(110, 63, 29); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(r.t.nombre, 14, y);
    doc.autoTable({ ...opts, startY: y + 3, head: [['Fecha', 'Qué', 'Nota', 'Monto']], body: [['', 'Venía del mes anterior', '', M.fmt$(r.antes)], ...r.movs.map(m => [m.dia.split('-').reverse().join('-'), m.tipo === 'p' ? 'Pidió plata' : 'Devolvió' + (m.x.medio === 'sueldo' ? ' (del sueldo)' : ' (efectivo)'), m.nota, (m.tipo === 'p' ? '' : '-') + M.fmt$(m.x.monto)]), [{ content: 'Debe al cierre', colSpan: 3, styles: { fontStyle: 'bold' } }, { content: M.fmt$(r.cierre), styles: { fontStyle: 'bold' } }]], columnStyles: { 0: { cellWidth: 24 }, 3: { halign: 'right', cellWidth: 30 } } });
    y = doc.lastAutoTable.finalY + 10;
  }
  const n = doc.internal.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(108, 103, 95); doc.text(`Anticipos ${nombreMes(mes)} · Página ${i} de ${n}`, W / 2, 290, { align: 'center' }); }
  const blob = doc.output('blob'), nombre = `Anticipos ${mes}.pdf`;
  const file = new File([blob], nombre, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: nombre }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
};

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
      <div class="muted small">Anticipos en total ${M.fmt$(d.prestado)} · devolvió ${M.fmt$(d.devuelto)}</div>
      <div class="btns mt"><button class="btn primary" data-act="prestar" data-id="${id}" style="flex:1">💸 Dar anticipo</button><button class="btn ok" data-act="devolverPrestamo" data-id="${id}" style="flex:1">💵 Devolución</button></div>
    </div>
    ${can('admin') ? fichaTrabajador(id) : ''}
    ${mov.length ? '<h2 style="margin:16px 4px 8px">💸 Anticipos y devoluciones</h2>' : ''}
    ${Object.keys(porMes).sort().reverse().map(m => {
      const l = porMes[m];
      const p = l.filter(x => x.tipo === 'p').reduce((a, x) => a + x.x.monto, 0), dv = l.filter(x => x.tipo === 'd').reduce((a, x) => a + x.x.monto, 0);
      return `<div class="card"><h2>${nombreMes(m)}</h2><p class="muted small" style="margin-top:0">Se le adelantó ${M.fmt$(p)} · devolvió ${M.fmt$(dv)}</p><ul class="list">${l.map(x => x.tipo === 'p'
        ? `<li><div class="grow"><b>Anticipo</b><div class="muted small">${fechaCorta(x.dia)} · ${esc(usuarioNombre(x.x.userId))}${x.x.detalle && x.x.detalle.includes(' · ') ? ' · ' + esc(x.x.detalle.split(' · ').slice(1).join(' · ')) : ''}</div></div><b class="bad">${M.fmt$(x.x.monto)}</b></li>`
        : `<li><div class="grow"><b>Devolvió</b> <span class="muted small">${x.x.medio === 'sueldo' ? 'descontado del sueldo' : 'en efectivo'}</span><div class="muted small">${fechaCorta(x.dia)} · ${esc(usuarioNombre(x.x.userId))}${x.x.nota ? ' · ' + esc(x.x.nota) : ''}</div></div><b class="ok">−${M.fmt$(x.x.monto)}</b>${can('admin') ? `<button class="btn sm danger" data-act="borrarDevPrestamo" data-id="${x.x.id}" aria-label="Borrar">✕</button>` : ''}</li>`).join('')}</ul></div>`;
    }).join('') || '<div class="card muted">Sin movimientos.</div>'}
    ${can('admin') ? `<button class="btn ghost block" data-act="renombrarTrabajador" data-id="${id}">Cambiar nombre</button>` : ''}`;
  return { title: esc(t.nombre), html };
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
