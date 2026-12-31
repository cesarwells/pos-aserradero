// Préstamos y anticipos a trabajadores.
// - Prestar = salida de caja (motivo 'anticipo') con trabajadorId. Sale de la caja del día elegido.
// - Devolución (colección 'devprestamos'): en efectivo entra a la caja de ese día; descontada del sueldo no toca la caja.
// - El anticipo es un ADELANTO DEL SUELDO (no se devuelve; pedido del usuario 31-12): por mes, sueldo − anticipos = lo que falta pagarle.
//   Las devoluciones antiguas (si hay) solo restan a los anticipos del mes; ya no se anotan nuevas.
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, can, segDeudas, toast, done, openSheet, closeSheet, go, render, moneyInput, confirmSheet } from './ui.js';
import { AVISOS } from './notify.js';
import { fichaTrabajador, sueldosPeriodo } from './costos.js';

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
  const meses = [...new Set([mesDe(M.hoy()), ...DB.all('salidas').filter(s => s.motivo === 'anticipo' && s.trabajadorId).map(s => mesDe(s.dia))])].sort().reverse();
  const R = resumenMes(mes), verSueldo = can('admin');
  const tot = k => R.reduce((a, r) => a + (r[k] || 0), 0);
  const conSu = R.filter(r => r.sueldo != null);
  const html = `
    ${segDeudas('prestamos')}
    <div class="kpis"><div class="kpi"><div class="l">Anticipos de ${nombreMes(mes).split(' ')[0].toLowerCase()}</div><div class="v">${M.fmt$(tot('anticipos'))}</div></div>${verSueldo ? `<div class="kpi"><div class="l">Falta pagarles</div><div class="v warn">${conSu.length ? M.fmt$(conSu.reduce((a, r) => a + r.falta, 0)) : '—'}</div><div class="small muted">${conSu.length ? 'sueldo − anticipos' : 'falta anotar sueldos'}</div></div>` : ''}</div>
    <button class="btn primary block mb" data-act="prestar" style="min-height:60px">💸 Dar anticipo</button>
    <label>Mes</label><div class="chips mb">${meses.map(m => `<button class="${m === mes ? 'on' : ''}" data-act="prMes" data-v="${m}">${nombreMes(m)}</button>`).join('')}</div>
    <div class="card"><h2>${nombreMes(mes)}</h2>
      ${R.length ? `<div style="overflow-x:auto"><table class="t" style="font-size:.85rem"><thead><tr><th>Nombre</th>${verSueldo ? '<th class="n">Sueldo</th>' : ''}<th class="n">Anticipos</th>${verSueldo ? '<th class="n">Falta pagar</th>' : ''}</tr></thead><tbody>
        ${R.map(r => `<tr class="tap" data-act="go" data-to="trabajador" data-id="${r.t.id}"><td><b>${esc(r.t.nombre)}</b></td>${verSueldo ? `<td class="n">${r.sueldo != null ? M.fmt$(r.sueldo) : '<span class="muted">—</span>'}</td>` : ''}<td class="n bad">${M.fmt$(r.anticipos)}</td>${verSueldo ? `<td class="n"><b class="warn">${r.sueldo != null ? M.fmt$(r.falta) : '—'}</b></td>` : ''}</tr>`).join('')}
        <tr><td><b>Total</b></td>${verSueldo ? `<td class="n"><b>${M.fmt$(conSu.reduce((a, r) => a + r.sueldo, 0))}</b></td>` : ''}<td class="n bad"><b>${M.fmt$(tot('anticipos'))}</b></td>${verSueldo ? `<td class="n"><b>${M.fmt$(conSu.reduce((a, r) => a + r.falta, 0))}</b></td>` : ''}</tr>
      </tbody></table></div>
      <p class="muted small" style="margin:8px 0 0">El anticipo es un adelanto del sueldo: no se devuelve.${verSueldo ? ' "Falta pagar" = sueldo del mes − anticipos, lo que se le paga a fin de mes. Si sale "—", toca al trabajador y pon su sueldo.' : ''}</p>` : '<p class="muted">No hay anticipos este mes. Toca "Dar anticipo" para anotar uno.</p>'}
    </div>
    ${R.filter(r => r.movs.length).map(r => `<div class="card"><h2>${esc(r.t.nombre)}</h2><ul class="list">${r.movs.map(m => `<li><div class="grow"><b>${fechaCorta(m.dia)}</b> · ${m.tipo === 'p' ? 'Anticipo' : 'Devolvió' + (m.x.medio === 'sueldo' ? ' (del sueldo)' : '')}${m.nota ? `<div class="muted small">${esc(m.nota)}</div>` : ''}</div><b class="${m.tipo === 'p' ? 'bad' : 'ok'}">${m.tipo === 'p' ? '' : '−'}${M.fmt$(m.x.monto)}</b></li>`).join('')}</ul>${verSueldo && r.sueldo != null ? `<div class="row" style="margin-top:6px"><span class="grow muted">Sueldo ${M.fmt$(r.sueldo)} − anticipos ${M.fmt$(r.anticipos)}</span><b>Falta ${M.fmt$(r.falta)}</b></div>` : ''}</div>`).join('')}
    ${R.length ? `<button class="btn block" data-act="pdfPrestamos" data-v="${mes}" style="min-height:58px">📤 ${nombreMes(mes)} en PDF</button>` : ''}`;
  return { title: 'Anticipos a trabajadores', html };
};
ACT.prMes = d => { state.prMes = d.v; render(); };

