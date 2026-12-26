// Reglas del negocio: nombres, pulgadas, deudas, caja e informe.
import * as DB from './db.js';

export const VERSION = '82';
export const LARGOS = ['3,20', '4,10', '5,10'];
export const TIPOS = { tabla: 'Tabla', tapa: 'Tapa', palo: 'Palo' };
export const TIPOS_PL = { tabla: 'tablas', tapa: 'tapas', palo: 'palos' };
export const CALIDADES = { primera: 'de primera', segunda: 'de segunda' };
export const PAGOS = {
  efectivo: { nombre: 'Efectivo', color: '#2f6b3a', icon: '💵' },
  transferencia: { nombre: 'Transferencia', color: '#2b5a7d', icon: '📲' },
  tarjeta: { nombre: 'Tarjeta', color: '#574a70', icon: '💳' },
  fiado: { nombre: 'Fiado', color: '#a84d16', icon: '📒' },
};
// Tipos de egreso (plata que sale). gasto:false = no es gasto del negocio (se muestra aparte).
// El administrador puede agregar más en Egresos (config.motivosExtra).
export const MOTIVOS_SALIDA = {
  bencina: { nombre: 'Combustible', gasto: true },
  panas: { nombre: 'Panas y reparaciones', gasto: true },
  repuestos: { nombre: 'Repuestos (panas)', gasto: true },
  herramientas: { nombre: 'Herramientas', gasto: true },
  sierras: { nombre: 'Sierras, cadenas y afilado', gasto: true },
  aceite: { nombre: 'Aceite y lubricantes', gasto: true },
  implementos: { nombre: 'Implementos y seguridad', gasto: true },
  sueldos: { nombre: 'Sueldos y jornales', gasto: true },
  fletes: { nombre: 'Fletes y transporte', gasto: true },
  colacion: { nombre: 'Colación', gasto: true },
  servicios: { nombre: 'Luz, agua y teléfono', gasto: true },
  compra: { nombre: 'Compras para el aserradero', gasto: true },
  devolucion: { nombre: 'Devolución de plata a un cliente', gasto: true },
  otro: { nombre: 'Otro', gasto: true },
  retiro: { nombre: 'Retiro del dueño', gasto: false },
  anticipo: { nombre: 'Anticipo a trabajador', gasto: false },
};
export function cargarMotivos() {
  const c = DB.get('config', 'config') || {};
  for (const x of c.motivosExtra || []) if (!MOTIVOS_SALIDA[x.k] || MOTIVOS_SALIDA[x.k].extra) MOTIVOS_SALIDA[x.k] = { nombre: x.nombre, gasto: x.gasto !== false, extra: true };
}
export const UNIDADES = { unidad: ['unidad', 'unidades'], palada: ['palada', 'paladas'], saco: ['saco', 'sacos'], lote: ['lote', 'lotes'], pulgada: ['pulgada', 'pulgadas'], paquete: ['paquete', 'paquetes'] };
export const ROLES = { admin: 'Administrador', encargado: 'Encargado', vendedor: 'Vendedor' };

