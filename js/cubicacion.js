// Cubicación de trozos: se cuenta cada trozo por su diámetro (como las rayitas
// del cuaderno) y la app saca los metros cúbicos con la tabla de cada largo.
// Se guarda como una carpeta: cliente → año → fecha. Solo administradores.
import * as DB from './db.js';
import * as M from './model.js';
import { state, SCREENS, ACT, esc, val, num, can, toast, openSheet, closeSheet, go, render, moneyInput, confirmSheet, copy } from './ui.js';

const sinPermiso = { title: 'Cubicación', html: '<div class="card">No disponible.</div>' };
const LARGOS_CUB = ['3,20', '4,10', '5,10'];
const largoNum = L => parseFloat(String(L).replace(',', '.'));
// Tabla de la planilla del aserradero (3,20 m). Para otros largos se parte con
// la misma regla de la planilla (diámetro² × largo) hasta tener la tabla real.
const TABLA_320 = { 10: 0.032, 12: 0.046, 14: 0.063, 16: 0.082, 18: 0.104, 20: 0.128, 22: 0.155, 24: 0.184, 26: 0.216, 28: 0.251, 30: 0.288, 32: 0.328, 34: 0.37, 36: 0.415, 38: 0.462, 40: 0.512, 42: 0.564, 44: 0.62, 46: 0.677, 48: 0.737, 50: 0.8, 52: 0.865, 54: 0.933, 56: 1.004, 58: 1.076, 60: 1.152 };
// La planilla cubica el 4,10 como 4,00 m y el 5,10 como 5,00 m
const LARGO_CUBICADO = { '3,20': 3.2, '4,10': 4, '5,10': 5 };
const formula = (d, L) => Math.round((d / 100) ** 2 * (LARGO_CUBICADO[L] || largoNum(L)) * 1000) / 1000;
const HASTA = 80; // diámetros de más de 60 sí se usan (usuario 29-12); se calculan con la misma regla
function tablaFormula(L, hasta = HASTA) { const t = {}; for (let d = 10; d <= hasta; d += 2) t[d] = formula(d, L); return t; }

