// Pantallas para administrar: productos, usuarios, configuración, nube,
// gastos, compras de madera y reportes.
import * as DB from './db.js';
import * as M from './model.js';
import { productSVG, ICONOS_OTROS, otroSVG } from './icons.js';
import { cargarCatalogo, PRECIO_PULGADA, repetidos } from './catalogo.js';
import { AVISOS, scriptGoogle, avisar, probarCorreo } from './notify.js';
import { opcionesCubicacion } from './finanzas.js';
import { state, SCREENS, ACT, esc, val, num, me, can, PERMISOS, permisoBase, toast, done, openSheet, closeSheet, go, render, moneyInput, avatar, confirmSheet, COLORES, download, copy } from './ui.js';

const sinPermiso = { title: 'Sin permiso', html: '<div class="card">No tienes permiso para ver esto.</div>' };

// ================= PRODUCTOS =================
SCREENS.productos = () => {
  if (!can('productos')) return sinPermiso;
  const f = state.prodFiltro || 'todos';
  const prods = DB.all('productos').sort((a, b) => (a.largo || 'z').localeCompare(b.largo || 'z') || M.ordenProductos(a, b));
  const vis = prods.filter(p => f === 'todos' || (f === 'otros' ? p.kind !== 'madera' : p.largo === f));
  const ejemplos = prods.filter(p => p.ejemplo).length;
  const html = `
    ${repetidos.length ? `<div class="banner warn mb"><div class="grow"><b>Productos repetidos con precios distintos</b>${repetidos.map(g => `<div class="small">${esc(g[0].nombre)}: ${g.map(x => M.fmt$(x.precio)).join(' y ')}</div>`).join('')}<div class="small" style="margin-top:4px">Toca el que sobra y bórralo. Las ventas hechas no cambian.</div></div></div>` : ''}
    <div class="btns mb">
      <button class="btn primary" data-act="generador">＋ Agregar maderas</button>
      <button class="btn" data-act="editarOtro">＋ Otro producto</button>
    </div>
    <button class="btn ghost block sm mb" data-act="cargarCatalogo">🪵 Cargar productos del aserradero (solo agrega los que falten)</button>
    ${ejemplos ? `<div class="banner warn"><span>🧪</span><div class="grow">Hay ${ejemplos} productos de ejemplo.</div><button class="btn sm danger" data-act="borrarEjemplos">Borrar ejemplos</button></div>` : ''}
    ${can('admin') ? costoCard() : ''}
    <div class="seg">${[['todos', 'Todos'], ...M.LARGOS.map(l => [l, l + ' m']), ['otros', 'Otros']].map(([k, n]) => `<button class="${f === k ? 'on' : ''}" data-act="prodFiltro" data-v="${k}">${n}</button>`).join('')}</div>
    <p class="muted small" style="margin:0 4px 8px">⭐ = aparece en "Más vendidos" siempre. Toca un producto para cambiar precio o datos.</p>
    <div class="card" style="padding:6px 12px"><ul class="list">${vis.length ? vis.map(p => `<li class="tap" data-act="editarProducto" data-id="${p.id}" style="${p.activo === false ? 'opacity:.45' : ''}">
      ${productSVG(p, 46)}
      <div class="grow"><b>${esc(M.nombreProducto(p))}</b> ${p.kind === 'madera' ? `<span class="pill">${p.largo} m</span>` : ''} ${p.ejemplo ? '<span class="pill warn">ejemplo</span>' : ''} ${p.activo === false ? '<span class="pill bad">oculto</span>' : ''}
      <div class="small muted">${p.precio ? M.fmt$(p.precio) : 'Precio libre'}${p.kind === 'madera' ? ' · ' + M.fmtPulg(M.pulgadasPieza(p)) + ' pulg.' : (p.unidad && p.unidad !== 'unidad' ? ' por ' + M.UNIDADES[p.unidad][0] : '')}</div>${can('admin') ? margenTxt(p) : ''}</div>
      <button class="btn sm ${p.destacado ? 'primary' : 'ghost'}" data-act="destacar" data-id="${p.id}" aria-label="Destacar" style="font-size:1.2rem">${p.destacado ? '⭐' : '☆'}</button>
    </li>`).join('') : '<li class="muted">No hay productos aquí.</li>'}</ul></div>
    ${vis.length > 1 ? `<button class="btn block" data-act="precioMasivo">💲 Cambiar precios de varios a la vez</button>` : ''}`;
  return { title: 'Productos y precios', html };
};
// Precio costo: solo administradores. Los valores por pulgada se guardan en la configuración (no en el código).
function margenTxt(p) {
  const c = M.costoProducto(p);
  if (!c) return '';
  const g = (p.precio || 0) - c.v;
  return `<div class="small">Costo ${M.fmt$(c.v)}${c.manual ? ' (a mano)' : c.estimado ? ' (estimado)' : ''}${p.precio ? ` · <b class="${g >= 0 ? 'ok' : 'bad'}">${g >= 0 ? 'ganas ' : 'pierdes '}${M.fmt$(Math.abs(g))}</b> <span class="muted">(${Math.round(g / p.precio * 100)}%)</span>` : ''}</div>`;
}
function costoCard() {
  const cfg = DB.get('config', 'config') || {}, cp = cfg.costoPulgada || {}, est = cfg.costoEstimado || {};
  const prods = DB.all('productos').filter(p => p.activo !== false && p.precio > 0);
  const pierden = prods.filter(p => { const c = M.costoProducto(p); return c && c.v > p.precio; }).length;
  return `<details class="card" ${M.LARGOS.some(l => cp[l]) ? '' : 'open'}><summary style="cursor:pointer;font-weight:700">💰 Precio costo por pulgada <span class="muted small">(sin IVA · solo lo ven administradores)</span></summary>
    <p class="muted small">El costo de cada pieza = pulgadas × este valor. Cambias el valor y se recalculan todos. No cambia ningún precio de venta.</p>
    ${M.LARGOS.map(l => `<div class="row" style="gap:8px;margin-bottom:8px"><b style="width:64px">${l} m</b><div class="grow">${moneyInput('cp' + l.replace(',', ''), cp[l] || '')}</div><label class="row small" style="gap:4px;font-weight:600"><input type="checkbox" id="ce${l.replace(',', '')}" ${est[l] ? 'checked' : ''} style="width:22px;height:22px"> estimado</label></div>`).join('')}
    <button class="btn primary block" data-act="guardarCostoPulgada">Guardar precio costo</button>
    ${pierden ? `<p class="small bad" style="margin:8px 0 0">${pierden} ${pierden === 1 ? 'producto se vende' : 'productos se venden'} bajo el costo.</p>` : ''}
  </details>`;
}
ACT.guardarCostoPulgada = () => {
  const cfg = DB.get('config', 'config') || { id: 'config' };
  const costoPulgada = {}, costoEstimado = {};
  for (const l of M.LARGOS) { const k = l.replace(',', ''); costoPulgada[l] = num('cp' + k) || 0; costoEstimado[l] = !!document.getElementById('ce' + k)?.checked; }
  DB.put('config', { ...cfg, id: 'config', costoPulgada, costoEstimado });
  render(); toast('Precio costo guardado');
};
ACT.prodFiltro = d => { state.prodFiltro = d.v; render(); };
ACT.destacar = (d, el, ev) => {
  ev.stopPropagation();
  const p = DB.get('productos', d.id);
  DB.put('productos', { ...p, destacado: !p.destacado, orden: p.orden || Date.now() });
  render();
};
ACT.borrarEjemplos = () => confirmSheet('¿Borrar productos de ejemplo?', 'Las ventas ya hechas no se borran.', 'Borrar', () => {
  for (const p of DB.all('productos')) if (p.ejemplo) DB.remove('productos', p.id);
  render();
}, true);

