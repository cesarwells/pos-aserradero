// Catálogo real del aserradero. Se carga con un botón (solo crea lo que falta).
// Los precios en 0 se escriben al vender; se cambian en Más → Productos.
import * as DB from './db.js';

const L320 = '3,20';
export const CATALOGO = [];
for (let a = 2; a <= 15; a++) {
  CATALOGO.push({ tipo: 'tabla', grosor: 1, ancho: a, largo: L320, calidad: '' });
  CATALOGO.push({ tipo: 'tapa', grosor: 1, ancho: a, largo: L320, calidad: 'primera' });
  CATALOGO.push({ tipo: 'tapa', grosor: 1, ancho: a, largo: L320, calidad: 'segunda' });
}
for (let a = 3; a <= 12; a++) CATALOGO.push({ tipo: 'palo', grosor: 2, ancho: a, largo: L320, calidad: '' });
// Palos de 3× a 10×, hasta 10 de ancho (desde la medida cuadrada: 4×3 es lo mismo que 3×4)
for (let g = 3; g <= 10; g++) for (let a = g; a <= 10; a++) CATALOGO.push({ tipo: 'palo', grosor: g, ancho: a, largo: L320, calidad: '' });

// Los más vendidos (pantalla principal)
const DESTACADOS = ['tabla|1|4|3,20|', 'tapa|1|4|3,20|primera', 'tapa|1|4|3,20|segunda', 'palo|2|3|3,20|', 'palo|2|4|3,20|'];
const key = p => [p.tipo, p.grosor, p.ancho, p.largo, p.calidad || ''].join('|');

export function cargarCatalogo() {
  const existentes = new Set(DB.all('productos').filter(p => p.kind === 'madera').map(key));
  let n = 0;
  CATALOGO.forEach((c, i) => {
    const k = key(c);
    if (existentes.has(k)) return;
    const d = DESTACADOS.indexOf(k);
    DB.put('productos', { kind: 'madera', ...c, precio: 0, activo: true, destacado: d >= 0, orden: d >= 0 ? d + 1 : 100 + i });
    n++;
  });
  return n;
}