// El Excel traía 58 = 1,016 y 12 = 0,057, errores de tipeo: la regla JAS da 1,076 y 0,046 (corregido 29-12)
const MAL_320 = { 58: [1.016, 1.076], 12: [0.057, 0.046] };
const corregir = (tabla, conteo = null) => { let t = tabla; for (const [d, [mal, bien]] of Object.entries(MAL_320)) if (t && t[d] === mal && !(conteo && conteo[d])) t = { ...t, [d]: bien }; return t; };
export function tablas() {
  const c = DB.get('config', 'config') || {};
  const t = { ...(c.cubTablas || {}) };
  if (t['3,20'] && t['3,20'].valores) t['3,20'] = { ...t['3,20'], valores: corregir(t['3,20'].valores) };
  return {
    '3,20': t['3,20'] || { valores: { ...tablaFormula('3,20'), ...TABLA_320 }, confirmada: true },
    '4,10': t['4,10'] || { valores: tablaFormula('4,10'), confirmada: true }, // planilla pestaña 4,00
    // Tabla de la planilla (pestaña 5,00): 10–54 cm; 56–60 con la misma regla
    '5,10': t['5,10'] || { valores: tablaFormula('5,10'), confirmada: true },
    ...Object.fromEntries(Object.entries(t).filter(([k]) => !LARGOS_CUB.includes(k))),
  };
}
const m3 = v => (Math.round(v * 1000) / 1000).toLocaleString('es-CL', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
// 10 y 12 no se usan (usuario 29-12): no salen como botón, salvo que esa cubicación ya tenga trozos de esa medida
const NO_USADOS = new Set([10, 12]);
const tablaActual = L => { const t = tablas()[L]; const v = t ? t.valores : {}; return { ...tablaFormula(L), ...v }; };
const diametros = c => [...new Set([...Object.keys(c.tabla), ...Object.keys(tablaActual(c.largo))].map(Number))].filter(d => !NO_USADOS.has(d) || (c.conteo || {})[d]).sort((a, b) => a - b);
// Agrega a la tabla de la cubicación las medidas que le falten (no cambia las que ya tenía)
const conTabla = c => ({ ...c, tabla: { ...tablaActual(c.largo), ...c.tabla } });
export function totales(c) {
  let trozos = 0, vol = 0;
  for (const [d, n] of Object.entries(c.conteo || {})) { trozos += n; vol += n * (c.tabla[d] || 0); }
  vol = Math.round(vol * 1000) / 1000;
  return { trozos, vol, plata: c.precioM3 ? Math.round(vol * c.precioM3) : 0 };
}
const fechaCL = f => f ? f.split('-').reverse().join('-') : '';

// ---------- Carpeta ----------
SCREENS.cubicacion = () => {
  if (!can('cubicacion')) return sinPermiso;
  const q = (state.cubBuscar || '').toLowerCase();
  const all = DB.all('cubicaciones').filter(c => !q || c.nombre.toLowerCase().includes(q)).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.ts - a.ts);
  const porCli = {};
  for (const c of all) { const k = c.nombre.trim().toUpperCase(); (porCli[k] = porCli[k] || []).push(c); }
  const clientes = Object.keys(porCli).sort((a, b) => porCli[b][0].fecha.localeCompare(porCli[a][0].fecha));
  const fila = c => { const t = totales(c); return `<li class="tap" data-act="go" data-to="cubica" data-id="${c.id}"><div class="grow"><b>${fechaCL(c.fecha)}</b> <span class="pill">${c.largo} m</span><div class="small muted">${t.trozos} trozos${c.nota ? ' · ' + esc(c.nota) : ''}</div></div><div class="right"><b>${m3(t.vol)} m³</b>${t.plata ? `<div class="small muted">${M.fmt$(t.plata)}</div>` : ''}</div><button class="btn sm danger" data-act="cubBorrar" data-id="${c.id}" aria-label="Borrar" style="margin-left:8px">🗑</button></li>`; };
  const html = `
    <button class="btn primary block mb" data-act="cubNueva" style="min-height:64px">＋ Nueva cubicación</button>
    <input id="cubQ" placeholder="🔍 Buscar cliente" value="${esc(state.cubBuscar || '')}" autocomplete="off" style="margin-bottom:12px">
    ${clientes.length ? clientes.map((k, i) => {
      const lista = porCli[k];
      const anios = [...new Set(lista.map(c => c.fecha.slice(0, 4)))];
      const tot = lista.reduce((s, c) => s + totales(c).vol, 0);
      return `<details class="card" ${i === 0 || q ? 'open' : ''}><summary class="row" style="cursor:pointer;list-style:none"><div class="grow"><h2 style="margin:0">📁 ${esc(lista[0].nombre)}</h2><div class="small muted">${lista.length} ${lista.length === 1 ? 'cubicación' : 'cubicaciones'} · ${m3(tot)} m³ en total</div></div><span class="muted">▾</span></summary>
        ${anios.map(a => `<h3 style="margin:12px 0 4px">${a}</h3><ul class="list">${lista.filter(c => c.fecha.startsWith(a)).map(fila).join('')}</ul>`).join('')}
        <button class="btn block mt" data-act="cubNueva" data-nombre="${esc(lista[0].nombre)}">＋ Otra cubicación para ${esc(lista[0].nombre)}</button></details>`;
    }).join('') : `<div class="card muted">${q ? 'No hay cubicaciones con ese nombre.' : 'Todavía no hay cubicaciones. Toca "Nueva cubicación" para empezar.'}</div>`}
    <button class="btn ghost block mt" data-act="go" data-to="cubTablas">📏 Tablas de medidas (m³ por trozo)</button>`;
  return {
    title: 'Cubicación', html,
    mount: app => {
      const i = app.querySelector('#cubQ');
      i.addEventListener('input', () => { state.cubBuscar = i.value; render(); const n = document.getElementById('cubQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
    },
  };
};

ACT.cubNueva = (d = {}) => {
  const nombres = [...new Set(DB.all('cubicaciones').map(c => c.nombre))].sort();
  const ultLargo = d.nombre ? (DB.all('cubicaciones').filter(c => c.nombre.trim().toUpperCase() === d.nombre.trim().toUpperCase()).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.ts - a.ts)[0] || {}).largo : null;
  openSheet(d.nombre ? 'Otra cubicación para ' + esc(d.nombre) : 'Nueva cubicación', `
    <label>Cliente</label>
    <input id="cnN" list="cnL" placeholder="Ej: Rolando" autocomplete="off" value="${esc(d.nombre || '')}">
    <datalist id="cnL">${nombres.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <label>Fecha</label><input id="cnF" type="date" value="${M.hoy()}">
    <label>Largo</label><div class="chips" id="cnLa">${Object.keys(tablas()).map((l, i, ls) => `<button class="${(ls.includes(ultLargo) ? l === ultLargo : i === 0) ? 'on' : ''}" data-act="chip" data-v="${l}">${l} m</button>`).join('')}</div>
    <label>Nota <small>(opcional)</small></label><input id="cnO" placeholder="Ej: camión 1, pino" autocomplete="off">
    <button class="btn primary block mt" id="cnOk">Empezar a contar</button>`, {
    focus: d.nombre ? null : 'cnN',
    mount: el => el.querySelector('#cnOk').addEventListener('click', () => {
      const nombre = val('cnN').trim();
      if (!nombre) return toast('Escribe el nombre del cliente');
      const largo = el.querySelector('#cnLa .on').dataset.v;
      const c = DB.put('cubicaciones', { ts: Date.now(), userId: state.user, nombre, fecha: val('cnF') || M.hoy(), largo, nota: val('cnO').trim(), tabla: { ...tablas()[largo].valores }, conteo: {}, ultimos: [] });
      closeSheet(); go('cubica', { id: c.id });
    }),
  });
};

// ---------- Contar ----------
SCREENS.cubica = ({ id }) => {
  if (!can('cubicacion')) return sinPermiso;
  let c = DB.get('cubicaciones', id);
  if (!c) return { title: 'Cubicación', html: '<div class="card">No encontrada.</div>' };
  // Cubicaciones sin trozos de esas medidas toman el valor corregido; las que ya los tienen quedan igual
  if (c.largo === '3,20') { const t = corregir(c.tabla, c.conteo); if (t !== c.tabla) c = DB.put('cubicaciones', { ...c, tabla: t }); }
  const t = totales(c);
  const resta = state.cubResta;
  const html = `
    <div class="card row cubhead">
      <div class="grow"><h2 style="margin:0">${esc(c.nombre)}</h2><div class="small muted">${fechaCL(c.fecha)} · largo ${c.largo} m${c.nota ? ' · ' + esc(c.nota) : ''}</div></div>
      <div class="right"><div class="huge" style="font-size:1.8rem;line-height:1">${m3(t.vol)} <small style="font-size:1rem">m³</small></div><div class="small"><b>${t.trozos}</b> trozos${t.plata ? ' · ' + M.fmt$(t.plata) : ''}</div></div>
    </div>
    <div class="seg mb"><button class="${resta ? '' : 'on'}" data-act="cubModo" data-v="">＋ Sumar trozo</button><button class="${resta ? 'on' : ''}" data-act="cubModo" data-v="1">− Quitar trozo</button></div>
    <p class="small muted" style="margin:0 0 8px">Toca el diámetro (cm) de cada trozo que te dictan.</p>
    <div class="cubgrid">${diametros(c).map(d => { const n = c.conteo[d] || 0; return `<button class="cubbtn ${n ? 'con' : ''} ${resta ? 'resta' : ''}" data-act="cubTap" data-d="${d}"><span class="d">${d}</span><span class="n">${n || ''}</span><span class="v">${n ? m3(n * c.tabla[d]) : ''}</span></button>`; }).join('')}</div>
    <div class="btns mt">
      <button class="btn" data-act="cubDeshacer" ${(c.ultimos || []).length ? '' : 'disabled'}>↩️ Deshacer</button>
      <button class="btn" data-act="cubEscribir">✏️ Escribir cantidades</button>
    </div>
    <div class="card mt">
      <h2>Resumen</h2>
      <table class="cubtabla"><thead><tr><th>Diám.</th><th>m³ c/u</th><th>Trozos</th><th>Total m³</th></tr></thead><tbody>
      ${diametros(c).filter(d => c.conteo[d]).map(d => `<tr><td>${d}</td><td>${m3(c.tabla[d])}</td><td>${c.conteo[d]}</td><td>${m3(c.conteo[d] * c.tabla[d])}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Sin trozos todavía.</td></tr>'}
      </tbody><tfoot><tr><td colspan="2">Total</td><td>${t.trozos}</td><td>${m3(t.vol)}</td></tr></tfoot></table>
      <label class="mt">Precio por m³ <small>(opcional, para saber cuánto pagar)</small></label>
      ${moneyInput('cuP', c.precioM3 || '')}
      <div id="cuTot">${totLinea(c)}</div>
    </div>
    <div class="btns">
      <a class="btn ok" id="cuWa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(textoCub(c))}">💬 Mandar por WhatsApp</a>
      <button class="btn" data-act="cubCopiar" data-id="${c.id}">📋 Copiar</button>
    </div>
    <div class="btns mt">
      <button class="btn sm" data-act="cubNueva" data-nombre="${esc(c.nombre)}">＋ Otra para ${esc(c.nombre)}</button>
      <button class="btn sm" data-act="cubEditar" data-id="${c.id}">Cambiar cliente, fecha o nota</button>
      <button class="btn sm danger" data-act="cubBorrar" data-id="${c.id}">Borrar</button>
    </div>`;
  return {
    title: 'Cubicación', html,
    mount: app => {
      state._cub = id;
      const p = app.querySelector('#cuP');
      // Se guarda al escribir (Safari en iPhone a veces no avisa el "change" y el precio se perdía)
      const guardar = () => { const c2 = DB.get('cubicaciones', id); const v = num('cuP') || 0; if (!c2) return; const c3 = (c2.precioM3 || 0) === v ? c2 : DB.put('cubicaciones', { ...c2, precioM3: v }); app.querySelector('#cuTot').innerHTML = totLinea(c3); app.querySelector('#cuWa').href = 'https://wa.me/?text=' + encodeURIComponent(textoCub(c3)); };
      p.addEventListener('input', guardar); p.addEventListener('change', guardar); p.addEventListener('blur', guardar);
    },
  };
};

function totLinea(c) { const t = totales(c); return t.plata ? `<div class="total-line"><span>${m3(t.vol)} m³ × ${M.fmt$(c.precioM3)}</span><b>${M.fmt$(t.plata)}</b></div>` : ''; }
function textoCub(c) {
  const t = totales(c);
  const L = [`*Cubicación · ${c.nombre}*`, `${fechaCL(c.fecha)} · largo ${c.largo} m${c.nota ? ' · ' + c.nota : ''}`, ''];
  for (const d of diametros(c)) if (c.conteo[d]) L.push(`${d} cm: ${c.conteo[d]} × ${m3(c.tabla[d])} = ${m3(c.conteo[d] * c.tabla[d])} m³`);
  L.push('', `Trozos: ${t.trozos}`, `*TOTAL: ${m3(t.vol)} m³*`);
  if (t.plata) L.push(`${m3(t.vol)} m³ × ${M.fmt$(c.precioM3)} = *${M.fmt$(t.plata)}*`);
  return L.join('\n');
}
ACT.cubCopiar = d => copy(textoCub(DB.get('cubicaciones', d.id)));
ACT.cubModo = d => { state.cubResta = !!d.v; render(); };
ACT.cubTap = d => {
  const c = DB.get('cubicaciones', state._cub);
  const n = c.conteo[d.d] || 0;
  if (state.cubResta && !n) return;
  const delta = state.cubResta ? -1 : 1;
  DB.put('cubicaciones', { ...conTabla(c), conteo: { ...c.conteo, [d.d]: n + delta }, ultimos: [...(c.ultimos || []), delta * Number(d.d)].slice(-300) });
  if (navigator.vibrate) navigator.vibrate(25);
  const y = window.scrollY; render(); window.scrollTo(0, y);
};
ACT.cubDeshacer = () => {
  const c = DB.get('cubicaciones', state._cub);
  const u = [...(c.ultimos || [])]; const x = u.pop(); if (x == null) return;
  const d = Math.abs(x), delta = x > 0 ? -1 : 1;
  DB.put('cubicaciones', { ...c, conteo: { ...c.conteo, [d]: Math.max(0, (c.conteo[d] || 0) + delta) }, ultimos: u });
  toast(`Deshecho: ${x > 0 ? 'se quitó' : 'se volvió a sumar'} un ${d}`);
  const y = window.scrollY; render(); window.scrollTo(0, y);
};
ACT.cubEscribir = () => {
  const c = DB.get('cubicaciones', state._cub);
  openSheet('Escribir cantidades', `<p class="muted" style="margin-top:0">Por si lo anotaste en el cuaderno: escribe cuántos trozos hay de cada diámetro.</p>
    <div class="cubin">${diametros(c).map(d => `<label>${d} cm<input id="ce${d}" inputmode="numeric" value="${c.conteo[d] || ''}" placeholder="0"></label>`).join('')}</div>
    <button class="btn primary block mt" id="ceOk">Guardar</button>`, {
    mount: el => el.querySelector('#ceOk').addEventListener('click', () => {
      const conteo = {};
      for (const d of diametros(c)) { const n = Math.max(0, Math.round(num('ce' + d) || 0)); if (n) conteo[d] = n; }
      DB.put('cubicaciones', { ...conTabla(c), conteo, ultimos: [] });
      closeSheet(); render();
    }),
  });
};
ACT.cubEditar = d => {
  const c = DB.get('cubicaciones', d.id);
  openSheet('Datos de la cubicación', `
    <label>Cliente</label><input id="ceN" value="${esc(c.nombre)}" autocomplete="off">
    <label>Fecha</label><input id="ceF" type="date" value="${c.fecha}">
    <label>Nota</label><input id="ceO" value="${esc(c.nota || '')}" autocomplete="off">
    <button class="btn primary block mt" id="ceOk2">Guardar</button>`, {
    mount: el => el.querySelector('#ceOk2').addEventListener('click', () => {
      if (!val('ceN').trim()) return toast('Escribe el nombre');
      DB.put('cubicaciones', { ...c, nombre: val('ceN').trim(), fecha: val('ceF') || c.fecha, nota: val('ceO').trim() });
      closeSheet(); render();
    }),
  });
};
ACT.cubBorrar = d => { const c = DB.get('cubicaciones', d.id); const t = c ? totales(c) : { trozos: 0, vol: 0 }; confirmSheet('¿Borrar esta cubicación?', `${c ? esc(c.nombre) + ' · ' + fechaCL(c.fecha) + ' · ' : ''}${t.trozos} trozos, ${m3(t.vol)} m³. No se puede deshacer.`, 'Borrar', () => { DB.remove('cubicaciones', d.id); closeSheet(); go('cubicacion', {}, false); toast('Cubicación borrada'); }, true); };

// ---------- Tablas de medidas ----------
SCREENS.cubTablas = () => {
  if (!can('cubicacion')) return sinPermiso;
  const T = tablas();
  const L = state.cubTablaL && T[state.cubTablaL] ? state.cubTablaL : '3,20';
  const t = T[L];
  const ds = Object.keys(t.valores).map(Number).sort((a, b) => a - b);
  const html = `
    <div class="seg mb">${Object.keys(T).map(l => `<button class="${l === L ? 'on' : ''}" data-act="cubTablaL" data-v="${l}">${l} m</button>`).join('')}</div>
    ${t.confirmada ? '' : `<div class="banner warn">Esta tabla está calculada con la misma regla de tu planilla (diámetro × diámetro × 4,00 m). Revísala con tus medidas reales y toca Guardar.</div>`}
    <div class="card"><p class="small muted" style="margin-top:0">Metros cúbicos de cada trozo según su diámetro. Las cubicaciones que ya están hechas no cambian.</p>
    <div class="cubin">${ds.map(d => `<label>${d} cm<input id="tb${d}" inputmode="decimal" value="${String(t.valores[d]).replace('.', ',')}"></label>`).join('')}</div>
    <div class="btns mt"><button class="btn sm" data-act="cubTablaMas">＋ Agregar diámetro ${ds[ds.length - 1] + 2}</button>${ds.length > 1 ? `<button class="btn sm" data-act="cubTablaMenos">− Quitar ${ds[ds.length - 1]}</button>` : ''}</div>
    <button class="btn primary block mt" data-act="cubTablaGuardar">Guardar tabla de ${L} m</button></div>`;
  state._cubTablaL = L; state._cubDs = ds;
  return { title: 'Tablas de medidas', html };
};
ACT.cubTablaL = d => { state.cubTablaL = d.v; render(); };
function leerTabla() { const v = {}; for (const d of state._cubDs) { const x = num('tb' + d); if (x > 0) v[d] = x; } return v; }
function guardarTabla(valores, msg) {
  const c = DB.get('config', 'config') || { id: 'config' };
  const confirmada = msg ? true : tablas()[state._cubTablaL].confirmada;
  DB.put('config', { ...c, cubTablas: { ...(c.cubTablas || {}), [state._cubTablaL]: { valores, confirmada } } });
  render(); if (msg) toast(msg);
}
ACT.cubTablaGuardar = () => guardarTabla(leerTabla(), 'Tabla guardada');
ACT.cubTablaMas = () => { const v = leerTabla(); const d = Math.max(...state._cubDs) + 2; v[d] = formula(d, state._cubTablaL); guardarTabla(v); };
ACT.cubTablaMenos = () => { const v = leerTabla(); delete v[Math.max(...state._cubDs)]; guardarTabla(v); };