// Por trabajador y mes: sueldo del mes completo, anticipos del mes (adelantos del sueldo, no se devuelven) y lo que falta pagarle
export function resumenMes(mes) {
  const [y, m] = mes.split('-').map(Number);
  const sus = sueldosPeriodo(mes + '-01', M.hoy(new Date(y, m, 0)), true);
  return DB.all('trabajadores').sort((a, b) => a.nombre.localeCompare(b.nombre)).map(t => {
    const pm = prestamosDe(t.id).filter(s => mesDe(s.dia) === mes), dm = devolucionesDe(t.id).filter(x => mesDe(x.dia) === mes);
    const anticipos = pm.reduce((a, s) => a + s.monto, 0) - dm.reduce((a, x) => a + x.monto, 0);
    const su = sus.find(x => x.t.id === t.id);
    const sueldo = su ? su.monto : null;
    const movs = [...pm.map(x => ({ tipo: 'p', dia: x.dia, ts: x.ts, x, nota: x.detalle && x.detalle.includes(' · ') ? x.detalle.split(' · ').slice(1).join(' · ') : '' })), ...dm.map(x => ({ tipo: 'd', dia: x.dia, ts: x.ts, x, nota: x.nota || '' }))].sort((a, b) => a.ts - b.ts);
    return { t, sueldo, anticipos, falta: sueldo != null ? sueldo - anticipos : null, movs };
  }).filter(r => r.movs.length || r.sueldo != null);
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
  const verSu = can('admin'), sv = r => r.sueldo != null ? M.fmt$(r.sueldo) : '-', fv = r => r.falta != null ? M.fmt$(r.falta) : '-';
  const tS = R.reduce((a, r) => a + (r.sueldo || 0), 0), tF = R.reduce((a, r) => a + (r.falta || 0), 0);
  doc.autoTable({ ...opts, startY: 37, head: [verSu ? ['Trabajador', 'Sueldo del mes', 'Anticipos', 'Falta pagar'] : ['Trabajador', 'Anticipos']], body: [...R.map(r => verSu ? [r.t.nombre, sv(r), M.fmt$(r.anticipos), fv(r)] : [r.t.nombre, M.fmt$(r.anticipos)]), verSu ? [{ content: 'Total', styles: { fontStyle: 'bold' } }, M.fmt$(tS), M.fmt$(tot('anticipos')), { content: M.fmt$(tF), styles: { fontStyle: 'bold' } }] : [{ content: 'Total', styles: { fontStyle: 'bold' } }, { content: M.fmt$(tot('anticipos')), styles: { fontStyle: 'bold' } }]], columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } } });
  let y = doc.lastAutoTable.finalY + 10;
  for (const r of R.filter(r => r.movs.length)) {
    if (y > 250) { doc.addPage(); y = 18; }
    doc.setTextColor(110, 63, 29); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(r.t.nombre, 14, y);
    doc.autoTable({ ...opts, startY: y + 3, head: [['Fecha', 'Qué', 'Nota', 'Monto']], body: [...r.movs.map(m => [m.dia.split('-').reverse().join('-'), m.tipo === 'p' ? 'Anticipo' : 'Devolvió' + (m.x.medio === 'sueldo' ? ' (del sueldo)' : ' (efectivo)'), m.nota, (m.tipo === 'p' ? '' : '-') + M.fmt$(m.x.monto)]), [{ content: 'Total anticipos', colSpan: 3, styles: { fontStyle: 'bold' } }, { content: M.fmt$(r.anticipos), styles: { fontStyle: 'bold' } }], ...(verSu && r.sueldo != null ? [[{ content: `Sueldo ${M.fmt$(r.sueldo)} - anticipos = falta pagar`, colSpan: 3, styles: { fontStyle: 'bold' } }, { content: M.fmt$(r.falta), styles: { fontStyle: 'bold' } }]] : [])], columnStyles: { 0: { cellWidth: 24 }, 3: { halign: 'right', cellWidth: 30 } } });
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
  const mesH = mesDe(M.hoy()), r = resumenMes(mesH).find(x => x.t.id === id) || { anticipos: 0, sueldo: null, falta: null };
  const mov = [
    ...prestamosDe(id).map(s => ({ dia: s.dia, ts: s.ts, tipo: 'p', x: s })),
    ...devolucionesDe(id).map(x => ({ dia: x.dia, ts: x.ts, tipo: 'd', x })),
  ].sort((a, b) => b.ts - a.ts);
  const porMes = {};
  for (const m of mov) (porMes[mesDe(m.dia)] = porMes[mesDe(m.dia)] || []).push(m);
  const html = `
    <div class="card center"><h2 style="margin:0">${esc(t.nombre)}</h2>
      <div class="muted mt">Anticipos de ${nombreMes(mesH).split(' ')[0].toLowerCase()}</div><div class="huge">${M.fmt$(r.anticipos)}</div>
      ${can('admin') ? (r.sueldo != null ? `<div class="mt">Sueldo del mes ${M.fmt$(r.sueldo)} − anticipos = <b class="warn">falta pagarle ${M.fmt$(r.falta)}</b></div>` : '<div class="muted small mt">Pon su sueldo abajo para saber cuánto falta pagarle.</div>') : ''}
      <button class="btn primary block mt" data-act="prestar" data-id="${id}">💸 Dar anticipo</button>
    </div>
    ${can('admin') ? fichaTrabajador(id) : ''}
    ${mov.length ? '<h2 style="margin:16px 4px 8px">💸 Anticipos</h2>' : ''}
    ${Object.keys(porMes).sort().reverse().map(m => {
      const l = porMes[m];
      const p = l.filter(x => x.tipo === 'p').reduce((a, x) => a + x.x.monto, 0), dv = l.filter(x => x.tipo === 'd').reduce((a, x) => a + x.x.monto, 0);
      return `<div class="card"><h2>${nombreMes(m)}</h2><p class="muted small" style="margin-top:0">Se le adelantó ${M.fmt$(p - dv)}</p><ul class="list">${l.map(x => x.tipo === 'p'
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
