// Costos fuera de la caja (Configuración → Costos). Sirven para sacar el precio costo de la madera.
// - Insumos (colección 'insumos'): cosas que se entregan a los trabajadores, con su precio (guante $1.500).
// - Entregas (colección 'entregas'): qué, cuántas, a quién y cuándo. Cada entrega guarda su precio,
//   así un cambio de precio después no cambia lo anterior.
// - Gastos de afuera (luz, agua, repuestos…): van a 'gastos' con medio 'afuera' (no tocan la caja).
// Nada de esto toca la caja, las ventas ni el informe de cierre. Sí suma en Egresos y en la meta
// del Reporte del mes (cada cosa una sola vez).
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, can, toast, done, openSheet, closeSheet, render, moneyInput, confirmSheet } from './ui.js';

const nombreT = id => DB.get('trabajadores', id)?.nombre || '';
const nombreMes = ym => { const [y, m] = ym.split('-').map(Number); const s = new Date(y, m - 1, 1).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const fechaCorta = dia => { const [y, m, d] = dia.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('es-CL'); };
const tsDe = dia => { if (dia === M.hoy()) return Date.now(); const [y, m, d] = dia.split('-').map(Number); return new Date(y, m - 1, d, 12, 0).getTime(); };
const insumos = () => DB.all('insumos').sort((a, b) => a.nombre.localeCompare(b.nombre));
export const gastosAfuera = () => DB.all('gastos').filter(g => g.medio === 'afuera');

function fechaOk(id) {
  const f = val(id) || M.hoy();
  if (f > M.hoy()) { toast('La fecha no puede ser después de hoy'); return null; }
  return f;
}

// ---------- Entregar insumo a un trabajador ----------
function entregaSheet(insumoId = null) {
  const ins = insumos();
  const ts = DB.all('trabajadores').sort((a, b) => a.nombre.localeCompare(b.nombre));
  const sel = insumoId || ins[0]?.id;
  openSheet('Entregar a un trabajador', `
    <label style="margin-top:0">¿Qué le pasaste?</label>
    <div class="chips" id="enI">${ins.map(x => `<button class="${x.id === sel ? 'on' : ''}" data-act="enIns" data-v="${x.id}" data-p="${x.precio || 0}" style="padding:12px 14px">${esc(x.nombre)}</button>`).join('')}</div>
    <input id="enNuevo" placeholder="${ins.length ? 'O escribe otra cosa (ej: lentes)' : 'Ej: guantes'}" autocomplete="off" style="margin-top:8px">
    <label>¿Cuántos?</label>
    <div class="qty"><button data-act="enMas" data-d="-1">−</button><input id="enCant" type="text" inputmode="decimal" value="1"><button data-act="enMas" data-d="1">+</button></div>
    <label>Precio de cada uno</label>${moneyInput('enPrecio', DB.get('insumos', sel)?.precio || '')}
    <label>¿A quién? <small>(opcional)</small></label>
    <div class="chips" id="enT">${ts.map(t => `<button data-act="chipT" data-v="${t.id}" style="padding:12px 14px">${esc(t.nombre)}</button>`).join('')}</div>
    <input id="enTNuevo" placeholder="${ts.length ? 'O escribe otro nombre' : 'Nombre del trabajador'}" autocomplete="off" style="margin-top:8px">
    <label>Fecha <small>(cámbiala si fue otro día)</small></label><input id="enFecha" type="date" value="${M.hoy()}" max="${M.hoy()}">
    <div class="total-line"><span>Costo</span><b id="enTot">$0</b></div>
    <button class="btn primary block" id="enOk" style="min-height:60px">Guardar entrega</button>`, {
    mount: el => {
      const upd = () => { el.querySelector('#enTot').textContent = M.fmt$(Math.round((num('enCant') || 0) * (num('enPrecio') || 0))); };
      state._enUpd = upd; upd();
      el.addEventListener('input', upd);
      el.querySelector('#enOk').addEventListener('click', () => {
        const cant = num('enCant'), precio = num('enPrecio') || 0;
        if (!(cant > 0)) return toast('Escribe cuántos');
        const nuevo = val('enNuevo').trim();
        let iid = el.querySelector('#enI .on')?.dataset.v || null;
        if (nuevo) {
          const ya = DB.all('insumos').find(x => x.nombre.toLowerCase() === nuevo.toLowerCase());
          iid = ya ? ya.id : DB.put('insumos', { nombre: nuevo, precio }).id;
        }
        if (!iid) return toast('Elige o escribe qué le pasaste');
        const dia = fechaOk('enFecha'); if (!dia) return;
        let tid = el.querySelector('#enT .on')?.dataset.v || null;
        const tn = val('enTNuevo').trim();
        if (tn) { const ya = DB.all('trabajadores').find(t => t.nombre.toLowerCase() === tn.toLowerCase()); tid = ya ? ya.id : DB.put('trabajadores', { nombre: tn, creado: Date.now() }).id; }
        const ins = DB.get('insumos', iid);
        if (precio && ins.precio !== precio) DB.put('insumos', { ...ins, precio }); // el último precio queda como sugerido
        DB.put('entregas', { ts: tsDe(dia), dia, insumoId: iid, nombre: ins.nombre, cantidad: cant, precio, total: Math.round(cant * precio), trabajadorId: tid, userId: state.user });
        closeSheet(); render(); done('Entrega anotada', `${M.fmtN(cant)} ${ins.nombre}${tid ? ' · ' + nombreT(tid) : ''} · ${M.fmt$(Math.round(cant * precio))}`);
      });
    },
  });
}
ACT.entregar = d => entregaSheet(d && d.id || null);
ACT.enIns = d => {
  document.querySelectorAll('#enI button').forEach(b => b.classList.toggle('on', b.dataset.v === d.v));
  const p = document.getElementById('enPrecio'); if (p) { p.value = Number(d.p) ? M.fmtN(Number(d.p)) : ''; }
  state._enUpd && state._enUpd();
};
ACT.chipT = d => { document.querySelectorAll('#enT button').forEach(b => b.classList.toggle('on', b.dataset.v === d.v && !b.classList.contains('on'))); };
ACT.enMas = d => { const i = document.getElementById('enCant'); i.value = M.fmtN(Math.max(1, (num('enCant') || 0) + Number(d.d))); state._enUpd && state._enUpd(); };
ACT.borrarEntrega = d => confirmSheet('¿Borrar esta entrega?', '', 'Borrar', () => { DB.remove('entregas', d.id); render(); }, true);

// ---------- Gasto pagado con plata de afuera ----------
function gastoAfueraSheet(pre = 'servicios') {
  M.cargarMotivos();
  const cats = Object.entries(M.MOTIVOS_SALIDA).filter(([, x]) => x.gasto !== false);
  openSheet('Gasto pagado por fuera', `
    <p class="muted small" style="margin-top:0">Para lo que se paga con plata que no es de la caja (luz, agua, repuestos…). No cambia la caja.</p>
    <label>¿Qué fue?</label>
    <div class="chips" id="gaC">${cats.map(([k, x]) => `<button class="${k === pre ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:12px 14px">${esc(x.nombre)}</button>`).join('')}</div>
    <label>¿Cuánto?</label>${moneyInput('gaMonto', '')}
    <label>Detalle <small>(opcional)</small></label><input id="gaDet" placeholder="Ej: cuenta de luz de diciembre">
    <label>Fecha</label><input id="gaFecha" type="date" value="${M.hoy()}" max="${M.hoy()}">
    <button class="btn primary block mt" id="gaOk" style="min-height:60px">Guardar gasto</button>`, {
    mount: el => el.querySelector('#gaOk').addEventListener('click', () => {
      const monto = num('gaMonto');
      if (!(monto > 0)) return toast('Escribe el monto');
      const dia = fechaOk('gaFecha'); if (!dia) return;
      const k = el.querySelector('#gaC .on')?.dataset.v || 'otro';
      DB.put('gastos', { ts: tsDe(dia), fecha: dia, catKey: k, categoria: M.MOTIVOS_SALIDA[k].nombre, monto, detalle: val('gaDet'), medio: 'afuera', userId: state.user });
      closeSheet(); render(); done('Gasto anotado', `${M.MOTIVOS_SALIDA[k].nombre} · ${M.fmt$(monto)}`);
    }),
  });
}
ACT.gastoAfuera = d => gastoAfueraSheet(d && d.v || 'servicios');
ACT.borrarGastoAfuera = d => confirmSheet('¿Borrar este gasto?', '', 'Borrar', () => { DB.remove('gastos', d.id); render(); }, true);

// ---------- Lista de insumos y precios ----------
function insumoSheet(x) {
  openSheet(x ? 'Cambiar insumo' : 'Nuevo insumo', `
    <label style="margin-top:0">Nombre</label><input id="isN" value="${esc(x?.nombre || '')}" placeholder="Ej: Guantes" autocomplete="off">
    <label>Precio de cada uno</label>${moneyInput('isP', x?.precio || '')}
    <p class="muted small">Cambiar el precio no cambia las entregas ya anotadas.</p>
    <div class="btns">${x ? `<button class="btn danger" data-act="borrarInsumo" data-id="${x.id}">Borrar</button>` : ''}<button class="btn primary" id="isOk" style="flex:1.5">Guardar</button></div>`, {
    focus: 'isN',
    mount: el => el.querySelector('#isOk').addEventListener('click', () => {
      const nombre = val('isN').trim(); if (!nombre) return toast('Escribe el nombre');
      DB.put('insumos', { ...(x || {}), nombre, precio: num('isP') || 0 });
      closeSheet(); render(); toast('Guardado');
    }),
  });
}
ACT.insumo = d => insumoSheet(d && d.id ? DB.get('insumos', d.id) : null);
ACT.borrarInsumo = d => confirmSheet('¿Borrar de la lista?', 'Las entregas ya anotadas no cambian.', 'Borrar', () => { DB.remove('insumos', d.id); closeSheet(); render(); }, true);
ACT.coMes = d => { state.coMes = d.v; render(); };

// ---------- Sueldos (por día o por mes) ----------
// El sueldo se guarda en el trabajador: { tipo: 'dia'|'mes', monto, dias: [1..5] (0 = domingo), desde }.
// Faltas (colección 'faltas'): días que no vino; se descuentan a los que ganan por día.
const DIAS = [[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']];
const DIAS_N = { 1: 'lunes', 2: 'martes', 3: 'miércoles', 4: 'jueves', 5: 'viernes', 6: 'sábado', 0: 'domingo' };
const diaTxt = ds => { const k = [...ds].sort((a, b) => ((a || 7) - (b || 7))); return k.join() === '1,2,3,4,5' ? 'lunes a viernes' : k.join() === '1,2,3,4,5,6' ? 'lunes a sábado' : k.map(d => DIAS_N[d]).join(', '); };
const fecha = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const conSueldo = () => DB.all('trabajadores').filter(t => t.sueldo && t.sueldo.monto > 0).sort((a, b) => a.nombre.localeCompare(b.nombre));
// Lo que corresponde pagar a cada trabajador entre dos fechas (sin pasar de hoy)
export function sueldosPeriodo(desde, hasta, completo = false) {
  const hoy = M.hoy(), fin = hasta > hoy && !completo ? hoy : hasta;
  const faltas = DB.all('faltas');
  return conSueldo().map(t => {
    const sd = t.sueldo, ini = sd.desde && sd.desde > desde ? sd.desde : desde;
    let dias = 0, falt = 0, monto = 0;
    if (ini <= fin) {
      for (let d = fecha(ini); M.hoy(d) <= fin; d.setDate(d.getDate() + 1)) {
        const k = M.hoy(d);
        if (sd.tipo === 'mes') { monto += sd.monto / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); continue; }
        if (!(sd.dias || [1, 2, 3, 4, 5]).includes(d.getDay())) continue;
        if (faltas.some(f => f.trabajadorId === t.id && f.dia === k)) { falt++; continue; }
        dias++;
      }
      if (sd.tipo !== 'mes') monto = dias * sd.monto;
    }
    return { t, dias, faltas: falt, monto: Math.round(monto) };
  });
}
// Sueldos ya anotados como egreso (de la caja o por transferencia): no se cuentan dos veces
export function sueldosEnEgresos(desde, hasta) {
  return DB.all('salidas').filter(s => s.motivo === 'sueldos' && s.dia >= desde && s.dia <= hasta).reduce((a, s) => a + s.monto, 0)
    + DB.all('gastos').filter(g => g.catKey === 'sueldos' && g.fecha >= desde && g.fecha <= hasta).reduce((a, g) => a + g.monto, 0);
}
function sueldoSheet(t) {
  const sd = t?.sueldo || { tipo: 'dia', dias: [1, 2, 3, 4, 5], desde: M.hoy().slice(0, 8) + '01' };
  openSheet(t ? 'Sueldo de ' + esc(t.nombre) : 'Trabajador con sueldo', `
    ${t ? '' : `<label style="margin-top:0">Nombre</label><input id="suN" placeholder="Ej: Pedro" autocomplete="off">`}
    <label${t ? ' style="margin-top:0"' : ''}>¿Cómo se le paga?</label>
    <div class="chips" id="suT"><button class="${sd.tipo !== 'mes' ? 'on' : ''}" data-act="chip" data-v="dia" style="padding:12px 16px">Por día</button><button class="${sd.tipo === 'mes' ? 'on' : ''}" data-act="chip" data-v="mes" style="padding:12px 16px">Por mes</button></div>
    <label>¿Cuánto?</label>${moneyInput('suM', sd.monto || '')}
    <label>¿Qué días trabaja?</label>
    <div class="chips" id="suD">${DIAS.map(([d, n]) => `<button class="${(sd.dias || []).includes(d) ? 'on' : ''}" data-act="suDia" data-v="${d}" style="min-width:48px;padding:12px">${n}</button>`).join('')}</div>
    <label>Contar desde</label><input id="suDesde" type="date" value="${sd.desde || M.hoy()}">
    <p class="muted small">Si falta un día, anótalo con "Anotar falta" y se descuenta (en los que ganan por día).</p>
    <div class="btns">${t && t.sueldo ? `<button class="btn danger" data-act="quitarSueldo" data-id="${t.id}">Quitar sueldo</button>` : ''}<button class="btn primary" id="suOk" style="flex:1.5">Guardar</button></div>`, {
    focus: t ? 'suM' : 'suN',
    mount: el => el.querySelector('#suOk').addEventListener('click', () => {
      const monto = num('suM'); if (!(monto > 0)) return toast('Escribe cuánto gana');
      const dias = [...el.querySelectorAll('#suD .on')].map(b => Number(b.dataset.v));
      const tipo = el.querySelector('#suT .on')?.dataset.v || 'dia';
      if (tipo === 'dia' && !dias.length) return toast('Elige los días que trabaja');
      const sueldo = { tipo, monto, dias, desde: val('suDesde') || M.hoy() };
      if (t) DB.put('trabajadores', { ...t, sueldo });
      else {
        const n = val('suN').trim(); if (!n) return toast('Escribe el nombre');
        const ya = DB.all('trabajadores').find(x => x.nombre.toLowerCase() === n.toLowerCase());
        DB.put('trabajadores', ya ? { ...ya, sueldo } : { nombre: n, creado: Date.now(), sueldo });
      }
      closeSheet(); render(); toast('Sueldo guardado');
    }),
  });
}
ACT.sueldo = d => sueldoSheet(d && d.id ? DB.get('trabajadores', d.id) : null);
ACT.suDia = d => { const b = document.querySelector(`#suD button[data-v="${d.v}"]`); b && b.classList.toggle('on'); };
ACT.quitarSueldo = d => confirmSheet('¿Quitar el sueldo?', 'Deja de sumarse en los costos. El trabajador y sus anticipos no cambian.', 'Quitar', () => { const t = DB.get('trabajadores', d.id); const { sueldo, ...resto } = t; DB.put('trabajadores', resto); closeSheet(); render(); }, true);
ACT.falta = d => {
  const ts = conSueldo();
  if (!ts.length) return toast('Primero agrega un trabajador con sueldo');
  const sel = d && d.id || (ts.length === 1 ? ts[0].id : null);
  openSheet('Anotar falta', `
    <label style="margin-top:0">¿Quién faltó?</label>
    <div class="chips" id="faT">${ts.map(t => `<button class="${t.id === sel ? 'on' : ''}" data-act="chip" data-v="${t.id}" style="padding:12px 14px">${esc(t.nombre)}</button>`).join('')}</div>
    <label>¿Qué día?</label><input id="faD" type="date" value="${M.hoy()}" max="${M.hoy()}">
    <label>Nota <small>(opcional)</small></label><input id="faN" placeholder="Ej: enfermo, lluvia">
    <button class="btn primary block mt" id="faOk" style="min-height:60px">Guardar falta</button>`, {
    mount: el => el.querySelector('#faOk').addEventListener('click', () => {
      const tid = el.querySelector('#faT .on')?.dataset.v; if (!tid) return toast('Elige quién faltó');
      const dia = fechaOk('faD'); if (!dia) return;
      if (DB.all('faltas').some(f => f.trabajadorId === tid && f.dia === dia)) return toast('Esa falta ya está anotada');
      DB.put('faltas', { trabajadorId: tid, dia, nota: val('faN'), ts: Date.now(), userId: state.user });
      closeSheet(); render(); done('Falta anotada', `${nombreT(tid)} · ${fechaCorta(dia)}`);
    }),
  });
};
ACT.borrarFalta = d => confirmSheet('¿Borrar esta falta?', 'Ese día vuelve a contarse como trabajado.', 'Borrar', () => { DB.remove('faltas', d.id); render(); }, true);

// ---------- Grupos: Panas (repuestos y arreglos) e Implementos ----------
// Junta lo de la caja (salidas), lo pagado por otro medio o por fuera (gastos) y las entregas. Cada registro una sola vez.
const GRUPOS = { panas: ['panas', 'repuestos'], implementos: ['implementos'] };
function delGrupo(g, desde, hasta) {
  const ks = GRUPOS[g], r = [];
  for (const s of DB.all('salidas')) if (ks.includes(s.motivo) && s.dia >= desde && s.dia <= hasta && !s.compraId) r.push({ ts: s.ts, dia: s.dia, que: M.MOTIVOS_SALIDA[s.motivo].nombre, det: s.detalle || '', monto: s.monto, de: 'de la caja' });
  for (const x of DB.all('gastos')) if (ks.includes(x.catKey) && x.fecha >= desde && x.fecha <= hasta) r.push({ ts: x.ts || 0, dia: x.fecha, que: M.MOTIVOS_SALIDA[x.catKey].nombre, det: x.detalle || '', monto: x.monto, de: x.medio === 'afuera' ? 'plata de afuera' : 'transferencia u otro' });
  if (g === 'implementos') for (const x of DB.all('entregas')) if (x.dia >= desde && x.dia <= hasta) r.push({ ts: x.ts, dia: x.dia, que: `${M.fmtN(x.cantidad)} ${x.nombre}`, det: x.trabajadorId ? nombreT(x.trabajadorId) : '', monto: x.total, de: 'entregado' });
  return r.sort((a, b) => b.ts - a.ts);
}
function grupoCard(g, titulo, sub, mes, desde, hasta, boton) {
  const xs = delGrupo(g, desde, hasta), t = xs.reduce((a, x) => a + x.monto, 0);
  return `<div class="card"><div class="row"><div class="grow"><h2 style="margin:0">${titulo}</h2><div class="muted small">${sub}</div></div><b class="bad" style="font-size:1.3rem">${M.fmt$(t)}</b></div>
    ${xs.length ? `<details class="mt"><summary style="cursor:pointer;font-weight:600">Ver detalle (${xs.length})</summary><ul class="list">${xs.map(x => `<li><div class="grow"><b>${fechaCorta(x.dia)}</b> · ${esc(x.que)}<div class="muted small">${[x.det, x.de].filter(Boolean).map(esc).join(' · ')}</div></div><b>${M.fmt$(x.monto)}</b></li>`).join('')}</ul></details>` : `<p class="muted small" style="margin:6px 0 0">Nada en ${nombreMes(mes)}.</p>`}
    ${boton}</div>`;
}

// ---------- Todo lo de un trabajador (se muestra en su ficha) ----------
export function fichaTrabajador(id) {
  const t = DB.get('trabajadores', id); if (!t) return '';
  const mes = M.hoy().slice(0, 7), [y, m] = mes.split('-').map(Number);
  const su = t.sueldo && t.sueldo.monto > 0 ? sueldosPeriodo(mes + '-01', M.hoy(new Date(y, m, 0))).find(x => x.t.id === id) : null;
  const faltas = DB.all('faltas').filter(f => f.trabajadorId === id).sort((a, b) => a.dia < b.dia ? 1 : -1);
  const ent = DB.all('entregas').filter(x => x.trabajadorId === id).sort((a, b) => b.ts - a.ts);
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">💼 Sueldo</h2><button class="btn sm" data-act="sueldo" data-id="${id}">${su ? 'Cambiar' : '＋ Poner sueldo'}</button></div>
      ${su ? `<p style="margin:8px 0 0">${t.sueldo.tipo === 'mes' ? `${M.fmt$(t.sueldo.monto)} al mes` : `${M.fmt$(t.sueldo.monto)} por día · ${diaTxt(t.sueldo.dias || [])}`}</p><p class="muted small" style="margin:4px 0 0">${nombreMes(mes)}: ${t.sueldo.tipo === 'mes' ? '' : `${su.dias} días trabajados${su.faltas ? `, ${su.faltas} ${su.faltas === 1 ? 'falta' : 'faltas'}` : ''} · `}<b>${M.fmt$(su.monto)}</b> hasta hoy</p>` : '<p class="muted small" style="margin:6px 0 0">Sin sueldo anotado.</p>'}
    </div>
    <div class="btns mb"><button class="btn" data-act="falta" data-id="${id}" style="flex:1">🚫 Anotar falta</button><button class="btn" data-act="entregarA" data-id="${id}" style="flex:1">🧤 Entregarle algo</button></div>
    ${faltas.length ? `<div class="card"><h2>🚫 Faltas (${faltas.length})</h2><ul class="list">${faltas.slice(0, 30).map(f => `<li><div class="grow"><b>${fechaCorta(f.dia)}</b>${f.nota ? ` · <span class="muted">${esc(f.nota)}</span>` : ''}</div><button class="btn sm danger" data-act="borrarFalta" data-id="${f.id}" aria-label="Borrar">✕</button></li>`).join('')}</ul></div>` : ''}
    ${ent.length ? `<div class="card"><h2>🧤 Le entregamos</h2><ul class="list">${ent.slice(0, 30).map(x => `<li><div class="grow"><b>${fechaCorta(x.dia)}</b> · ${M.fmtN(x.cantidad)} ${esc(x.nombre)}</div><b>${M.fmt$(x.total)}</b><button class="btn sm danger" data-act="borrarEntrega" data-id="${x.id}" aria-label="Borrar">✕</button></li>`).join('')}</ul></div>` : ''}`;
}
ACT.entregarA = d => { entregaSheet(null); setTimeout(() => { const b = document.querySelector(`#enT button[data-v="${d.id}"]`); if (b) b.classList.add('on'); }, 0); };

// ---------- Trabajadores: todo junto (Configuración → Finanzas → Trabajadores) ----------
SCREENS.trabajadores = () => {
  if (!can('admin')) return { title: 'Trabajadores', html: '' };
  const ts = DB.all('trabajadores').sort((a, b) => a.nombre.localeCompare(b.nombre));
  const mes = M.hoy().slice(0, 7), [y, m] = mes.split('-').map(Number);
  const sus = sueldosPeriodo(mes + '-01', M.hoy(new Date(y, m, 0)));
  const deuda = id => DB.all('salidas').filter(s => s.motivo === 'anticipo' && s.trabajadorId === id && (s.dia || '').startsWith(mes)).reduce((a, s) => a + s.monto, 0) - DB.all('devprestamos').filter(x => x.trabajadorId === id && (x.dia || '').startsWith(mes)).reduce((a, x) => a + x.monto, 0);
  const html = `
    <p class="muted small" style="margin:0 4px 10px">Todo lo de cada trabajador: anticipos, sueldo, faltas y lo que se le entrega. Toca uno para ver todo lo suyo.</p>
    <div class="movgrid mb">
      <button class="btn primary" data-act="prestar">💸 Dar anticipo</button>
      <button class="btn" data-act="falta">🚫 Anotar falta</button>
      <button class="btn" data-act="entregar">🧤 Entregar algo</button>
    </div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Trabajadores</h2><button class="btn sm primary" data-act="sueldo">＋ Agregar</button></div>
      <ul class="list mt">${ts.length ? ts.map(t => { const su = sus.find(x => x.t.id === t.id), dbt = deuda(t.id); return `<li class="tap" data-act="go" data-to="trabajador" data-id="${t.id}"><div class="grow"><b>${esc(t.nombre)}</b><div class="muted small">${su ? `${t.sueldo.tipo === 'mes' ? M.fmt$(t.sueldo.monto) + ' al mes' : M.fmt$(t.sueldo.monto) + ' por día'} · este mes ${M.fmt$(su.monto)}${su.faltas ? ` · ${su.faltas} ${su.faltas === 1 ? 'falta' : 'faltas'}` : ''}` : 'sin sueldo anotado'}</div></div>${dbt > 0 ? `<span class="pill">anticipos ${M.fmt$(dbt)}</span>` : ''}</li>`; }).join('') : '<li class="muted">Toca "＋ Agregar" para anotar al primero.</li>'}</ul></div>
    <button class="btn ghost block" data-act="go" data-to="prestamos">📄 Anticipos y lo que falta pagarles (y PDF)</button>`;
  return { title: 'Trabajadores', html };
};

// ---------- Finanzas: todo lo de plata en un solo lugar (Configuración → Finanzas) ----------
SCREENS.finanzas = () => {
  if (!can('admin')) return { title: 'Finanzas', html: '' };
  const hoy = M.hoy(), mes = hoy.slice(0, 7);
  const vend = DB.all('ventas').filter(v => !v.anulada && v.dia >= mes + '-01' && v.dia <= hoy).reduce((a, v) => a + v.total, 0);
  const it = (to, ic, n, sub) => `<button data-act="go" data-to="${to}"><span class="ic">${ic}</span>${n}<small>${sub}</small></button>`;
  const html = `
    <div class="kpis"><div class="kpi"><div class="l">Vendido en ${nombreMes(mes).split(' ')[0].toLowerCase()}</div><div class="v">${M.fmt$(vend)}</div></div>
      <div class="kpi"><div class="l">Trabajadores</div><div class="v">${DB.all('trabajadores').length}</div></div></div>
    <h2 style="margin:14px 4px 8px">Resultados</h2>
    <div class="menu">${it('mes', '📅', 'Reporte del mes', 'Meta, resultado y gastos')}${it('reportes', '📊', 'Reportes de ventas', 'Semana, mes, pulgadas')}${it('movimientos', '🧮', 'Entradas y salidas', 'Toda la plata que entra y sale')}</div>
    <h2 style="margin:14px 4px 8px">Gente</h2>
    <div class="menu">${it('trabajadores', '👷', 'Trabajadores', 'Anticipos, sueldos, faltas, guantes')}</div>
    <h2 style="margin:14px 4px 8px">Gastos</h2>
    <div class="menu">${it('egresos', '💸', 'Egresos', 'Lo que sale de la caja y otros pagos')}${it('costos', '🔧', 'Gastos de afuera, panas e implementos', 'Luz, agua, repuestos, guantes')}${it('compras', '🌲', 'Camionadas de madera', 'm³ y costo por m³')}</div>
    <h2 style="margin:14px 4px 8px">Precios</h2>
    <div class="menu">${it('productos', '💰', 'Precio costo', 'Costo por pulgada y ganancia por producto')}</div>`;
  return { title: 'Finanzas', html };
};

// ---------- Pantalla ----------
SCREENS.costos = () => {
  if (!can('admin')) return { title: 'Costos', html: '' };
  const hoy = M.hoy().slice(0, 7);
  const mes = state.coMes || hoy;
  const ent = DB.all('entregas'), gas = gastosAfuera();
  const mesG = g => (g.fecha || '').slice(0, 7);
  const meses = [...new Set([hoy, ...ent.map(x => x.dia.slice(0, 7)), ...gas.map(mesG)])].sort().reverse().slice(0, 12);
  const eM = ent.filter(x => x.dia.slice(0, 7) === mes), gM = gas.filter(g => mesG(g) === mes);
  const [y0, m0] = mes.split('-').map(Number);
  const desde = mes + '-01', hasta = M.hoy(new Date(y0, m0, 0));
  const sus = sueldosPeriodo(desde, hasta), tSu = sus.reduce((a, x) => a + x.monto, 0);
  const suEg = sueldosEnEgresos(desde, hasta), tSuExtra = Math.max(0, tSu - suEg);
  const faltasMes = DB.all('faltas').filter(f => f.dia.slice(0, 7) === mes).sort((a, b) => a.dia < b.dia ? 1 : -1);
  const tE = eM.reduce((a, x) => a + x.total, 0), tGa = gM.reduce((a, x) => a + x.monto, 0), tot = tE + tGa + tSuExtra;
  // Promedio mensual: meses que tienen algo anotado
  const porMes = {};
  for (const x of ent) porMes[x.dia.slice(0, 7)] = (porMes[x.dia.slice(0, 7)] || 0) + x.total;
  for (const g of gas) porMes[mesG(g)] = (porMes[mesG(g)] || 0) + g.monto;
  for (const m of Object.keys(porMes)) { const [yy, mm] = m.split('-').map(Number); const d1 = m + '-01', d2 = M.hoy(new Date(yy, mm, 0)); porMes[m] += Math.max(0, sueldosPeriodo(d1, d2).reduce((a, x) => a + x.monto, 0) - sueldosEnEgresos(d1, d2)); }
  if (tSuExtra && !porMes[mes]) porMes[mes] = tot;
  const mesesCon = Object.keys(porMes).length;
  const prom = mesesCon ? Math.round(Object.values(porMes).reduce((a, b) => a + b, 0) / mesesCon) : 0;
  // Por cosa y por trabajador
  const porCosa = {}, porT = {};
  for (const x of eM) {
    const c = porCosa[x.nombre] ||= { n: 0, total: 0 }; c.n += x.cantidad; c.total += x.total;
    const k = x.trabajadorId ? nombreT(x.trabajadorId) : 'Sin trabajador';
    const t = porT[k] ||= {}; t[x.nombre] = (t[x.nombre] || 0) + x.cantidad; t._total = (t._total || 0) + x.total;
  }
  const porCat = {};
  for (const g of gM) { const k = M.MOTIVOS_SALIDA[g.catKey]?.nombre || g.categoria || 'Otro'; porCat[k] = (porCat[k] || 0) + g.monto; }
  // Precio promedio de cada insumo (de todas sus entregas)
  const promIns = id => { const xs = ent.filter(x => x.insumoId === id); const n = xs.reduce((a, x) => a + x.cantidad, 0); return n ? Math.round(xs.reduce((a, x) => a + x.total, 0) / n) : 0; };
  const movs = [...eM.map(x => ({ ts: x.ts, html: `<li><div class="grow"><b>${fechaCorta(x.dia)}</b> · ${M.fmtN(x.cantidad)} ${esc(x.nombre)}${x.trabajadorId ? ` <span class="muted">→ ${esc(nombreT(x.trabajadorId))}</span>` : ''}<div class="muted small">${M.fmt$(x.precio)} c/u</div></div><b>${M.fmt$(x.total)}</b><button class="btn sm danger" data-act="borrarEntrega" data-id="${x.id}" aria-label="Borrar">✕</button></li>` })),
    ...gM.map(g => ({ ts: g.ts || 0, html: `<li><div class="grow"><b>${fechaCorta(g.fecha)}</b> · ${esc(M.MOTIVOS_SALIDA[g.catKey]?.nombre || g.categoria || 'Gasto')}${g.detalle ? `<div class="muted small">${esc(g.detalle)}</div>` : ''}</div><b>${M.fmt$(g.monto)}</b><button class="btn sm danger" data-act="borrarGastoAfuera" data-id="${g.id}" aria-label="Borrar">✕</button></li>` }))].sort((a, b) => b.ts - a.ts);
  const ins = insumos();
  const html = `
    <p class="muted small" style="margin:0 4px 10px">Lo que se paga con plata que <b>no sale de la caja</b>. No cambia la caja ni las ventas. Sirve para sacar el precio costo de la madera. (Lo que sale de la caja se anota en <b>Egresos</b>.)</p>
    <div class="chips mb">${meses.map(m => `<button class="${m === mes ? 'on' : ''}" data-act="coMes" data-v="${m}">${nombreMes(m)}</button>`).join('')}</div>
    <div class="kpis">
      <div class="kpi"><div class="l">Costos del mes</div><div class="v bad">${M.fmt$(tot)}</div><div class="small muted">Sueldos ${M.fmt$(tSuExtra)} · entregas ${M.fmt$(tE)} · gastos ${M.fmt$(tGa)}</div></div>
      <div class="kpi"><div class="l">Promedio por mes</div><div class="v">${M.fmt$(prom)}</div><div class="small muted">${mesesCon ? `de ${mesesCon} ${mesesCon === 1 ? 'mes' : 'meses'} anotados` : 'aún sin datos'}</div></div>
    </div>
    <div class="btns mb"><button class="btn primary" data-act="entregar" style="flex:1;min-height:64px">🧤 Entregar a trabajador</button><button class="btn" data-act="gastoAfuera" style="flex:1;min-height:64px">🧾 Gasto pagado por fuera</button></div>
    ${grupoCard('panas', '🔧 Panas', 'Repuestos y arreglos de máquinas (de la caja y de afuera)', mes, desde, hasta, '<button class="btn block mt" data-act="gastoAfuera" data-v="panas">＋ Anotar pana pagada por fuera</button>')}
    ${grupoCard('implementos', '🧤 Implementos', 'Guantes y cosas que se entregan a los trabajadores', mes, desde, hasta, '<button class="btn block mt" data-act="entregar">＋ Entregar a trabajador</button>')}
    <p class="muted small" style="margin:-4px 4px 12px">Si la pana se pagó con plata de la caja, anótala en Egresos como "Panas" o "Repuestos": aparece aquí sola, una sola vez.</p>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">💼 Sueldos de ${nombreMes(mes)}</h2><button class="btn sm primary" data-act="sueldo">＋ Agregar</button></div>
      <ul class="list mt">${sus.length ? sus.map(x => `<li class="tap" data-act="sueldo" data-id="${x.t.id}"><div class="grow"><b>${esc(x.t.nombre)}</b><div class="muted small">${x.t.sueldo.tipo === 'mes' ? `${M.fmt$(x.t.sueldo.monto)} al mes` : `${M.fmt$(x.t.sueldo.monto)} por día · ${diaTxt(x.t.sueldo.dias || [])} · ${x.dias} ${x.dias === 1 ? 'día' : 'días'}${x.faltas ? ` (${x.faltas} ${x.faltas === 1 ? 'falta' : 'faltas'})` : ''}`}</div></div><b>${M.fmt$(x.monto)}</b></li>`).join('') : '<li class="muted">Agrega a cada trabajador con lo que gana por día o por mes.</li>'}</ul>
      ${sus.length ? `<div class="row" style="margin-top:6px"><span class="grow muted">Total sueldos${mes === hoy ? ' hasta hoy' : ''}</span><b>${M.fmt$(tSu)}</b></div>` : ''}
      ${suEg ? `<p class="small muted" style="margin:6px 0 0">${M.fmt$(suEg)} ya están anotados como egreso de sueldos: no se cuentan dos veces.</p>` : ''}
      ${sus.length ? `<button class="btn block mt" data-act="falta">🚫 Anotar falta</button>` : ''}
      ${faltasMes.length ? `<details class="mt"><summary style="cursor:pointer;font-weight:600">Faltas del mes (${faltasMes.length})</summary><ul class="list">${faltasMes.map(f => `<li><div class="grow"><b>${fechaCorta(f.dia)}</b> · ${esc(nombreT(f.trabajadorId))}${f.nota ? `<div class="muted small">${esc(f.nota)}</div>` : ''}</div><button class="btn sm danger" data-act="borrarFalta" data-id="${f.id}" aria-label="Borrar">✕</button></li>`).join('')}</ul></details>` : ''}
    </div>
    ${Object.keys(porCosa).length ? `<div class="card"><h2>Lo entregado en ${nombreMes(mes)}</h2><table class="t"><tbody>${Object.entries(porCosa).sort((a, b) => b[1].total - a[1].total).map(([k, c]) => `<tr><td><b>${esc(k)}</b> <span class="muted small">× ${M.fmtN(c.n)}</span></td><td class="n">${M.fmt$(c.total)}</td></tr>`).join('')}</tbody></table></div>
    <div class="card"><h2>Por trabajador</h2><ul class="list">${Object.entries(porT).sort((a, b) => b[1]._total - a[1]._total).map(([k, t]) => `<li><div class="grow"><b>${esc(k)}</b><div class="muted small">${Object.entries(t).filter(([n]) => n !== '_total').map(([n, c]) => `${M.fmtN(c)} ${esc(n)}`).join(' · ')}</div></div><b>${M.fmt$(t._total)}</b></li>`).join('')}</ul></div>` : ''}
    ${Object.keys(porCat).length ? `<div class="card"><h2>Gastos pagados por fuera</h2><table class="t"><tbody>${Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${M.fmt$(v)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="card"><h2>Anotado en ${nombreMes(mes)}</h2><ul class="list">${movs.length ? movs.map(x => x.html).join('') : '<li class="muted">Nada anotado este mes.</li>'}</ul></div>
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">Lista de cosas y precios</h2><button class="btn sm primary" data-act="insumo">＋ Agregar</button></div>
      <ul class="list mt">${ins.length ? ins.map(x => { const pr = promIns(x.id); return `<li class="tap" data-act="insumo" data-id="${x.id}"><div class="grow"><b>${esc(x.nombre)}</b>${pr && pr !== x.precio ? `<div class="muted small">promedio pagado ${M.fmt$(pr)}</div>` : ''}</div><b>${M.fmt$(x.precio || 0)}</b><button class="btn sm" data-act="entregar" data-id="${x.id}">Entregar</button></li>`; }).join('') : '<li class="muted">Agrega lo que les pasas a los trabajadores (guantes, lentes, etc.) con su precio.</li>'}</ul></div>`;
  return { title: 'Gastos de afuera', html };
};