// Generador de medidas
let genDestacar = false;
ACT.generador = () => {
  genDestacar = !!state._nuevoDestacado; state._nuevoDestacado = false;
  const anchos = Array.from({ length: 20 }, (_, i) => i + 1);
  openSheet('Agregar maderas', `
    <p class="muted" style="margin-top:0">Elige y se crean todas las combinaciones de una vez. Después puedes cambiar cada precio.</p>
    <label>Tipo</label>
    <div class="chips" id="gTipo">${Object.entries(M.TIPOS).map(([k, n], i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${k}">${n}</button>`).join('')}</div>
    <label>Grosor (pulgadas)</label>
    <div class="chips" id="gGros">${[1, 2, 3, 4, 5, 6].map((g, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="chip" data-v="${g}">${g}</button>`).join('')}</div>
    <label>Anchos (pulgadas) <small>toca para marcar varios</small></label>
    <div class="chips" id="gAnch">${anchos.map(a => `<button data-act="chipM" data-v="${a}">${a}</button>`).join('')}</div>
    <label>Largos</label>
    <div class="chips" id="gLarg">${M.LARGOS.map(l => `<button class="on" data-act="chipM" data-v="${l}">${l} m</button>`).join('')}</div>
    <label>Calidad</label>
    <div class="chips" id="gCal"><button data-act="chipM" data-v="primera" class="on">De primera</button><button data-act="chipM" data-v="segunda">Segunda (canto muerto)</button><button data-act="chipM" data-v="">Sin calidad</button></div>
    <label>Precio <small>(opcional, se puede poner después)</small></label>
    <div class="chips" id="gModo"><button data-act="chip" data-v="pieza">Mismo precio por pieza</button><button class="on" data-act="chip" data-v="pulgada">Calcular por pulgada</button></div>
    <div id="gPrecioBox"></div>
    <p class="small muted" id="gInfo"></p>
    <button class="btn primary block mt" id="gOk">Crear productos</button>`, {
    mount: el => {
      const sel = id => [...el.querySelectorAll('#' + id + ' .on')].map(b => b.dataset.v);
      const modo = () => sel('gModo')[0];
      const drawPrecio = () => {
        const larg = sel('gLarg');
        el.querySelector('#gPrecioBox').innerHTML = modo() === 'pieza'
          ? moneyInput('gPrecio', '', 'Precio por pieza')
          : larg.map(l => `<div class="row" style="margin-bottom:8px"><span style="width:90px;font-weight:700">${l} m</span><div class="grow">${moneyInput('gPP' + l.replace(',', ''), PRECIO_PULGADA[l] || '', 'Precio por pulgada')}</div></div>`).join('') + '<p class="small muted">Ejemplo: si la pulgada vale $1.000, un 2×5 (1 pulgada) vale $1.000 y un 1×4 (0,4) vale $400.</p>';
      };
      const info = () => {
        const n = sel('gAnch').length * sel('gLarg').length * Math.max(1, sel('gCal').length);
        el.querySelector('#gInfo').textContent = n ? `Se crearán hasta ${n} productos.` : '';
      };
      el.addEventListener('click', e => { if (e.target.closest('#gModo, #gLarg')) setTimeout(drawPrecio, 0); setTimeout(info, 0); });
      drawPrecio();
      el.querySelector('#gOk').addEventListener('click', () => {
        const tipo = sel('gTipo')[0], grosor = Number(sel('gGros')[0]);
        const anch = sel('gAnch').map(Number), larg = sel('gLarg'), cals = sel('gCal');
        if (!anch.length) return toast('Marca al menos un ancho');
        if (!larg.length) return toast('Marca al menos un largo');
        if (!cals.length) return toast('Elige la calidad');
        const existentes = new Set(DB.all('productos').filter(p => p.kind === 'madera').map(p => [p.tipo, p.grosor, p.ancho, p.largo, p.calidad || ''].join('|')));
        const destacar = genDestacar;
        let n = 0, rep = 0;
        for (const L of larg) for (const a of anch) for (const c of cals) {
          const key = [tipo, grosor, a, L, c].join('|');
          if (existentes.has(key)) { rep++; continue; }
          let precio = 0;
          if (modo() === 'pieza') precio = num('gPrecio') || 0;
          else { const pp = num('gPP' + L.replace(',', '')) || 0; precio = Math.round((grosor * a / 10) * pp / 10) * 10; }
          DB.put('productos', { kind: 'madera', tipo, grosor, ancho: a, largo: L, calidad: c, precio, activo: true, ...(destacar ? { destacado: true, orden: 1000 + n } : {}) });
          n++;
        }
        closeSheet(); render();
        toast(`Se crearon ${n} productos${rep ? ` (${rep} ya existían)` : ''}`);
      });
      info();
    },
  });
};
ACT.chipM = (d, el) => el.classList.toggle('on');

ACT.editarProducto = d => {
  const p = DB.get('productos', d.id);
  if (p.kind !== 'madera') return ACT.editarOtro(d);
  openSheet('Editar madera', `
    <div class="center" id="epIco">${productSVG(p, 110)}</div>
    <label>Tipo</label><div class="chips" id="epTipo">${Object.entries(M.TIPOS).map(([k, n]) => `<button class="${p.tipo === k ? 'on' : ''}" data-act="chip" data-v="${k}">${n}</button>`).join('')}</div>
    <div class="row"><div class="grow"><label>Grosor</label><input id="epG" inputmode="decimal" value="${p.grosor}"></div><div style="padding-top:40px;font-size:1.4rem">×</div><div class="grow"><label>Ancho</label><input id="epA" inputmode="decimal" value="${p.ancho}"></div></div>
    <label>Largo</label><div class="chips" id="epL">${M.LARGOS.map(l => `<button class="${p.largo === l ? 'on' : ''}" data-act="chip" data-v="${l}">${l} m</button>`).join('')}</div>
    <label>Calidad</label><div class="chips" id="epC">${[['primera', 'De primera'], ['segunda', 'Segunda'], ['', 'Sin calidad']].map(([k, n]) => `<button class="${(p.calidad || '') === k ? 'on' : ''}" data-act="chip" data-v="${k}">${n}</button>`).join('')}</div>
    <label>Precio por pieza</label>${moneyInput('epP', p.precio || '', 'Vacío = se escribe al vender')}
    ${costoCampo(p)}
    ${prodFlags(p)}
    <div class="btns mt"><button class="btn danger" id="epDel">Borrar</button><button class="btn primary" id="epOk" style="flex:2">Guardar</button></div>`, {
    mount: el => {
      el.querySelector('#epOk').addEventListener('click', () => {
        const g = num('epG'), a = num('epA');
        if (!(g > 0 && a > 0)) return toast('Revisa la medida');
        DB.put('productos', { ...p, tipo: el.querySelector('#epTipo .on').dataset.v, grosor: g, ancho: a, largo: el.querySelector('#epL .on').dataset.v, calidad: el.querySelector('#epC .on').dataset.v, precio: num('epP') || 0, ...leerCosto(), ...readFlags(el) });
        closeSheet(); render(); toast('Guardado');
      });
      el.querySelector('#epDel').addEventListener('click', () => borrarProd(p));
    },
  });
};
function costoCampo(p) {
  if (!can('admin')) return '';
  const auto = M.costoProducto({ ...p, costo: 0 });
  return `<label>Precio costo a mano <small>(opcional · vacío = ${auto ? 'automático ' + M.fmt$(auto.v) : 'sin costo'})</small></label>${moneyInput('epCosto', p.costo || '', auto ? 'Automático' : 'Sin costo')}`;
}
function leerCosto() { return can('admin') && document.getElementById('epCosto') ? { costo: num('epCosto') || 0 } : {}; }
function prodFlags(p) {
  return `<label class="row" style="font-weight:600"><input type="checkbox" id="pfDest" ${p.destacado ? 'checked' : ''} style="width:26px;height:26px"> ⭐ Mostrar siempre en "Más vendidos"</label>
    <label class="row" style="font-weight:600"><input type="checkbox" id="pfAcab" ${p.acabando ? 'checked' : ''} style="width:26px;height:26px"> ⚠️ Se está acabando</label>
    <label class="row" style="font-weight:600"><input type="checkbox" id="pfOcul" ${p.activo === false ? 'checked' : ''} style="width:26px;height:26px"> Ocultar (no se vende por ahora)</label>`;
}
function readFlags(el) {
  return { destacado: el.querySelector('#pfDest').checked, acabando: el.querySelector('#pfAcab').checked, activo: !el.querySelector('#pfOcul').checked };
}
function borrarProd(p) {
  confirmSheet('¿Borrar producto?', `${esc(M.nombreProducto(p, true))}. Las ventas ya hechas no se pierden.`, 'Borrar', () => { DB.remove('productos', p.id); render(); }, true);
}

ACT.editarOtro = d => {
  const p = d && d.id ? DB.get('productos', d.id) : { kind: 'otro', nombre: '', icono: 'generico', unidad: 'unidad', precio: 0, activo: true, destacado: !!state._nuevoDestacado, orden: 1000 };
  state._nuevoDestacado = false;
  openSheet(p.id ? 'Editar producto' : 'Otro producto', `
    <p class="muted" style="margin-top:0">Para cosas sin medida: aserrín, lampazo, charlata, cantonera, etc. Si se vende de varias formas (ej. aserrín por palada y por saco), crea uno por cada forma.</p>
    <label>Nombre</label><input id="eoN" value="${esc(p.nombre)}" placeholder="Ej: Aserrín">
    <label>Dibujo</label><div class="chips" id="eoI">${ICONOS_OTROS.map(k => `<button class="${p.icono === k ? 'on' : ''}" data-act="chip" data-v="${k}" style="padding:4px">${otroSVG(k, 52)}</button>`).join('')}</div>
    <label>Se vende por</label><div class="chips" id="eoU">${Object.entries(M.UNIDADES).map(([k, n]) => `<button class="${p.unidad === k ? 'on' : ''}" data-act="chip" data-v="${k}">${n[0]}</button>`).join('')}</div>
    <label>Precio <small>(vacío = se escribe al vender, ej. lampazo por lote)</small></label>${moneyInput('eoP', p.precio || '', 'Precio libre')}
    <label class="row" style="font-weight:600"><input type="checkbox" id="eoD" ${p.despacho ? 'checked' : ''} style="width:26px;height:26px"> Puede llevar despacho (costo extra)</label>
    ${costoCampo(p)}
    <div id="eoDB" class="${p.despacho ? '' : 'hidden'}"><label>Costo normal del despacho <small>(se puede cambiar al vender)</small></label>${moneyInput('eoDC', p.costoDespacho || '')}</div>
    ${prodFlags(p)}
    <div class="btns mt">${p.id ? '<button class="btn danger" id="eoDel">Borrar</button>' : ''}<button class="btn primary" id="eoOk" style="flex:2">Guardar</button></div>`, {
    focus: p.id ? null : 'eoN',
    mount: el => {
      el.querySelector('#eoD').addEventListener('change', e => el.querySelector('#eoDB').classList.toggle('hidden', !e.target.checked));
      el.querySelector('#eoOk').addEventListener('click', () => {
        const nombre = val('eoN');
        if (!nombre) return toast('Escribe el nombre');
        DB.put('productos', { ...p, nombre, icono: el.querySelector('#eoI .on')?.dataset.v || 'generico', unidad: el.querySelector('#eoU .on')?.dataset.v || 'unidad', precio: num('eoP') || 0, ...leerCosto(), despacho: el.querySelector('#eoD').checked, costoDespacho: num('eoDC') || 0, ...readFlags(el) });
        closeSheet(); render(); toast('Guardado');
      });
      el.querySelector('#eoDel')?.addEventListener('click', () => borrarProd(p));
    },
  });
};

ACT.precioMasivo = () => {
  const f = state.prodFiltro || 'todos';
  const prods = DB.all('productos').filter(p => f === 'todos' || (f === 'otros' ? p.kind !== 'madera' : p.largo === f)).sort(M.ordenProductos);
  openSheet('Cambiar precios', `
    <p class="muted" style="margin-top:0">Escribe los precios nuevos y toca Guardar.</p>
    <div class="card" style="padding:6px 12px"><ul class="list">${prods.map(p => `<li>${productSVG(p, 36)}<div class="grow"><b>${esc(M.nombreProducto(p))}</b>${p.kind === 'madera' ? ` <span class="pill">${p.largo}</span>` : ''}</div><div style="width:150px">${moneyInput('pm_' + p.id, p.precio || '')}</div></li>`).join('')}</ul></div>
    <button class="btn primary block mt" id="pmOk">Guardar precios</button>`, {
    mount: el => el.querySelector('#pmOk').addEventListener('click', () => {
      let n = 0;
      for (const p of prods) { const v = num('pm_' + p.id) || 0; if (v !== (p.precio || 0)) { DB.put('productos', { ...p, precio: v }); n++; } }
      closeSheet(); render(); toast(n ? `${n} precios cambiados` : 'Sin cambios');
    }),
  });
};

ACT.cargarCatalogo = (d, el, ev) => { ev && ev.preventDefault && ev.preventDefault(); const n = cargarCatalogo(); render(); toast(n ? `Se cargaron ${n} productos con su precio` : 'Ya estaban todos cargados'); };

// Productos de ejemplo (solo para probar)
ACT.cargarEjemplo = (d, el, ev) => {
  ev && ev.preventDefault();
  const P = (o) => DB.put('productos', { activo: true, ejemplo: true, ...o });
  for (const L of M.LARGOS) {
    const f = L === '3,20' ? 1 : L === '4,10' ? 1.28 : 1.6;
    for (const a of [3, 4, 5, 6, 8, 10]) {
      P({ kind: 'madera', tipo: 'tapa', grosor: 1, ancho: a, largo: L, calidad: 'primera', precio: Math.round(a * 250 * f / 10) * 10 });
      P({ kind: 'madera', tipo: 'tapa', grosor: 1, ancho: a, largo: L, calidad: 'segunda', precio: Math.round(a * 200 * f / 10) * 10 });
    }
    for (const a of [4, 6, 8, 10]) P({ kind: 'madera', tipo: 'tabla', grosor: 1, ancho: a, largo: L, calidad: '', precio: Math.round(a * 320 * f / 10) * 10 });
    for (const [g, a] of [[2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [3, 3], [4, 4]]) P({ kind: 'madera', tipo: 'palo', grosor: g, ancho: a, largo: L, calidad: '', precio: Math.round(g * a * 260 * f / 10) * 10, destacado: L === '3,20' && g === 2 && (a === 3 || a === 5) });
  }
  P({ kind: 'otro', nombre: 'Aserrín', icono: 'aserrin', unidad: 'palada', precio: 1000, destacado: true });
  P({ kind: 'otro', nombre: 'Aserrín', icono: 'saco', unidad: 'saco', precio: 1500 });
  P({ kind: 'otro', nombre: 'Aserrín', icono: 'aserrin', unidad: 'lote', precio: 0 });
  P({ kind: 'otro', nombre: 'Lampazo', icono: 'lampazo', unidad: 'lote', precio: 0, despacho: true, costoDespacho: 10000, destacado: true });
  P({ kind: 'otro', nombre: 'Charlata', icono: 'charlata', unidad: 'unidad', precio: 300 });
  P({ kind: 'otro', nombre: 'Cantonera', icono: 'cantonera', unidad: 'unidad', precio: 500 });
  for (const p of DB.all('productos')) if (p.ejemplo && p.kind === 'madera' && p.tipo === 'tapa' && p.ancho === 4 && p.largo === '3,20') DB.put('productos', { ...p, destacado: true });
  render();
  toast('Productos de ejemplo cargados');
};

// ================= USUARIOS =================
SCREENS.usuarios = () => {
  if (!can('admin')) return sinPermiso;
  const us = DB.all('usuarios').sort((a, b) => a.nombre.localeCompare(b.nombre));
  const html = `
    <button class="btn primary block mb" data-act="editarUsuario">＋ Agregar persona</button>
    <div class="card"><ul class="list">${us.map(u => `<li class="tap" data-act="editarUsuario" data-id="${u.id}" style="${u.activo === false ? 'opacity:.45' : ''}">${avatar(u)}<div class="grow"><b>${esc(u.nombre)}</b><div class="small muted">${M.ROLES[u.rol]}${u.puedeGastos && u.rol === 'vendedor' ? ' · puede anotar gastos' : ''}${u.activo === false ? ' · desactivado' : ''}</div></div><span class="muted">›</span></li>`).join('')}</ul></div>
    <div class="card small">
      <b>¿Qué puede hacer cada uno?</b>
      <ul style="padding-left:18px;margin:8px 0 0">
        <li><b>Vendedor:</b> vender, ver quién debe, avisar pagos de fiado, anotar salidas de plata y cerrar el día.</li>
        <li><b>Encargado:</b> todo lo del vendedor + reportes, gastos, compras y confirmar pagos de fiado.</li>
        <li><b>Administrador:</b> todo, incluyendo productos, precios, usuarios y configuración.</li>
      </ul>
    </div>`;
  return { title: 'Usuarios', html };
};
ACT.editarUsuario = d => {
  const u = d && d.id ? DB.get('usuarios', d.id) : { nombre: '', pin: '', rol: 'vendedor', color: COLORES[DB.all('usuarios').length % COLORES.length], activo: true };
  openSheet(u.id ? 'Editar persona' : 'Agregar persona', `
    <label>Nombre</label><input id="euN" value="${esc(u.nombre)}" autocomplete="off">
    <label>Clave de 4 números <small>(vacía = la persona la inventa al entrar)</small></label><input id="euP" inputmode="numeric" maxlength="4" value="${esc(u.pin)}" autocomplete="off">
    <label>Segunda clave <small>(opcional, también sirve para entrar)</small></label><input id="euP2" inputmode="numeric" maxlength="4" value="${esc(u.pin2 || '')}" autocomplete="off">
    <label>Qué puede hacer</label><div class="chips" id="euR">${Object.entries(M.ROLES).map(([k, n]) => `<button class="${u.rol === k ? 'on' : ''}" data-act="chip" data-v="${k}">${n}</button>`).join('')}</div>
    <div id="euPerm" class="${u.rol === 'admin' ? 'hidden' : ''}"><label>Permisos</label>
      ${Object.entries(PERMISOS).map(([k, n]) => `<label class="row" style="font-weight:500;margin:6px 0"><input type="checkbox" data-perm="${k}" ${(u.permisos && k in u.permisos ? u.permisos[k] : permisoBase(u, k)) ? 'checked' : ''} style="width:26px;height:26px;flex:none"> ${n}</label>`).join('')}
    </div>
    <p id="euAdm" class="small muted ${u.rol === 'admin' ? '' : 'hidden'}">Los administradores pueden hacer todo.</p>
    <label>Color</label><div class="chips" id="euC">${COLORES.map(c => `<button class="${u.color === c ? 'on' : ''}" data-act="chip" data-v="${c}" style="width:44px;height:44px;background:${c}"></button>`).join('')}</div>
    ${u.id && u.id !== state.user ? `<label class="row" style="font-weight:600"><input type="checkbox" id="euA" ${u.activo === false ? 'checked' : ''} style="width:26px;height:26px"> Desactivar (ya no trabaja aquí)</label>` : ''}
    <button class="btn primary block mt" id="euOk">Guardar</button>`, {
    focus: u.id ? null : 'euN',
    mount: el => { el.querySelector('#euR').addEventListener('click', () => setTimeout(() => {
      // Al cambiar el rol, los permisos vuelven a los de ese rol
      const rol = el.querySelector('#euR .on').dataset.v;
      el.querySelector('#euPerm').classList.toggle('hidden', rol === 'admin'); el.querySelector('#euAdm').classList.toggle('hidden', rol !== 'admin');
      el.querySelectorAll('[data-perm]').forEach(c => { c.checked = permisoBase({ ...u, rol, puedeGastos: false }, c.dataset.perm); });
    }, 0));
    el.querySelector('#euOk').addEventListener('click', () => {
      const nombre = val('euN'), pin = val('euP');
      if (!nombre) return toast('Escribe el nombre');
      const nn = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      if (DB.all('usuarios').some(o => o.id !== u.id && o.activo !== false && nn(o.nombre) === nn(nombre))) return toast('Ya hay un usuario con ese nombre');
      if (pin && !/^\d{4}$/.test(pin)) return toast('La clave debe tener 4 números (o déjala vacía para que la elija la persona)');
      const pin2 = val('euP2');
      if (pin2 && !/^\d{4}$/.test(pin2)) return toast('La segunda clave también debe tener 4 números');
      const rol = el.querySelector('#euR .on').dataset.v;
      if (u.id === state.user && rol !== 'admin') return toast('No puedes quitarte el rol de administrador a ti mismo');
      const permisos = {}; el.querySelectorAll('[data-perm]').forEach(c => { permisos[c.dataset.perm] = c.checked; });
      DB.put('usuarios', { ...u, nombre, pin, pin2, rol, permisos: rol === 'admin' ? {} : permisos, puedeGastos: !!permisos.gastos, color: el.querySelector('#euC .on')?.dataset.v || u.color, activo: !(el.querySelector('#euA')?.checked) });
      closeSheet(); render(); toast('Guardado');
    }); },
  });
};

// ================= CONFIGURACIÓN =================
SCREENS.config = () => {
  if (!can('admin')) return sinPermiso;
  const cfg = DB.get('config', 'config') || {};
  const nube = DB.cloudConfig();
  const s = DB.syncState;
  const notif = typeof Notification === 'undefined' ? 'no' : Notification.permission;
  const html = `
        <button class="btn block mb" data-act="go" data-to="clientes" style="min-height:60px;font-size:1.1rem">👥 Clientes <small class="muted">(${DB.all('clientes').filter(c => !c.oculto).length})</small></button>
    <div class="card">
      <h2>Negocio e informe</h2>
      <label>Nombre del negocio</label><input id="cfNeg" value="${esc(cfg.negocio || '')}">
      <label>Hora de cierre <small>(aviso si no se ha cerrado el día)</small></label><input id="cfHora" type="time" value="${esc(cfg.horaCierre || '19:00')}">
      <label>¿A quién se le manda el informe por WhatsApp?</label>
      <div id="cfDest">${(cfg.destinatarios || []).map((x, i) => destRow(x, i)).join('')}</div>
      <button class="btn sm mt" data-act="addDest">＋ Agregar persona</button>
      <button class="btn primary block mt" data-act="guardarConfig">Guardar</button>
    </div>
    <div class="card">
      <h2>Aviso de cierre en este celular</h2>
      ${notif === 'granted' ? '<p class="ok" style="margin:0">✔ Activado. Si la app está abierta a la hora de cierre y no se ha cerrado el día, sonará un aviso.</p>'
      : notif === 'no' ? '<p class="muted" style="margin:0">Este navegador no permite avisos. Igual aparecerá un aviso dentro de la app.</p>'
      : '<p class="muted" style="margin-top:0">Además del aviso dentro de la app, puede llegar una notificación.</p><button class="btn" data-act="pedirNotif">Activar aviso</button>'}
    </div>
    <div class="card">
      <h2>☁️ Nube (varios celulares)</h2>
      ${nube ? `<p style="margin-top:0">${s.error ? `<span class="bad">⚠️ No se pudo conectar: ${esc(s.error)}</span>` : '<span class="ok">✔ Conectado. Todo se comparte entre los celulares.</span>'}</p>
        <button class="btn ok block" data-act="enviarEnlace">📲 Mandar enlace para conectar otro celular</button>
        <div class="btns mt"><button class="btn sm" data-act="copiarEnlace">Copiar enlace</button><button class="btn sm" data-act="syncNow">Sincronizar ahora</button><button class="btn sm danger" data-act="desconectarNube">Desconectar</button></div>
        <button class="btn block mt" data-act="resyncTodo">🔄 Volver a bajar y subir todo</button>
        <p class="small muted" style="margin:8px 0 0">Para comparar con otro celular (deben salir iguales):<br>${DB.resumenNube()}</p>`
      : `<p style="margin-top:0" class="muted">Ahora los datos están solo en este aparato. Para que todos los celulares vean lo mismo al instante, conecta una nube gratis (Supabase). Toma unos 5 minutos y se hace una sola vez.</p>
        <button class="btn primary block" data-act="nubeAyuda">Conectar la nube paso a paso</button>`}
    </div>
    <div class="card">
      <h2>✉ Avisos por correo</h2>
      ${cfg.correoUrl ? `<p class="ok" style="margin-top:0">Activados. Llegan a: <b>${esc(cfg.correos || '')}</b></p>
        <p class="small muted">Se avisa cada fiado, pedido, abono de pedido, pago de fiado, salida de plata, gasto y compra de madera.</p>
        <div class="btns"><button class="btn sm" data-act="correoProbar">Mandar correo de prueba</button><button class="btn sm" data-act="correoAyuda">Cambiar</button><button class="btn sm danger" data-act="correoQuitar">Desactivar</button></div>`
      : `<p class="muted" style="margin-top:0">Recibe un correo por cada fiado, pedido, pago de fiado, salida de plata, gasto o compra. Es gratis y se configura una vez (5 minutos).</p>
        <button class="btn primary block" data-act="correoAyuda">Activar avisos por correo</button>`}
    </div>
    <div class="card">
      <h2>Respaldo</h2>
      <p class="muted" style="margin-top:0">Descarga una copia de todos los datos por si acaso.</p>
      <div class="btns"><button class="btn" data-act="respaldo">⬇️ Descargar respaldo</button><label class="btn" style="margin:0">⬆️ Cargar respaldo<input type="file" id="cfImp" accept=".json" class="hidden"></label></div>
    </div>
    <div class="card">
      <h2>Empezar de cero</h2>
      <p class="muted" style="margin-top:0">Borra todas las ventas, cajas, fiados, clientes, pedidos, salidas, gastos y compras (por ejemplo, las de prueba). Los productos, precios, usuarios y la configuración se mantienen.</p>
      <button class="btn danger block" data-act="borrarPrueba">Borrar datos de prueba</button>
    </div>
    <div class="card small muted">
      <b>Instalar como app:</b> en Android, abre el menú ⋮ de Chrome y toca "Agregar a pantalla principal" o "Instalar app". En iPhone, toca Compartir y luego "Agregar a inicio".
    </div>`;
  return {
    title: 'Configuración', html,
    mount: app => {
      const f = app.querySelector('#cfImp');
      f.addEventListener('change', async () => {
        const file = f.files[0]; if (!file) return;
        try {
          const raw = JSON.parse(await file.text());
          confirmSheet('¿Cargar este respaldo?', 'Se juntará con los datos que ya hay.', 'Cargar', () => { DB.importAll(raw); render(); toast('Respaldo cargado'); });
        } catch { toast('Ese archivo no es un respaldo válido'); }
      });
    },
  };
};
const destRow = (x, i) => `<div class="row" style="margin-bottom:8px" data-dest="${i}"><input placeholder="Nombre (ej: Papá)" value="${esc(x.nombre)}" class="dN"><input placeholder="Teléfono" type="tel" value="${esc(x.telefono)}" class="dT"><button class="btn sm danger" data-act="delDest" aria-label="Quitar">✕</button></div>`;
ACT.addDest = () => { const box = document.getElementById('cfDest'); box.insertAdjacentHTML('beforeend', destRow({ nombre: '', telefono: '' }, box.children.length)); box.lastElementChild.querySelector('input').focus(); };
ACT.delDest = (d, el) => el.closest('[data-dest]').remove();
ACT.guardarConfig = () => {
  const cfg = DB.get('config', 'config') || { id: 'config' };
  const destinatarios = [...document.querySelectorAll('#cfDest [data-dest]')].map(r => ({ nombre: r.querySelector('.dN').value.trim(), telefono: r.querySelector('.dT').value.trim() })).filter(x => x.nombre || x.telefono);
  if (destinatarios.some(x => x.telefono.replace(/\D/g, '').length < 8)) return toast('Revisa los teléfonos');
  DB.put('config', { ...cfg, id: 'config', negocio: val('cfNeg') || 'Aserradero', horaCierre: val('cfHora'), destinatarios });
  render(); toast('Guardado');
};
ACT.pedirNotif = async () => { try { await Notification.requestPermission(); } catch {} render(); };
ACT.respaldo = () => download(`respaldo-aserradero-${M.hoy()}.json`, JSON.stringify(DB.exportAll()));
ACT.resyncTodo = async () => { toast('Bajando y subiendo todo…'); await DB.resyncTodo(); render(); toast(DB.syncState.error ? 'No se pudo: ' + DB.syncState.error : `✔ Listo. ${DB.pendingCount() ? DB.pendingCount() + ' cambios todavía por subir' : 'Todo al día'}`); };
ACT.syncNow = async () => { await DB.syncNow(); render(); toast(DB.syncState.error ? 'No se pudo: ' + DB.syncState.error : 'Al día ✔'); };
ACT.desconectarNube = () => confirmSheet('¿Desconectar la nube en este celular?', 'Los datos quedan guardados en la nube y en este celular, pero dejarán de compartirse.', 'Desconectar', () => { DB.setCloudConfig(null); render(); }, true);

function enlace() {
  const cfg = DB.cloudConfig();
  const b = btoa(unescape(encodeURIComponent(JSON.stringify({ url: cfg.url, key: cfg.key, clave: cfg.clave }))));
  return location.origin + location.pathname + '#c=' + encodeURIComponent(b);
}
ACT.copiarEnlace = () => copy(enlace());
ACT.enviarEnlace = () => {
  const t = `Abre este enlace en tu celular para usar la app de ventas del aserradero:\n${enlace()}\n\nAndroid: después toca ⋮ y "Agregar a pantalla principal".\niPhone: en Safari toca Compartir → "Agregar a inicio". Abre la app desde el ícono, toca "Conectar este celular" y pega este mismo enlace.`;
  window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank');
};

export function sqlNube(clave) {
  return `-- App Aserradero: tabla compartida
create table if not exists registros (
  col text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
create index if not exists registros_updated on registros (updated_at);

create or replace function registros_hora() returns trigger
language plpgsql as $$ begin new.updated_at = clock_timestamp(); return new; end $$;
drop trigger if exists registros_hora on registros;
create trigger registros_hora before insert or update on registros
for each row execute function registros_hora();

-- Solo entra quien tiene la clave del negocio
alter table registros enable row level security;
drop policy if exists acceso_negocio on registros;
create policy acceso_negocio on registros for all to anon, authenticated
  using (coalesce(current_setting('request.headers', true)::json->>'x-negocio', '') = '${clave}')
  with check (coalesce(current_setting('request.headers', true)::json->>'x-negocio', '') = '${clave}');
grant select, insert, update on registros to anon, authenticated;`;
}

ACT.nubeAyuda = () => {
  const clave = state._clave || (state._clave = Array.from(crypto.getRandomValues(new Uint8Array(18))).map(b => b.toString(16).padStart(2, '0')).join(''));
  openSheet('Conectar la nube', `
    <ol style="padding-left:20px;line-height:1.55;margin-top:0">
      <li>Entra a <a href="https://supabase.com/dashboard" target="_blank" rel="noopener"><b>supabase.com</b></a> y crea una cuenta gratis (puedes entrar con Google o GitHub).</li>
      <li>Toca <b>New project</b>. Nombre: <i>aserradero</i>. Inventa una contraseña y guárdala. Región: <b>South America (São Paulo)</b>. Toca <b>Create</b> y espera 1 o 2 minutos.</li>
      <li>En el menú de la izquierda entra a <b>SQL Editor</b>, pega el texto de abajo y toca <b>Run</b>.
        <button class="btn sm mt" data-act="copiarSQL">📋 Copiar texto para pegar</button></li>
      <li>Entra a <b>Project Settings → API</b> (o el botón <b>Connect</b>) y copia la <b>Project URL</b> y la clave <b>publishable</b> (o <b>anon public</b>). Pégalas aquí:</li>
    </ol>
    <label>Project URL</label><input id="nbUrl" placeholder="https://xxxx.supabase.co" autocomplete="off">
    <label>Clave publishable / anon</label><input id="nbKey" placeholder="sb_publishable_… o eyJ…" autocomplete="off">
    <button class="btn primary block mt" id="nbOk">Probar y conectar</button>`, {
    mount: el => el.querySelector('#nbOk').addEventListener('click', async () => {
      const cfg = { url: val('nbUrl').replace(/\/+$/, '').replace(/\/rest\/v1$/, ''), key: val('nbKey'), clave };
      if (!/^https:\/\/.+/.test(cfg.url) || !cfg.key) return toast('Pega la URL y la clave');
      const b = el.querySelector('#nbOk'); b.disabled = true; b.textContent = 'Probando…';
      try {
        await DB.testCloud(cfg);
        DB.setCloudConfig(cfg);
        closeSheet(); render(); done('¡Nube conectada!', 'Ahora manda el enlace a los otros celulares');
      } catch (e) {
        b.disabled = false; b.textContent = 'Probar y conectar';
        toast('No funcionó: ' + String(e.message).slice(0, 140), 6000);
      }
    }),
  });
};
ACT.copiarSQL = () => copy(sqlNube(state._clave));

// Conectar a mano (celular nuevo sin enlace)
ACT.nubeForm = () => {
  openSheet('Conectar a la nube', `
    <p class="muted" style="margin-top:0">Lo más fácil es abrir el enlace que manda el administrador. Si no, pega los datos:</p>
    <label>Project URL</label><input id="nfUrl" autocomplete="off">
    <label>Clave publishable / anon</label><input id="nfKey" autocomplete="off">
    <label>Clave del negocio</label><input id="nfCl" autocomplete="off">
    <button class="btn primary block mt" id="nfOk">Conectar</button>`, {
    mount: el => el.querySelector('#nfOk').addEventListener('click', async () => {
      const cfg = { url: val('nfUrl').replace(/\/+$/, ''), key: val('nfKey'), clave: val('nfCl') };
      try { await DB.testCloud(cfg); DB.setCloudConfig(cfg); closeSheet(); render(); toast('Conectado. Descargando datos…'); }
      catch (e) { toast('No funcionó: ' + String(e.message).slice(0, 140), 6000); }
    }),
  });
};

// ================= GASTOS Y COMPRAS =================
const CAT_GASTO = ['Sueldos', 'Luz', 'Agua', 'Bencina / petróleo', 'Repuestos', 'Mantención', 'Arriendo', 'Impuestos', 'Herramientas', 'Otros'];

function listaMovs(col, titulo, render1, add) {
  const mes = state.mes || M.hoy().slice(0, 7);
  const items = DB.all(col).filter(x => (x.fecha || '').startsWith(mes)).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || b.ts - a.ts);
  const total = items.reduce((s, x) => s + x.monto, 0);
  return `
    <div class="row mb"><input type="month" id="mesSel" value="${mes}"><button class="btn primary" data-act="${add}" style="flex:none">＋ Anotar</button></div>
    <div class="kpis"><div class="kpi"><div class="l">${titulo} del mes</div><div class="v">${M.fmt$(total)}</div><div class="small muted">${items.length} registros</div></div></div>
    <div class="card"><ul class="list">${items.length ? items.map(render1).join('') : '<li class="muted">Nada anotado este mes.</li>'}</ul></div>`;
}
const mountMes = app => { const i = app.querySelector('#mesSel'); if (i) i.addEventListener('change', () => { state.mes = i.value || M.hoy().slice(0, 7); render(); }); };
const fechaCorta = f => { const [y, m, d] = (f || '').split('-'); return d ? `${d}-${m}` : ''; };

SCREENS.gastos = () => {
  if (!can('gastos')) return sinPermiso;
  return {
    title: 'Gastos',
    html: listaMovs('gastos', 'Gastos', g => `<li class="tap" data-act="gasto" data-id="${g.id}"><div class="grow"><b>${esc(g.categoria)}</b>${g.detalle ? ' · ' + esc(g.detalle) : ''}<div class="small muted">${fechaCorta(g.fecha)} · ${esc(DB.get('usuarios', g.userId)?.nombre || '')}</div></div><b>${M.fmt$(g.monto)}</b></li>`, 'gasto'),
    mount: mountMes,
  };
};
ACT.gasto = d => {
  const g = d && d.id ? DB.get('gastos', d.id) : { fecha: M.hoy(), categoria: 'Otros', detalle: '', monto: '' };
  openSheet(g.id ? 'Editar gasto' : 'Anotar gasto', `
    <label>Tipo de gasto</label><div class="chips" id="gaC">${CAT_GASTO.map(c => `<button class="${g.categoria === c ? 'on' : ''}" data-act="chip" data-v="${esc(c)}">${c}</button>`).join('')}</div>
    <label>Monto</label>${moneyInput('gaM', g.monto)}
    <label>Detalle <small>(opcional)</small></label><input id="gaD" value="${esc(g.detalle)}">
    <label>Fecha</label><input id="gaF" type="date" value="${g.fecha}">
    <div class="btns mt">${g.id ? '<button class="btn danger" id="gaDel">Borrar</button>' : ''}<button class="btn primary" id="gaOk" style="flex:2">Guardar</button></div>`, {
    mount: el => {
      el.querySelector('#gaOk').addEventListener('click', () => {
        const monto = num('gaM');
        if (!(monto > 0)) return toast('Escribe el monto');
        const nuevoG = !g.id;
        const gr = DB.put('gastos', { ...g, ts: g.ts || Date.now(), userId: g.userId || state.user, categoria: el.querySelector('#gaC .on')?.dataset.v || 'Otros', monto, detalle: val('gaD'), fecha: val('gaF') || M.hoy() });
        if (nuevoG) AVISOS.gasto(gr);
        closeSheet(); render(); toast('Gasto guardado');
      });
      el.querySelector('#gaDel')?.addEventListener('click', () => confirmSheet('¿Borrar gasto?', '', 'Borrar', () => { DB.remove('gastos', g.id); render(); }, true));
    },
  });
};

// Resumen del mes: m³ comprados y costo promedio por m³
function resumenM3() {
  const mes = state.mes || M.hoy().slice(0, 7);
  const cs = DB.all('compras').filter(x => (x.fecha || '').startsWith(mes) && x.m3);
  const m3 = cs.reduce((a, x) => a + x.m3, 0), plata = cs.reduce((a, x) => a + x.monto, 0);
  return m3 ? `<div class="card"><div class="row"><span class="grow">${m3fmt(m3)} m³ en el mes</span><b>${M.fmt$(Math.round(plata / m3))} por m³</b></div><p class="muted small" style="margin:6px 0 0">Costo promedio de las camionadas con m³ anotados.</p></div>` : '';
}
SCREENS.compras = () => {
  if (!can('gastos')) return sinPermiso;
  return {
    title: 'Camionadas de madera',
    html: resumenM3() + listaMovs('compras', 'Camionadas', c => `<li class="tap" data-act="compra" data-id="${c.id}"><div class="grow"><b>${esc(c.proveedor || 'Proveedor')}</b>${c.detalle ? ' · ' + esc(c.detalle) : ''}<div class="small muted">${fechaCorta(c.fecha)}${c.m3 ? ' · ' + m3fmt(c.m3) + ' m³ · ' + M.fmt$(Math.round(c.monto / c.m3)) + '/m³' : c.cantidad ? ' · ' + esc(c.cantidad) : ''}${c.pagado === false ? ' · <span class="warn">por pagar</span>' : ''}</div></div><b>${M.fmt$(c.monto)}</b></li>`, 'compra'),
    mount: mountMes,
  };
};
// Camionada de madera: proveedor, m³ (a mano o desde una cubicación), costo y de dónde salió la plata.
// Si se paga desde la caja se crea una salida ligada (compraId) para que la caja cuadre;
// en los totales se cuenta una sola vez, como camionada.
const m3fmt = v => (Math.round((v || 0) * 1000) / 1000).toLocaleString('es-CL', { maximumFractionDigits: 3 });
ACT.compra = d => {
  const c = d && d.id ? DB.get('compras', d.id) : { fecha: M.hoy(), proveedor: '', detalle: '', cantidad: '', monto: '', pagado: true, origen: 'transferencia' };
  const provs = [...new Set(DB.all('compras').map(x => x.proveedor).filter(Boolean))];
  const orig = c.pagado === false ? 'pendiente' : (c.origen || 'transferencia');
  const cubs = opcionesCubicacion(c.cubicacionId);
  openSheet(c.id ? 'Editar camionada' : 'Anotar camionada de madera', `
    <label style="margin-top:0">Proveedor</label><input id="coP" value="${esc(c.proveedor)}" list="provList" autocomplete="off"><datalist id="provList">${provs.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <label>Qué llegó <small>(ej: trozos de pino 3,20)</small></label><input id="coD" value="${esc(c.detalle)}">
    ${cubs ? `<label>Sacar los m³ de una cubicación <small>(opcional)</small></label><select id="coCub"><option value="">— No, los escribo —</option>${cubs}</select>` : ''}
    <label>Metros cúbicos (m³)</label><input id="coM3" type="text" inputmode="decimal" value="${c.m3 ? String(c.m3).replace('.', ',') : ''}" placeholder="Ej: 28,5">
    <label>Cuánto costó</label>${moneyInput('coM', c.monto)}
    <div class="row muted" id="coPm3" style="margin-top:6px"></div>
    <label>¿Cómo se pagó?</label><div class="chips" id="coO">${[['caja', 'De la caja'], ['transferencia', 'Transferencia'], ['tarjeta', 'Otro medio'], ['pendiente', 'Todavía no se paga']].map(([k, n]) => `<button class="${orig === k ? 'on' : ''}" data-act="chip" data-v="${k}">${n}</button>`).join('')}</div>
    <label>Fecha</label><input id="coF" type="date" value="${c.fecha}" max="${M.hoy()}">
    ${c.cantidad && !c.m3 ? `<p class="muted small">Anotado antes como: ${esc(c.cantidad)}</p>` : ''}
    <div class="btns mt">${c.id ? '<button class="btn danger" id="coDel">Borrar</button>' : ''}<button class="btn primary" id="coOk" style="flex:2">Guardar</button></div>`, {
    mount: el => {
      const m3v = () => { const x = parseFloat(String(val('coM3')).replace(/\./g, '').replace(',', '.')); return isNaN(x) ? 0 : x; };
      const upd = () => { const m = num('coM') || 0, v = m3v(); el.querySelector('#coPm3').innerHTML = m && v ? `<span class="grow">Costo por m³</span><b>${M.fmt$(Math.round(m / v))}</b>` : ''; };
      el.addEventListener('input', () => setTimeout(upd, 0));
      el.querySelector('#coCub')?.addEventListener('change', e => { const o = e.target.selectedOptions[0]; if (o && o.dataset.m3) { el.querySelector('#coM3').value = String(o.dataset.m3).replace('.', ','); upd(); } });
      upd();
      el.querySelector('#coOk').addEventListener('click', () => {
        const monto = num('coM');
        if (!(monto > 0)) return toast('Escribe cuánto costó');
        const fecha = val('coF') || M.hoy();
        if (fecha > M.hoy()) return toast('La fecha no puede ser después de hoy');
        const o = el.querySelector('#coO .on')?.dataset.v || 'transferencia';
        const nuevoC = !c.id;
        if (c.salidaId) DB.remove('salidas', c.salidaId);
        let cr = DB.put('compras', { ...c, ts: c.ts || Date.now(), userId: c.userId || state.user, proveedor: val('coP'), detalle: val('coD'), m3: m3v(), cubicacionId: el.querySelector('#coCub')?.value || null, monto, fecha, pagado: o !== 'pendiente', origen: o === 'pendiente' ? null : o, salidaId: null });
        if (o === 'caja') {
          const [y, m, dd] = fecha.split('-').map(Number);
          const s = DB.put('salidas', { ts: fecha === M.hoy() ? Date.now() : new Date(y, m - 1, dd, 12).getTime(), dia: fecha, motivo: 'compra', monto, compraId: cr.id, detalle: 'Camionada' + (cr.proveedor ? ' · ' + cr.proveedor : ''), userId: state.user });
          cr = DB.put('compras', { ...cr, salidaId: s.id });
        }
        if (nuevoC) AVISOS.compra(cr);
        closeSheet(); render(); toast('Camionada guardada');
      });
      el.querySelector('#coDel')?.addEventListener('click', () => confirmSheet('¿Borrar camionada?', '', 'Borrar', () => { if (c.salidaId) DB.remove('salidas', c.salidaId); DB.remove('compras', c.id); render(); }, true));
    },
  });
};

// ================= REPORTES =================
function rango(p) {
  const d = new Date(); const H = M.hoy(d);
  if (p === 'hoy') return [H, H];
  if (p === 'ayer') { const y = new Date(d); y.setDate(d.getDate() - 1); const s = M.hoy(y); return [s, s]; }
  if (p === 'semana') { const s = new Date(d); const wd = (d.getDay() + 6) % 7; s.setDate(d.getDate() - wd); return [M.hoy(s), H]; }
  if (p === 'mes') return [H.slice(0, 8) + '01', H];
  if (p === 'mesant') { const s = new Date(d.getFullYear(), d.getMonth() - 1, 1); const e = new Date(d.getFullYear(), d.getMonth(), 0); return [M.hoy(s), M.hoy(e)]; }
  return [state.rDesde || H, state.rHasta || H];
}
SCREENS.reportes = () => {
  if (!can('reportes')) return sinPermiso;
  const per = state.rPer || 'semana';
  const [desde, hasta] = rango(per);
  const ventas = DB.all('ventas').filter(v => !v.anulada && v.dia >= desde && v.dia <= hasta);
  const gastos = DB.all('gastos').filter(g => g.fecha >= desde && g.fecha <= hasta);
  const compras = DB.all('compras').filter(c => c.fecha >= desde && c.fecha <= hasta);
  const salidas = DB.all('salidas').filter(s => s.dia >= desde && s.dia <= hasta);
  const senas = DB.all('pedidos').flatMap(p => p.senas || []).filter(s => s.dia >= desde && s.dia <= hasta);
  const tSenas = senas.reduce((s, x) => s + x.monto, 0);
  const total = ventas.reduce((s, v) => s + v.total, 0) + tSenas;
  const tGastos = gastos.reduce((s, x) => s + x.monto, 0);
  const tCompras = compras.reduce((s, x) => s + x.monto, 0);
  const tSalGasto = salidas.filter(s => !s.compraId && M.MOTIVOS_SALIDA[s.motivo]?.gasto).reduce((s, x) => s + x.monto, 0);
  const tRetiros = salidas.filter(s => !s.compraId && !M.MOTIVOS_SALIDA[s.motivo]?.gasto).reduce((s, x) => s + x.monto, 0);
  const porPago = {}; for (const v of ventas) for (const x of M.partes(v)) porPago[x.medio] = (porPago[x.medio] || 0) + x.monto;
  const g = M.agrupar(ventas);
  const porVend = {}; for (const v of ventas) { porVend[v.userId] = porVend[v.userId] || { n: 0, t: 0 }; if (!v.devolucionDe) porVend[v.userId].n++; porVend[v.userId].t += v.total; }
  const porDia = {}; for (const v of ventas) porDia[v.dia] = (porDia[v.dia] || 0) + v.total;
  const dias = Object.keys(porDia).sort();
  const maxDia = Math.max(1, ...Object.values(porDia));
  const maxPago = Math.max(1, ...Object.values(porPago));
  // Ranking de productos
  const rank = {};
  for (const v of ventas) for (const it of v.items) {
    const k = (it.productoId || it.nombre) + '|' + (it.largo || '');
    const r = rank[k] || (rank[k] = { it, cant: 0, total: 0, pulg: 0 });
    r.cant += it.cantidad; r.total += it.total; r.pulg += M.pulgLinea(it);
  }
  const top = Object.values(rank).sort((a, b) => b.cant - a.cant).slice(0, 20);
  const pers = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['semana', 'Esta semana'], ['mes', 'Este mes'], ['mesant', 'Mes pasado'], ['otro', 'Elegir fechas']];
  const html = `
    <div class="seg">${pers.map(([k, n]) => `<button class="${per === k ? 'on' : ''}" data-act="rPer" data-v="${k}">${n}</button>`).join('')}</div>
    ${per === 'otro' ? `<div class="row mb"><input type="date" id="rD" value="${desde}"><span>a</span><input type="date" id="rH" value="${hasta}"></div>` : `<p class="muted" style="margin:0 4px 10px">${desde === hasta ? M.fechaLarga(desde) : `Del ${desde.split('-').reverse().join('-')} al ${hasta.split('-').reverse().join('-')}`}</p>`}
    <div class="kpis">
      <div class="kpi"><div class="l">Vendido</div><div class="v">${M.fmt$(total)}</div><div class="small muted">${M.nVentas(ventas)} ventas${tSenas ? ` + abonos ${M.fmt$(tSenas)}` : ''}</div></div>
      <div class="kpi"><div class="l">Gastos + salidas</div><div class="v bad">${M.fmt$(tGastos + tSalGasto)}</div></div>
      <div class="kpi"><div class="l">Compras de madera</div><div class="v bad">${M.fmt$(tCompras)}</div></div>
      <div class="kpi"><div class="l">Queda (aprox.)</div><div class="v ${total - tGastos - tSalGasto - tCompras >= 0 ? 'ok' : 'bad'}">${M.fmt$(total - tGastos - tSalGasto - tCompras)}</div><div class="small muted">ventas − gastos − compras</div></div>
    </div>
    <div class="card"><h2>Pulgadas vendidas por largo</h2>
      ${g.bloques.length ? `<table class="t"><thead><tr><th>Largo</th><th class="n">Piezas</th><th class="n">Pulgadas</th><th class="n">Monto</th></tr></thead><tbody>${g.bloques.map(b => `<tr><td><b>${b.largo} m</b></td><td class="n">${M.fmtN(b.piezas)}</td><td class="n"><b>${M.fmtN(b.pulgadas)}</b></td><td class="n">${M.fmt$(b.total)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin ventas de madera.</p>'}
    </div>
    ${g.bloques.map(b => `<div class="card"><h2>${b.largo} m</h2><table class="t"><thead><tr><th>Producto</th><th class="n">Piezas</th><th class="n">Pulg.</th><th class="n">Monto</th></tr></thead><tbody>${b.lineas.map(l => `<tr><td>${M.TIPOS[l.tipo]} ${M.fmtN(l.grosor)}×${M.fmtN(l.ancho)} ${l.calidad === 'primera' ? '1ª' : l.calidad === 'segunda' ? '2ª' : ''}</td><td class="n">${M.fmtN(l.cantidad)}</td><td class="n">${M.fmtN(l.pulgadas)}</td><td class="n">${M.fmt$(l.total)}</td></tr>`).join('')}<tr><td><b>Total</b></td><td class="n"><b>${M.fmtN(b.piezas)}</b></td><td class="n"><b>${M.fmtN(b.pulgadas)}</b></td><td class="n"><b>${M.fmt$(b.total)}</b></td></tr></tbody></table></div>`).join('')}
    ${g.otros.length ? `<div class="card"><h2>Otros productos</h2><table class="t"><tbody>${g.otros.map(l => `<tr><td>${esc(M.nombreLinea(l))}</td><td class="n">${M.fmt$(l.total)}</td></tr>`).join('')}${g.despacho ? `<tr><td>Despachos</td><td class="n">${M.fmt$(g.despacho)}</td></tr>` : ''}</tbody></table></div>` : ''}
    <div class="card"><h2>Cómo pagaron</h2><div class="bars">${Object.keys(M.PAGOS).filter(k => porPago[k]).map(k => `<div class="b"><span>${M.PAGOS[k].icon} ${M.PAGOS[k].nombre}</span><div class="track"><div class="fill" style="width:${(porPago[k] / maxPago * 100).toFixed(1)}%;background:${M.PAGOS[k].color}"></div></div><b>${M.fmt$(porPago[k])}</b></div>`).join('') || '<p class="muted">Sin ventas.</p>'}</div></div>
    ${dias.length > 1 ? `<div class="card"><h2>Ventas por día</h2><div class="bars">${dias.map(d => `<div class="b"><span>${new Date(d + 'T12:00').toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })}</span><div class="track"><div class="fill" style="width:${(porDia[d] / maxDia * 100).toFixed(1)}%"></div></div><b>${M.fmt$(porDia[d])}</b></div>`).join('')}</div></div>` : ''}
    <div class="card"><h2>Por vendedor</h2><table class="t"><tbody>${Object.entries(porVend).sort((a, b) => b[1].t - a[1].t).map(([u, x]) => `<tr><td>${esc(DB.all('usuarios', true).find(z => z.id === u)?.nombre || '¿?')}</td><td class="n">${x.n} ventas</td><td class="n"><b>${M.fmt$(x.t)}</b></td></tr>`).join('') || '<tr><td class="muted">Sin ventas.</td></tr>'}</tbody></table></div>
    <div class="card"><h2>Lo que más se vende</h2><p class="small muted" style="margin-top:0">Sirve para saber qué medidas producir más.</p><table class="t"><thead><tr><th>Producto</th><th class="n">Cant.</th><th class="n">Monto</th></tr></thead><tbody>${top.map(r => `<tr><td>${esc(r.it.nombre)}${r.it.kind === 'madera' ? ` <span class="pill">${r.it.largo}</span>` : ''}</td><td class="n">${M.fmtN(r.cant)}</td><td class="n">${M.fmt$(r.total)}</td></tr>`).join('') || '<tr><td class="muted">Sin ventas.</td></tr>'}</tbody></table></div>
    <div class="card"><h2>Gastos y salidas</h2><table class="t"><tbody>
      ${Object.entries(gastos.reduce((m, x) => (m[x.categoria] = (m[x.categoria] || 0) + x.monto, m), {})).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${M.fmt$(v)}</td></tr>`).join('')}
      ${Object.entries(salidas.reduce((m, x) => (m[x.motivo] = (m[x.motivo] || 0) + x.monto, m), {})).map(([k, v]) => `<tr><td>Salida de caja: ${M.MOTIVOS_SALIDA[k]?.nombre || k}</td><td class="n">${M.fmt$(v)}</td></tr>`).join('')}
      ${!gastos.length && !salidas.length ? '<tr><td class="muted">Nada anotado.</td></tr>' : ''}
    </tbody></table>${tRetiros ? `<p class="small muted">Los retiros del dueño y anticipos a trabajadores (${M.fmt$(tRetiros)}) no se cuentan como gasto.</p>` : ''}</div>
    <div class="card"><h2>Fiado</h2><p style="margin:0">Deuda total de clientes hoy: <b class="warn">${M.fmt$(M.deudaTotal())}</b></p></div>
    <div class="btns"><button class="btn" data-act="informeDia">📤 Ver o reenviar informe de un día</button></div>`;
  return {
    title: 'Reportes', html,
    mount: app => {
      const a = app.querySelector('#rD'), b = app.querySelector('#rH');
      if (a) { a.addEventListener('change', () => { state.rDesde = a.value; render(); }); b.addEventListener('change', () => { state.rHasta = b.value; render(); }); }
    },
  };
};
ACT.rPer = d => { if (d.v === 'otro') { const [a, b] = rango(state.rPer || 'semana'); state.rDesde = a; state.rHasta = b; } state.rPer = d.v; render(); };
ACT.informeDia = () => {
  openSheet('Informe de un día', `<label>Día</label><input type="date" id="idD" value="${M.hoy()}" max="${M.hoy()}"><button class="btn primary block mt" id="idOk">Ver informe</button>`, {
    mount: el => el.querySelector('#idOk').addEventListener('click', () => go('cierre', { dia: val('idD') || M.hoy() })),
  });
};

// ================= AVISOS POR CORREO =================
ACT.correoAyuda = () => {
  const cfg = DB.get('config', 'config') || { id: 'config' };
  const clave = cfg.correoClave || Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => b.toString(16).padStart(2, '0')).join('');
  openSheet('Avisos por correo', `
    <label>¿A qué correos llegan los avisos? <small>(separados por coma)</small></label>
    <input id="crC" type="email" multiple value="${esc(cfg.correos || '')}" placeholder="nombre@gmail.com, otro@gmail.com" autocomplete="off">
    <ol style="padding-left:20px;line-height:1.55">
      <li>Toca <button class="btn sm" data-act="correoCopiar">Copiar código</button></li>
      <li>Entra a <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener"><b>script.google.com</b></a> con tu cuenta de Google. Se abre un proyecto nuevo: borra lo que tiene y pega el código.</li>
      <li>Arriba elige la función <b>probar</b> y toca <b>Ejecutar</b>. Google pide permiso: toca <b>Revisar permisos</b>, elige tu cuenta, <b>Configuración avanzada</b> → <b>Ir a…</b> → <b>Permitir</b>. Te llegará un correo de prueba.</li>
      <li>Toca <b>Implementar → Nueva implementación</b> (si cambias el código, tienes que hacer otra implementación nueva y pegar la URL nueva). En el engranaje elige <b>Aplicación web</b>. En "Quién tiene acceso" elige <b>Cualquier persona</b>. Toca <b>Implementar</b> y copia la <b>URL de la aplicación web</b>.</li>
      <li>Pégala aquí:</li>
    </ol>
    <input id="crU" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(cfg.correoUrl || '')}" autocomplete="off">
    <button class="btn primary block mt" id="crOk">Guardar y mandar prueba</button>`, {
    mount: el => {
      state._correoClave = clave;
      el.querySelector('#crOk').addEventListener('click', () => {
        const correos = val('crC'), url = val('crU');
        if (!/@/.test(correos)) return toast('Escribe al menos un correo');
        if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(url)) return toast('Pega la URL que termina en /exec');
        DB.put('config', { ...cfg, id: 'config', correos, correoUrl: url, correoClave: clave });
        closeSheet(); render(); ACT.correoProbar();
      });
    },
  });
};
ACT.correoCopiar = () => copy(scriptGoogle(val('crC'), state._correoClave));
ACT.correoProbar = async () => {
  openSheet('Probando el correo…', '<p class="muted">Esperando respuesta de Google…</p>');
  const r = await probarCorreo();
  openSheet(r.ok ? '✅ Correo enviado' : 'El correo no salió', `<p style="line-height:1.5">${r.msg}</p><button class="btn primary block mt" data-act="closeSheet">Entendido</button>${r.ok ? '' : '<button class="btn block mt" data-act="correoAyuda">Ver los pasos de nuevo</button>'}`);
};
ACT.correoQuitar = () => confirmSheet('¿Desactivar los avisos por correo?', '', 'Desactivar', () => { const c = DB.get('config', 'config'); DB.put('config', { ...c, correoUrl: '' }); render(); }, true);

ACT.borrarPrueba = () => {
  const cols = ['ventas', 'abonos', 'salidas', 'devprestamos', 'ingresos', 'entregas', 'faltas', 'cajas', 'gastos', 'compras', 'pedidos', 'clientes'];
  const n = cols.reduce((t, c) => t + DB.all(c).length, 0);
  confirmSheet('¿Borrar todos los movimientos?', `Se borrarán <b>${n}</b> registros en todos los celulares. Productos, usuarios y configuración quedan igual. <b>No se puede deshacer.</b>`, 'Sí, borrar todo', () => {
    confirmSheet('¿Seguro?', 'Última confirmación.', 'Borrar definitivamente', () => {
      for (const c of cols) for (const r of DB.all(c)) DB.remove(c, r.id);
      state.cart = []; render(); toast('Listo, la app quedó en cero');
    }, true);
  }, true);
};

// ================= PANTALLA PRINCIPAL: agregar y ordenar =================
const principales = () => DB.all('productos').filter(p => p.destacado && p.activo !== false).sort((a, b) => (a.orden || 0) - (b.orden || 0));
function reordenar(lista) { lista.forEach((p, i) => { if (p.orden !== i + 1) DB.put('productos', { ...p, orden: i + 1 }); }); }
ACT.ordenarPrincipal = () => {
  const lista = principales();
  openSheet('Pantalla principal', `
    <p class="muted" style="margin-top:0">Así aparecen al vender, de arriba hacia abajo (de a dos por fila en el celular). Usa las flechas para moverlos.</p>
    <div class="card" style="padding:6px 12px"><ul class="list">${lista.map((p, i) => `<li>${productSVG(p, 40)}<div class="grow"><b>${esc(M.nombreProducto(p))}</b>${p.kind === 'madera' ? ` <span class="pill">${p.largo} m</span>` : ''}</div>
      <button class="btn sm" data-act="ppMover" data-id="${p.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button>
      <button class="btn sm" data-act="ppMover" data-id="${p.id}" data-d="1" ${i === lista.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button>
      <button class="btn sm danger" data-act="ppQuitar" data-id="${p.id}" aria-label="Quitar">✕</button></li>`).join('') || '<li class="muted">No hay productos en la pantalla principal.</li>'}</ul></div>
    <button class="btn primary block" data-act="ppAgregar">＋ Agregar un producto a esta pantalla</button>`);
};
ACT.ppMover = d => {
  const l = principales(); const i = l.findIndex(p => p.id === d.id); const j = i + Number(d.d);
  if (j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]]; reordenar(l); render(); ACT.ordenarPrincipal();
};
ACT.ppQuitar = d => { const p = DB.get('productos', d.id); DB.put('productos', { ...p, destacado: false }); render(); ACT.ordenarPrincipal(); };
ACT.ppAgregar = () => {
  const lista = () => {
    const q = (val('ppQ') || '').toLowerCase().replace(/\s/g, '').replace(/[×*]/g, 'x');
    const ps = DB.all('productos').filter(p => !p.destacado && p.activo !== false && (!q || (M.nombreProducto(p, true) + (p.kind === 'madera' ? p.grosor + 'x' + p.ancho : '')).toLowerCase().replace(/\s/g, '').replace(/×/g, 'x').includes(q))).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'madera' ? 1 : -1) || (a.largo || '').localeCompare(b.largo || '') || M.ordenProductos(a, b));
    return ps.slice(0, 40).map(p => `<li class="tap" data-act="ppPick" data-id="${p.id}">${productSVG(p, 40)}<div class="grow"><b>${esc(M.nombreProducto(p))}</b>${p.kind === 'madera' ? ` <span class="pill">${p.largo} m</span>` : ''}<div class="small muted">${p.precio ? M.fmt$(p.precio) : 'Precio al vender'}</div></div><span class="muted">＋</span></li>`).join('') || '<li class="muted">No se encontró. Puedes crearlo abajo.</li>';
  };
  openSheet('Agregar a la pantalla principal', `
    <input id="ppQ" placeholder="Buscar: 2x5, tabla, aserrín…" autocomplete="off">
    <ul class="list mt" id="ppL">${lista()}</ul>
    <div class="btns mt"><button class="btn" data-act="ppNuevoOtro">＋ Crear producto nuevo</button><button class="btn" data-act="ppNuevaMadera">＋ Crear medida de madera</button></div>`, {
    focus: 'ppQ',
    mount: el => el.querySelector('#ppQ').addEventListener('input', () => { el.querySelector('#ppL').innerHTML = iconizeLista(lista()); }),
  });
};
const iconizeLista = h => h.replace(/＋/g, '+');
ACT.ppPick = d => {
  const p = DB.get('productos', d.id);
  DB.put('productos', { ...p, destacado: true, orden: principales().length + 1 });
  render(); toast('Agregado a la pantalla principal'); ACT.ordenarPrincipal();
};
ACT.ppNuevoOtro = () => { state._nuevoDestacado = true; ACT.editarOtro({}); };
ACT.ppNuevaMadera = () => { state._nuevoDestacado = true; ACT.generador(); };
