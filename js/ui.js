// Utilidades de interfaz compartidas: estado, navegación, hojas y avisos.
import * as DB from './db.js';
import { iconize, plain, ic } from './ic.js';
export { ic };

export const state = {
  user: null,
  screen: 'vender',
  params: {},
  history: [],
  cart: [],
  venderTab: 'top',
  venderTipo: 'todos',
  venderGrosor: 'todos',
  buscar: '',
};

export const SCREENS = {};
export const ACT = {};

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
export const num = id => { const v = val(id).replace(/\./g, '').replace(',', '.').replace(/[^0-9.\-]/g, ''); return v === '' ? NaN : Number(v); };

export function me() { return state.user ? DB.get('usuarios', state.user) : null; }
// Permisos que se pueden dar o quitar a cada persona (Más → Usuarios).
// Los administradores siempre tienen todo.
export const PERMISOS = {
  editarVentas: 'Cambiar, devolver o borrar ventas de hoy',
  reportes: 'Ver reportes',
  pagos: 'Confirmar pagos de fiado',
  gastos: 'Anotar gastos y compras de madera',
  productos: 'Agregar productos y cambiar precios',
  historial: 'Ver ventas borradas, cambios y ventas de otros días',
  cubicacion: 'Cubicación',
  prestamos: 'Anticipos a trabajadores',
};
export function permisoBase(u, what) {
  const r = u.rol;
  if (r === 'admin') return true;
  if (r === 'encargado') return ['editarVentas', 'reportes', 'pagos', 'gastos'].includes(what);
  return what === 'editarVentas' || (what === 'gastos' && !!u.puedeGastos);
}
// Fiados y préstamos a trabajadores en el mismo lugar (solo quien ve préstamos ve las pestañas)
export const segDeudas = actual => can('prestamos') ? `<div class="seg"><button class="${actual === 'fiados' ? 'on' : ''}" data-act="tab" data-to="fiados">Clientes (fiado)</button><button class="${actual === 'prestamos' ? 'on' : ''}" data-act="tab" data-to="prestamos">Trabajadores</button></div>` : '';
export function can(what) {
  const u = me();
  if (!u) return false;
  if (u.rol === 'admin') return true;
  if (what === 'admin') return false;
  if (u.permisos && what in u.permisos) return !!u.permisos[what];
  return permisoBase(u, what);
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const o = document.getElementById('overlay');
  clearTimeout(toastTimer);
  o.innerHTML = `<div class="toast">${esc(plain(msg))}</div>`;
  toastTimer = setTimeout(() => { o.innerHTML = ''; }, ms);
}

export function done(title = 'Venta guardada', sub = '', ms = 1600) {
  const o = document.getElementById('overlay');
  clearTimeout(toastTimer);
  o.innerHTML = `<div class="done" data-act="closeOverlay"><div><div class="chk">${ic('check')}</div><h1>${esc(plain(title))}</h1>${sub ? `<p style="font-size:1.2rem">${esc(plain(sub))}</p>` : ''}</div></div>`;
  if (navigator.vibrate) navigator.vibrate(60);
  toastTimer = setTimeout(() => { o.innerHTML = ''; }, ms);
}
ACT.closeOverlay = () => { document.getElementById('overlay').innerHTML = ''; };

// ---- Hojas (ventanas que suben desde abajo) ----
let sheetStack = [];
export function openSheet(title, body, opts = {}) {
  const el = document.getElementById('sheet');
  // Si ya hay una hoja abierta (ej. al tocar − o +), se cambia el contenido sin animación ni salto
  const prev = el.querySelector('.sheet');
  const mismo = prev && sheetStack.length && sheetStack[sheetStack.length - 1].title === title;
  const scroll = mismo ? prev.scrollTop : 0;
  sheetStack.push({ title, body, opts });
  el.innerHTML = iconize(`<div class="sheet-wrap${prev ? ' sin-anim' : ''}" data-act="sheetBg"><div class="sheet" role="dialog" aria-label="${esc(title)}">
    <div class="grip"></div>
    <div class="sheet-head">${opts.icon || ''}<h2 class="grow">${title}</h2><button class="x" data-act="closeSheet" aria-label="Cerrar">✕</button></div>
    ${body}
  </div></div>`);
  document.body.style.overflow = 'hidden';
  if (scroll) el.querySelector('.sheet').scrollTop = scroll;
  if (opts.focus) setTimeout(() => { const f = document.getElementById(opts.focus); if (f) { f.focus(); if (f.select) f.select(); } }, 220);
  if (opts.mount) opts.mount(el.firstElementChild);
}
export function closeSheet() {
  sheetStack = [];
  document.getElementById('sheet').innerHTML = '';
  document.body.style.overflow = '';
}
export const sheetOpen = () => !!document.getElementById('sheet').innerHTML;
ACT.closeSheet = closeSheet;
ACT.sheetBg = (d, el, ev) => { if (ev.target === el) closeSheet(); };

