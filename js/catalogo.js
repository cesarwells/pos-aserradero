// Catálogo real del aserradero. Se carga con un botón (solo crea lo que falta).
// Los precios en 0 se escriben al vender; se cambian en Más → Productos.
import * as DB from './db.js';

const L320 = '3,20';
// Precio de la pulgada según largo (sin IVA). 2×5 = 1 pulgada.
export const PRECIO_PULGADA = { '3,20': 3500, '4,10': 8000, '5,10': 10000 };
// En 3,20 las piezas anchas valen más por pulgada: ancho 9 = $4.000, ancho 10 o más = $4.500
export const valorPulgada = (a, largo) => largo === L320 ? (a >= 10 ? 4500 : a >= 9 ? 4000 : 3500) : (PRECIO_PULGADA[largo] || 0);
export const precioPieza = (g, a, largo) => Math.round((g * a / 10) * valorPulgada(Math.max(g, a), largo) / 10) * 10;
const precioViejo = (g, a, largo) => Math.round((g * a / 10) * (PRECIO_PULGADA[largo] || 0) / 10) * 10;
export const CATALOGO = [];
for (let a = 2; a <= 15; a++) CATALOGO.push({ tipo: 'tabla', grosor: 1, ancho: a, largo: L320, calidad: '' });
// Tapas solo en 1×4 (más baratas que la tabla)
CATALOGO.push({ tipo: 'tapa', grosor: 1, ancho: 4, largo: L320, calidad: 'primera', precio: 1000 });
CATALOGO.push({ tipo: 'tapa', grosor: 1, ancho: 4, largo: L320, calidad: 'segunda', precio: 800 });
for (let a = 2; a <= 12; a++) CATALOGO.push({ tipo: 'palo', grosor: 2, ancho: a, largo: L320, calidad: '' }); // 2×2 solo en 3,20
// Palos de 3× a 10×, hasta 10 de ancho (desde la medida cuadrada: 4×3 es lo mismo que 3×4)
for (let g = 3; g <= 10; g++) for (let a = g; a <= 10; a++) CATALOGO.push({ tipo: 'palo', grosor: g, ancho: a, largo: L320, calidad: '' });

// 4,10 y 5,10: mismas medidas (tablas y palos), poco comunes, sin destacar
for (const L of ['4,10', '5,10']) {
  for (let a = 2; a <= 15; a++) CATALOGO.push({ tipo: 'tabla', grosor: 1, ancho: a, largo: L, calidad: '' });
  for (let a = 3; a <= 12; a++) CATALOGO.push({ tipo: 'palo', grosor: 2, ancho: a, largo: L, calidad: '' });
  for (let g = 3; g <= 10; g++) for (let a = g; a <= 10; a++) CATALOGO.push({ tipo: 'palo', grosor: g, ancho: a, largo: L, calidad: '' });
}

// Productos sin medida (precio 0 = se escribe al vender)
export const OTROS = [
  { nombre: 'Aserrín', icono: 'aserrin', unidad: 'palada', precio: 10000 },
  { nombre: 'Aserrín', icono: 'saco', unidad: 'saco', precio: 500 },
  { nombre: 'Aserrín', icono: 'aserrin', unidad: 'lote', precio: 0 },
  { nombre: 'Lampazo', icono: 'lampazo', unidad: 'lote', precio: 0, despacho: true },
  { nombre: 'Charlata', icono: 'charlata', unidad: 'unidad', precio: 1000, precios: [1000, 800] },
  { nombre: 'Cantonera', icono: 'cantonera', unidad: 'unidad', precio: 0 },
  // Pulgada: madera cubicada que se vende por paquete. 3 paquetes fijos a $2.600 la pulgada
  // y una pulgada suelta con precio variable (se escribe al vender o se deja fijo).
  ...[120, 126, 128].map(n => ({ nombre: `Paquete ${n} pulgadas`, icono: 'paquete', unidad: 'paquete', pulgadasPaquete: n, precio: n * 2600 })),
  { nombre: 'Pulgada precio variable', icono: 'paquete', unidad: 'pulgada', precio: 0 },
];
const keyOtro = p => (p.nombre + '|' + p.unidad).toLowerCase();

// Los más vendidos (pantalla principal)
const DESTACADOS = ['tabla|1|4|3,20|', 'tapa|1|4|3,20|primera', 'tapa|1|4|3,20|segunda', 'palo|2|3|3,20|', 'palo|2|4|3,20|'];
const key = p => [p.tipo, p.grosor, p.ancho, p.largo, p.calidad || ''].join('|');

// Agrega en silencio productos nuevos del catálogo (ej. palo 2×2) si ya se cargó antes
export function completarCatalogo() {
  const madera = DB.all('productos').filter(p => p.kind === 'madera');
  if (!madera.length) return;
  const ex = new Set(madera.map(key));
  // Precios nuevos de 3,20 para anchos 9 y más (solo si tenían el precio automático anterior)
  for (const p of madera) {
    if (p.largo !== L320 || p.tipo === 'tapa' || Math.max(p.grosor, p.ancho) < 9) continue;
    const nuevo = precioPieza(p.grosor, p.ancho, p.largo);
    if (p.precio === precioViejo(p.grosor, p.ancho, p.largo) && p.precio !== nuevo) DB.put('productos', { ...p, precio: nuevo });
  }
  quitarRepetidos();
  // Lo que sigue crea productos: solo después de bajar lo de la nube, para que cada celular
  // no cree su propia copia. Además usan un id fijo, así dos celulares crean el mismo registro.
  if (!DB.listoNube()) return;
  // Productos "Pulgada" (agregados después): se suman solos si faltan
  const otros = DB.all('productos', true).filter(p => p.kind !== 'madera');
  OTROS.forEach((o, i) => { if ((o.unidad === 'pulgada' || o.unidad === 'paquete') && !otros.some(p => keyOtro(p) === keyOtro(o))) DB.put('productos', { id: idFijo(o), kind: 'otro', ...o, activo: true, orden: i + 1 }); });
  CATALOGO.forEach((c, i) => { if (!ex.has(key(c)) && c.tipo === 'palo' && c.grosor === 2 && c.ancho === 2) DB.put('productos', { id: 'cat-' + key(c).replace(/[^a-z0-9]+/gi, '-'), kind: 'madera', ...c, precio: precioPieza(c.grosor, c.ancho, c.largo), activo: true, destacado: false, orden: 100 + i }); });
}
const idFijo = o => 'cat-' + keyOtro(o).replace(/[^a-z0-9]+/g, '-');

