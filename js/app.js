// App principal: entrada, inicio de sesión, pantalla de vender y cobro.
import * as DB from './db.js';
import * as M from './model.js';
import { productSVG } from './icons.js';
import { iconize } from './ic.js';
import { state, SCREENS, ACT, esc, $, val, num, me, can, toast, done, openSheet, closeSheet, sheetOpen, go, render, setRender, moneyInput, avatar, confirmSheet } from './ui.js';
import './screens.js';
import './admin.js';
import './cubicacion.js';
import './prestamos.js';
import './finanzas.js';
import './costos.js';
import { pedidoDesdeCarro, senaDe } from './pedidos.js';
import { AVISOS, correoCierre } from './notify.js';
import { completarCatalogo } from './catalogo.js';

const LS_USER = 'pos_aserradero_usuario';

// ---------- Conexión por enlace (#c=...) ----------
// Lee la configuración desde un enlace o texto pegado (sirve también si lo pegan a mano)
function cfgDesdeTexto(txt) {
  const m = String(txt || '').match(/[#&]c=([^&\s]+)/);
  if (!m) return null;
  try { const cfg = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1]))))); return cfg.url && cfg.key ? cfg : null; } catch { return null; }
}
// Al abrir el enlace (también si la app ya estaba abierta en esa pestaña) se conecta y dice
// claro si funcionó o qué falló. No borra nada de lo anotado en este equipo.
async function readLink() {
  if (!/[#&]c=/.test(location.hash)) return;
  const txt = location.hash;
  history.replaceState(null, '', location.pathname + location.search);
  const cfg = cfgDesdeTexto(txt);
  if (!cfg) return resultadoConexion('⚠️ El enlace llegó cortado o no es el de la app. Copia el enlace completo de nuevo (Más → Configuración → Nube → Copiar enlace).');
  try { await DB.testCloud(cfg); } catch (e) { return resultadoConexion(`⚠️ No se pudo conectar a la nube. ${navigator.onLine ? 'Detalle: ' + esc(String(e.message || e).slice(0, 120)) : 'Este equipo no tiene internet.'}`); }
  DB.setCloudConfig(cfg);
  DB.resyncTodo(); // siempre baja todo de nuevo al abrir el enlace (sin borrar lo de este equipo)
  resultadoConexion('✔ Conectado a la nube. Bajando los datos de los otros celulares…', true);
  const t0 = Date.now();
  const esperar = setInterval(() => {
    if (DB.syncState.lastOk) { clearInterval(esperar); render(); resultadoConexion(`✔ Listo, este equipo está conectado y al día. Hay ${DB.all('ventas').length} ventas, ${DB.all('clientes').length} clientes y ${DB.all('trabajadores').length} trabajadores.`); }
    else if (Date.now() - t0 > 30000) { clearInterval(esperar); resultadoConexion(`⚠️ Se conectó, pero no se pudieron bajar los datos.${DB.syncState.error ? ' Detalle: ' + esc(String(DB.syncState.error).slice(0, 120)) : ''} Revisa el internet y toca Reintentar.`); }
  }, 1000);
}
function resultadoConexion(msg, espera = false) {
  const show = () => openSheet('Conectar a la nube', `<p style="font-size:1.15rem;margin-top:0">${msg}</p>${espera ? '' : '<button class="btn primary block mt" data-act="closeSheet" style="min-height:58px">Entendido</button>'}${msg.startsWith('⚠️ Se conectó') ? '<button class="btn block mt" data-act="syncNow">Reintentar</button>' : ''}`);
  setTimeout(show, 300);
}
readLink();
window.addEventListener('hashchange', readLink);
// En iPhone, la app de la pantalla de inicio no ve lo que se abrió en Safari:
// por eso se puede conectar pegando el enlace dentro de la app.
function avisoConectar() {
  if (DB.cloudConfig()) return '';
  return `<div class="card conectar"><b>Este celular todavía no está conectado</b><p class="small" style="margin:4px 0 10px">Para ver los productos y las ventas, conéctalo con el enlace que te mandaron por WhatsApp.</p><button class="btn primary block" data-act="conectarPegar">Conectar este celular</button></div>`;
}
// Aviso bien visible en todas las pantallas si este equipo no está conectado o la nube falla
const T0 = Date.now();
function avisoNube() {
  const s = DB.syncState;
  if (s.faltan && DB.cloudConfig()) return `<div class="banner warn mb"><span style="font-size:1.5rem">⚠️</span><div class="grow"><b>A este equipo le faltan datos de la nube.</b><div class="small">${s.faltan.map(f => `${f.col}: aquí ${f.local}, en la nube ${f.nube}`).join(' · ')}</div></div><button class="btn sm primary" data-act="resyncTodo">Bajar todo</button></div>`;
  if (state.screen === 'vender') return ''; // ahí ya sale la tarjeta "Conectar este celular"
  if (!DB.cloudConfig()) return `<div class="banner warn mb"><span style="font-size:1.5rem">⚠️</span><div class="grow"><b>Este equipo no está conectado a la nube.</b><div class="small">Lo que ves aquí no incluye lo de los otros celulares.</div></div><button class="btn sm primary" data-act="conectarPegar">Conectar</button></div>`;
  const sinBajar = !s.lastOk && Date.now() - T0 > 20000;
  if ((s.error && navigator.onLine) || sinBajar) return `<div class="banner warn mb"><span style="font-size:1.5rem">⚠️</span><div class="grow"><b>No se pudo bajar lo último de la nube.</b><div class="small">Puede que falten cosas de los otros celulares. Revisa el internet.</div></div><button class="btn sm" data-act="syncNow">Reintentar</button></div>`;
  return '';
}
ACT.conectarPegar = () => {
  openSheet('Conectar este celular', `
    <ol style="padding-left:20px;line-height:1.5;margin-top:0">
      <li>Abre WhatsApp y <b>mantén apretado</b> el enlace que te mandaron → <b>Copiar</b>. En el computador: clic derecho sobre el enlace → <b>Copiar</b>.</li>
      <li>Vuelve aquí y toca <b>Pegar enlace</b>.</li>
    </ol>
    <button class="btn primary block" data-act="conectarClip" style="min-height:60px">📋 Pegar enlace</button>
    <label class="mt">O pégalo aquí a mano</label>
    <textarea id="cnTxt" rows="3" placeholder="https://cesarwells.github.io/pos-aserradero/#c=…" style="width:100%"></textarea>
    <button class="btn block mt" data-act="conectarTxt">Conectar</button>`);
};
async function conectarCon(txt) {
  const cfg = cfgDesdeTexto(txt);
  if (!cfg) return toast('Ese no es el enlace de conexión. Pide que te lo manden de nuevo.');
  try { await DB.testCloud(cfg); } catch { return toast('No se pudo conectar. Revisa que tengas internet.'); }
  DB.setCloudConfig(cfg);
  closeSheet(); toast('✔ Conectado. Bajando productos y ventas…');
  setTimeout(() => location.reload(), 2500);
}
ACT.conectarClip = async () => {
  try { const t = await navigator.clipboard.readText(); if (t) return conectarCon(t); } catch {}
  toast('No pude leer lo copiado. Pégalo en el cuadro de abajo.');
  document.getElementById('cnTxt')?.focus();
};
ACT.conectarTxt = () => conectarCon(val('cnTxt'));

// Perfiles del aserradero (ids fijos para que sean los mismos en todos los
// celulares). La clave la elige cada uno la primera vez que entra.
const PERFILES = [
  { id: 'u-cesar', nombre: 'César', rol: 'admin', color: '#6e3f1d' },
  { id: 'u-rosario', nombre: 'Rosario', rol: 'admin', color: '#2f6b3a' },
  { id: 'u-checho', nombre: 'Checho', rol: 'admin', color: '#2b5a7d' },
  { id: 'u-francisco', nombre: 'Francisco', rol: 'vendedor', color: '#a84d16' },
];
for (const p of PERFILES) DB.seed('usuarios', { ...p, pin: '', activo: true });
DB.seed('config', { id: 'config', negocio: 'Aserradero', destinatarios: [], horaCierre: '19:00' });

// Charlata: viene de $1.000 y de $800 (botones rápidos al vender)
function ajustarCharlata() {
  for (const p of DB.all('productos')) if (p.kind === 'otro' && /charlata/i.test(p.nombre) && !p.precios) DB.put('productos', { ...p, precio: p.precio || 1000, precios: [1000, 800] });
}
// Perfiles repetidos con el mismo nombre (ej. el "César" del primer día + el precargado):
// se deja uno solo y todo lo que hizo el otro pasa a ese perfil.
const normNombre = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
function unirPerfiles() {
  const us = DB.all('usuarios').filter(u => u.activo !== false);
  const grupos = {};
  for (const u of us) (grupos[normNombre(u.nombre)] = grupos[normNombre(u.nombre)] || []).push(u);
  const nVentas = id => DB.all('ventas').filter(v => v.userId === id).length;
  for (const g of Object.values(grupos)) {
    if (g.length < 2) continue;
    g.sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || nVentas(b.id) - nVentas(a.id) || (a.id.startsWith('u-') ? -1 : 1));
    const [keep, ...otros] = g;
    const rolFinal = g.some(u => u.rol === 'admin') ? 'admin' : keep.rol;
    DB.put('usuarios', { ...keep, rol: rolFinal });
    const ids = new Set(otros.map(u => u.id));
    for (const col of DB.COLS) {
      if (col === 'usuarios') continue;
      for (const r of DB.all(col, true)) {
        const cambios = {};
        for (const [k, v] of Object.entries(r)) if (typeof v === 'string' && ids.has(v) && (k.endsWith('Por') || k === 'userId')) cambios[k] = keep.id;
        if (Object.keys(cambios).length) DB.put(col, { ...r, ...cambios });
      }
    }
    for (const u of otros) DB.remove('usuarios', u.id);
    if (ids.has(localStorage.getItem(LS_USER))) { localStorage.setItem(LS_USER, keep.id); if (state.user) state.user = keep.id; }
  }
}
// Cierre automático: si nadie cerró la caja, a las 22:00 se cierra sola con lo que
// debería haber. Corre en cualquier celular que tenga la app abierta (o al abrirla después).
function cierreAutomatico() {
  const hoy = M.hoy(), hora = new Date().getHours();
  for (const c of DB.all('cajas')) {
    if (c.cerrada || !c.dia) continue;
    if (c.dia > hoy || (c.dia === hoy && hora < 22)) continue;
    const d = M.datosDia(c.dia);
    const ts = Date.now();
    DB.put('cajas', { ...c, cerrada: true, auto: true, conteo: d.esperado, cerradaPor: 'auto', tsCierre: ts, correoCierre: true, cierres: [...(c.cierres || []), { ts, por: 'auto', auto: true, contado: d.esperado, queda: d.esperado, esperado: d.esperado, diferencia: 0 }] });
    correoCierre(c.dia).catch(e => console.error(e));
  }
}
setInterval(cierreAutomatico, 60000);
const ajustes = () => { ajustarCharlata(); completarCatalogo(); unirPerfiles(); cierreAutomatico(); M.numerar(); M.repararPedidos(); };
setInterval(() => { M.numerar(); M.repararPedidos(); }, 20000);
ajustes(); setTimeout(ajustes, 8000);

state.user = localStorage.getItem(LS_USER);
if (state.user && !DB.get('usuarios', state.user)) state.user = null;

// ---------- Render general ----------
// Arriba a la derecha: botón de Caja con lo vendido hoy y el estado de la nube
function cajaChip() {
  const s = DB.syncState;
  let nube = '';
  if (s.enabled) {
    const pend = DB.pendingCount();
    nube = !navigator.onLine ? '<span class="nube bad" title="Sin internet">📴</span>' : s.error ? `<span class="nube bad" title="${esc(s.error)}">⚠️</span>` : pend ? '<span class="nube" title="Subiendo">⏳</span>' : '<span class="nube" title="Al día">☁️</span>';
  }
  const hoy = M.hoy(), caja = DB.get('cajas', hoy);
  // Lo vendido hoy (el efectivo en caja se ve al entrar)
  const vend = M.datosDia(hoy).total;
  const estado = caja && caja.cerrada ? 'Vendido hoy 🔒' : 'Vendido hoy';
  const monto = M.fmt$(vend);
  return `<button class="cajachip ${state.screen === 'caja' || state.screen === 'cierre' ? 'on' : ''} ${caja && caja.cerrada ? 'cerrada' : ''}" data-act="tab" data-to="caja" aria-label="Caja">${nube}<span class="cc"><small>${estado}</small><b>${monto}</b></span></button>`;
}
function tabs() {
  const pendientes = can('pagos') ? DB.all('abonos').filter(a => a.estado === 'pendiente').length : 0;
  const t = [
    ['dia', '🧾', 'Ventas'],
    ['pedidos', '📋', 'Pedidos', DB.all('pedidos').filter(p => (p.estado === 'pendiente' || p.estado === 'listo') && p.entrega && p.entrega <= M.hoy()).length],
    ['vender', '$', 'Vender', 0, 'centro'],
    ['fiados', '📒', 'Fiados', pendientes],
    ['mas', '☰', 'Más'],
  ];
  const root = { dia: 'dia', vender: 'vender', pedidos: 'pedidos', pedido: 'pedidos', fiados: 'fiados', cliente: 'fiados', prestamos: 'fiados', trabajador: 'fiados', caja: 'caja', cierre: 'caja' }[state.screen] || 'mas';
  return `<nav class="tabs">${t.map(([k, ic, n, b, cl]) => `<button data-act="tab" data-to="${k}" class="${root === k ? 'on' : ''} ${cl || ''}"><span class="ic">${ic}</span>${n}${b ? `<span class="badge">${b}</span>` : ''}</button>`).join('')}</nav>`;
}

function renderApp() {
  const app = document.getElementById('app');
  const u = me();
  if (!DB.all('usuarios').length) { app.innerHTML = iconize(SCREENS.setup()); return; }
  if (!u) { app.innerHTML = iconize(SCREENS.login()); return; }
  const scr = SCREENS[state.screen] || SCREENS.vender;
  const out = scr(state.params) || {};
  const isRoot = ['vender', 'pedidos', 'dia', 'fiados', 'prestamos', 'caja', 'mas'].includes(state.screen);
  app.innerHTML = iconize(`
    <header class="topbar">
      ${isRoot ? '' : '<button class="back" data-act="back" aria-label="Volver">‹</button>'}
      <h1>${out.title || ''}</h1>
      ${cajaChip()}
      <button class="who" data-act="go" data-to="mas">${avatar(u)}<span>${esc(u.nombre.split(' ')[0])}</span></button>
    </header>
    <main class="main">${avisoNube()}${out.html || ''}</main>
    ${out.after || ''}
    ${tabs()}`);
  if (out.mount) out.mount(app);
}
// El carro actual también se guarda en el celular, por si la app se recarga
const LS_CARRO = 'pos_aserradero_carro_v1';
try { const c = JSON.parse(localStorage.getItem(LS_CARRO) || 'null'); if (c && c.cart && c.cart.length) { state.cart = c.cart; state.conIva = !!c.conIva; state.descuento = c.descuento || 0; state.cartNombre = c.nombre || ''; state.cartFecha = c.fecha || null; state.cartFechaCaja = !!c.fechaCaja; state.cartCliente = c.cliente || null; if (c.pedidoEntrega && DB.get('pedidos', c.pedidoEntrega)) state.pedidoEntrega = c.pedidoEntrega; } } catch {}
const guardarCarro = () => { if (!state.cart.length && !sheetOpen()) state.conIva = false;
  if (!state.cart.length && !sheetOpen()) { state.cartNombre = ''; state.cartFecha = null; state.cartFechaCaja = false; state.cartCliente = null; } try { localStorage.setItem(LS_CARRO, JSON.stringify({ cart: state.cart, conIva: !!state.conIva, descuento: state.descuento || 0, nombre: state.cartNombre || '', fecha: state.cartFecha || null, fechaCaja: !!state.cartFechaCaja, cliente: state.cartCliente || null, pedidoEntrega: state.pedidoEntrega || null })); } catch {} };
window.addEventListener('pagehide', guardarCarro);
setRender(() => { guardarCarro(); renderApp(); });

DB.onChange(info => {
  if (info.local) return; // los cambios locales ya redibujan
  // No redibujar mientras alguien escribe en la pantalla principal
  const a = document.activeElement;
  if (a && a.closest && a.closest('#app') && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) {
    if (info.remote) pendingRender = true;
    return;
  }
  if (info.remote || info.sync) render();
});
let pendingRender = false;
document.addEventListener('focusout', () => { if (pendingRender) { pendingRender = false; setTimeout(render, 50); } });

// ---------- Primera vez ----------
SCREENS.setup = () => `
  <div class="login">
    ${logo()}
    <h1>Bienvenido</h1>
    <p class="center" style="opacity:.85;max-width:420px">Vamos a dejar lista la app en 1 minuto.</p>
    <div class="card mt">
      <h2>Crear administrador</h2>
      <label>Nombre del negocio</label><input id="sNeg" placeholder="Ej: Aserradero San José" autocomplete="off">
      <label>Tu nombre</label><input id="sNom" placeholder="Tu nombre" autocomplete="off">
      <label>Clave de 4 números <small>(para entrar)</small></label><input id="sPin" type="password" inputmode="numeric" maxlength="4" placeholder="••••">
      <label>Repite la clave</label><input id="sPin2" type="password" inputmode="numeric" maxlength="4" placeholder="••••">
      <button class="btn primary block mt" data-act="crearAdmin">Empezar</button>
    </div>
    <div class="card">
      <p style="margin-top:0"><b>¿La app ya está funcionando en otro celular?</b><br><span class="muted">Pide al administrador que te mande el enlace de conexión por WhatsApp y ábrelo en este celular.</span></p>
      <button class="btn block" data-act="nubeForm">Conectar a la nube a mano</button>
    </div>
  </div>`;
ACT.crearAdmin = () => {
  const nombre = val('sNom'), pin = val('sPin'), pin2 = val('sPin2'), neg = val('sNeg');
  if (!nombre) return toast('Escribe tu nombre');
  if (!/^\d{4}$/.test(pin)) return toast('La clave debe tener 4 números');
  if (pin !== pin2) return toast('Las claves no son iguales');
  const u = DB.put('usuarios', { nombre, pin, rol: 'admin', color: '#8a4b1f' });
  DB.put('config', { id: 'config', ...(DB.get('config', 'config') || {}), negocio: neg || 'Aserradero', destinatarios: [], horaCierre: '19:00' });
  login(u.id);
  toast('¡Listo! Ahora carga los productos');
};

function logo() {
  return `<svg class="logo" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#f2cf98" stroke="#fff" stroke-width="4"/>
    ${[38, 30, 22, 14, 7].map((r, i) => `<circle cx="50" cy="50" r="${r}" fill="none" stroke="#b97b3c" stroke-width="${2 + (i % 2)}" opacity=".7"/>`).join('')}
    <circle cx="50" cy="50" r="3" fill="#8a4b1f"/></svg>`;
}

// ---------- Entrar ----------
let pinUser = null, pinBuf = '', pinPrimera = '';
SCREENS.login = () => {
  const cfg = DB.get('config', 'config') || {};
  const users = DB.all('usuarios').filter(u => u.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (pinUser) {
    const u = DB.get('usuarios', pinUser);
    const nueva = !u.pin;
    return `<div class="login">
      ${avatar(u, true)}
      <h1>Hola, ${esc(u.nombre)}</h1>
      <p style="opacity:.85;font-size:1.1rem;text-align:center">${nueva ? (pinPrimera ? 'Repite la clave para confirmar' : 'Es tu primera vez. Inventa una clave de 4 números') : 'Escribe tu clave'}</p>
      <div class="pin-dots" id="dots">${[0, 1, 2, 3].map(i => `<span class="${i < pinBuf.length ? 'f' : ''}"></span>`).join('')}</div>
      <div class="pinpad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-act="pin" data-n="${n}">${n}</button>`).join('')}
        <button data-act="pinBack" style="font-size:1rem">Volver</button>
        <button data-act="pin" data-n="0">0</button>
        <button data-act="pinDel" aria-label="Borrar">⌫</button>
      </div>
    </div>`;
  }
  return `<div class="login">
    ${logo()}
    <h1>${esc(cfg.negocio || 'Aserradero')}</h1>
    ${avisoConectar()}
    <p style="opacity:.85;font-size:1.15rem">¿Quién eres?</p>
    <div class="users">${users.map(u => `<button data-act="pickUser" data-id="${u.id}">${avatar(u, true)}${esc(u.nombre)}</button>`).join('')}</div>
    ${DB.syncState.enabled ? `<p class="small" style="opacity:.75;margin-top:24px">${DB.syncState.error ? '⚠️ No se pudo conectar a la nube' : '☁️ Conectado a la nube'}</p>` : ''}
  </div>`;
};
ACT.pickUser = d => { pinUser = d.id; pinBuf = ''; pinPrimera = ''; render(); };
ACT.pinBack = () => { pinUser = null; pinBuf = ''; pinPrimera = ''; render(); };
ACT.pinDel = () => { pinBuf = pinBuf.slice(0, -1); render(); };
ACT.pin = d => {
  if (pinBuf.length >= 4) return;
  pinBuf += d.n;
  render();
  if (pinBuf.length === 4) {
    const u = DB.get('usuarios', pinUser);
    if (u && !u.pin) {
      // Crear clave: se escribe dos veces
      if (!pinPrimera) { pinPrimera = pinBuf; setTimeout(() => { pinBuf = ''; render(); }, 200); return; }
      if (pinPrimera === pinBuf) { DB.put('usuarios', { ...u, pin: pinBuf }); setTimeout(() => { login(u.id); toast('Clave guardada. Úsala cada vez que entres.'); }, 120); return; }
      pinPrimera = '';
      setTimeout(() => { pinBuf = ''; render(); toast('No coinciden. Inténtalo de nuevo'); }, 200);
      return;
    }
    if (u && (u.pin === pinBuf || (u.pin2 && u.pin2 === pinBuf))) { setTimeout(() => login(u.id), 120); }
    else setTimeout(() => { pinBuf = ''; render(); const el = $('#dots'); if (el) el.classList.add('shake'); if (navigator.vibrate) navigator.vibrate([80, 40, 80]); }, 200);
  }
};
function login(id) {
  state.user = id;
  localStorage.setItem(LS_USER, id);
  pinUser = null; pinBuf = '';
  state.screen = 'vender'; state.history = [];
  render();
}
ACT.logout = () => {
  state.user = null; state.cart = []; state.descuento = 0;
  localStorage.removeItem(LS_USER);
  closeSheet(); render();
};

// ---------- Vender ----------
function tile(p, showLargo = false) {
  const enCarro = state.cart.filter(l => l.productoId === p.id).reduce((s, l) => s + l.cantidad, 0);
  const precio = p.precio ? M.fmt$(p.precio) : '<span class="muted small">Precio a convenir</span>';
  let nm, sub = '';
  if (p.kind === 'madera') {
    nm = `${M.TIPOS[p.tipo]} ${M.medida(p)}`;
    sub = p.calidad === 'primera' ? 'De primera' : p.calidad === 'segunda' ? 'Segunda (canto muerto)' : '';
  } else {
    nm = esc(p.nombre);
    sub = p.unidad && p.unidad !== 'unidad' ? 'Por ' + M.UNIDADES[p.unidad][0] : '';
  }
  return `<button class="tile" data-act="pick" data-id="${p.id}">
    ${showLargo && p.kind === 'madera' ? `<span class="lg">${p.largo} m</span>` : ''}
    ${enCarro ? `<span class="q">${M.fmtN(enCarro)}</span>` : ''}
    ${p.acabando ? '<span class="ac" title="Se está acabando">⚠️</span>' : ''}
    ${productSVG(p, 92)}
    <div class="nm">${nm}</div>${sub ? `<div class="sub">${sub}</div>` : ''}
    <div class="pr">${precio}</div>
  </button>`;
}

function banners() {
  let h = '';
  const dia = M.hoy();
  const caja = DB.get('cajas', dia);
  const cfg = DB.get('config', 'config') || {};
  if (!caja) h += `<div class="banner warn"><span style="font-size:1.6rem">🔓</span><div class="grow">La caja de hoy no está abierta</div><button class="btn sm primary" data-act="abrirCaja">Abrir caja</button></div>`;
  else if (caja.cerrada) h += `<div class="banner info"><span style="font-size:1.6rem">🔒</span><div class="grow">La caja está cerrada. ¿Llegó alguien? Ábrela de nuevo.</div><button class="btn sm primary" data-act="reabrir">Abrir de nuevo</button></div>`;
  else if (cfg.horaCierre) {
    const [hh, mm] = cfg.horaCierre.split(':').map(Number);
    const n = new Date();
    if (n.getHours() * 60 + n.getMinutes() >= hh * 60 + mm) h += `<div class="banner warn"><span style="font-size:1.6rem">⏰</span><div class="grow">Ya son más de las ${esc(cfg.horaCierre)}. No olvides cerrar el día.</div><button class="btn sm primary" data-act="go" data-to="caja">Cerrar</button></div>`;
  }
  const pv = DB.all('pedidos').filter(p => (p.estado === 'pendiente' || p.estado === 'listo') && p.entrega && p.entrega <= dia);
  if (pv.length) {
    const atr = pv.filter(p => p.entrega < dia).length;
    h += `<div class="banner info"><span style="font-size:1.6rem">📋</span><div class="grow">${pv.length === 1 ? '1 pedido' : pv.length + ' pedidos'} para entregar hoy${atr ? ` (${atr} atrasado${atr > 1 ? 's' : ''})` : ''}</div><button class="btn sm" data-act="tab" data-to="pedidos">Ver</button></div>`;
  }
  if (state.armandoPedido) h += `<div class="banner ok"><span style="font-size:1.6rem">📋</span><div class="grow">Armando un pedido: elige los productos y toca "Guardar pedido".</div><button class="btn sm danger" data-act="salirPedido">Salir</button></div>`;
  if (state.pedidoEntrega) {
    const pe = DB.get('pedidos', state.pedidoEntrega);
    const cl = pe && DB.get('clientes', pe.clienteId);
    h += `<div class="banner ok"><span style="font-size:1.6rem">📦</span><div class="grow">Entregando pedido de ${esc(cl?.nombre || '')}. Revisa y toca Cobrar.</div><button class="btn sm danger" data-act="cancelEntrega">Salir</button></div>`;
  }
  if (can('pagos')) {
    const pend = DB.all('abonos').filter(a => a.estado === 'pendiente').length;
    if (pend) h += `<div class="banner info"><span style="font-size:1.6rem">🔔</span><div class="grow">${pend === 1 ? 'Hay 1 pago de fiado' : `Hay ${pend} pagos de fiado`} por confirmar</div><button class="btn sm" data-act="tab" data-to="fiados">Ver</button></div>`;
  }
  return h;
}

SCREENS.vender = () => {
  const prods = DB.all('productos').filter(p => p.activo !== false);
  const tabsV = [['top', '‹ Principales'], ...M.LARGOS.map(l => [l, l + ' m']), ['pulgada', 'Pulgada'], ['otros', 'Otros'], ['buscar', '🔍 Buscar']];
  let body = '';
  if (!prods.length) {
    body = `<div class="card center" style="padding:28px">
      <div style="font-size:3rem">🪵</div>
      <h2>Todavía no hay productos</h2>
      ${can('productos') ? `<p class="muted">Agrega tus maderas y otros productos. Puedes crear muchas medidas de una vez.</p>
        <div class="btns" style="max-width:420px;margin:0 auto;flex-direction:column"><button class="btn primary" data-act="cargarCatalogo">🪵 Cargar productos del aserradero</button><button class="btn" data-act="go" data-to="productos">Agregar a mano</button></div>
        <p class="small muted mt">¿Solo quieres probar? <a href="#" data-act="cargarEjemplo">Cargar productos de ejemplo</a> (se pueden borrar después)</p>`
    : '<p class="muted">Todavía no se cargan los productos.</p>'}
    </div>`;
  } else {
    const t = state.venderTab;
    let list = [];
    if (t === 'top') {
      // Pantalla principal: SOLO los productos marcados como más vendidos (⭐)
      list = prods.filter(p => p.destacado).sort((a, b) => (a.orden || 0) - (b.orden || 0));
      if (!list.length) body = `<div class="card muted">Aquí van los productos que más se venden.${can('productos') ? ' Márcalos con ⭐ en Más → Productos.' : ''}</div>`;
      else body = `<div class="grid">${list.map(p => tile(p, true)).join('')}</div>`;
      body += `<div class="btns mt"><button class="btn" data-act="vTab" data-v="${M.LARGOS[0]}" style="min-height:70px;font-size:1.15rem">📏 Otras medidas</button><button class="btn" data-act="vTab" data-v="otros" style="min-height:70px;font-size:1.15rem">🪣 Aserrín y otros</button></div>
        ${prods.some(esPulgada) ? '<button class="btn block mt" data-act="vTab" data-v="pulgada" style="min-height:64px;font-size:1.15rem">📦 Pulgada (paquetes)</button>' : ''}
        <button class="btn block mt" data-act="especial" style="min-height:60px;font-size:1.1rem">✏️ Pedido especial (otra medida)</button>
        <button class="btn ghost block mt" data-act="vTab" data-v="buscar">🔍 Buscar una medida</button>
        ${can('productos') ? '<button class="btn ghost block sm" data-act="ordenarPrincipal">✏️ Agregar u ordenar productos de esta pantalla</button>' : ''}`;
    } else if (t === 'pulgada') {
      list = prods.filter(esPulgada).sort((a, b) => (a.orden || 0) - (b.orden || 0));
      body = list.length ? `<p class="muted" style="margin:0 4px 10px">Madera cubicada por paquete.</p><div class="grid">${list.map(p => tile(p)).join('')}</div>` : '<div class="card muted">No hay productos de pulgada.</div>';
    } else if (t === 'otros') {
      list = prods.filter(p => p.kind !== 'madera' && !esPulgada(p)).sort(M.ordenProductos);
      body = list.length ? `<div class="grid">${list.map(p => tile(p)).join('')}</div>` : '<div class="card muted">No hay otros productos.</div>';
    } else if (t === 'buscar') {
      const q = state.buscar.toLowerCase().replace(/\s/g, '').replace('*', 'x').replace('×', 'x');
      body = `<input id="qBuscar" placeholder="Ej: 2x5, tapa, aserrín…" value="${esc(state.buscar)}" autocomplete="off" style="margin-bottom:12px">`;
      if (q) {
        list = prods.filter(p => (M.nombreProducto(p, true) + ' ' + (p.kind === 'madera' ? `${p.grosor}x${p.ancho}` : '')).toLowerCase().replace(/\s/g, '').replace(/×/g, 'x').includes(q)).sort(M.ordenProductos);
        body += list.length ? `<div class="grid" id="resBuscar">${list.slice(0, 60).map(p => tile(p, true)).join('')}</div>` : '<div class="card muted" id="resBuscar">No se encontró nada.</div>';
      } else body += '<div id="resBuscar"></div>';
      body += '<button class="btn block mt" data-act="especial">✏️ ¿No está? Pedido especial</button>';
    } else {
      list = prods.filter(p => p.kind === 'madera' && p.largo === t);
      const grosores = [...new Set(list.map(p => Number(p.grosor)))].sort((a, b) => a - b);
      if (!grosores.includes(Number(state.venderGrosor))) state.venderGrosor = grosores[0];
      const gsel = Number(state.venderGrosor);
      if (grosores.length > 1) {
        body += `<div class="grosores">${grosores.map(g => `<button class="${g === gsel ? 'on' : ''}" data-act="fGrosor" data-v="${g}"><b>De ${M.fmtN(g)}</b><small>${M.fmtN(g)}×…</small></button>`).join('')}</div>`;
      }
      const vis = list.filter(p => Number(p.grosor) === gsel);
      if (!vis.length) body += `<div class="card muted">No hay productos de ${t} m.</div>`;
      const grupos = [
        ['Tablas', p => p.tipo === 'tabla'],
        ['Tapas de primera', p => p.tipo === 'tapa' && p.calidad === 'primera'],
        ['Tapas de segunda (canto muerto)', p => p.tipo === 'tapa' && p.calidad === 'segunda'],
        ['Tapas', p => p.tipo === 'tapa' && !p.calidad],
        ['Palos', p => p.tipo === 'palo'],
      ];
      for (const [titulo, f] of grupos) {
        const g = vis.filter(f).sort(M.ordenProductos);
        if (!g.length) continue;
        body += `<div class="section-title">${titulo} de ${M.fmtN(gsel)} · ${t} m</div><div class="grid">${g.map(p => tile(p)).join('')}</div>`;
      }
      body += `<button class="btn block mt" data-act="especial" data-largo="${t}">✏️ ¿No está? Pedido especial de ${t} m</button>`;
    }
  }
  const nItems = state.cart.length;
  const total = state.cart.reduce((s, l) => s + l.total, 0);
  return {
    title: 'Vender',
    html: (prods.length ? '' : avisoConectar()) + banners() + franjaEspera() + (prods.length && state.venderTab !== 'top' ? `<div class="seg">${tabsV.map(([k, n]) => `<button class="${state.venderTab === k ? 'on' : ''}" data-act="vTab" data-v="${k}">${n}</button>`).join('')}</div>` : '') + body,
    after: nItems ? `<div class="cartbar" data-total="${totalCarro()}"><button class="grow" style="color:#fff;text-align:left" data-act="verCarro"><div class="small" style="opacity:.8">🛒 ${nItems} ${nItems === 1 ? 'producto' : 'productos'} · ver</div><div class="t">${M.fmt$(totalCarro())}</div></button>${state.armandoPedido || state.pedidoEntrega ? '' : '<button class="btn" data-act="enEspera" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.35)">⏸ Espera</button>'}${state.armandoPedido ? '<button class="btn primary" data-act="comoPedido">📋 Guardar pedido</button>' : '<button class="btn ok" data-act="cobrar">Cobrar ›</button>'}</div>` : '',
    mount: () => {
      const q = document.getElementById('qBuscar');
      if (q) {
        if (!q.dataset.bound) {
          q.dataset.bound = 1;
          q.addEventListener('input', () => {
            state.buscar = q.value;
            const pos = q.selectionStart;
            render();
            const q2 = document.getElementById('qBuscar'); q2.focus(); q2.setSelectionRange(pos, pos);
          });
        }
        if (!state.buscar) setTimeout(() => q.focus(), 50);
      }
    },
  };
};
ACT.vTab = d => { state.venderTab = d.v; render(); };
ACT.fTipo = d => { state.venderTipo = d.v; render(); };
function esPulgada(p) { return p.kind !== 'madera' && (p.unidad === 'pulgada' || p.unidad === 'paquete'); }
ACT.fGrosor = d => { state.venderGrosor = d.v; render(); };

// Hoja: cantidad y precio
ACT.pick = d => {
  const p = DB.get('productos', d.id);
  if (!p) return;
  let cant = 1;
  const libre = !p.precio;
  const unidad = p.kind === 'madera' ? 'piezas' : (M.UNIDADES[p.unidad] || M.UNIDADES.unidad)[1];
  const body = `
    <div class="center muted" style="margin-top:-6px">${p.kind === 'madera' ? `Largo <b>${p.largo} m</b> · ${M.fmtPulg(M.pulgadasPieza(p))} ${M.pulgadasPieza(p) === 1 ? 'pulgada' : 'pulgadas'} c/u` : ''}</div>
    <label class="center" style="font-size:1.1rem">¿${p.unidad === 'paquete' || p.unidad === 'saco' || p.unidad === 'lote' ? 'Cuántos' : 'Cuántas'} ${unidad}?</label>
    <div class="qty"><button data-act="qMinus">−</button><input id="qCant" type="text" inputmode="decimal" value="1" data-nuevo="1"><button data-act="qPlus">+</button></div>
    <div class="quick">${(p.unidad === 'paquete' ? [1, 2, 3, 4, 5] : p.unidad === 'pulgada' ? [5, 10, 50, 100, 1000] : [5, 10, 20, 50, 100]).map(n => `<button data-act="qSet" data-n="${n}">${n}</button>`).join('')}<button data-act="qCero" aria-label="Volver a empezar" style="color:var(--bad, #b3261e)">↺</button></div>
    <p class="center small muted" style="margin:-4px 0 6px">Cada toque suma: 10 y 10 = 20. ↺ vuelve a empezar.</p>
    <label>${p.unidad === 'pulgada' ? `Precio por pulgada <small>(${libre ? 'escribe a cuánto se vende' : 'cámbialo si se lo dejaste a otro valor'})</small>` : p.unidad === 'paquete' ? 'Precio de cada paquete <small>(cámbialo si se lo dejaste a otro valor)</small>' : libre ? 'Precio <small>(escribe a cuánto se vende)</small>' : 'Precio de cada una <small>(cámbialo si se lo dejaste a otro valor)</small>'}</label>
    ${moneyInput('qPrecio', p.precio || '')}
    ${can('productos') && (p.precio || p.unidad === 'pulgada') ? `<button class="btn ghost sm" data-act="qPrecioFijo" style="margin-top:-4px">💾 Dejar este precio para siempre</button>` : ''}
    ${(p.precios || []).length ? `<div class="quick">${p.precios.map(v => `<button data-act="qPrecioSet" data-v="${v}">${M.fmt$(v)}</button>`).join('')}</div>` : ''}
    ${p.despacho ? `<label class="row" style="font-weight:600"><input type="checkbox" id="qDesp" style="width:28px;height:28px"> Con despacho</label><div id="qDespBox" class="hidden">${moneyInput('qDespMonto', p.costoDespacho || '', 'Costo del despacho')}</div>` : ''}
    <button class="btn sm block mt ${state.conIva ? 'primary' : ''}" id="qIva">${state.conIva ? '✔ Con IVA (19%) · quitar' : '＋ Agregar IVA (19%)'}</button>
    <div class="row small hidden" id="qIvaRow" style="justify-content:flex-end;gap:6px;margin:6px 2px 0"></div>
    <div class="total-line"><span id="qTotLbl">Total</span><b id="qTotal">${M.fmt$(p.precio || 0)}</b></div>
    ${state.cart.length ? `<div class="row" style="justify-content:flex-end;gap:6px;margin:-4px 2px 10px;font-size:1.05rem"><span class="muted">Total de la venta (${state.cart.length + 1} productos):</span><b id="qTotalVenta">${M.fmt$(state.cart.reduce((a, l) => a + (l.total || 0), 0) + (p.precio || 0))}</b></div>` : ''}
    <div class="btns">
      <button class="btn" data-act="qAdd" style="flex:1">＋ Agregar otra cosa</button>
      <button class="btn ${state.armandoPedido ? 'primary' : 'ok'}" data-act="qCobrar" style="flex:1.3">${state.armandoPedido ? '📋 Guardar pedido' : 'Cobrar ›'}</button>
    </div>
    ${state.armandoPedido || state.pedidoEntrega ? '' : `<button class="btn block mt" data-act="qFiar" style="min-height:58px;background:${M.PAGOS.fiado.color};color:#fff">📒 Fiar${state.cartCliente && DB.get('clientes', state.cartCliente) ? ' a ' + esc(DB.get('clientes', state.cartCliente).nombre) : ''}</button>`}
    ${state.armandoPedido || state.pedidoEntrega ? '' : (() => { const c = state.cartCliente ? DB.get('clientes', state.cartCliente) : null; return c ? `<div class="btns mt" style="margin-bottom:0"><button class="btn" data-act="clientePick" style="flex:1">👤 Cliente: ${esc(c.nombre)} · cambiar</button><button class="btn" data-act="quitarClientePick" aria-label="Quitar cliente" style="flex:none">✕</button></div>` : '<button class="btn block mt" data-act="clientePick">👤 Agregar cliente</button>'; })()}
    <button class="btn ghost block sm mt" data-act="toggleAcabando" data-id="${p.id}">${p.acabando ? '✔ Marcado como "se está acabando" · quitar' : '⚠️ Avisar que se está acabando'}</button>`;
  openSheet(esc(M.nombreProducto(p)), body, {
    icon: productSVG(p, 64),
    focus: libre ? 'qPrecio' : null,
    mount: el => {
      const upd = () => {
        cant = num('qCant'); if (isNaN(cant)) cant = 0;
        const pr = num('qPrecio') || 0;
        const desp = el.querySelector('#qDesp')?.checked ? (num('qDespMonto') || 0) : 0;
        // El IVA es de toda la venta (el mismo botón que en el cobro): nunca se suma dos veces
        const linea = cant * pr + desp;
        const conIva = x => state.conIva ? x + Math.round(x * 0.19) : x;
        el.querySelector('#qTotal').textContent = M.fmt$(conIva(linea));
        el.querySelector('#qTotLbl').textContent = state.conIva ? 'Total con IVA' : 'Total';
        const ir = el.querySelector('#qIvaRow');
        ir.classList.toggle('hidden', !state.conIva);
        ir.innerHTML = `<span class="muted">Sin IVA ${M.fmt$(linea)} · IVA 19%</span><b>+${M.fmt$(Math.round(linea * 0.19))}</b>`;
        const b = el.querySelector('#qIva');
        b.classList.toggle('primary', !!state.conIva);
        b.textContent = state.conIva ? '✔ Con IVA (19%) · quitar' : '＋ Agregar IVA (19%)';
        const tv = el.querySelector('#qTotalVenta');
        if (tv) tv.textContent = M.fmt$(conIva(state.cart.reduce((a, l) => a + (l.total || 0), 0) + linea));
      };
      el.querySelector('#qIva').addEventListener('click', () => { state.conIva = !state.conIva; upd(); });
      upd();
      el.addEventListener('input', e => { if (e.isTrusted && e.target.id === 'qCant') e.target.dataset.nuevo = '0'; upd(); });
      el.addEventListener('change', e => {
        if (e.target.id === 'qDesp') { el.querySelector('#qDespBox').classList.toggle('hidden', !e.target.checked); upd(); }
      });
    },
  });
  state._pick = p.id;
};
function setQty(fn) {
  const i = document.getElementById('qCant');
  let v = num('qCant'); if (isNaN(v)) v = 0;
  v = Math.max(0, fn(v));
  i.value = String(v).replace('.', ',');
  i.dispatchEvent(new Event('input', { bubbles: true }));
}
const yaNoNuevo = () => { const i = document.getElementById('qCant'); if (i) i.dataset.nuevo = '0'; };
ACT.qMinus = () => { yaNoNuevo(); setQty(v => v - 1); };
ACT.qPlus = () => { yaNoNuevo(); setQty(v => v + 1); };
// Botones rápidos: el primer toque pone ese número; los siguientes suman (10 + 10 = 20).
// Si ya se escribió o ajustó la cantidad, suman sobre ella.
ACT.qSet = d => { const i = document.getElementById('qCant'); const nuevo = i.dataset.nuevo === '1'; i.dataset.nuevo = '0'; setQty(v => (nuevo ? 0 : v) + Number(d.n)); };
ACT.qCero = () => { const i = document.getElementById('qCant'); setQty(() => 0); i.value = ''; i.dataset.nuevo = '1'; i.focus(); };
ACT.qPrecioFijo = () => {
  const p = DB.get('productos', state._pick); const pr = num('qPrecio');
  if (!pr) return toast('Escribe el precio primero');
  if (pr === p.precio) return toast('Ese ya es su precio');
  DB.put('productos', { ...p, precio: pr }); toast(`Listo: ${M.nombreProducto(p)} ahora vale ${M.fmt$(pr)}`);
};
ACT.qPrecioSet = d => { const i = document.getElementById('qPrecio'); i.value = Number(d.v).toLocaleString('es-CL'); i.dispatchEvent(new Event('input', { bubbles: true })); };
function addFromSheet() {
  const p = DB.get('productos', state._pick);
  const cant = num('qCant');
  const precio = num('qPrecio');
  if (!(cant > 0)) { toast('Pon la cantidad'); return false; }
  if (!(precio >= 0) || isNaN(precio)) { toast('Escribe el precio'); document.getElementById('qPrecio').focus(); return false; }
  const desp = document.getElementById('qDesp')?.checked ? (num('qDespMonto') || 0) : 0;
  const same = state.cart.find(l => l.productoId === p.id && l.precio === precio && !l.despacho && !desp);
  if (same) { same.cantidad += cant; same.total = Math.round(same.cantidad * same.precio); same.pulgadas = M.pulgadasPieza(p) * same.cantidad; }
  else state.cart.push(M.lineaDesdeProducto(p, cant, precio, desp));
  return true;
}
ACT.qAdd = () => { if (addFromSheet()) { closeSheet(); render(); toast('Agregado. Elige otro producto.'); } };
ACT.qCobrar = () => { if (addFromSheet()) { render(); if (state.armandoPedido) pedidoDesdeCarro(); else cobrar(); } };
ACT.qFiar = () => { if (addFromSheet()) { render(); ACT.pagar({ m: 'fiado' }); } };
ACT.salirPedido = () => { state.armandoPedido = false; state.cart = []; render(); };
ACT.toggleAcabando = d => {
  const p = DB.get('productos', d.id);
  DB.put('productos', { ...p, acabando: !p.acabando, acabandoTs: Date.now(), acabandoPor: state.user });
  closeSheet(); render();
  toast(!p.acabando ? 'Aviso guardado: se está acabando' : 'Aviso quitado');
};

// Carro
// ---------- Ventas en espera (se guardan en este celular) ----------
// Se guardan en la nube (todos los celulares las ven) y sobreviven si la app se recarga.
const LS_ESPERA = 'pos_aserradero_espera_v1';
const esperas = () => DB.all('esperas').sort((a, b) => a.ts - b.ts);
// Las que quedaron guardadas solo en el celular (versión anterior) pasan a la nube
try { for (const e of JSON.parse(localStorage.getItem(LS_ESPERA) || '[]')) if (!DB.get('esperas', e.id)) DB.put('esperas', e); localStorage.removeItem(LS_ESPERA); } catch {}
function franjaEspera() {
  const l = esperas();
  const hechas = DB.all('ventas').filter(v => v.dia === M.hoy() && !v.anulada).length;
  if (!l.length && !hechas) return '';
  return `<div class="espera">${l.length ? '<span class="lbl">⏸ En espera</span>' + l.map(e => `<button data-act="retomar" data-id="${e.id}"><b>${esc(e.nombre || M.hora(e.ts))}</b> ${M.fmt$(e.cart.reduce((s, x) => s + x.total, 0))}</button>`).join('') : ''}${hechas ? `<button class="ver" data-act="go" data-to="ventas">🧾 Ventas de hoy (${hechas}) ›</button>` : ''}</div>`;
}
function ponerEnEspera(nombre) {
  DB.put('esperas', { ts: Date.now(), nombre: nombre || state.cartNombre || '', userId: state.user, cart: state.cart, conIva: !!state.conIva, descuento: state.descuento || 0 });
  state.cart = []; state.conIva = false; state.descuento = 0; state.cartNombre = '';
}
ACT.enEspera = () => {
  // Si la venta ya tiene nombre (se retomó de espera), se guarda directo sin preguntar
  if (state.cartNombre) { const n = state.cartNombre; ponerEnEspera(n); closeSheet(); render(); return toast('Venta de ' + n + ' en espera'); }
  openSheet('Dejar en espera', `<p class="muted" style="margin-top:0">La venta queda guardada arriba para terminarla después.</p>
    <label>¿De quién es? <small>(opcional)</small></label><input id="esN" placeholder="Ej: Don Juan, camioneta roja" autocomplete="off">
    <button class="btn primary block mt" id="esOk2">⏸ Dejar en espera</button>`, {
    focus: 'esN',
    mount: el => el.querySelector('#esOk2').addEventListener('click', () => { ponerEnEspera(val('esN').trim()); closeSheet(); render(); toast('Venta en espera'); }),
  });
};
ACT.retomar = d => {
  const e = DB.get('esperas', d.id); if (!e || e._del) return render();
  DB.remove('esperas', d.id);
  if (state.cart.length) { ponerEnEspera(''); toast('La venta que tenías quedó en espera'); }
  state.cart = e.cart; state.conIva = e.conIva; state.descuento = e.descuento; state.cartNombre = e.nombre || '';
  render(); ACT.verCarro();
};

// Vuelve a la hoja desde donde se cambió la línea (carro o cobro)
function volver() { if (!state.cart.length) return closeSheet(); state._hoja === 'carro' ? ACT.verCarro() : cobrar(); }
// Total del carro tal como se cobra: productos + IVA − descuento
function totalCarro() {
  const neto = state.cart.reduce((s, l) => s + l.total, 0);
  const iva = state.conIva ? Math.round(neto * 0.19) : 0;
  return neto + iva - Math.min(state.descuento || 0, neto + iva);
}
// Cliente de la venta (opcional, con cualquier medio de pago). Si después se fía o es pedido, se usa el mismo.
function clienteFila() {
  if (state.pedidoEntrega) return '';
  const c = state.cartCliente ? DB.get('clientes', state.cartCliente) : null;
  return `<div class="row mb" style="gap:8px"><span class="grow">👤 Cliente: ${c ? `<b>${esc(c.nombre)}</b>` : '<span class="muted">sin cliente</span>'}</span>${c ? '<button class="btn sm ghost" data-act="quitarClienteCarro" aria-label="Quitar cliente">✕</button>' : ''}<button class="btn sm" data-act="clienteCarro">${c ? 'Cambiar' : 'Agregar cliente'}</button></div>`;
}
ACT.clienteCarro = () => {
  state._eligiendoCliente = true;
  elegirCliente(id => { state._eligiendoCliente = false; state.cartCliente = id; const c = DB.get('clientes', id); if (c && !state.cartNombre) state.cartNombre = c.nombre; render(); volver(); }, '¿A nombre de quién es la venta?', false);
};
// Desde la hoja del producto: se guarda lo escrito y al volver queda igual
function borradorPick() {
  return { id: state._pick, cant: val('qCant'), nuevo: document.getElementById('qCant')?.dataset.nuevo, precio: val('qPrecio'), desp: !!document.getElementById('qDesp')?.checked, despMonto: document.getElementById('qDespMonto') ? val('qDespMonto') : '' };
}
function volverPick(b) {
  ACT.pick({ id: b.id });
  const el = document.querySelector('.sheet'); if (!el) return;
  const set = (id, v) => { const i = el.querySelector('#' + id); if (i && v != null) i.value = v; };
  set('qCant', b.cant); set('qPrecio', b.precio); set('qDespMonto', b.despMonto);
  const q = el.querySelector('#qCant'); if (q && b.nuevo != null) q.dataset.nuevo = b.nuevo;
  const d = el.querySelector('#qDesp'); if (d && b.desp) { d.checked = true; d.dispatchEvent(new Event('change', { bubbles: true })); }
  q?.dispatchEvent(new Event('input', { bubbles: true }));
}
ACT.clientePick = () => {
  const b = borradorPick();
  state._eligiendoCliente = true;
  elegirCliente(id => { state._eligiendoCliente = false; state.cartCliente = id; const c = DB.get('clientes', id); if (c && !state.cartNombre) state.cartNombre = c.nombre; volverPick(b); }, '¿A nombre de quién es la venta?', false);
};
ACT.quitarClientePick = () => { const b = borradorPick(); state.cartCliente = null; volverPick(b); };
ACT.quitarClienteCarro = () => { state.cartCliente = null; render(); volver(); };
// Venta atrasada (solo admin): la venta queda en otro día. Por defecto no toca la caja de ese día.
function fechaFila() {
  if (state.armandoPedido || !can('admin')) return ''; // también al cobrar un pedido
  const f = state.cartFecha;
  if (!f || f === M.hoy()) return `<div class="row mb" style="gap:8px"><span class="grow">📅 Fecha: <b>hoy</b></span><button class="btn sm" data-act="fechaCarro">Cambiar fecha</button></div>`;
  return `<div class="banner warn mb"><span style="font-size:1.4rem">📅</span><div class="grow"><b>Venta del ${esc(M.fechaLarga(f).toLowerCase())}</b><div class="small">${state.cartFechaCaja ? 'La plata en efectivo se suma a la caja de ese día.' : 'No toca la caja (ni la de hoy ni la de ese día).'}</div></div><button class="btn sm" data-act="fechaCarro">Cambiar</button></div>`;
}
ACT.fechaCarro = () => {
  const hoy = M.hoy();
  let caja = !!state.cartFechaCaja;
  openSheet('¿De qué día es la venta?', `
    <label>Fecha de la venta</label>
    <input id="fcF" type="date" value="${state.cartFecha || hoy}" max="${hoy}">
    <div id="fcCaja" class="mt">
      <label>¿La plata en efectivo entró a la caja de ese día?</label>
      <div class="chips" id="fcC"><button data-act="chip" data-v="no" class="${caja ? '' : 'on'}" style="padding:12px 14px">No, no toca la caja</button><button data-act="chip" data-v="si" class="${caja ? 'on' : ''}" style="padding:12px 14px">Sí, sumarla a esa caja</button></div>
    </div>
    <div class="btns mt"><button class="btn" id="fcHoy">Volver a hoy</button><button class="btn primary" id="fcOk" style="flex:1.5;min-height:58px">Listo</button></div>`, {
    mount: el => {
      const f = el.querySelector('#fcF');
      const upd = () => { el.querySelector('#fcCaja').style.display = f.value && f.value !== hoy ? '' : 'none'; };
      f.addEventListener('change', upd); upd();
      el.querySelector('#fcC').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) caja = b.dataset.v === 'si'; });
      el.querySelector('#fcHoy').addEventListener('click', () => { state.cartFecha = null; state.cartFechaCaja = false; render(); volver(); });
      el.querySelector('#fcOk').addEventListener('click', () => {
        const v = f.value || hoy;
        if (v > hoy) return toast('La fecha no puede ser después de hoy');
        state.cartFecha = v === hoy ? null : v; state.cartFechaCaja = v === hoy ? false : caja;
        render(); volver();
      });
    },
  });
};
ACT.verCarro = () => {
  state._hoja = 'carro';
  const neto = state.cart.reduce((s, l) => s + l.total, 0);
  const iva = state.conIva ? Math.round(neto * 0.19) : 0;
  const desc = Math.min(state.descuento || 0, neto + iva);
  const total = neto + iva - desc;
  // Resumen: piezas y pulgadas separadas por largo
  const porLargo = {};
  let otros = 0;
  for (const l of state.cart) {
    if (l.kind === 'madera') { const g = porLargo[l.largo] ||= { piezas: 0, pulg: 0 }; g.piezas += l.cantidad; g.pulg += M.pulgLinea(l); }
    else otros++;
  }
  const resumen = [...Object.entries(porLargo).map(([lg, g]) => `<span class="pill">${lg} m: <b>${M.fmtN(g.piezas)}</b> ${g.piezas === 1 ? 'pieza' : 'piezas'} · <b>${M.fmtN(Math.round(g.pulg * 10) / 10)}</b> pulg.</span>`), otros ? `<span class="pill">${otros} ${otros === 1 ? 'otro producto' : 'otros productos'}</span>` : ''].filter(Boolean).join(' ');
  openSheet('Lo que lleva', `
    ${fechaFila()}
    ${state.armandoPedido ? '' : clienteFila()}
    ${state.armandoPedido || state.pedidoEntrega ? '' : `<div class="row mb" style="gap:8px"><span class="grow">👤 ${state.cartNombre ? `Venta de <b>${esc(state.cartNombre)}</b>` : '<span class="muted">Sin nombre</span>'}</span><button class="btn sm" data-act="nombreCarro">${state.cartNombre ? 'Cambiar' : 'Ponerle nombre'}</button></div>`}
    <div class="card" style="padding:10px 12px">${state.cart.map((l, i) => `<div class="cobrolinea"><button class="grow nm" data-act="editarLinea" data-i="${i}"><b>${esc(M.nombreProducto(l))}</b>${l.kind === 'madera' ? ` · ${l.largo} m` : ''}<small>${M.fmt$(l.precio)} c/u${l.despacho ? ' + despacho ' + M.fmt$(l.despacho) : ''} · toca para cambiar</small></button><button class="q" data-act="lineaMas" data-i="${i}" data-d="-1">−</button><b class="c">${M.fmtN(l.cantidad)}</b><button class="q" data-act="lineaMas" data-i="${i}" data-d="1">+</button><b class="t">${M.fmt$(l.total)}</b></div>`).join('')}
      ${resumen ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">${resumen}</div>` : ''}
      <button class="btn sm" data-act="seguirAgregando" style="width:100%;margin-top:10px">＋ Agregar más productos</button>
    </div>
    <div class="btns" style="margin-top:-4px">
      <button class="btn sm ${state.conIva ? 'primary' : ''}" data-act="toggleIva" style="flex:1">${state.conIva ? '✔ Con IVA · quitar' : '＋ Agregar IVA (19%)'}</button>
      <button class="btn sm ${desc ? 'primary' : ''}" data-act="descuento" style="flex:1">${desc ? '✔ Descuento ' + M.fmt$(desc) : '💲 Hacer descuento'}</button>
    </div>
    ${iva || desc ? `<div class="row small"><span class="grow muted">Productos</span><b>${M.fmt$(neto)}</b></div>` : ''}
    ${iva ? `<div class="row small"><span class="grow">IVA 19%</span><b>+${M.fmt$(iva)}</b></div>` : ''}
    ${desc ? `<div class="row small ok"><span class="grow">Descuento</span><b>−${M.fmt$(desc)}</b></div>` : ''}
    <div class="total-line"><span>Total</span><b>${M.fmt$(total)}</b></div>
    <div class="btns"><button class="btn danger" data-act="vaciarCarro">Borrar todo</button>${state.armandoPedido || state.pedidoEntrega ? '' : '<button class="btn" data-act="enEspera">⏸ En espera</button>'}<button class="btn ok" data-act="cobrar" style="flex:1.5">Cobrar ›</button></div>
    ${!state.armandoPedido && !state.pedidoEntrega ? `<button class="btn block mt" data-act="pagar" data-m="fiado" style="min-height:58px;background:${M.PAGOS.fiado.color};color:#fff">📒 Dejar todo fiado${state.cartCliente && DB.get('clientes', state.cartCliente) ? ' a ' + esc(DB.get('clientes', state.cartCliente).nombre) : ''}</button>` : ''}`);
};
ACT.nombreCarro = () => {
  openSheet('¿De quién es la venta?', `<label>Nombre <small>(opcional)</small></label><input id="ncN" value="${esc(state.cartNombre || '')}" placeholder="Ej: Jimena, camioneta roja" autocomplete="off">
    <button class="btn primary block mt" id="ncOk">Listo</button>`, {
    focus: 'ncN',
    mount: el => el.querySelector('#ncOk').addEventListener('click', () => { state.cartNombre = val('ncN').trim(); render(); ACT.verCarro(); }),
  });
};
ACT.quitarLinea = d => { state.cart.splice(Number(d.i), 1); render(); volver(); };
ACT.vaciarCarro = () => { state.cart = []; state.descuento = 0; state.conIva = false; closeSheet(); render(); };

// Cobro
function cobrar() {
  if (!state.cart.length) return;
  state._hoja = 'cobro';
  const neto = state.cart.reduce((s, l) => s + l.total, 0);
  const iva = state.conIva ? Math.round(neto * 0.19) : 0;
  const bruto = neto + iva;
  const desc = Math.min(state.descuento || 0, bruto);
  const total = bruto - desc;
  const pe = state.pedidoEntrega ? DB.get('pedidos', state.pedidoEntrega) : null;
  const sena = pe ? senaDe(pe) : 0;
  const resto = Math.max(0, total - sena);
  // ¿Se parece a un pedido pendiente? Avisar para cobrarlo desde el pedido (y no quede pendiente)
  const k = l => l.productoId || (l.nombre || '') + (l.grosor || '') + 'x' + (l.ancho || '') + (l.largo || '');
  const enCarro = new Set(state.cart.map(k));
  const parecidos = pe ? [] : DB.all('pedidos').filter(p => (p.estado === 'pendiente' || p.estado === 'listo') && p.items.length && p.items.every(l => enCarro.has(k(l))));
  openSheet(pe && !resto ? 'Entregar pedido' : '¿Cómo pagó?', `
    ${fechaFila()}
    ${pe ? (() => { const ya = DB.all('ventas').filter(v => !v.anulada && !M.esDev(v) && (v.pedidoId === pe.id || (!v.pedidoId && v.ts >= (pe.ts || 0) - 864e5 && Math.abs(v.total - resto) < 1 && v.items.length === state.cart.length))); return ya.length ? `<div class="banner warn" style="margin-bottom:10px"><div class="grow"><b>¿Ya lo cobraste?</b> La venta ${M.numVenta(ya[0])} del ${new Date(ya[0].ts).toLocaleDateString('es-CL')} es de ${M.fmt$(ya[0].total)}. Si es esta, no lo cobres de nuevo.</div><button class="btn sm primary" data-act="pedidoLigar" data-p="${pe.id}" data-v="${ya[0].id}">Es esa</button></div>` : ''; })() : ''}
    ${parecidos.map(p => `<div class="banner warn" style="margin-bottom:10px"><div class="grow">¿Es el <b>pedido #${p.num || ''}</b> de ${esc(DB.get('clientes', p.clienteId)?.nombre || 'cliente')}? Cóbralo desde el pedido para que no quede pendiente.</div><button class="btn sm primary" data-act="cobrarParecido" data-id="${p.id}">Es ese</button></div>`).join('')}
    <div class="card" style="padding:10px 12px">${state.cart.map((l, i) => `<div class="cobrolinea"><button class="grow nm" data-act="editarLinea" data-i="${i}"><b>${esc(M.nombreProducto(l))}</b>${l.kind === 'madera' ? ` · ${l.largo} m` : ''}<small>${M.fmt$(l.precio)} c/u · toca para cambiar</small></button><button class="q" data-act="lineaMas" data-i="${i}" data-d="-1">−</button><b class="c">${M.fmtN(l.cantidad)}</b><button class="q" data-act="lineaMas" data-i="${i}" data-d="1">+</button><b class="t">${M.fmt$(l.total)}</b></div>`).join('')}
    ${iva ? `<div class="row small"><span class="grow">IVA 19%</span><b>+${M.fmt$(iva)}</b></div>` : ''}
    ${desc ? `<div class="row small ok"><span class="grow">Descuento</span><b>−${M.fmt$(desc)}</b></div>` : ''}
    ${sena ? `<div class="row small ok"><span class="grow">Abono ya pagado</span><b>−${M.fmt$(sena)}</b></div>` : ''}
    <button class="btn sm" data-act="seguirAgregando" style="width:100%;margin-top:8px">＋ Agregar más productos</button></div>
    <div class="btns" style="margin-top:-4px">
      <button class="btn sm ${state.conIva ? 'primary' : ''}" data-act="toggleIva" style="flex:1">${state.conIva ? '✔ Con IVA · quitar' : '＋ Agregar IVA (19%)'}</button>
      <button class="btn sm ${desc ? 'primary' : ''}" data-act="descuento" style="flex:1">${desc ? '✔ Descuento ' + M.fmt$(desc) : '💲 Hacer descuento'}</button>
    </div>
    ${!pe && state.cartCliente && DB.get('clientes', state.cartCliente) ? `<div class="row" style="justify-content:flex-end;gap:8px;margin:8px 2px -6px"><span>👤 A nombre de <b>${esc(DB.get('clientes', state.cartCliente).nombre)}</b></span></div>` : ''}
    <div class="total-line"><span>${sena ? 'Falta pagar' : 'Total a pagar'}</span><b>${M.fmt$(resto)}</b></div>
    ${pe && !resto ? '<button class="btn ok block" data-act="pagar" data-m="efectivo" style="min-height:80px;font-size:1.3rem">✅ Ya está pagado · Entregar</button>'
    : `<div class="paygrid">${Object.entries(M.PAGOS).map(([k, x]) => `<button class="paybtn" style="background:${x.color}" data-act="pagar" data-m="${k}"><span class="e">${x.icon}</span>${x.nombre}</button>`).join('')}</div>
`}
    ${pe ? '' : '<button class="btn block mt" data-act="enEspera">⏸ Dejar en espera</button>'}
    ${pe ? '' : (() => { const c = state.cartCliente ? DB.get('clientes', state.cartCliente) : null; return c ? `<div class="btns mt" style="margin-bottom:0"><button class="btn" data-act="clienteCarro" style="flex:1">👤 Cliente: ${esc(c.nombre)} · cambiar</button><button class="btn" data-act="quitarClienteCarro" aria-label="Quitar cliente" style="flex:none">✕</button></div>` : '<button class="btn block mt" data-act="clienteCarro">👤 Agregar cliente</button>'; })()}
    ${pe ? '' : '<button class="btn block mt" data-act="comoPedido" style="min-height:60px">📋 Es un pedido (se entrega otro día)</button>'}`);
}
ACT.comoPedido = () => pedidoDesdeCarro();
function setLinea(i, cant, precio) {
  const l = state.cart[i]; if (!l) return;
  const pu = l.cantidad ? (l.pulgadas || 0) / l.cantidad : 0;
  state.cart[i] = { ...l, cantidad: cant, precio, pulgadas: pu * cant, total: Math.round(cant * precio + (l.despacho || 0)) };
}
ACT.lineaMas = d => {
  const i = Number(d.i), l = state.cart[i]; const n = l.cantidad + Number(d.d);
  if (n <= 0) return confirmSheet('¿Quitar este producto?', esc(M.nombreLinea(l)), 'Quitar', () => { state.cart.splice(i, 1); render(); volver(); }, true);
  setLinea(i, n, l.precio); render(); volver();
};
ACT.editarLinea = d => {
  const i = Number(d.i), l = state.cart[i];
  openSheet(esc(M.nombreProducto(l)) + (l.kind === 'madera' ? ' · ' + l.largo + ' m' : ''), `
    <label class="center" style="font-size:1.1rem">Cantidad</label>
    <div class="qty"><button data-act="elMas" data-d="-1">−</button><input id="elQ" type="text" inputmode="decimal" value="${M.fmtN(l.cantidad)}"><button data-act="elMas" data-d="1">+</button></div>
    <label>Precio de cada una</label>${moneyInput('elP', l.precio)}
    <div class="total-line"><span>Total</span><b id="elT">${M.fmt$(l.total)}</b></div>
    <div class="btns"><button class="btn danger" data-act="elQuitar" data-i="${i}">Quitar</button><button class="btn primary" id="elOk" style="flex:1.5">Listo</button></div>`, {
    focus: null,
    mount: el => {
      const upd = () => { el.querySelector('#elT').textContent = M.fmt$((num('elQ') || 0) * (num('elP') || 0) + (l.despacho || 0)); };
      state._elUpd = upd;
      el.addEventListener('input', upd);
      el.querySelector('#elOk').addEventListener('click', () => {
        const q = num('elQ'), p = num('elP');
        if (!(q > 0)) return toast('Escribe la cantidad');
        if (isNaN(p) || p < 0) return toast('Escribe el precio');
        setLinea(i, q, p); render(); volver();
      });
    },
  });
};
ACT.elMas = d => { const i = document.getElementById('elQ'); const n = Math.max(1, (num('elQ') || 0) + Number(d.d)); i.value = M.fmtN(n); state._elUpd(); };
ACT.elQuitar = d => { state.cart.splice(Number(d.i), 1); render(); volver(); };
ACT.vuelto = d => {
  const total = Number(d.t);
  const sug = [...new Set([Math.ceil(total / 1000) * 1000, Math.ceil(total / 5000) * 5000, Math.ceil(total / 10000) * 10000, 20000, 50000].filter(x => x > total))].sort((a, b) => a - b).slice(0, 4);
  openSheet('Pago en efectivo', `
    <div class="total-line"><span>Total</span><b>${M.fmt$(total)}</b></div>
    <label style="font-size:1.1rem">¿Con cuánto pagó?</label>
    ${moneyInput('vuR', '')}
    <div class="quick">${sug.map(x => `<button data-act="vuSet" data-v="${x}">${M.fmt$(x)}</button>`).join('')}</div>
    <div class="center mt"><div class="muted">Vuelto</div><div class="huge ok" id="vuV">$0</div></div>
    <button class="btn ok block mt" id="vuOk" style="min-height:64px;font-size:1.2rem">Cobrar en efectivo</button>
    <button class="btn block mt" data-act="cobrar">‹ Volver</button>`, {
    focus: 'vuR',
    mount: el => {
      const upd = () => { const r = num('vuR'); const v = isNaN(r) ? 0 : r - total; const e = el.querySelector('#vuV'); e.textContent = v < 0 ? 'Faltan ' + M.fmt$(-v) : M.fmt$(v); e.className = 'huge ' + (v < 0 ? 'bad' : 'ok'); };
      state._vuUpd = upd;
      el.addEventListener('input', upd);
      el.querySelector('#vuOk').addEventListener('click', () => {
        const r = num('vuR');
        if (!isNaN(r) && r < total) return toast('Lo que pagó no alcanza');
        state._recibido = isNaN(r) ? 0 : r;
        guardarVenta('efectivo');
      });
    },
  });
};
// Pago dividido: parte en efectivo, parte con tarjeta, etc. Lo que falte puede quedar fiado.
ACT.dividir = d => {
  const total = Number(d.t);
  const medios = Object.keys(M.PAGOS).filter(k => k !== 'fiado');
  openSheet('Varios pagos', `
    <div class="total-line"><span>Total</span><b>${M.fmt$(total)}</b></div>
    <p class="muted" style="margin-top:0">Escribe cuánto paga con cada cosa. Lo que falte puede quedar fiado.</p>
    ${medios.map(k => `<label>${M.PAGOS[k].icon} ${M.PAGOS[k].nombre}</label><div class="row" style="gap:6px"><div class="grow">${moneyInput('dv_' + k, '')}</div><button class="btn sm" data-act="dvResto" data-k="${k}">El resto</button></div>`).join('')}
    <div class="center mt"><div class="muted" id="dvLbl">Falta</div><div class="huge warn" id="dvFalta">${M.fmt$(total)}</div></div>
    <button class="btn ok block mt" id="dvCobrar" style="min-height:60px">Cobrar</button>
    <button class="btn block mt hidden" id="dvFiado" style="min-height:60px;background:${M.PAGOS.fiado.color};color:#fff">📒 Lo que falta queda fiado</button>
    <button class="btn block mt" data-act="cobrar">‹ Volver</button>`, {
    focus: 'dv_efectivo',
    mount: el => {
      const leer = () => { const o = {}; for (const k of medios) { const x = num('dv_' + k); if (x > 0) o[k] = x; } return o; };
      const calc = () => { const o = leer(); const suma = Object.values(o).reduce((a, b) => a + b, 0); return { o, suma, falta: total - suma }; };
      const upd = () => {
        const { falta, o } = calc();
        const sobra = -falta;
        el.querySelector('#dvLbl').textContent = falta > 0 ? 'Falta' : sobra > 0 ? 'Vuelto (de lo que pagó en efectivo)' : 'Pagado completo';
        const f = el.querySelector('#dvFalta'); f.textContent = falta === 0 ? 'Listo ✓' : M.fmt$(Math.abs(falta)); f.className = 'huge ' + (falta > 0 ? 'warn' : 'ok');
        const malVuelto = sobra > 0 && (o.efectivo || 0) < sobra;
        el.querySelector('#dvCobrar').classList.toggle('hidden', falta > 0 || malVuelto);
        el.querySelector('#dvFiado').classList.toggle('hidden', !(falta > 0));
        el.querySelector('#dvFiado').textContent = `📒 ${M.fmt$(Math.max(falta, 0))} queda fiado`;
      };
      state._dvUpd2 = upd; state._dvTotal = total; state._dvCalc = calc;
      el.addEventListener('input', upd);
      el.querySelector('#dvCobrar').addEventListener('click', () => {
        const { o, falta } = calc();
        const vuelto = -falta;
        if (vuelto > 0) { state._recibido = o.efectivo; o.efectivo -= vuelto; }
        guardarVenta('mixto', null, o);
      });
      el.querySelector('#dvFiado').addEventListener('click', () => {
        const { o, falta } = calc();
        const pe = state.pedidoEntrega ? DB.get('pedidos', state.pedidoEntrega) : null;
        const fiar = id => guardarVenta('mixto', id, { ...o, fiado: falta });
        if (pe) return fiar(pe.clienteId);
        elegirCliente(fiar, `¿Quién queda debiendo ${M.fmt$(falta)}?`, false);
      });
    },
  });
};
ACT.dvResto = d => {
  const i = document.getElementById('dv_' + d.k); i.value = '';
  const { falta } = state._dvCalc();
  if (falta > 0) i.value = falta.toLocaleString('es-CL');
  state._dvUpd2();
};
ACT.vuSet = d => { const i = document.getElementById('vuR'); i.value = Number(d.v).toLocaleString('es-CL'); state._vuUpd(); };
ACT.seguirAgregando = () => { closeSheet(); render(); toast('Elige otro producto'); };
ACT.toggleIva = () => { state.conIva = !state.conIva; volver(); };
ACT.descuento = () => {
  const neto = state.cart.reduce((s, l) => s + l.total, 0);
  const bruto = neto + (state.conIva ? Math.round(neto * 0.19) : 0);
  descuentoSheet(bruto, state.descuento || 0, d => { state.descuento = d; volver(); }, volver);
};
// Hoja para dejar una venta en otro valor: se escribe el total final
export function descuentoSheet(bruto, actual, onOk, onCancel) {
  const final = bruto - actual;
  openSheet('Descuento', `
    <div class="row"><span class="grow muted">Precio normal</span><b>${M.fmt$(bruto)}</b></div>
    <label class="mt" style="font-size:1.1rem">¿En cuánto se lo dejas?</label>
    ${moneyInput('dsF', final)}
    <div class="quick">${[5, 10, 15].map(p => `<button data-act="dsPct" data-v="${Math.round(bruto * (1 - p / 100) / 100) * 100}">−${p}%</button>`).join('')}<button data-act="dsPct" data-v="${Math.floor(bruto / 1000) * 1000}">Redondear</button></div>
    <div class="total-line"><span>Descuento</span><b id="dsD" class="ok">${M.fmt$(actual)}</b></div>
    <div class="btns">${actual ? '<button class="btn" data-act="dsQuitar" style="flex:1">Sin descuento</button>' : ''}<button class="btn primary" id="dsOk" style="flex:1.4">Listo</button></div>`, {
    focus: 'dsF',
    mount: el => {
      state._dsOk = onOk; state._dsBruto = bruto;
      const upd = () => { const f = num('dsF'); el.querySelector('#dsD').textContent = M.fmt$(isNaN(f) ? 0 : Math.max(0, bruto - f)); };
      state._dsUpd = upd;
      el.addEventListener('input', upd);
      el.querySelector('#dsOk').addEventListener('click', () => {
        const f = num('dsF');
        if (isNaN(f) || f < 0) return toast('Escribe en cuánto se lo dejas');
        if (f > bruto) return toast('Eso es más que el precio normal');
        onOk(bruto - f);
      });
    },
  });
}
ACT.dsPct = d => { const i = document.getElementById('dsF'); i.value = Number(d.v).toLocaleString('es-CL'); state._dsUpd(); };
ACT.dsQuitar = () => state._dsOk(0);
ACT.cancelEntrega = () => { state.pedidoEntrega = null; state.cart = []; render(); };
ACT.cobrar = cobrar;
ACT.cobrarParecido = d => { closeSheet(); state.cart = []; go('pedido', { id: d.id }); setTimeout(() => ACT.entregarPedido({ id: d.id }), 80); };
// Lo que hay que cobrar ahora (con IVA, descuento y seña)
function aCobrar() {
  const neto = state.cart.reduce((s, l) => s + l.total, 0);
  const bruto = neto + (state.conIva ? Math.round(neto * 0.19) : 0);
  const total = bruto - Math.min(state.descuento || 0, bruto);
  const pe = state.pedidoEntrega ? DB.get('pedidos', state.pedidoEntrega) : null;
  return Math.max(0, total - (pe ? senaDe(pe) : 0));
}
// Efectivo: pregunta con cuánto paga. Más = vuelto. Menos = el resto con otro medio o fiado.
function efectivoSheet(total) {
  // Montos con los que de verdad se paga (billetes chilenos), sin billetes de más:
  // $18.000 → $20.000 (no $25.000, porque con $20.000 ya alcanza). $2.000 → $5.000, $10.000, $20.000.
  const BILLETES = [20000, 10000, 5000, 2000, 1000];
  const menor = x => { let r = x, m = x; for (const b of BILLETES) while (r >= b) { r -= b; m = b; } return r ? 0 : m; };
  const sube = m => (Math.floor(total / m) + 1) * m;
  const billetes = [...new Set([total % 1000 ? sube(1000) : 0, sube(2000), sube(5000), sube(10000), sube(20000), ...BILLETES])]
    .filter(x => x > total && menor(x) && x - menor(x) < total).sort((a, b) => a - b).slice(0, 4);
  openSheet('¿Con cuánto paga?', `
    <div class="total-line" style="margin-top:0"><span>Total</span><b>${M.fmt$(total)}</b></div>
    ${moneyInput('efR', total)}
    <div class="quick">${billetes.map(x => `<button data-act="efSet" data-v="${x}">${M.fmt$(x)}</button>`).join('')}</div>
    <div class="center"><div class="muted" id="efLbl"></div><div class="huge" id="efV"></div></div>
    <button class="btn ok block mt" id="efOk" style="min-height:70px;font-size:1.3rem"></button>
    <div id="efResto" class="hidden"><p class="center" style="margin:10px 0 6px;font-weight:600">¿Cómo paga lo que falta?</p>
      <div class="paygrid">${['transferencia', 'tarjeta', 'fiado'].map(k => `<button class="paybtn" style="background:${M.PAGOS[k].color};min-height:80px" data-act="efResto" data-m="${k}"><span class="e">${M.PAGOS[k].icon}</span>${M.PAGOS[k].nombre}</button>`).join('')}</div></div>
    <button class="btn block mt" data-act="cobrar">‹ Volver</button>`, {
    mount: el => {
      const upd = () => {
        const r = num('efR'); const x = isNaN(r) ? 0 : r; const dif = x - total;
        el.querySelector('#efLbl').textContent = dif > 0 ? 'Vuelto' : dif < 0 ? 'Falta' : '';
        const v = el.querySelector('#efV'); v.textContent = dif ? M.fmt$(Math.abs(dif)) : ''; v.className = 'huge ' + (dif < 0 ? 'warn' : 'ok');
        const ok = el.querySelector('#efOk');
        ok.classList.toggle('hidden', dif < 0 || !x);
        ok.textContent = dif > 0 ? `Cobrar · dar ${M.fmt$(dif)} de vuelto` : `Pagó justo · Cobrar ${M.fmt$(total)}`;
        el.querySelector('#efResto').classList.toggle('hidden', !(dif < 0 && x > 0));
      };
      state._efUpd = upd; state._efTotal = total;
      el.addEventListener('input', upd); upd();
      el.querySelector('#efOk').addEventListener('click', () => {
        const r = num('efR');
        if (r > total) state._recibido = r;
        guardarVenta('efectivo');
      });
    },
  });
}
ACT.efSet = d => { const i = document.getElementById('efR'); i.value = Number(d.v).toLocaleString('es-CL'); state._efUpd(); };
ACT.efResto = d => {
  const ef = num('efR') || 0, total = state._efTotal, falta = total - ef;
  const pagos = { efectivo: ef, [d.m]: falta };
  if (d.m !== 'fiado') return guardarVenta('mixto', null, pagos);
  const pe = state.pedidoEntrega ? DB.get('pedidos', state.pedidoEntrega) : null;
  if (pe) return guardarVenta('mixto', pe.clienteId, pagos);
  elegirCliente(id => guardarVenta('mixto', id, pagos), `¿Quién queda debiendo ${M.fmt$(falta)}?`, false);
};

ACT.pagar = d => {
  state._eligiendoCliente = false;
  const pe = state.pedidoEntrega ? DB.get('pedidos', state.pedidoEntrega) : null;
  if (d.m === 'efectivo' && !d.directo && aCobrar() > 0) return efectivoSheet(aCobrar());
  if (d.m === 'fiado') {
    if (pe) { state._onPick = id => guardarVenta('fiado', id); state._pickConfirm = true; return ACT.pickCliente({ id: pe.clienteId }); }
    return elegirCliente(id => guardarVenta('fiado', id));
  }
  guardarVenta(d.m);
};
// Fecha de la venta: hoy, o el día elegido al fiar (queda a mediodía de ese día y se marca)
function fechaVenta() {
  const f = state._fechaVenta || state.cartFecha;
  const fuera = !state._fechaVenta && state.cartFecha && !state.cartFechaCaja;
  state._fechaVenta = null;
  if (!f || f === M.hoy()) return { ts: Date.now(), dia: M.hoy() };
  const [y, m, d] = f.split('-').map(Number);
  return { ts: new Date(y, m - 1, d, 12, 0).getTime(), dia: f, otraFecha: true, anotadaTs: Date.now(), ...(fuera ? { fueraCaja: true } : {}) };
}
// Pedido ya pagado completo con abonos: se entrega sin cobrar nada (queda la venta en $0 con su madera)
export function entregarPagado() { guardarVenta('efectivo'); }
function guardarVenta(pago, clienteId = null, pagos = null) {
  const neto = state.cart.reduce((s, l) => s + l.total, 0);
  const iva = state.conIva ? Math.round(neto * 0.19) : 0;
  const bruto = neto + iva;
  const pe = state.pedidoEntrega ? DB.get('pedidos', state.pedidoEntrega) : null;
  const descuento = Math.min(state.descuento || 0, bruto);
  const sena = pe ? Math.min(bruto - descuento, senaDe(pe)) : 0;
  const total = bruto - descuento - sena;
  if (pe && !clienteId) clienteId = pe.clienteId;
  if (pagos) {
    for (const k of Object.keys(pagos)) if (!(pagos[k] > 0)) delete pagos[k];
    const ks = Object.keys(pagos);
    if (ks.length <= 1) { pago = ks[0] || 'efectivo'; pagos = null; } // un solo medio: venta normal
  }
  const v = DB.put('ventas', M.conNumero('ventas', { ...(pagos ? { pagos } : {}), ...fechaVenta(), userId: state.user, items: state.cart, total, bruto, neto, iva, descuento, sena, pago, ...(state._recibido ? { recibido: state._recibido, vuelto: state._recibido - (pagos ? pagos.efectivo || 0 : total) } : {}), clienteId: (pago === 'fiado' || (pagos && pagos.fiado) || pe ? clienteId : null) || state.cartCliente || null, pedidoId: pe ? pe.id : null }));
  if (pe) DB.put('pedidos', { ...pe, estado: 'entregado', reabierto: false, entregadoTs: Date.now(), entregadoPor: state.user, ventaId: v.id });
  if (M.montoPago(v, 'fiado')) AVISOS.fiado(v);
  if (pe) AVISOS.pedidoEntregado(pe, v);
  state.pedidoEntrega = null;
  state.conIva = false;
  state.descuento = 0;
  state.cart = [];
  closeSheet();
  render();
  const c = clienteId ? DB.get('clientes', clienteId) : null;
  if (pe) return done(`Pedido #${pe.num || ''} entregado`, `Venta ${M.numVenta(v)} · ${M.fmt$(total)} cobrado · ${c ? c.nombre : ''}`);
  const vu = state._recibido ? v.vuelto : null;
  state._recibido = 0;
  if (vu != null) return done('Vuelto: ' + M.fmt$(vu), `Venta ${M.numVenta(v)} · pagó con ${M.fmt$(v.recibido)} en efectivo · venta de ${M.fmt$(total)}`, 5000);
  done(`Venta ${M.numVenta(v)} guardada`, `${M.fmt$(total)} · ${M.pagoTexto(v, false)}${c ? ' · ' + c.nombre : ''}`, v.pagos ? 3500 : 1600);
}

// Elegir cliente (para fiado)
export function elegirCliente(onPick, titulo = '¿A quién se le fía?', confirmar = true) {
  state._onPick = onPick;
  state._pickConfirm = confirmar;
  // Si la venta ya tiene cliente, se usa ese sin volver a preguntar (fiado, pedido, lo que falta)
  if (!state._eligiendoCliente && state.cart.length && state.cartCliente && DB.get('clientes', state.cartCliente)) return ACT.pickCliente({ id: state.cartCliente });
  const lista = () => {
    const q = (val('cBuscar') || '').toLowerCase();
    const cs = DB.all('clientes').filter(c => !c.oculto).filter(c => !q || c.nombre.toLowerCase().includes(q) || (c.telefono || '').includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre));
    return cs.length ? cs.slice(0, 50).map(c => { const dd = M.deudaCliente(c.id); return `<li class="tap" data-act="pickCliente" data-id="${c.id}"><div class="grow"><b>${esc(c.nombre)}</b><div class="muted small">${esc(c.telefono)}</div></div>${dd.deuda > 0 ? `<span class="pill warn">Debe ${M.fmt$(dd.deuda)}</span>` : ''}</li>`; }).join('') : '<li class="muted">No hay clientes con ese nombre.</li>';
  };
  openSheet(titulo, `
    <button class="btn primary block mb" data-act="nuevoClienteFiado">＋ Cliente nuevo</button>
    <input id="cBuscar" placeholder="Buscar por nombre o teléfono" autocomplete="off" value="${esc(state.cartNombre || '')}">
    <ul class="list mt" id="cLista"></ul>`, {
    mount: el => { el.querySelector('#cLista').innerHTML = lista(); el.querySelector('#cBuscar').addEventListener('input', () => { el.querySelector('#cLista').innerHTML = lista(); }); },
  });
}
ACT.pickCliente = d => {
  const c = DB.get('clientes', d.id);
  const fn = state._onPick;
  const peP = state.pedidoEntrega ? DB.get('pedidos', state.pedidoEntrega) : null;
  const total = Math.max(0, totalCarro() - (peP ? senaDe(peP) : 0));
  if (state.cart.length && state._pickConfirm) {
    // Fiado: se puede elegir la fecha (si se olvidó anotar uno de otro día). Por defecto, hoy.
    const hoy = M.hoy();
    openSheet('Confirmar fiado', `
      <p style="margin-top:0;font-size:1.1rem">¿Fiar <b>${M.fmt$(total)}</b> a <b>${esc(c.nombre)}</b>?</p>
      <label>Fecha del fiado <small>(cámbiala si fue otro día)</small></label>
      <input id="fiFecha" type="date" value="${state.cartFecha || hoy}" max="${hoy}">
      <div class="small muted" id="fiNota" style="margin-top:6px"></div>
      <button class="btn primary block mt" id="fiOk" style="min-height:60px">Sí, fiar</button>`, {
      mount: el => {
        const f = el.querySelector('#fiFecha');
        f.addEventListener('change', () => { el.querySelector('#fiNota').textContent = f.value && f.value !== hoy ? `Quedará anotado el ${M.fechaLarga(f.value).toLowerCase()}, no en las ventas de hoy.` : ''; });
        el.querySelector('#fiOk').addEventListener('click', () => {
          const dia = f.value || hoy;
          if (dia > hoy) return toast('La fecha no puede ser después de hoy');
          state._fechaVenta = dia !== hoy ? dia : null;
          fn(c.id);
        });
      },
    });
  } else fn(c.id);
};
ACT.nuevoClienteFiado = () => clienteForm(null, c => state._onPick(c.id), val('cBuscar') || state.cartNombre || '');

export function clienteForm(c, onSave, nombreSug = '') {
  openSheet(c ? 'Editar cliente' : 'Cliente nuevo', `
    <label>Nombre <small>(obligatorio)</small></label><input id="clNom" value="${esc(c?.nombre || nombreSug)}" autocomplete="off">
    <label>Teléfono <small>(opcional)</small></label><input id="clTel" type="tel" inputmode="tel" value="${esc(c?.telefono)}" placeholder="9 1234 5678">
    <label>Dirección <small>(opcional)</small></label><input id="clDir" value="${esc(c?.direccion)}">
    <label>Notas <small>(opcional)</small></label><input id="clNot" value="${esc(c?.notas)}">
    <button class="btn primary block mt" id="clOk">Guardar</button>`, {
    focus: 'clNom',
    mount: el => el.querySelector('#clOk').addEventListener('click', () => {
      const nombre = val('clNom'), telefono = val('clTel');
      if (!nombre) return toast('Falta el nombre');
      if (telefono && telefono.replace(/\D/g, '').length < 8) return toast('Revisa el teléfono (o déjalo vacío)');
      const guardar = () => { const rec = DB.put('clientes', { ...(c || { creado: Date.now(), creadoPor: state.user }), nombre, telefono, direccion: val('clDir'), notas: val('clNot') }); closeSheet(); onSave && onSave(rec); };
      // Si ya hay un cliente con ese nombre, preguntar antes de crear otro igual (así no quedan dos fichas)
      const ya = DB.all('clientes').find(x => !x.oculto && x.id !== c?.id && normNombre(x.nombre) === normNombre(nombre));
      if (!ya) return guardar();
      const deb = Math.max(0, M.deudaCliente(ya.id).deuda) + M.faltaPedidos(ya.id);
      openSheet('Ese cliente ya existe', `<p style="margin-top:0;font-size:1.1rem">Ya tienes a <b>${esc(ya.nombre)}</b>${ya.telefono ? ' (' + esc(ya.telefono) + ')' : ''}${deb > 0 ? `, que debe <b class="warn">${M.fmt$(deb)}</b>` : ''}.</p>
        <button class="btn primary block" id="clUsar" style="min-height:60px">Usar ${esc(ya.nombre)}</button>
        <button class="btn block mt" id="clOtro">Es otra persona, crear igual</button>`, {
        mount: el2 => { el2.querySelector('#clUsar').addEventListener('click', () => { closeSheet(); onSave && onSave(ya); }); el2.querySelector('#clOtro').addEventListener('click', guardar); },
      });
    }),
  });
}

// ---------- Inicio ----------
render();
DB.startSync();
if (sessionStorage.getItem('reabrirConteo')) { sessionStorage.removeItem('reabrirConteo'); setTimeout(() => { if (me()) ACT.contarPlata(); }, 600); }
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Busca versiones nuevas seguido y se actualiza sola cuando no hay nada a medio hacer
  navigator.serviceWorker.register('sw.js').then(reg => {
    const revisar = () => reg.update().catch(() => {});
    setInterval(revisar, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisar(); });
  }).catch(() => {});
  let nueva = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) nueva = true; });
  setInterval(() => {
    if (!nueva) return; // el carro se guarda en el celular y vuelve después de recargar
    // La hoja del conteo guarda todo sola: se puede actualizar y volver a abrirla.
    const conteo = !!document.getElementById('cnTot');
    if (sheetOpen() && !conteo) return;
    if (conteo) sessionStorage.setItem('reabrirConteo', '1');
    location.reload();
  }, 3000);
}
// Revisa cada minuto para el aviso de cierre
setInterval(() => {
  if (!sheetOpen() && state.screen === 'vender' && me()) render();
  avisoCierre();
}, 60000);
function avisoCierre() {
  const cfg = DB.get('config', 'config') || {};
  if (!cfg.horaCierre || !me() || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const dia = M.hoy();
  const caja = DB.get('cajas', dia);
  if (caja && caja.cerrada) return;
  const [hh, mm] = cfg.horaCierre.split(':').map(Number);
  const n = new Date();
  const key = 'pos_aviso_' + dia;
  if (n.getHours() * 60 + n.getMinutes() >= hh * 60 + mm && !localStorage.getItem(key)) {
    localStorage.setItem(key, '1');
    try { new Notification('Aserradero', { body: 'Todavía no se cierra el día. Toca para cerrar y enviar el informe.', icon: 'img/icon-192.png' }); } catch {}
  }
}