export function confirmSheet(title, text, okLabel, onOk, danger = false) {
  openSheet(title, `<p style="font-size:1.1rem">${text}</p>
    <div class="btns mt"><button class="btn" data-act="closeSheet">Volver</button>
    <button class="btn ${danger ? 'danger' : 'primary'}" id="cfOk">${esc(okLabel)}</button></div>`,
  { mount: el => el.querySelector('#cfOk').addEventListener('click', () => { closeSheet(); onOk(); }) });
}

// ---- Navegación ----
let renderFn = () => {};
export function setRender(fn) { renderFn = fn; }
export function render() { renderFn(); }
export function go(screen, params = {}, push = true) {
  if (push && state.screen !== screen) state.history.push({ screen: state.screen, params: state.params });
  state.screen = screen;
  state.params = params;
  closeSheet();
  render();
  window.scrollTo(0, 0);
}
export function back() {
  const h = state.history.pop();
  if (h) { state.screen = h.screen; state.params = h.params; } else state.screen = 'vender';
  render();
}
ACT.go = d => go(d.to, d.id ? { id: d.id } : {});
ACT.back = back;
ACT.tab = d => { state.history = []; go(d.to, {}, false); };

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const fn = ACT[el.dataset.act];
  if (fn) { fn(el.dataset, el, ev); }
});

// Campo de dinero
export function moneyInput(id, value = '', placeholder = '0') {
  const v = value === '' || value == null || isNaN(value) ? '' : Math.round(value);
  return `<div class="money"><input id="${id}" type="text" inputmode="numeric" autocomplete="off" placeholder="${placeholder}" value="${v === '' ? '' : Number(v).toLocaleString('es-CL')}" data-money></div>`;
}
document.addEventListener('input', ev => {
  const el = ev.target;
  if (el.matches && el.matches('input[data-money]')) {
    const digits = el.value.replace(/[^0-9]/g, '');
    el.value = digits ? Number(digits).toLocaleString('es-CL') : '';
  }
});

export const initials = n => String(n || '?').trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
export const avatar = (u, big = false) => `<span class="avatar ${big ? 'big' : ''}" style="background:${esc(u?.color || '#8a4b1f')}">${esc(initials(u?.nombre))}</span>`;
export const COLORES = ['#8a4b1f', '#2e7d32', '#1565c0', '#6a1b9a', '#c62828', '#00838f', '#ef6c00', '#4e342e'];

export function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiado ✔'); }
  catch {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); toast('Copiado ✔'); } catch { toast('No se pudo copiar'); }
    t.remove();
  }
}

// Campos de números (cantidad, precio, montos): al tocarlos quedan vacíos para escribir
// directo. Si se sale sin escribir nada, vuelve el número que había (nunca queda en 0 por error).
const esNumero = el => el && el.tagName === 'INPUT' && /^(numeric|decimal)$/.test(el.getAttribute('inputmode') || '') && !el.readOnly && !el.disabled;
function devolver(el) {
  if (!el || el.dataset.antes === undefined) return;
  if (el.value === '' && el.dataset.antes !== '') { el.value = el.dataset.antes; el.dispatchEvent(new Event('input', { bubbles: true })); }
  delete el.dataset.antes;
}
let tocado = null; // solo se vacía si la persona tocó el campo (no cuando la app pone el foco sola)
document.addEventListener('focusin', ev => {
  const el = ev.target;
  if (!esNumero(el) || el.value === '' || tocado !== el) return;
  tocado = null;
  el.dataset.antes = el.value;
  el.value = '';
});
document.addEventListener('focusout', ev => { if (esNumero(ev.target)) devolver(ev.target); });
// En iPhone tocar un botón no siempre saca el foco del campo: se devuelve antes de que el botón actúe
document.addEventListener('pointerdown', ev => {
  tocado = esNumero(ev.target) ? ev.target : null;
  const a = document.activeElement;
  if (esNumero(a) && ev.target !== a && !a.contains(ev.target)) devolver(a);
}, true);
