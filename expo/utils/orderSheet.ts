import type { Customer, Order, OrderItem } from '@/types';
import { formatCurrency, formatDate } from '@/utils/calculations';
import { PdfDoc, textWidth, wrapText, type PdfImage } from '@/utils/pdfText';
import { orderRefLabel } from '@/utils/references';

/**
 * Hoja de pedido en PDF, para enviarla o imprimirla. Lleva lo que puede ver el cliente: sus datos, los productos con su
 * precio, los gastos de envío, el total y las condiciones. NO lleva nada interno: ni costes ni beneficio, ni fabricantes,
 * ni estados, ni notas, ni seguimiento. Los importes son los guardados, con las mismas sumas que la ficha.
 */
const M = 42;
const GREY = '#6E6E73';
const INK = '#1D1D1F';

const has = (v?: string | null): v is string => !!v?.trim();
const pct = (n: number) => `${String(n).replace('.', ',')} %`;
const qty = (n: number) => String(n).replace('.', ',');

/** Datos de la cabecera: hasta `max` líneas cada uno, para que un texto pegado por error no empuje la hoja fuera de la página */
function clip(t: string, width: number, size: number, bold: boolean, max: number): string[] {
  const ls = wrapText(t.trim(), width, size, bold);
  return ls.length > max ? [...ls.slice(0, max - 1), `${ls[max - 1]}…`] : ls;
}

function billing(c: Customer): string[] {
  return [
    [c.contacto, c.departamento].filter(has).join(' · '),
    c.direccion_1,
    c.direccion_2,
    [c.codigo_postal, c.provincia].filter(has).join(' '),
    c.pais,
    has(c.nif) ? `NIF ${c.nif.trim()}` : '',
    [c.telefono_1, c.telefono_2].filter(has).join(' · '),
    c.email,
  ].filter(has);
}
function delivery(c: Customer): string[] {
  return [
    c.entrega_nombre,
    [c.entrega_contacto, c.entrega_telefono].filter(has).join(' · '),
    c.entrega_direccion_1,
    c.entrega_direccion_2,
    [c.entrega_codigo_postal, c.entrega_provincia].filter(has).join(' '),
    c.entrega_pais,
  ].filter(has);
}

/** Precio de una unidad antes del descuento (el descuento va en su columna) */
function unitPrice(x: OrderItem): number {
  if (x.total_sin_iva > 0) return x.quantity > 0 ? x.total_sin_iva / x.quantity : 0;
  return x.tpv_unitario || x.pvp_neto_sin_iva || 0;
}

