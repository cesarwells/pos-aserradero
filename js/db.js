// Almacenamiento local + sincronización con la nube (Supabase, opcional).
// Todo se guarda como "registros": { col, id, data }. Funciona sin internet y
// sube los cambios cuando vuelve la conexión.

const LS_DATA = 'pos_aserradero_datos_v1';
const LS_OUTBOX = 'pos_aserradero_pendientes_v1';
const LS_CURSOR = 'pos_aserradero_cursor_v1';
const LS_CLOUD = 'pos_aserradero_nube_v1';

export const COLS = ['productos', 'usuarios', 'clientes', 'ventas', 'abonos', 'salidas', 'cajas', 'gastos', 'compras', 'config', 'pedidos', 'cubicaciones', 'esperas', 'trabajadores', 'devprestamos', 'ingresos', 'insumos', 'entregas', 'faltas'];

const db = {};
for (const c of COLS) db[c] = new Map();

let outbox = {}; // "col|id" -> {col,id,data}
let cursor = '1970-01-01T00:00:00Z';
const listeners = new Set();

export const syncState = { enabled: false, online: navigator.onLine, lastOk: null, error: null, pushing: false };

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_DATA) || '{}');
    for (const c of COLS) for (const r of raw[c] || []) db[c].set(r.id, r);
    outbox = JSON.parse(localStorage.getItem(LS_OUTBOX) || '{}');
    cursor = localStorage.getItem(LS_CURSOR) || cursor;
  } catch (e) { console.error('No se pudo leer datos locales', e); }
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 150);
}
function persistNow() {
  const raw = {};
  for (const c of COLS) raw[c] = [...db[c].values()];
  try {
    localStorage.setItem(LS_DATA, JSON.stringify(raw));
    localStorage.setItem(LS_OUTBOX, JSON.stringify(outbox));
    localStorage.setItem(LS_CURSOR, cursor);
  } catch (e) { console.error('No se pudo guardar', e); }
}
window.addEventListener('pagehide', persistNow);

function emit(info) { for (const fn of listeners) { try { fn(info); } catch (e) { console.error(e); } } }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---- API de datos ----
export function all(col, includeDeleted = false) {
  const out = [];
  for (const r of db[col].values()) if (includeDeleted || !r._del) out.push(r);
  return out;
}
export function get(col, id) {
  const r = db[col].get(id);
  return r && !r._del ? r : null;
}
export function put(col, rec) {
  if (!rec.id) rec.id = uid();
  delete rec._seed;
  rec._u = Date.now();
  const k = col + '|' + rec.id, prev = db[col].get(rec.id);
  // base = cómo estaba el registro antes de este cambio (para no pisar lo que otro celular cambió)
  const base = outbox[k] ? outbox[k].base : (prev && !prev._seed ? prev : null);
  db[col].set(rec.id, rec);
  outbox[k] = { col, id: rec.id, data: rec, base };
  persist();
  emit({ local: true, col });
  schedulePush();
  return rec;
}
// Registro de partida (perfiles predefinidos): se guarda solo en este aparato y
// no se sube a la nube hasta que alguien lo modifica. Así no pisa lo que ya
// esté en la nube con el mismo id.
export function seed(col, rec) {
  if (db[col].has(rec.id)) return;
  db[col].set(rec.id, { ...rec, _seed: true, _u: 0 });
  persist();
}
export function remove(col, id) {
  const r = db[col].get(id);
  if (!r) return;
  put(col, { ...r, _del: true });
}

export function pendingCount() { return Object.keys(outbox).length; }

// ---- Nube ----
export function cloudConfig() {
  try { return JSON.parse(localStorage.getItem(LS_CLOUD) || 'null'); } catch { return null; }
}
export function setCloudConfig(cfg) {
  syncState.lastOk = null; syncState.error = null; pulledOnce = false;
  if (cfg) localStorage.setItem(LS_CLOUD, JSON.stringify(cfg));
  else localStorage.removeItem(LS_CLOUD);
  startSync();
}

function headers(cfg, extra = {}) {
  const h = {
    apikey: cfg.key,
    'x-negocio': cfg.clave || '',
    'Content-Type': 'application/json',
    ...extra,
  };
  // Las claves antiguas (JWT) también van en Authorization; las nuevas
  // "sb_publishable_..." solo en apikey.
  if (cfg.key.startsWith('eyJ')) h.Authorization = 'Bearer ' + cfg.key;
  return h;
}

let pushTimer = null;
function schedulePush() {
  if (!syncState.enabled) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(tick, 300); // baja y junta antes de subir
}

