// Dibujos de los productos: corte transversal de la pieza a escala, con vetas.

let n = 0;

const PAL = {
  tabla: { a: '#f2cf98', b: '#e3b475', ring: '#c98f4f' },
  tapa: { a: '#ecc08a', b: '#d9a263', ring: '#b97b3c' },
  palo: { a: '#e8b97f', b: '#d29858', ring: '#a96d33' },
};

export function woodSVG(p, size = 96) {
  const id = 'w' + (++n);
  const g = Math.max(0.5, Number(p.grosor) || 1);
  const a = Math.max(0.5, Number(p.ancho) || 1);
  const pal = PAL[p.tipo] || PAL.tabla;
  // Escala común: las piezas grandes se ven grandes, las chicas chicas.
  const maxDim = Math.max(a, g, 5);
  const sc = 64 / maxDim;
  let w = a * sc, h = g * sc;
  w = Math.max(w, 10); h = Math.max(h, 6);
  const dx = 20, dy = -16; // profundidad (la pieza se ve en 3D, alejándose)
  const x = (100 - w - dx) / 2, y = (100 - h - dy) / 2;
  const top = `M${x} ${y} L${x + dx} ${y + dy} L${x + w + dx} ${y + dy} L${x + w} ${y} Z`;
  const side = `M${x + w} ${y} L${x + w + dx} ${y + dy} L${x + w + dx} ${y + h + dy} L${x + w} ${y + h} Z`;
  const vetas = [0.25, 0.5, 0.75].map(t => `<path d="M${x + w * t} ${y} L${x + w * t + dx} ${y + dy}" stroke="${pal.ring}" stroke-width=".7" opacity=".5"/>`).join('');
  // Centro de los anillos (médula) fuera de la pieza, como en un corte real
  const cx = x + w * 0.5, cy = y + h + Math.max(w, h) * 0.9;
  let rings = '';
  const rMax = Math.hypot(w, h) + Math.max(w, h) * 1.2;
  for (let r = 4; r < rMax; r += 4.2) {
    rings += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="none" stroke="${pal.ring}" stroke-opacity="${(0.25 + ((r * 7) % 5) / 14).toFixed(2)}" stroke-width="${(0.6 + ((r * 3) % 4) / 5).toFixed(2)}"/>`;
  }
  let bark = '';
  if (p.calidad === 'segunda') {
    // Canto muerto: esquinas con corteza
    const bw = Math.min(w * 0.22, 14), bh = Math.min(h * 0.75, h);
    bark = `
      <path d="M${x} ${y + h} L${x} ${y + h - bh} Q${x + bw * 0.35} ${y + h - bh * 0.35} ${x + bw} ${y + h} Z" fill="#6b4423"/>
      <path d="M${x} ${y + h - bh} Q${x + bw * 0.35} ${y + h - bh * 0.35} ${x + bw} ${y + h}" fill="none" stroke="#3e2512" stroke-width="1.6" stroke-dasharray="2 1.5"/>
      <path d="M${x + w} ${y + h} L${x + w} ${y + h - bh} Q${x + w - bw * 0.35} ${y + h - bh * 0.35} ${x + w - bw} ${y + h} Z" fill="#6b4423"/>
      <path d="M${x + w} ${y + h - bh} Q${x + w - bw * 0.35} ${y + h - bh * 0.35} ${x + w - bw} ${y + h}" fill="none" stroke="#3e2512" stroke-width="1.6" stroke-dasharray="2 1.5"/>`;
  }
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="pico" aria-hidden="true">
    <defs>
      <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal.a}"/><stop offset="1" stop-color="${pal.b}"/></linearGradient>
      <clipPath id="${id}c"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2"/></clipPath>
    </defs>
    <path d="M${x + 2} ${y + h + 3} L${x + w + 4} ${y + h + 3} L${x + w + dx + 4} ${y + h + dy + 3} L${x + w + dx} ${y + h + dy} Z" fill="#000" opacity=".10"/>
    <path d="${top}" fill="${pal.a}" stroke="#8a5a2b" stroke-width="1.1" stroke-linejoin="round"/>${vetas}
    ${p.calidad === 'segunda' ? (() => { const bw = Math.min(w * 0.18, 9); return `
      <path d="M${x} ${y} L${x + dx} ${y + dy} L${x + dx + bw} ${y + dy} L${x + bw} ${y} Z" fill="#6b4423"/>
      <path d="M${x + w - bw} ${y} L${x + w - bw + dx} ${y + dy} L${x + w + dx} ${y + dy} L${x + w} ${y} Z" fill="#6b4423"/>
      <path d="M${x + bw} ${y} L${x + dx + bw} ${y + dy} M${x + w - bw} ${y} L${x + w - bw + dx} ${y + dy}" stroke="#3e2512" stroke-width="1.4" stroke-dasharray="2.5 1.5"/>`; })() : ''}
    <path d="${side}" fill="${pal.b}" stroke="#8a5a2b" stroke-width="1.1" stroke-linejoin="round"/>
    <g clip-path="url(#${id}c)">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${id}g)"/>
      ${rings}
      ${bark}
    </g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2" fill="none" stroke="#8a5a2b" stroke-width="1.3"/>
  </svg>`;
}

const OTROS = {
  aserrin: `<ellipse cx="50" cy="76" rx="38" ry="9" fill="#000" opacity=".12"/>
    <path d="M12 74 Q30 34 50 30 Q70 34 88 74 Z" fill="#e2b578"/>
    <path d="M12 74 Q30 34 50 30 Q70 34 88 74 Z" fill="url(#dots)"/>
    <path d="M12 74 Q30 34 50 30 Q70 34 88 74" fill="none" stroke="#a8743c" stroke-width="2"/>`,
  lampazo: `<ellipse cx="50" cy="82" rx="40" ry="7" fill="#000" opacity=".12"/>
    <path d="M10 78 Q50 52 90 78 Z" fill="#7a4a24"/><path d="M14 76 Q50 56 86 76 L86 80 L14 80Z" fill="#e2b578"/>
    <path d="M10 60 Q50 34 90 60 Z" fill="#7a4a24"/><path d="M14 58 Q50 38 86 58 L86 62 L14 62Z" fill="#e8c088"/>
    <path d="M10 42 Q50 16 90 42 Z" fill="#7a4a24"/><path d="M14 40 Q50 20 86 40 L86 44 L14 44Z" fill="#efca95"/>`,
  charlata: `<ellipse cx="50" cy="82" rx="36" ry="7" fill="#000" opacity=".12"/>
    <rect x="16" y="56" width="68" height="9" rx="1.5" fill="#e3b475" stroke="#a8743c" stroke-width="1.5" transform="rotate(-6 50 60)"/>
    <rect x="18" y="44" width="64" height="9" rx="1.5" fill="#ecc08a" stroke="#a8743c" stroke-width="1.5" transform="rotate(5 50 48)"/>
    <rect x="20" y="66" width="62" height="9" rx="1.5" fill="#d9a263" stroke="#a8743c" stroke-width="1.5" transform="rotate(3 50 70)"/>
    <rect x="22" y="32" width="58" height="9" rx="1.5" fill="#f2cf98" stroke="#a8743c" stroke-width="1.5" transform="rotate(-4 50 36)"/>`,
  cantonera: `<ellipse cx="50" cy="84" rx="34" ry="6" fill="#000" opacity=".12"/>
    <path d="M22 80 L22 22 L40 22 L40 62 L78 62 L78 80 Z" fill="#e8b97f" stroke="#8a5a2b" stroke-width="2" stroke-linejoin="round"/>
    <path d="M28 26 L28 74 M34 26 L34 74 M28 68 L74 68 M28 74 L74 74" stroke="#c98f4f" stroke-width="1.2" opacity=".7"/>`,
  saco: `<ellipse cx="50" cy="86" rx="30" ry="6" fill="#000" opacity=".12"/>
    <path d="M28 30 Q24 60 26 82 L74 82 Q76 60 72 30 Z" fill="#d8c39a" stroke="#8c7550" stroke-width="2"/>
    <path d="M30 30 Q50 20 70 30 L66 22 Q50 14 34 22 Z" fill="#c4ad82" stroke="#8c7550" stroke-width="2"/>
    <path d="M38 44 L62 44 M36 56 L64 56 M36 68 L64 68" stroke="#8c7550" stroke-width="1.4" opacity=".5"/>`,
  despacho: `<rect x="8" y="38" width="52" height="32" rx="3" fill="#e8b97f" stroke="#8a5a2b" stroke-width="2"/>
    <path d="M60 46 L78 46 L90 58 L90 70 L60 70 Z" fill="#2f6f4f" stroke="#1f4a35" stroke-width="2"/>
    <circle cx="24" cy="74" r="7" fill="#333"/><circle cx="76" cy="74" r="7" fill="#333"/>`,
  paquete: `<ellipse cx="50" cy="84" rx="40" ry="6" fill="#000" opacity=".12"/>
    <rect x="12" y="30" width="76" height="50" rx="3" fill="#e2b578" stroke="#8a5a2b" stroke-width="2"/>
    <path d="M12 42.5 H88 M12 55 H88 M12 67.5 H88 M31 30 V80 M50 30 V80 M69 30 V80" stroke="#a8743c" stroke-width="1.4"/>
    <path d="M24 26 V84 M76 26 V84" stroke="#3d2b1f" stroke-width="3.5" stroke-linecap="round"/>`,
  generico: `<rect x="18" y="30" width="64" height="40" rx="6" fill="#e8b97f" stroke="#8a5a2b" stroke-width="2"/>
    <circle cx="50" cy="50" r="10" fill="none" stroke="#c98f4f" stroke-width="2"/><circle cx="50" cy="50" r="4" fill="#c98f4f"/>`,
};
export const ICONOS_OTROS = Object.keys(OTROS).filter(k => k !== 'despacho');

export function otroSVG(icono, size = 96) {
  const body = OTROS[icono] || OTROS.generico;
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="pico" aria-hidden="true">
    <defs><pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1" fill="#a8743c" opacity=".55"/><circle cx="4.5" cy="4.2" r=".8" fill="#fff" opacity=".4"/></pattern></defs>
    ${body}</svg>`;
}

export function productSVG(p, size = 96) {
  return p.kind === 'madera' ? woodSVG(p, size) : otroSVG(p.icono, size);
}