export function orderSheetName(o: Order): string {
  return `Pedido ${orderRefLabel(o)}`.replace(/[\\/:*?"<>|]+/g, '-').trim() + '.pdf';
}

export function buildOrderSheet(order: Order, logo?: PdfImage | null): Uint8Array {
  const doc = new PdfDoc();
  const c = order.customer ?? ({} as Customer);
  const right = doc.width - M;
  const inner = right - M;
  const bottom = doc.height - 58; // debajo va el pie
  const ref = orderRefLabel(order);
  doc.addPage();

  // ---- cabecera
  let y = M;
  if (logo) doc.drawImage(logo, M, y - 4, 36, 36);
  doc.text('AO Gestiones', M + (logo ? 46 : 0), y + 20, { size: 17, bold: true });
  doc.text('Hoja de pedido', right, y + 9, { size: 11, color: GREY, align: 'right' });
  doc.text(ref, right, y + 28, { size: ref.length > 24 ? 13 : 17, bold: true, align: 'right' });
  y += 50;
  doc.line(M, y, right, INK, 1);
  y += 18;

  // ---- datos sueltos: solo los que hay
  const meta = ([['Fecha', order.created_at ? formatDate(order.created_at) : ''], ['Su nº de pedido', c.numero_referencia_pedido], ['Oferta / proforma', c.oferta_proforma]] as [string, string | undefined][]).filter(m => has(m[1]));
  if (meta.length) {
    const w = inner / 3;
    let h = 0;
    meta.forEach(([label, value], i) => {
      doc.text(label, M + i * w, y, { size: 8.5, color: GREY });
      const ls = clip(value!, w - 20, 10.5, true, 4);
      ls.forEach((l, k) => doc.text(l, M + i * w, y + 14 + k * 13, { size: 10.5, bold: true }));
      h = Math.max(h, ls.length);
    });
    y += 14 + (h - 1) * 13 + 24;
  }

  // ---- cliente y entrega, lado a lado
  const half = (inner - 24) / 2;
  const block = (x: number, title: string, name: string, lines: string[]): number => {
    let yy = y;
    doc.text(title, x, yy, { size: 8.5, color: GREY });
    yy += 15;
    if (name) for (const l of clip(name, half - 10, 11.5, true, 4)) { doc.text(l, x, yy, { size: 11.5, bold: true }); yy += 14; }
    for (const t of lines) for (const l of clip(t, half - 10, 9.5, false, 4)) { doc.text(l, x, yy, { size: 9.5 }); yy += 12.5; }
    return yy;
  };
  const ent = delivery(c);
  const y1 = block(M, 'Cliente', has(c.nombre_empresa) ? c.nombre_empresa.trim() : '', billing(c));
  const y2 = block(M + half + 24, 'Dirección de entrega', '', ent.length ? ent : ['La misma que la de facturación']);
  y = Math.max(y1, y2) + 14;

  // ---- productos
  const items = (order.items ?? []).filter(x => has(x.product_name) || Number(x.quantity) > 0);
  const withDto = items.some(x => !!x.descuento_porcentaje);
  const longest = Math.max(62, ...items.map(x => Math.max(textWidth(formatCurrency(unitPrice(x)), 9.5), textWidth(formatCurrency(x.valor_sin_iva), 9.5, true)) + 14));
  const xImp = right - 8;
  const xIva = xImp - longest;
  const xDto = xIva - 42;
  const xPrecio = withDto ? xDto - 42 : xDto;
  const xCant = xPrecio - longest;
  const nameW = xCant - 40 - (M + 8);

  const tableHead = () => {
    doc.rect(M, y, inner, 20, '#F0F0F2');
    const s = { size: 8.5, bold: true, color: INK } as const;
    doc.text('Producto', M + 8, y + 13.5, s);
    doc.text('Cant.', xCant, y + 13.5, { ...s, align: 'right' });
    doc.text('Precio ud.', xPrecio, y + 13.5, { ...s, align: 'right' });
    if (withDto) doc.text('Dto.', xDto, y + 13.5, { ...s, align: 'right' });
    doc.text('IVA', xIva, y + 13.5, { ...s, align: 'right' });
    doc.text('Importe', xImp, y + 13.5, { ...s, align: 'right' });
    y += 20;
  };
  const newPage = () => { doc.addPage(); y = M; };
  const row = (name: string, cells: [number, string, boolean?][]) => {
    let ls = wrapText(name, nameW, 9.5, true);
    let first = true;
    // un nombre larguísimo sigue en la página siguiente
    while (ls.length) {
      if (y + 7 + Math.min(ls.length, 3) * 12.5 + 5 > bottom) { newPage(); tableHead(); }
      const fit = Math.max(1, Math.floor((bottom - y - 12) / 12.5));
      const now = ls.slice(0, fit);
      ls = ls.slice(fit);
      now.forEach((l, k) => doc.text(l, M + 8, y + 15 + k * 12.5, { size: 9.5, bold: true }));
      if (first) cells.forEach(([x, t, strong]) => doc.text(t, x, y + 15, { size: 9.5, bold: !!strong, align: 'right' }));
      first = false;
      y += 9 + now.length * 12.5;
      doc.line(M, y, right);
    }
  };
  tableHead();
  if (!items.length) row('Sin productos', []);
  for (const x of items) {
    row(x.product_name?.trim() || 'Sin nombre', [
      [xCant, qty(Number(x.quantity) || 0)],
      [xPrecio, formatCurrency(unitPrice(x))],
      ...(withDto && x.descuento_porcentaje ? [[xDto, pct(x.descuento_porcentaje)] as [number, string]] : []),
      [xIva, pct(x.vat_percentage || 0)],
      [xImp, formatCurrency(x.valor_sin_iva), true],
    ]);
  }

  // ---- totales: las mismas sumas que «Lo que paga el cliente» de la ficha
  const ship = order.shipping_items ?? [];
  const shipTotal = ship.reduce((a, x) => a + (x.valor_con_iva || 0), 0);
  const rates = [...new Set(items.map(x => Number(x.vat_percentage) || 0).filter(r => r > 0))].sort((a, b) => b - a);
  const totals: [string, string][] = [
    ['Productos (sin IVA)', formatCurrency(order.total_ex_vat)],
    [`IVA de los productos (${rates.length ? rates.map(pct).join(' y ') : '0 %'})`, formatCurrency(order.total_vat)],
    ...(shipTotal > 0 ? [['Gastos de envío (con IVA)', formatCurrency(shipTotal)] as [string, string]] : []),
    ...(order.shipping_cost > 0 ? [['Envío extra', formatCurrency(order.shipping_cost)] as [string, string]] : []),
  ];
  const noVat = !rates.length && !ship.some(x => x.vat_percentage > 0);
  if (y + 18 + totals.length * 16 + 34 > bottom) newPage();
  y += 18;
  const xLabel = right - 270;
  for (const [label, value] of totals) {
    doc.text(label, xLabel, y + 6, { size: 9.5, color: GREY });
    doc.text(value, xImp, y + 6, { size: 9.5, align: 'right' });
    y += 16;
  }
  doc.line(xLabel, y + 2, right, INK, 1);
  doc.text(noVat ? 'Total (sin IVA)' : 'Total con IVA', xLabel, y + 21, { size: 12, bold: true });
  doc.text(formatCurrency(order.total_with_vat), xImp, y + 21, { size: 14, bold: true, align: 'right' });
  y += 48;

  // ---- condiciones
  for (const [label, value] of [['Condiciones de entrega', c.condiciones_entrega], ['Condiciones de pago', c.condiciones_pago]] as const) {
    if (!has(value)) continue;
    const ls = wrapText(value.trim(), inner, 9.5);
    if (y + 15 + Math.min(ls.length, 3) * 12.5 > bottom) newPage();
    doc.text(label, M, y + 8, { size: 8.5, color: GREY });
    y += 22;
    for (const l of ls) {
      if (y > bottom) { newPage(); y += 10; }
      doc.text(l, M, y, { size: 9.5 });
      y += 12.5;
    }
    y += 8;
  }

  // ---- pie de cada página
  for (let p = 0; p < doc.pageCount; p++) {
    doc.text(`AO Gestiones · ${ref}`, M, doc.height - 32, { size: 8, color: GREY }, p);
    doc.text(`Página ${p + 1} de ${doc.pageCount}`, right, doc.height - 32, { size: 8, color: GREY, align: 'right' }, p);
  }
  return doc.build(`Hoja de pedido ${ref}`);
}

/** El icono de la app como JPEG para el PDF (solo web). Si no se puede cargar, la hoja sale sin él. */
export async function loadSheetLogo(): Promise<PdfImage | null> {
  try {
    const img = document.createElement('img');
    img.src = '/apple-touch-icon.png';
    await img.decode();
    const n = 180;
    const canvas = document.createElement('canvas');
    canvas.width = n;
    canvas.height = n;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, n, n);
    g.beginPath();
    g.roundRect(0, 0, n, n, 40);
    g.clip();
    g.drawImage(img, 0, 0, n, n);
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.92));
    return blob ? { jpeg: new Uint8Array(await blob.arrayBuffer()), widthPx: n, heightPx: n } : null;
  } catch {
    return null;
  }
}