async function push() {
  const cfg = cloudConfig();
  if (!cfg || syncState.pushing) return;
  const items = Object.values(outbox);
  if (!items.length || !pulledOnce) return; // primero se baja lo de la nube, después se sube
  syncState.pushing = true;
  try {
    for (let i = 0; i < items.length; i += 200) {
      const batch = items.slice(i, i + 200);
      const res = await fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/registros?on_conflict=col,id', {
        method: 'POST',
        headers: headers(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(batch.map(b => ({ col: b.col, id: b.id, data: b.data }))),
      });
      if (!res.ok) throw new Error('Error ' + res.status + ': ' + (await res.text()).slice(0, 200));
      for (const b of batch) {
        const k = b.col + '|' + b.id;
        // Solo se quita si no cambió mientras se subía
        if (outbox[k] && outbox[k].data._u === b.data._u) delete outbox[k];
        else if (outbox[k]) outbox[k].base = b.data; // cambió mientras subía: lo subido es la nueva base
      }
    }
    syncState.error = null;
    syncState.lastOk = Date.now();
    persist();
  } catch (e) {
    syncState.error = String(e.message || e);
  } finally {
    syncState.pushing = false;
    emit({ sync: true });
  }
}

function juntar(nube, base, local) {
  const m = { ...nube };
  const keys = new Set([...Object.keys(base), ...Object.keys(local)]);
  for (const key of keys) {
    if (key === '_u') continue;
    if (JSON.stringify(local[key]) !== JSON.stringify(base[key])) {
      if (key in local) m[key] = local[key]; else delete m[key];
    }
  }
  m._u = Date.now();
  return m;
}

let pulledOnce = false;
// true cuando ya se bajó lo de la nube en esta sesión (o si no hay nube)
export const listoNube = () => !cloudConfig() || pulledOnce;
async function pull() {
  const cfg = cloudConfig();
  if (!cfg) return;
  // Se pide con 30 s de margen para no perder registros que llegaron al mismo tiempo.
  const since = new Date(new Date(cursor).getTime() - 30000).toISOString();
  let changed = false;
  let maxSeen = cursor;
  let offset = 0;
  try {
    for (;;) {
      const url = cfg.url.replace(/\/$/, '') + '/rest/v1/registros?select=col,id,data,updated_at' +
        '&updated_at=gt.' + encodeURIComponent(since) + '&order=updated_at.asc&limit=1000&offset=' + offset;
      const res = await fetch(url, { headers: headers(cfg) });
      if (!res.ok) throw new Error('Error ' + res.status + ': ' + (await res.text()).slice(0, 200));
      const rows = await res.json();
      for (const row of rows) {
        if (row.updated_at > maxSeen) maxSeen = row.updated_at;
        if (!db[row.col]) continue;
        const ob = outbox[row.col + '|' + row.id];
        if (ob && ob.inicial) {
          // Al conectar un equipo nuevo: si el registro ya está en la nube, gana el más reciente
          // (así un equipo con datos viejos no pisa la configuración ni los usuarios de la nube).
          if ((row.data._u || 0) >= (ob.data._u || 0)) { delete outbox[row.col + '|' + row.id]; db[row.col].set(row.id, row.data); changed = true; }
          else outbox[row.col + '|' + row.id] = { col: row.col, id: row.id, data: ob.data, base: row.data };
          continue;
        }
        if (ob) {
          // Otro celular cambió el registro después de que este lo leyó: se juntan los cambios
          // (lo que cambió aquí se pone encima de lo que está en la nube; lo demás queda como en la nube)
          if (ob.base && row.data._u !== ob.base._u && row.data._u !== ob.data._u) {
            const m = juntar(row.data, ob.base, ob.data);
            db[row.col].set(row.id, m);
            outbox[row.col + '|' + row.id] = { col: row.col, id: row.id, data: m, base: row.data };
            changed = true;
          }
          continue;
        }
        const cur = db[row.col].get(row.id);
        if (!cur || cur._u !== row.data._u || JSON.stringify(cur) !== JSON.stringify(row.data)) {
          db[row.col].set(row.id, row.data);
          changed = true;
        }
      }
      if (rows.length < 1000) break;
      offset += 1000;
    }
    cursor = maxSeen;
    pulledOnce = true;
    syncState.error = null;
    syncState.lastOk = Date.now();
    persist();
    if (changed) emit({ remote: true });
    else emit({ sync: true });
    setTimeout(() => revisarCompleto(), 2000);
    return true;
  } catch (e) {
    syncState.error = String(e.message || e);
    emit({ sync: true });
    return false;
  }
}

let pollTimer = null;
async function tick() {
  clearTimeout(pollTimer);
  if (!syncState.enabled) return;
  if (navigator.onLine) {
    // Siempre se baja primero: si otro celular cambió algo, se junta antes de subir
    if (await pull()) await push();
  }
  pollTimer = setTimeout(tick, document.visibilityState === 'visible' ? 4000 : 30000);
}

