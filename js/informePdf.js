// Informe del cierre como documento PDF: resumen, caja y cada venta en orden
// con su hora (para cuadrar y revisar cámaras si falta algo).
import * as DB from './db.js';
import * as M from './model.js';

let cargando = null;
function cargarLibs() {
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
  tabla({ body: res, columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }, didParseCell: c => { if (c.row.index === 0) { c.cell.styles.fontStyle = 'bold'; c.cell.styles.fontSize = 11; } } });

  // Caja
  titulo('Caja (efectivo)');
  const cj = [['Sencillo inicial', M.fmt$(d.sencillo)], ['+ Ventas en efectivo', M.fmt$(d.porPago.efectivo)]];
  if (d.abonoEf) cj.push(['+ Pagos de fiado en efectivo', M.fmt$(d.abonoEf)]);
  if (d.senaEf) cj.push(['+ Abonos de pedidos en efectivo', M.fmt$(d.senaEf)]);
  if (d.totalSalidas) cj.push(['- Salidas de plata', M.fmt$(d.totalSalidas)]);
  cj.push(['= Debería haber', M.fmt$(d.esperado)]);
  if (caja && caja.auto) cj.push(['Contado', 'No se contó (cierre automático)']);
  else if (d.contado != null) { cj.push(['Contado', M.fmt$(d.contado)]); cj.push(['Diferencia', d.diferencia === 0 ? 'Cuadra' : (d.diferencia > 0 ? 'Sobran ' : 'Faltan ') + M.fmt$(Math.abs(d.diferencia))]); }
  tabla({ body: cj, columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }, didParseCell: c => { const t = c.row.raw[0]; if (t === 'Diferencia' && d.diferencia) c.cell.styles.textColor = d.diferencia < 0 ? [179, 38, 30] : [47, 107, 58]; if (t === '= Debería haber') c.cell.styles.fontStyle = 'bold'; } });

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
      return [String(i + 1), hh(v.ts), nombreU(v.userId), que, M.pagoTexto(v, false) + (c ? '\n' + c.nombre : '') + (v.vuelto ? `\nPagó con ${M.fmt$(v.recibido)}` : ''), M.fmt$(v.total)];
    }) : [['', '', '', 'No hubo ventas', '', '']],
    columnStyles: { 0: { cellWidth: 7 }, 1: { cellWidth: 17 }, 2: { cellWidth: 20 }, 4: { cellWidth: 34 }, 5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' } },
    didParseCell: c => { const v = todas[c.row.index]; if (c.section === 'body' && v && v.anulada) { c.cell.styles.textColor = [150, 150, 150]; c.cell.styles.fontStyle = c.column.index === 5 ? 'normal' : c.cell.styles.fontStyle; } if (c.section === 'body' && v && M.esDev(v) && !v.anulada) c.cell.styles.textColor = [181, 83, 20]; },
  });

  // Plata que entró o salió fuera de las ventas
  const movs = [
    ...d.salidas.map(s => [hh(s.ts), 'Salida: ' + (M.MOTIVOS_SALIDA[s.motivo]?.nombre || s.motivo) + (s.detalle ? ' (' + s.detalle + ')' : ''), nombreU(s.userId), '-' + M.fmt$(s.monto), s.ts]),
    ...d.abonos.map(a => [hh(a.ts), `Pago de fiado: ${DB.get('clientes', a.clienteId)?.nombre || 'Cliente'} (${M.PAGOS[a.medio]?.nombre || a.medio})${a.estado === 'pendiente' ? ', por confirmar' : ''}`, nombreU(a.userId), '+' + M.fmt$(a.monto), a.ts]),
    ...d.senas.map(s => [hh(s.ts), `Abono de pedido: ${DB.get('clientes', s.pedido.clienteId)?.nombre || 'Cliente'} (${M.PAGOS[s.medio]?.nombre || s.medio})`, nombreU(s.userId), '+' + M.fmt$(s.monto), s.ts]),
  ].sort((a, b) => a[4] - b[4]).map(r => r.slice(0, 4));
  if (movs.length) {
    titulo('Otros movimientos de plata, en orden');
    tabla({ head: [['Hora', 'Qué', 'Quién', 'Monto']], body: movs, columnStyles: { 0: { cellWidth: 17 }, 2: { cellWidth: 24 }, 3: { cellWidth: 26, halign: 'right', fontStyle: 'bold' } } });
  }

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
