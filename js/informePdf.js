// Informe del cierre como documento PDF: resumen, caja y cada venta en orden
// con su hora (para cuadrar y revisar cámaras si falta algo).
import * as DB from './db.js';
import * as M from './model.js';

let cargando = null;
export function cargarLibs() {
  if (window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API.autoTable) return Promise.resolve();
  if (cargando) return cargando;
  const s = src => new Promise((ok, mal) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = mal; document.head.appendChild(e); });
  cargando = s('vendor/jspdf.umd.min.js').then(() => s('vendor/jspdf.plugin.autotable.min.js'));
  return cargando;
}

const MARRON = [110, 63, 29], CARBON = [35, 33, 30], GRIS = [108, 103, 95], CLARO = [241, 230, 216];
const nombreU = id => id === 'auto' ? 'Automático' : (DB.all('usuarios', true).find(u => u.id === id)?.nombre || '');
const fechaCL = ts => new Date(ts).toLocaleDateString('es-CL');
const hh = ts => new Date(ts).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
const lineaTxt = it => M.nombreLinea({ ...it, cantidad: Math.abs(it.cantidad) }) + (it.kind === 'madera' ? ` (${it.largo} m)` : '') + ` x ${M.fmt$(it.precio)}`;

export async function pdfCierre(dia) {
  await cargarLibs();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const cfg = DB.get('config', 'config') || {};
  const d = M.datosDia(dia);
  const negocio = cfg.negocio || 'Aserradero';
  const W = doc.internal.pageSize.getWidth();
  let y = 0;

  // Encabezado
  doc.setFillColor(...CARBON); doc.rect(0, 0, W, 26, 'F');
  doc.setFillColor(226, 167, 46); doc.rect(0, 26, W, 1.6, 'F');
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
  doc.text(negocio, 14, 12);
  doc.setFontSize(11); doc.setFont('helvetica', 'normal');
  doc.text('Cierre de caja · ' + M.fechaLarga(dia), 14, 20);
  const caja = d.caja;
  doc.setFontSize(9);
  doc.text(caja && caja.cerrada ? (caja.auto ? 'Cerrada automáticamente a las 22:00' : `Cerró: ${nombreU(caja.cerradaPor)} · ${hh(caja.tsCierre)}`) : 'Caja sin cerrar', W - 14, 12, { align: 'right' });
  doc.text(`Generado ${fechaCL(Date.now())} ${hh(Date.now())}`, W - 14, 20, { align: 'right' });
  y = 36;

  const parte = (t, sub) => {
    if (y > 40) { doc.addPage(); y = 16; }
    doc.setFillColor(...MARRON); doc.rect(14, y, W - 28, 12, 'F');
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(t, 18, y + 5.2);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text(sub, 18, y + 9.6);
    y += 20;
  };
  const titulo = t => { if (y > 265) { doc.addPage(); y = 18; } doc.setTextColor(...MARRON); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.text(t, 14, y); y += 2.5; };
  const tabla = (opts) => {
    doc.autoTable({
      startY: y, margin: { left: 14, right: 14 }, theme: 'grid',
      styles: { fontSize: 9, cellPadding: 1.8, textColor: CARBON, lineColor: [217, 213, 204], lineWidth: 0.2 },
      headStyles: { fillColor: CLARO, textColor: CARBON, fontStyle: 'bold' },
      ...opts,
    });
    y = doc.lastAutoTable.finalY + 8;
  };

  // ---- PARTE 1 · Resumen del día ----
  parte('PARTE 1 · Resumen del día', 'Todo junto: totales, caja y lo vendido por largo');
  // Resumen
  const pagos = { ...d.porPago };
  for (const s of d.senas) pagos[s.medio] = (pagos[s.medio] || 0) + s.monto;
  const totalDia = d.total + d.senaEf + d.senaOtros;
  titulo('Resumen');
  const res = [['Total vendido', M.fmt$(totalDia)]];
  for (const k of Object.keys(M.PAGOS)) if (pagos[k]) res.push(['  ' + M.PAGOS[k].nombre, M.fmt$(pagos[k])]);
  const descDia = d.ventas.reduce((t, v) => t + (v.descuento || 0), 0);
  if (descDia) res.push(['Descuentos hechos (ya descontados)', M.fmt$(descDia)]);
  const devs = d.ventas.filter(M.esDev);
  if (devs.length) res.push(['Devoluciones (ya descontadas)', M.fmt$(devs.reduce((t, v) => t + v.total, 0))]);
  const ivaDia = d.ventas.reduce((t, v) => t + (v.iva || 0), 0);
  if (ivaDia) res.push(['IVA cobrado (incluido)', M.fmt$(ivaDia)]);
  res.push(['Cantidad de ventas', String(M.nVentas(d.ventas))]);
  const gastosDia = DB.all('gastos').filter(g => g.fecha === dia).reduce((t, g) => t + (Number(g.monto) || 0), 0);
  const comprasDia = DB.all('compras').filter(c => c.fecha === dia).reduce((t, c) => t + (Number(c.monto) || 0), 0);
  if (gastosDia) res.push(['Gastos anotados hoy', M.fmt$(gastosDia)]);
  if (comprasDia) res.push(['Compras de madera hoy', M.fmt$(comprasDia)]);
  tabla({ body: res, columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }, didParseCell: c => { if (c.row.index === 0) { c.cell.styles.fontStyle = 'bold'; c.cell.styles.fontSize = 11; } } });

  // Caja
  titulo('Caja (efectivo)');
  const cj = [['Sencillo inicial', M.fmt$(d.sencillo)], ['+ Ventas en efectivo', M.fmt$(d.porPago.efectivo)]];
  if (d.abonoEf) cj.push(['+ Pagos de fiado en efectivo', M.fmt$(d.abonoEf)]);
  if (d.devEf) cj.push(['+ Devoluciones de préstamos', M.fmt$(d.devEf)]);
  if (d.totalIngresos) cj.push(['+ Otros ingresos', M.fmt$(d.totalIngresos)]);
  if (d.senaEf) cj.push(['+ Abonos de pedidos en efectivo', M.fmt$(d.senaEf)]);
  if (d.totalSalidas) cj.push(['- Salidas de plata', M.fmt$(d.totalSalidas)]);
  if (d.ajuste) cj.push([(d.ajuste > 0 ? '+ Sobró' : '- Faltó') + ' en cierres anteriores', M.fmt$(Math.abs(d.ajuste))]);
  if (d.ajusteApertura) cj.push([(d.ajusteApertura > 0 ? '+ Se puso' : '- Se sacó') + ' al abrir de nuevo', M.fmt$(Math.abs(d.ajusteApertura))]);
  cj.push(['= Debería haber', M.fmt$(d.esperado)]);
  if (caja && caja.auto) cj.push(['Contado', 'No se contó (cierre automático)']);
  else if (d.contado != null) { cj.push(['Contado', M.fmt$(d.contado)]); cj.push(['Diferencia', d.diferencia === 0 ? 'Cuadra' : (d.diferencia > 0 ? 'Sobran ' : 'Faltan ') + M.fmt$(Math.abs(d.diferencia))]); }
  tabla({ body: cj, columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }, didParseCell: c => { const t = c.row.raw[0]; if (t === 'Diferencia' && d.diferencia) c.cell.styles.textColor = d.diferencia < 0 ? [179, 38, 30] : [47, 107, 58]; if (t === '= Debería haber') c.cell.styles.fontStyle = 'bold'; } });

  // Cierres del día (cuando se cerró y abrió más de una vez, o alguien se llevó plata)
  if (d.cierres.length > 1 || d.cierres.some(x => x.seLleva)) {
    titulo('Cierres de caja del día');
    tabla({
      head: [['#', 'Hora', 'Quién', 'Contó', 'Se llevó', 'Quedó', 'Resultado']],
      body: d.cierres.map((x, i) => [String(i + 1), hh(x.ts), x.auto ? 'Automático' : nombreU(x.por), x.auto ? '-' : M.fmt$(x.contado), x.seLleva ? M.fmt$(x.seLleva) : '-', M.fmt$(x.queda ?? x.contado), x.auto ? 'No se contó' : x.diferencia ? (x.diferencia > 0 ? 'Sobraron ' : 'Faltaron ') + M.fmt$(Math.abs(x.diferencia)) : 'Cuadró']),
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    });
    if (d.cierres.length > 1 && caja && caja.cerrada) {
      doc.setFontSize(9.5); doc.setTextColor(60);
      doc.text(d.diferenciaDia === 0 ? 'En el día cuadra perfecto.' : `En el día ${d.diferenciaDia > 0 ? 'sobran' : 'faltan'} ${M.fmt$(Math.abs(d.diferenciaDia))}.`, 14, y - 3); y += 5;
    }
  }

  // Lo vendido por largo (piezas y pulgadas)
  const g = M.agrupar(d.ventas);
  if (g.bloques.length || g.otros.length) {
    titulo('Lo vendido por largo');
    const filas = [];
    for (const b of g.bloques) {
      filas.push([{ content: `${b.largo} m · ${M.fmtN(b.piezas)} piezas · ${M.fmtN(b.pulgadas)} pulgadas`, colSpan: 3, styles: { fillColor: CLARO, fontStyle: 'bold' } }]);
      for (const it of b.lineas) filas.push([M.nombreLinea(it), M.fmtN(it.pulgadas) + ' pulg.', M.fmt$(it.total)]);
    }
    if (g.otros.length) {
      filas.push([{ content: 'Otros productos', colSpan: 3, styles: { fillColor: CLARO, fontStyle: 'bold' } }]);
      for (const it of g.otros) filas.push([M.nombreLinea(it), '', M.fmt$(it.total)]);
      if (g.despacho) filas.push(['Despachos', '', M.fmt$(g.despacho)]);
    }
    tabla({ body: filas, columnStyles: { 1: { halign: 'right', cellWidth: 28 }, 2: { halign: 'right', cellWidth: 28 } } });
  }

  // Fiados y deuda
  const fiados = d.ventas.filter(v => M.montoPago(v, 'fiado'));
  titulo('Fiado');
  const fil = fiados.map(v => [hh(v.ts), DB.get('clientes', v.clienteId)?.nombre || 'Cliente', M.fmt$(M.montoPago(v, 'fiado'))]);
  if (M.faltaPedidos()) { fil.push([{ content: 'Fiado de todos los clientes', colSpan: 2 }, M.fmt$(M.deudaFiadoTotal())]); fil.push([{ content: 'Falta pagar en pedidos', colSpan: 2 }, M.fmt$(M.faltaPedidos())]); }
  fil.push([{ content: 'Deuda total de todos los clientes', colSpan: 2, styles: { fontStyle: 'bold' } }, { content: M.fmt$(M.deudaTotal()), styles: { fontStyle: 'bold' } }]);
  tabla({ head: [['Hora', 'Cliente', 'Fiado hoy']], body: fil, columnStyles: { 0: { cellWidth: 17 }, 2: { halign: 'right', cellWidth: 30 } } });

  // Por vendedor
  const porV = {};
  for (const v of d.ventas) { porV[v.userId] = porV[v.userId] || { n: 0, t: 0 }; if (!M.esDev(v)) porV[v.userId].n++; porV[v.userId].t += v.total; }
  if (Object.keys(porV).length) {
    titulo('Por vendedor');
    tabla({ head: [['Vendedor', 'Ventas', 'Total']], body: Object.entries(porV).map(([u, x]) => [nombreU(u), String(x.n), M.fmt$(x.t)]), columnStyles: { 1: { halign: 'right', cellWidth: 22 }, 2: { halign: 'right', cellWidth: 30 } } });
  }

  // ---- PARTE 2 · Detalle en orden ----
  parte('PARTE 2 · Detalle en orden', 'Cada venta y movimiento de plata con su hora, para cuadrar y revisar cámaras');
  // Ventas una por una
  const todas = DB.all('ventas', true).filter(v => v.dia === dia && !v._del).sort((a, b) => a.ts - b.ts);
  titulo(`Ventas del día, en orden (${M.nVentas(d.ventas)})`);
  tabla({
    head: [['#', 'Hora', 'Vendió', 'Qué llevó', 'Pago', 'Total']],
    body: todas.length ? todas.map((v, i) => {
      const c = v.clienteId ? DB.get('clientes', v.clienteId) : null;
      let que = v.items.map(lineaTxt).join('\n');
      if (v.descuento) que += `\nDescuento: -${M.fmt$(v.descuento)}`;
      if (v.iva) que += `\nIVA: ${M.fmt$(v.iva)}`;
      if (v.sena) que += `\nAbono ya pagado: -${M.fmt$(v.sena)}`;
      if (M.esDev(v)) que = 'DEVOLUCIÓN\n' + que;
      if (v.anulada) que = `BORRADA por ${nombreU(v.anuladaPor)} a las ${hh(v.anuladaTs)}\n` + que;
      if (v.pedidoId) que += '\n(Entrega de pedido)';
      return [v.num ? '#' + v.num : String(i + 1), hh(v.ts), nombreU(v.userId), que, M.pagoTexto(v, false) + (c ? '\n' + c.nombre : '') + (v.vuelto ? `\nPagó con ${M.fmt$(v.recibido)}` : ''), M.fmt$(v.total)];
    }) : [['', '', '', 'No hubo ventas', '', '']],
    columnStyles: { 0: { cellWidth: 11 }, 1: { cellWidth: 15 }, 2: { cellWidth: 20 }, 4: { cellWidth: 34 }, 5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' } },
    didParseCell: c => { const v = todas[c.row.index]; if (c.section === 'body' && v && v.anulada) { c.cell.styles.textColor = [150, 150, 150]; c.cell.styles.fontStyle = c.column.index === 5 ? 'normal' : c.cell.styles.fontStyle; } if (c.section === 'body' && v && M.esDev(v) && !v.anulada) c.cell.styles.textColor = [181, 83, 20]; },
  });

  // Plata que entró o salió fuera de las ventas
  const movs = [
    ...d.devPrestamos.filter(x => x.medio === 'efectivo').map(x => [hh(x.ts), `Devolución de préstamo: ${DB.get('trabajadores', x.trabajadorId)?.nombre || 'trabajador'}`, nombreU(x.userId), '+' + M.fmt$(x.monto), x.ts]),
    ...d.ingresos.map(x => [hh(x.ts), 'Ingreso: ' + (x.motivo || 'otro ingreso'), nombreU(x.userId), '+' + M.fmt$(x.monto), x.ts]),
    ...d.salidas.map(s => [hh(s.ts), 'Salida: ' + (M.MOTIVOS_SALIDA[s.motivo]?.nombre || s.motivo) + (s.detalle ? ' (' + s.detalle + ')' : ''), nombreU(s.userId), '-' + M.fmt$(s.monto), s.ts]),
    ...d.abonos.map(a => [hh(a.ts), `Pago de fiado: ${DB.get('clientes', a.clienteId)?.nombre || 'Cliente'} (${M.PAGOS[a.medio]?.nombre || a.medio})${a.estado === 'pendiente' ? ', por confirmar' : ''}`, nombreU(a.userId), '+' + M.fmt$(a.monto), a.ts]),
    ...d.senas.map(s => [hh(s.ts), `Abono de pedido: ${DB.get('clientes', s.pedido.clienteId)?.nombre || 'Cliente'} (${M.PAGOS[s.medio]?.nombre || s.medio})`, nombreU(s.userId), '+' + M.fmt$(s.monto), s.ts]),
  ].sort((a, b) => a[4] - b[4]).map(r => r.slice(0, 4));
  if (movs.length) {
    titulo('Otros movimientos de plata, en orden');
    tabla({ head: [['Hora', 'Qué', 'Quién', 'Monto']], body: movs, columnStyles: { 0: { cellWidth: 17 }, 2: { cellWidth: 24 }, 3: { cellWidth: 26, halign: 'right', fontStyle: 'bold' } } });
  }

  // ---- PARTE 3 · Todo lo que pasó en el día ----
  // Bitácora completa: caja (aperturas y cierres), ventas, fiados, pagos, pedidos, retiros,
  // salidas, gastos, compras, cambios y ventas borradas, todo en orden por hora.
  const enDia = ts => ts && M.hoy(new Date(ts)) === dia;
  const ev = [];
  const add = (ts, que, quien, monto = '') => ev.push([ts, que, quien, monto]);
  if (caja) {
    add(caja.ts, `Abrió la caja con ${M.fmt$(caja.sencillo || 0)}`, nombreU(caja.abiertaPor));
    for (const x of d.cierres) {
      add(x.ts, x.auto ? 'La caja se cerró sola (22:00)' : `Cerró la caja: contó ${M.fmt$(x.contado)}${x.seLleva ? `, se llevó ${M.fmt$(x.seLleva)}` : ''}${x.diferencia ? `, ${x.diferencia > 0 ? 'sobraron' : 'faltaron'} ${M.fmt$(Math.abs(x.diferencia))}` : ', cuadró'}`, x.auto ? '-' : nombreU(x.por));
      if (x.reabre) add(x.reabre.ts, `Abrió la caja de nuevo con ${M.fmt$(x.reabre.monto ?? x.queda ?? x.contado)}`, nombreU(x.reabre.por));
    }
    if (caja.cerrada && !d.cierres.length) add(caja.tsCierre, `Cerró la caja: contó ${M.fmt$(caja.conteo || 0)}`, nombreU(caja.cerradaPor));
  }
  for (const v of todas) {
    const c = v.clienteId ? DB.get('clientes', v.clienteId) : null;
    const fi = M.montoPago(v, 'fiado');
    add(v.ts, `${M.esDev(v) ? 'Devolución' : 'Venta'} (${M.pagoTexto(v, false)})${fi && c ? `: fiado a ${c.nombre}${c.telefono ? ' ' + c.telefono : ''}` : c ? ': ' + c.nombre : ''}`, nombreU(v.userId), M.fmt$(v.total));
    for (const x of v.cambios || []) if (enDia(x.ts)) add(x.ts, `Cambió una venta de las ${hh(v.ts)}: ${x.que.replace(/→/g, '->')}`, nombreU(x.userId));
    if (v.anulada && enDia(v.anuladaTs)) add(v.anuladaTs, `Borró la venta de las ${hh(v.ts)}`, nombreU(v.anuladaPor), M.fmt$(v.total));
  }
  // Cambios hechos hoy a ventas de otros días
  for (const v of DB.all('ventas', true)) if (v.dia !== dia && !v._del) {
    for (const x of v.cambios || []) if (enDia(x.ts)) add(x.ts, `Cambió una venta del ${fechaCL(v.ts)}: ${x.que.replace(/→/g, '->')}`, nombreU(x.userId));
    if (v.anulada && enDia(v.anuladaTs)) add(v.anuladaTs, `Borró la venta del ${fechaCL(v.ts)}`, nombreU(v.anuladaPor), M.fmt$(v.total));
  }
  for (const a of DB.all('abonos').filter(a => a.dia === dia)) add(a.ts, `Pago de fiado de ${DB.get('clientes', a.clienteId)?.nombre || 'cliente'} (${M.PAGOS[a.medio]?.nombre || a.medio})${a.estado === 'pendiente' ? ', por confirmar' : a.estado === 'rechazado' ? ', rechazado' : ''}`, nombreU(a.userId), M.fmt$(a.monto));
  for (const s of d.salidas) add(s.ts, `Sacó plata: ${M.MOTIVOS_SALIDA[s.motivo]?.nombre || s.motivo}${s.detalle ? ' (' + s.detalle + ')' : ''}`, nombreU(s.userId), '-' + M.fmt$(s.monto));
  for (const p of DB.all('pedidos')) {
    const cli = DB.get('clientes', p.clienteId)?.nombre || 'cliente';
    if (enDia(p.ts)) add(p.ts, `Pedido nuevo de ${cli}: ${p.items.map(l => M.nombreLinea(l)).join(', ')}${p.entrega ? ' · entrega ' + p.entrega : ''}`, nombreU(p.userId), M.fmt$(p.items.reduce((t, l) => t + l.total, 0)));
    for (const x of p.senas || []) if (x.dia === dia) add(x.ts, `Abono de pedido de ${cli} (${M.PAGOS[x.medio]?.nombre || x.medio})`, nombreU(x.userId), M.fmt$(x.monto));
    for (const r of p.retiros || []) if (enDia(r.ts)) add(r.ts, `${cli} retiró madera del pedido: ${r.items.map(it => M.nombreLinea({ ...p.items[it.i], cantidad: it.cantidad })).join(', ')}`, nombreU(r.userId));
  }
  for (const x of d.devPrestamos) add(x.ts, `Devolución de préstamo de ${DB.get('trabajadores', x.trabajadorId)?.nombre || 'trabajador'} (${x.medio === 'sueldo' ? 'descontado del sueldo' : 'en efectivo'})`, nombreU(x.userId), M.fmt$(x.monto));
  for (const x of d.ingresos) add(x.ts, 'Ingreso de plata a la caja: ' + (x.motivo || 'otro'), nombreU(x.userId), M.fmt$(x.monto));
  for (const g of DB.all('gastos').filter(g => g.fecha === dia)) add(g.ts || 0, `Gasto: ${g.categoria || ''}${g.detalle ? ' (' + g.detalle + ')' : ''}`, nombreU(g.userId), M.fmt$(g.monto));
  for (const c of DB.all('compras').filter(c => c.fecha === dia)) add(c.ts || 0, `Compra de madera: ${c.proveedor || ''}${c.detalle ? ' (' + c.detalle + ')' : ''}${c.cantidad ? ' · ' + c.cantidad : ''}${c.pagado === false ? ' · falta pagar' : ''}`, nombreU(c.userId), M.fmt$(c.monto));
  ev.sort((a, b) => a[0] - b[0]);
  parte('PARTE 3 · Todo lo que pasó en el día', 'Caja, ventas, fiados, pagos, pedidos, retiros, salidas, gastos, compras y cambios, en orden');
  tabla({
    head: [['Hora', 'Qué pasó', 'Quién', 'Monto']],
    body: ev.length ? ev.map(e => [e[0] ? hh(e[0]) : '-', e[1], e[2], e[3]]) : [['', 'No hubo movimientos', '', '']],
    columnStyles: { 0: { cellWidth: 17 }, 2: { cellWidth: 24 }, 3: { cellWidth: 26, halign: 'right' } },
  });

  // Pie de página
  const n = doc.internal.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(...GRIS); doc.text(`${negocio} · Cierre ${M.fechaLarga(dia)} · Página ${i} de ${n}`, W / 2, 290, { align: 'center' }); }
  return doc.output('blob');
}

export const nombrePdf = dia => `Cierre ${dia}.pdf`;

// Comparte el PDF (WhatsApp u otra app en el celular). Si no se puede, lo descarga.
export async function compartirPdf(dia) {
  const blob = await pdfCierre(dia);
  const file = new File([blob], nombrePdf(dia), { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: nombrePdf(dia) }); return 'compartido'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelado'; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = nombrePdf(dia); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return 'descargado';
}