export function startSync() {
  const cfg = cloudConfig();
  syncState.enabled = !!(cfg && cfg.url && cfg.key);
  if (syncState.enabled) {
    // Todo lo local que nunca se subió va a la cola
    if (!localStorage.getItem(LS_CURSOR + '_inicial_' + cfg.url)) {
      for (const c of COLS) for (const r of db[c].values()) if (!r._seed) outbox[c + '|' + r.id] = { col: c, id: r.id, data: r, inicial: true };
      localStorage.setItem(LS_CURSOR + '_inicial_' + cfg.url, '1');
      cursor = '1970-01-01T00:00:00Z';
      persist();
    }
    tick();
  } else {
    clearTimeout(pollTimer);
    emit({ sync: true });
  }
}

export async function syncNow() { await tick(); }
// Vuelve a bajar todo de la nube y a subir todo lo de este equipo, sin borrar nada.
// Si un registro está en los dos lados, queda el más reciente.
export async function resyncTodo() {
  const cfg = cloudConfig(); if (!cfg) return;
  for (const c of COLS) for (const r of db[c].values()) if (!r._seed && !outbox[c + '|' + r.id]) outbox[c + '|' + r.id] = { col: c, id: r.id, data: r, inicial: true };
  cursor = '1970-01-01T00:00:00Z';
  pulledOnce = false; syncState.lastOk = null;
  persist();
  await tick();
}
export function resumenNube() {
  const n = c => all(c).length;
  const pend = pendingCount();
  return `Código de la nube <b>${codigoNube()}</b> · ${n('ventas')} ventas · ${n('clientes')} clientes · ${n('trabajadores')} trabajadores · ${n('salidas')} salidas · ${n('pedidos')} pedidos${pend ? ` · <b>${pend} cambios por subir</b>` : ''}`;
}
// Revisa sola si este equipo tiene todo lo que hay en la nube (cuenta registros por tipo).
// Si faltan, vuelve a bajar todo una vez; si siguen faltando, queda syncState.faltan para avisar.
let ultimaRevision = 0, yaReintento = false; // la primera revisión es apenas baja la nube
export async function revisarCompleto(forzar = false) {
  const cfg = cloudConfig();
  if (!cfg || !pulledOnce || (!forzar && Date.now() - ultimaRevision < 5 * 60000)) return;
  ultimaRevision = Date.now();
  const faltan = [];
  let subidos = 0;
  try {
    for (const c of COLS) {
      const res = await fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/registros?select=id&col=eq.' + c, { method: 'HEAD', headers: headers(cfg, { Prefer: 'count=exact' }) });
      if (!res.ok) return;
      const nube = Number((res.headers.get('content-range') || '').split('/')[1]);
      const local = [...db[c].values()].filter(r => !r._seed).length;
      if (nube > local) faltan.push({ col: c, nube, local });
      // Hay cosas aquí que no están en la nube (ej: anotadas antes de conectar): se suben
      if (local > nube || (nube !== local && yaReintento)) {
        const ids = new Set();
        for (let off = 0; ; off += 1000) {
          const r = await fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/registros?select=id&col=eq.' + c + '&order=id.asc&limit=1000&offset=' + off, { headers: headers(cfg) });
          if (!r.ok) return;
          const rows = await r.json(); rows.forEach(x => ids.add(x.id));
          if (rows.length < 1000) break;
        }
        let n = 0;
        for (const rec of db[c].values()) if (!rec._seed && !ids.has(rec.id) && !outbox[c + '|' + rec.id]) { outbox[c + '|' + rec.id] = { col: c, id: rec.id, data: rec }; n++; }
        if (n) { subidos += n; persist(); }
      }
    }
  } catch { return; }
  if (subidos) schedulePush();
  if (faltan.length && !yaReintento) { yaReintento = true; await resyncTodo(); ultimaRevision = 0; return revisarCompleto(true); }
  syncState.faltan = faltan.length ? faltan : null;
  if (!faltan.length) yaReintento = false;
  emit({ sync: true });
}
// Código corto para comparar si dos equipos están en la misma nube (no muestra la clave)
export function codigoNube() {
  const cfg = cloudConfig(); if (!cfg) return '';
  let h = 0; for (const ch of cfg.url + '|' + (cfg.clave || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h.toString(36).toUpperCase().slice(-4).padStart(4, '0');
}

export async function testCloud(cfg) {
  const res = await fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/registros?select=id&limit=1', { headers: headers(cfg) });
  if (!res.ok) throw new Error('Error ' + res.status + ': ' + (await res.text()).slice(0, 300));
  return true;
}

window.addEventListener('online', () => { syncState.online = true; tick(); });
window.addEventListener('offline', () => { syncState.online = false; emit({ sync: true }); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });

// Respaldo
export function exportAll() {
  const raw = {};
  for (const c of COLS) raw[c] = [...db[c].values()];
  return raw;
}
export function importAll(raw) {
  for (const c of COLS) for (const r of raw[c] || []) put(c, r);
}
export function wipeLocal() {
  for (const c of COLS) db[c].clear();
  outbox = {};
  cursor = '1970-01-01T00:00:00Z';
  persistNow();
}

load();