// Productos repetidos (mismo nombre y unidad, o misma medida): queda el más usado. Se borra una
// copia si tiene el mismo precio que otra que queda, o si nunca se usó y tiene el precio de
// fábrica. Si tienen precios distintos (los dos puestos a mano o usados) no se tocan.
export const repetidos = [];
function quitarRepetidos() {
  const usos = {};
  for (const col of ['ventas', 'pedidos', 'esperas']) for (const r of DB.all(col, true)) for (const it of r.items || []) if (it.productoId) usos[it.productoId] = (usos[it.productoId] || 0) + 1;
  const usados = { has: id => !!usos[id] };
  const grupos = {};
  for (const p of DB.all('productos')) {
    const k = p.kind === 'madera' ? 'm|' + key(p) : 'o|' + keyOtro(p) + '|' + (p.pulgadasPaquete || '');
    (grupos[k] = grupos[k] || []).push(p);
  }
  repetidos.length = 0;
  for (const g of Object.values(grupos)) {
    if (g.length < 2) continue;
    const fabrica = (g[0].kind === 'madera' ? CATALOGO.find(c => key(c) === key(g[0])) : OTROS.find(o => keyOtro(o) === keyOtro(g[0]) && (o.pulgadasPaquete || '') === (g[0].pulgadasPaquete || ''))) || null;
    const precioFab = fabrica ? (fabrica.precio ?? (g[0].kind === 'madera' ? precioPieza(g[0].grosor, g[0].ancho, g[0].largo) : null)) : null;
    // Orden: usados primero, luego el id fijo, luego el más antiguo
    g.sort((a, b) => (usos[b.id] || 0) - (usos[a.id] || 0) || (b.id.startsWith('cat-') ? 1 : 0) - (a.id.startsWith('cat-') ? 1 : 0) || String(a.id).localeCompare(String(b.id)));
    const quedan = [g[0]];
    for (const p of g.slice(1)) {
      // Las ventas guardan su propia copia del producto: borrar una copia repetida no las cambia.
      const igual = quedan.find(q => q.precio === p.precio);
      if (igual || (!usados.has(p.id) && p.precio === precioFab)) {
        const q = igual || quedan[0];
        if (p.destacado && !q.destacado) DB.put('productos', { ...q, destacado: true, orden: Math.min(q.orden ?? 999, p.orden ?? 999) });
        DB.remove('productos', p.id);
      } else quedan.push(p);
    }
    if (quedan.length > 1) repetidos.push(quedan.map(p => ({ id: p.id, nombre: p.nombre, precio: p.precio, usado: usados.has(p.id) })));
  }
}

export function cargarCatalogo() {
  const madera = DB.all('productos').filter(p => p.kind === 'madera');
  const existentes = new Set(madera.map(key));
  // Quita tapas que ya no existen (solo hay tapas 1×4)
  const validas = new Set(CATALOGO.map(key));
  for (const p of madera) if (p.tipo === 'tapa' && p.largo === L320 && !validas.has(key(p))) DB.remove('productos', p.id);
  // Precios: tapas con su precio fijo; el resto sin precio, por pulgada
  for (const p of madera) {
    const c = CATALOGO.find(x => key(x) === key(p));
    if (c && c.precio && p.precio !== c.precio && (!p.precio || p.precio === precioPieza(p.grosor, p.ancho, p.largo) || p.precio === precioViejo(p.grosor, p.ancho, p.largo))) DB.put('productos', { ...p, precio: c.precio });
    else if (!p.precio && PRECIO_PULGADA[p.largo]) DB.put('productos', { ...p, precio: precioPieza(p.grosor, p.ancho, p.largo) });
  }
  let n = 0;
  CATALOGO.forEach((c, i) => {
    const k = key(c);
    if (existentes.has(k)) return;
    const d = DESTACADOS.indexOf(k);
    DB.put('productos', { kind: 'madera', ...c, precio: c.precio || precioPieza(c.grosor, c.ancho, c.largo), activo: true, destacado: d >= 0, orden: d >= 0 ? d + 1 : 100 + i });
    n++;
  });
  const otros = DB.all('productos').filter(p => p.kind !== 'madera');
  OTROS.forEach((o, i) => {
    const ya = otros.find(p => keyOtro(p) === keyOtro(o));
    if (!ya) { DB.put('productos', { kind: 'otro', ...o, activo: true, orden: i + 1 }); n++; }
    else {
      const cambios = {};
      if (!ya.precio && o.precio) cambios.precio = o.precio;
      if (o.precios && !ya.precios) cambios.precios = o.precios;
      if (Object.keys(cambios).length) DB.put('productos', { ...ya, ...cambios });
    }
  });
  return n;
}