export const fmt$ = v => { const n = Math.round(Number(v) || 0); return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('es-CL'); };
// Pago dividido: v.pagos = { efectivo: 50000, tarjeta: 40000, fiado: 10000 } (v.pago = 'mixto')
export function partes(v) { return v.pagos ? Object.entries(v.pagos).filter(([, m]) => m).map(([medio, monto]) => ({ medio, monto })) : [{ medio: v.pago, monto: v.total }]; }
export const montoPago = (v, medio) => partes(v).filter(x => x.medio === medio).reduce((s, x) => s + x.monto, 0);
export function pagoTexto(v, icono = true) {
  const ps = partes(v);
  if (ps.length === 1) return (icono ? PAGOS[ps[0].medio].icon + ' ' : '') + PAGOS[ps[0].medio].nombre;
  return ps.map(x => `${PAGOS[x.medio].nombre} ${fmt$(x.monto)}`).join(' + ');
}
// Reparte un total nuevo en la misma proporción que el pago original
export function escalarPagos(pagos, total) {
  const ks = Object.keys(pagos).filter(k => pagos[k]);
  const suma = ks.reduce((s, k) => s + pagos[k], 0) || 1;
  const out = {}; let acc = 0;
  ks.forEach((k, i) => { out[k] = i === ks.length - 1 ? total - acc : Math.round(pagos[k] * total / suma); acc += out[k]; });
  return out;
}
// Devoluciones: se guardan como una venta en negativo, ligada a la original
export const esDev = v => !!v.devolucionDe;
export const nVentas = vs => vs.filter(v => !v.devolucionDe).length;
export function devuelto(v) {
  const r = {};
  for (const d of DB.all('ventas')) if (d.devolucionDe === v.id && !d.anulada) for (const it of d.items) r[it.i] = (r[it.i] || 0) - it.cantidad;
  return r;
}
export const fmtPulg = v => (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('es-CL', { maximumFractionDigits: 2 });
export const fmtN = v => {
  const x = Math.round((Number(v) || 0) * 10) / 10;
  return x.toLocaleString('es-CL', { maximumFractionDigits: 1 });
};

export function hoy(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
export function fechaLarga(dia) {
  const [y, m, d] = dia.split('-').map(Number);
  const s = new Date(y, m - 1, d).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export const hora = ts => new Date(ts).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

export const medida = p => `${fmtN(p.grosor)}×${fmtN(p.ancho)}`;
// Precio costo (solo informativo, admin). Valores por pulgada en config.costoPulgada (los escribe el usuario);
// un producto puede tener su costo a mano (p.costo).
export function costoProducto(p) {
  if (p.costo > 0) return { v: p.costo, manual: true };
  const cfg = DB.get('config', 'config') || {}, cp = cfg.costoPulgada || {}, est = cfg.costoEstimado || {};
  if (p.kind === 'madera' && cp[p.largo] > 0) return { v: Math.round(pulgadasBrutas(p) * cp[p.largo] / 10) * 10, estimado: !!est[p.largo] };
  if (p.unidad === 'paquete' && p.pulgadasPaquete && cp['3,20'] > 0) return { v: p.pulgadasPaquete * cp['3,20'], estimado: !!est['3,20'] };
  if (p.unidad === 'pulgada' && cp['3,20'] > 0) return { v: cp['3,20'], estimado: !!est['3,20'] };
  return null;
}
// Pulgadas de la medida completa (grosor × ancho / 10). Se usa para el precio costo.
export function pulgadasBrutas(p) {
  if (p.kind !== 'madera') return 0;
  return (Number(p.grosor) * Number(p.ancho)) / 10;
}
// Pulgadas que se cuentan (reportes, informes). La tapa tiene canto muerto: da menos madera que la tabla.
// Tapa 1×4: primera = 1/3 de pulgada, segunda = 0,24222 (dato del aserradero, 23-12-2026).
const FACTOR_TAPA = { primera: (1 / 3) / 0.4, segunda: 0.24222 / 0.4 };
export function pulgadasPieza(p) {
  const b = pulgadasBrutas(p);
  if (p.tipo === 'tapa' && FACTOR_TAPA[p.calidad]) return b * FACTOR_TAPA[p.calidad];
  return b;
}
// Pulgadas de una línea de venta o pedido (se recalcula, así vale también para ventas antiguas)
export function pulgLinea(it) {
  return it.kind === 'madera' ? pulgadasPieza(it) * (Number(it.cantidad) || 0) : 0;
}
export function nombreProducto(p, conLargo = false) {
  if (p.kind !== 'madera') return p.nombre;
  let s = `${TIPOS[p.tipo] || p.tipo} ${medida(p)}`;
  if (p.calidad === 'primera') s += ' 1ª';
  if (p.calidad === 'segunda') s += ' 2ª';
  if (conLargo) s += ` · ${p.largo} m`;
  return s;
}
export function nombreLinea(it) {
  // "30 tapas 1×4 de primera"
  if (it.kind === 'madera') {
    const t = it.cantidad === 1 ? (TIPOS[it.tipo] || it.tipo).toLowerCase() : (TIPOS_PL[it.tipo] || it.tipo);
    let s = `${fmtN(it.cantidad)} ${t} ${fmtN(it.grosor)}×${fmtN(it.ancho)}`;
    if (it.calidad) s += ' ' + CALIDADES[it.calidad];
    return s;
  }
  const u = UNIDADES[it.unidad] || UNIDADES.unidad;
  const un = it.cantidad === 1 ? u[0] : u[1];
  if (it.unidad === 'unidad') return `${fmtN(it.cantidad)} ${it.nombre}`;
  // "30 pulgadas" / "30 pulgadas (otro precio)"
  if (it.unidad === 'paquete') return `${fmtN(it.cantidad)} ${un} de ${(it.nombre || '').replace(/^paquetes?\s*(de\s*)?/i, '')}`;
  if (it.unidad === 'pulgada') { const r = (it.nombre || '').replace(/^pulgadas?\s*/i, ''); return `${fmtN(it.cantidad)} ${un}${r ? ` (${r})` : ''}`; }
  return `${fmtN(it.cantidad)} ${un} de ${it.nombre.toLowerCase()}`;
}

export function lineaDesdeProducto(p, cantidad, precio, despacho = 0) {
  return {
    productoId: p.id, kind: p.kind, tipo: p.tipo, grosor: p.grosor, ancho: p.ancho, largo: p.largo,
    calidad: p.calidad || '', nombre: nombreProducto(p), unidad: p.unidad || 'unidad',
    cantidad, precio, despacho: Number(despacho) || 0,
    pulgadas: pulgadasPieza(p) * cantidad,
    total: Math.round(cantidad * precio + (Number(despacho) || 0)),
  };
}

// ---- Clientes / fiado ----
export function deudaCliente(clienteId) {
  let deuda = 0, pendiente = 0;
  for (const v of DB.all('ventas')) if (!v.anulada && v.clienteId === clienteId) deuda += montoPago(v, 'fiado');
  for (const a of DB.all('abonos')) {
    if (a.clienteId !== clienteId || a.estado === 'rechazado') continue;
    if (a.estado === 'confirmado') deuda -= a.monto; else pendiente += a.monto;
  }
  return { deuda, pendiente };
}
// Lo que falta pagar de pedidos abiertos (total − abonos). Es otra deuda, aparte del fiado:
// cuando el pedido se entrega deja de contar aquí (si se fía, pasa al fiado).
export function pedidosPorPagar(clienteId = null) {
  return DB.all('pedidos').filter(p => p.estado !== 'entregado' && p.estado !== 'cancelado' && (clienteId ? p.clienteId === clienteId : !DB.get('clientes', p.clienteId)?.oculto))
    .map(p => ({ p, falta: p.items.reduce((t, l) => t + l.total, 0) - (p.senas || []).reduce((t, x) => t + x.monto, 0) }))
    .filter(x => x.falta > 0).sort((a, b) => a.p.ts - b.p.ts);
}
export const faltaPedidos = (clienteId = null) => pedidosPorPagar(clienteId).reduce((t, x) => t + x.falta, 0);
export function deudaFiadoTotal() {
  let t = 0;
  for (const c of DB.all('clientes')) if (!c.oculto) t += Math.max(0, deudaCliente(c.id).deuda);
  return t;
}
// Todo lo que nos deben: fiado + lo que falta pagar de pedidos
export const deudaTotal = () => deudaFiadoTotal() + faltaPedidos();

// ---- Caja del día ----
// Una línea por cierre: hora, quién, lo contado, lo que se llevó y si cuadró
export function textoCierre(x, usuarios = {}) {
  if (x.auto) return `${hora(x.ts)} · se cerró sola (no se contó)`;
  let t = `${hora(x.ts)} · ${usuarios[x.por] || '¿?'} contó ${fmt$(x.contado)}`;
  if (x.seLleva) t += `, se llevó ${fmt$(x.seLleva)}, quedó ${fmt$(x.queda)}`;
  t += x.diferencia ? ` · ${x.diferencia > 0 ? 'sobraron' : 'faltaron'} ${fmt$(Math.abs(x.diferencia))}` : ' · cuadró';
  return t;
}
export function datosDia(dia) {
  cargarMotivos();
  const ventas = DB.all('ventas').filter(v => v.dia === dia && !v.anulada).sort((a, b) => a.ts - b.ts);
  const abonos = DB.all('abonos').filter(a => a.dia === dia && a.estado !== 'rechazado');
  const salidas = DB.all('salidas').filter(s => s.dia === dia && !s.fueraCaja).sort((a, b) => a.ts - b.ts);
  const caja = DB.get('cajas', dia);
  const porPago = { efectivo: 0, transferencia: 0, tarjeta: 0, fiado: 0 };
  let total = 0;
  for (const v of ventas) { for (const x of partes(v)) porPago[x.medio] = (porPago[x.medio] || 0) + x.monto; total += v.total; }
  // Efectivo de pagos de fiado que quedó en la caja de este día (un pago de otro día puede quedar en la caja de hoy)
  const abonoEf = DB.all('abonos').filter(a => a.estado !== 'rechazado' && a.medio === 'efectivo' && !a.fueraCaja && (a.cajaDia || a.dia) === dia).reduce((s, a) => s + a.monto, 0);
  const abonoOtros = abonos.filter(a => a.medio !== 'efectivo').reduce((s, a) => s + a.monto, 0);
  const totalSalidas = salidas.reduce((s, x) => s + x.monto, 0);
  // Devoluciones de préstamos de trabajadores en efectivo: entran a la caja
  const devPrestamos = DB.all('devprestamos').filter(x => x.dia === dia);
  const devEf = devPrestamos.filter(x => x.medio === 'efectivo').reduce((s, x) => s + x.monto, 0);
  // Otros ingresos de plata a la caja (ej: se puso sencillo, devolución de un proveedor)
  const ingresos = DB.all('ingresos').filter(x => x.dia === dia).sort((a, b) => a.ts - b.ts);
  const totalIngresos = ingresos.reduce((s, x) => s + x.monto, 0);
  // Señas de pedidos recibidas este día
  const senas = [];
  for (const p of DB.all('pedidos')) for (const s of p.senas || []) if (s.dia === dia) senas.push({ ...s, pedido: p });
  let senaEf = 0;
  for (const p of DB.all('pedidos')) for (const s of p.senas || []) if (s.medio === 'efectivo' && !s.fueraCaja && (s.cajaDia || s.dia) === dia) senaEf += s.monto;
  const senaOtros = senas.filter(s => s.medio !== 'efectivo').reduce((t, s) => t + s.monto, 0);
  const sencillo = caja ? Number(caja.sencillo) || 0 : 0;
  // La caja se puede cerrar y volver a abrir varias veces al día (turnos). Lo que sobró o
  // faltó en un cierre anterior ya quedó contado, así que el turno siguiente parte de ahí.
  const cierres = (caja && caja.cierres) || [];
  const previos = caja && caja.cerrada ? cierres.slice(0, -1) : cierres;
  const ajuste = previos.reduce((s, x) => s + (Number(x.diferencia) || 0), 0);
  // Al abrir de nuevo se puede partir con otro monto (se puso o se sacó sencillo)
  const ajusteApertura = previos.reduce((s, x) => s + (x.reabre && x.reabre.monto != null ? x.reabre.monto - (x.queda ?? x.contado ?? 0) : 0), 0);
  // Ventas atrasadas anotadas "sin tocar la caja": su efectivo no se espera en la caja
  const efFuera = ventas.filter(v => v.fueraCaja).reduce((s, v) => s + partes(v).filter(x => x.medio === 'efectivo').reduce((t, x) => t + x.monto, 0), 0);
  const esperado = -efFuera + sencillo + porPago.efectivo + abonoEf + senaEf + devEf + totalIngresos - totalSalidas + ajuste + ajusteApertura;
  const contado = caja && caja.cerrada ? Number(caja.conteo) || 0 : null;
  const diferencia = contado == null ? null : contado - esperado;
  const diferenciaDia = ajuste + (diferencia || 0);
  // Plata que entró por cada medio (ventas + pagos de fiado + abonos de pedidos)
  const medio = k => porPago[k] + abonos.filter(a => a.medio === k).reduce((t, a) => t + a.monto, 0) + senas.filter(x => x.medio === k).reduce((t, x) => t + x.monto, 0);
  const recibido = { transferencia: medio('transferencia'), tarjeta: medio('tarjeta') };
  return { efFuera, recibido, dia, ventas, abonos, salidas, caja, senas, senaEf, senaOtros, porPago, total, abonoEf, abonoOtros, totalSalidas, sencillo, esperado, contado, diferencia, cierres, ajuste, ajusteApertura, diferenciaDia, devPrestamos, devEf, ingresos, totalIngresos };
}

// Agrupa líneas de venta: por largo (madera) y otros
export function agrupar(ventas) {
  const porLargo = {}; // largo -> {key -> linea acumulada}
  const otros = {};
  let despacho = 0;
  for (const v of ventas) for (const it of v.items) {
    despacho += it.despacho || 0;
    if (it.kind === 'madera') {
      const L = it.largo || '?';
      porLargo[L] = porLargo[L] || {};
      const k = [it.tipo, it.grosor, it.ancho, it.calidad].join('|');
      const acc = porLargo[L][k] || (porLargo[L][k] = { ...it, cantidad: 0, pulgadas: 0, total: 0 });
      acc.cantidad += it.cantidad; acc.pulgadas += pulgLinea(it); acc.total += it.total;
    } else {
      const k = it.nombre + '|' + it.unidad;
      const acc = otros[k] || (otros[k] = { ...it, cantidad: 0, total: 0 });
      acc.cantidad += it.cantidad; acc.total += it.total;
    }
  }
  const largos = Object.keys(porLargo).sort((a, b) => parseFloat(a.replace(',', '.')) - parseFloat(b.replace(',', '.')));
  const bloques = largos.map(L => {
    const lineas = Object.values(porLargo[L]).filter(x => x.cantidad).sort(ordenProductos);
    return { largo: L, lineas, pulgadas: lineas.reduce((s, x) => s + x.pulgadas, 0), piezas: lineas.reduce((s, x) => s + x.cantidad, 0), total: lineas.reduce((s, x) => s + x.total, 0) };
  });
  return { bloques, otros: Object.values(otros).filter(x => x.cantidad), despacho };
}

export function informeTexto(dia) {
  const cfg = DB.get('config', 'config') || {};
  const d = datosDia(dia);
  const g = agrupar(d.ventas);
  const usuarios = Object.fromEntries(DB.all('usuarios', true).map(u => [u.id, u.nombre]));
  const L = [];
  L.push(`*${cfg.negocio || 'Aserradero'} · Informe del día*`);
  L.push(fechaLarga(dia));
  L.push('');
  if (!d.ventas.length) L.push('_Hoy no hubo ventas._', '');
  for (const b of g.bloques) {
    L.push(`*${b.largo} m*`);
    for (const it of b.lineas) L.push('• ' + nombreLinea(it));
    L.push(`Total: ${fmtN(b.pulgadas)} pulgadas (${fmtN(b.piezas)} piezas)`);
    L.push('');
  }
  if (g.otros.length) {
    L.push('*Otros productos*');
    for (const it of g.otros) L.push('• ' + nombreLinea(it));
    if (g.despacho) L.push(`• Despachos: ${fmt$(g.despacho)}`);
    L.push('');
  }
  const pagos = { ...d.porPago };
  for (const s of d.senas) pagos[s.medio] = (pagos[s.medio] || 0) + s.monto;
  L.push(`*Total vendido: ${fmt$(d.total + d.senaEf + d.senaOtros)}*`);
  for (const k of Object.keys(PAGOS)) if (pagos[k]) L.push(`${PAGOS[k].nombre}: ${fmt$(pagos[k])}`);
  if (d.senas.length) L.push('_(incluye abonos de pedidos)_');
  const descDia = d.ventas.reduce((t, v) => t + (v.descuento || 0), 0);
  if (descDia) L.push(`Descuentos hechos (ya descontados): ${fmt$(descDia)}`);
  const devs = d.ventas.filter(esDev);
  if (devs.length) L.push(`Devoluciones (ya descontadas): ${fmt$(devs.reduce((t, v) => t + v.total, 0))}`);
  const ivaDia = d.ventas.reduce((t, v) => t + (v.iva || 0), 0);
  if (ivaDia) L.push(`IVA cobrado (incluido arriba): ${fmt$(ivaDia)}`);
  L.push('');
  if (d.senas.length) {
    L.push('*Abonos de pedidos recibidos*');
    for (const s of d.senas) { const c = DB.get('clientes', s.pedido.clienteId); L.push(`• ${c ? c.nombre : 'Cliente'}: ${fmt$(s.monto)} (${PAGOS[s.medio]?.nombre || s.medio})`); }
    L.push('');
  }
  const peds = DB.all('pedidos');
  const nuevos = peds.filter(p => hoy(new Date(p.ts)) === dia && p.estado !== 'cancelado');
  const entregados = peds.filter(p => p.estado === 'entregado' && p.entregadoTs && hoy(new Date(p.entregadoTs)) === dia);
  const activos = peds.filter(p => p.estado === 'pendiente' || p.estado === 'listo');
  const atrasados = activos.filter(p => p.entrega && p.entrega < hoy());
  if (nuevos.length || entregados.length || activos.length) {
    L.push('*Pedidos*');
    if (nuevos.length) L.push(`• Nuevos hoy: ${nuevos.length} (${nuevos.map(p => DB.get('clientes', p.clienteId)?.nombre || 'Cliente').join(', ')})`);
    if (entregados.length) L.push(`• Entregados hoy: ${entregados.length}`);
    L.push(`• Pendientes: ${activos.length}${atrasados.length ? ` (⚠️ ${atrasados.length} atrasados)` : ''}`);
    L.push('');
  }

  const fiados = d.ventas.filter(v => montoPago(v, 'fiado'));
  if (fiados.length) {
    L.push('*Fiado hoy*');
    const porCli = {};
    for (const v of fiados) porCli[v.clienteId] = (porCli[v.clienteId] || 0) + montoPago(v, 'fiado');
    for (const [cid, m] of Object.entries(porCli)) { const c = DB.get('clientes', cid); L.push(`• ${c ? c.nombre : 'Cliente'}: ${fmt$(m)}`); }
    L.push('');
  }
  if (d.abonos.length) {
    L.push('*Pagos de fiado recibidos*');
    for (const a of d.abonos) { const c = DB.get('clientes', a.clienteId); L.push(`• ${c ? c.nombre : 'Cliente'}: ${fmt$(a.monto)} (${PAGOS[a.medio]?.nombre || a.medio}${a.estado === 'pendiente' ? ', por confirmar' : ''})`); }
    L.push('');
  }
  L.push(`*Deuda total de clientes: ${fmt$(deudaTotal())}*`);
  if (faltaPedidos()) L.push(`(fiado ${fmt$(deudaFiadoTotal())} + pedidos por pagar ${fmt$(faltaPedidos())})`);
  L.push('');
  if (d.salidas.length) {
    L.push('*Salidas de plata*');
    for (const s of d.salidas) L.push(`• ${MOTIVOS_SALIDA[s.motivo]?.nombre || s.motivo}${s.detalle ? ' (' + s.detalle + ')' : ''}: ${fmt$(s.monto)}`);
    L.push(`Total salidas: ${fmt$(d.totalSalidas)}`);
    L.push('');
  }
  L.push('*Caja (efectivo)*');
  L.push(`Sencillo inicial: ${fmt$(d.sencillo)}`);
  L.push(`+ Ventas en efectivo: ${fmt$(d.porPago.efectivo)}`);
  if (d.abonoEf) L.push(`+ Pagos de fiado en efectivo: ${fmt$(d.abonoEf)}`);
  if (d.devEf) L.push(`+ Devoluciones de anticipos: ${fmt$(d.devEf)}`);
  if (d.totalIngresos) L.push(`+ Otros ingresos: ${fmt$(d.totalIngresos)}`);
  if (d.senaEf) L.push(`+ Abonos de pedidos en efectivo: ${fmt$(d.senaEf)}`);
  if (d.totalSalidas) L.push(`− Salidas: ${fmt$(d.totalSalidas)}`);
  if (d.ajuste) L.push(`${d.ajuste > 0 ? '+ Sobró' : '− Faltó'} en cierres anteriores: ${fmt$(Math.abs(d.ajuste))}`);
  if (d.ajusteApertura) L.push(`${d.ajusteApertura > 0 ? '+ Se puso' : '− Se sacó'} al abrir de nuevo: ${fmt$(Math.abs(d.ajusteApertura))}`);
  L.push(`= Debería haber: ${fmt$(d.esperado)}`);
  if (d.cierres.length > 1 || d.cierres.some(x => x.seLleva)) {
    L.push('');
    L.push('*Cierres de caja de hoy*');
    d.cierres.forEach((x, i) => L.push(`${i + 1}. ${textoCierre(x, usuarios)}`));
    if (d.caja && !d.caja.cerrada) L.push('_(La caja está abierta de nuevo)_');
    else if (d.cierres.length > 1) L.push(d.diferenciaDia === 0 ? '✅ En el día cuadra perfecto' : `${d.diferenciaDia > 0 ? '⬆️ En el día sobran' : '⚠️ En el día faltan'} ${fmt$(Math.abs(d.diferenciaDia))}`);
  } else if (d.caja && d.caja.auto) L.push('_(La caja se cerró sola a las 22:00; no se contó la plata)_');
  else if (d.contado != null) {
    L.push(`Se contó: ${fmt$(d.contado)}`);
    if (d.diferencia === 0) L.push('✅ Cuadra perfecto');
    else L.push(`${d.diferencia > 0 ? '⬆️ Sobran' : '⚠️ Faltan'} ${fmt$(Math.abs(d.diferencia))}`);
  }
  L.push('');
  const porVend = {};
  for (const v of d.ventas) { const k = v.userId; porVend[k] = porVend[k] || { n: 0, t: 0 }; if (!esDev(v)) porVend[k].n++; porVend[k].t += v.total; }
  if (Object.keys(porVend).length) {
    L.push('*Por vendedor*');
    for (const [uid, x] of Object.entries(porVend)) L.push(`• ${usuarios[uid] || '¿?'}: ${fmt$(x.t)} (${x.n} ${x.n === 1 ? 'venta' : 'ventas'})`);
    L.push('');
  }
  const acabando = DB.all('productos').filter(p => p.acabando && p.activo !== false);
  if (acabando.length) {
    L.push('*Se está acabando*');
    for (const p of acabando) L.push('• ' + nombreProducto(p, true));
    L.push('');
  }
  return L.join('\n').trim();
}

// Más vendidos (últimos 30 días), por cantidad de ventas
export function masVendidos(limit = 12) {
  const desde = Date.now() - 30 * 86400000;
  const cuenta = {};
  for (const v of DB.all('ventas')) {
    if (v.anulada || v.devolucionDe || v.ts < desde) continue;
    for (const it of v.items) cuenta[it.productoId] = (cuenta[it.productoId] || 0) + 1;
  }
  const prods = DB.all('productos').filter(p => p.activo !== false);
  const fijos = prods.filter(p => p.destacado).sort((a, b) => (a.orden || 0) - (b.orden || 0));
  const auto = prods.filter(p => !p.destacado && cuenta[p.id]).sort((a, b) => cuenta[b.id] - cuenta[a.id]);
  return [...fijos, ...auto].slice(0, Math.max(limit, fijos.length));
}

export function ordenProductos(a, b) {
  if (a.kind !== b.kind) return a.kind === 'madera' ? -1 : 1;
  if (a.kind !== 'madera') return (a.orden || 0) - (b.orden || 0) || a.nombre.localeCompare(b.nombre);
  const t = ['tabla', 'tapa', 'palo'];
  return t.indexOf(a.tipo) - t.indexOf(b.tipo) || a.grosor - b.grosor || a.ancho - b.ancho || (a.calidad || '').localeCompare(b.calidad || '');
}

// ---- Número de venta y de pedido (#12) ----
// Se asigna al crear: el mayor número visto + 1. Se vende desde varios celulares, así que si dos
// toman el mismo número antes de sincronizar, el más antiguo lo conserva y el otro (solo en el
// celular que lo creó) pasa al siguiente libre. Los registros antiguos se numeran por fecha.
const LS_DEV = 'pos_aserradero_dev';
export const dispositivo = () => { let d = localStorage.getItem(LS_DEV); if (!d) { d = Math.random().toString(36).slice(2, 10); localStorage.setItem(LS_DEV, d); } return d; };
const maxNum = col => DB.all(col, true).reduce((m, r) => Math.max(m, Number(r.num) || 0), 0);
export function conNumero(col, rec) { return { ...rec, num: maxNum(col) + 1, dev: dispositivo() }; }
// Pedido que ya se cobró (tiene su venta) pero quedó como pendiente por un celular desactualizado
export function repararPedidos() {
  const ventas = DB.all('ventas').filter(v => !v.anulada);
  for (const p of DB.all('pedidos')) {
    if ((p.estado !== 'pendiente' && p.estado !== 'listo') || p.reabierto) continue;
    const v = (p.ventaId && ventas.find(x => x.id === p.ventaId)) || ventas.find(x => x.pedidoId === p.id);
    if (v) DB.put('pedidos', { ...p, estado: 'entregado', entregadoTs: p.entregadoTs || v.ts, ventaId: v.id });
  }
}
export function numerar() {
  const yo = dispositivo();
  for (const col of ['ventas', 'pedidos']) {
    const recs = DB.all(col, true).sort((a, b) => (a.ts - b.ts) || String(a.id).localeCompare(String(b.id)));
    // Antiguos sin número: se numeran en orden de fecha
    let max = recs.reduce((m, r) => Math.max(m, Number(r.num) || 0), 0);
    for (const r of recs) if (!r.num) DB.put(col, { ...r, num: ++max });
    // Repetidos: el más antiguo se queda con el número
    const visto = new Map();
    for (const r of DB.all(col, true).sort((a, b) => (a.ts - b.ts) || String(a.id).localeCompare(String(b.id)))) {
      if (!visto.has(r.num)) { visto.set(r.num, r.id); continue; }
      if (!r.dev || r.dev === yo) DB.put(col, { ...r, num: ++max });
    }
  }
}
export const numVenta = v => v && v.num ? `#${v.num}` : '';
