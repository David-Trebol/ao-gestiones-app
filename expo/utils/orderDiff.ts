/**
 * Resumen de lo que cambia al guardar un pedido en el editor: se enseña antes de guardar
 * para que nada cambie sin querer («Estado: Pendiente → Enviado»).
 */
import type { Customer, ItemStatus, Manufacturer, Order, OrderDocument, OrderFormData, OrderFormItem, ShippingFormItem, SupplierEvent } from '@/types';
import { calculateItemTotals, calculateShippingTotals, formatCurrency } from '@/utils/calculations';
import { formatISODate } from '@/utils/orderFilters';
import { ITEM_STATUS_LABEL } from '@/constants/itemStatus';
import { SUPPLIER_EVENT_LABEL, dmy } from '@/constants/supplierLog';
import { effectiveItemStatus, orderStatusLabel, stageLabel, statusToSave, stageFromItems } from '@/utils/orderStatus';
import { DOC_KIND_LABEL } from '@/utils/orderDocuments';

export interface ChangeLine {
  section: string;
  label: string;
  before: string;
  after: string;
}

const EMPTY = '—';
const txt = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v).trim();
  return s || EMPTY;
};
const money = (n: number | undefined) => formatCurrency(Number(n) || 0);
const pct = (n: number | undefined) => `${Number(n) || 0} %`;

const CUSTOMER_LABELS: [keyof Customer, string, string][] = [
  ['nombre_empresa', 'Cliente', 'Empresa'],
  ['contacto', 'Cliente', 'Contacto'],
  ['departamento', 'Cliente', 'Departamento'],
  ['numero_referencia_pedido', 'Cliente', 'Nº pedido del cliente'],
  ['direccion_1', 'Cliente', 'Dirección de facturación'],
  ['direccion_2', 'Cliente', 'Dirección de facturación (2)'],
  ['codigo_postal', 'Cliente', 'Código postal'],
  ['provincia', 'Cliente', 'Provincia'],
  ['pais', 'Cliente', 'País'],
  ['nif', 'Cliente', 'NIF / CIF'],
  ['telefono_1', 'Cliente', 'Teléfono'],
  ['telefono_2', 'Cliente', 'Teléfono 2'],
  ['email', 'Cliente', 'Email'],
  ['entrega_nombre', 'Dirección de entrega', 'Empresa o destinatario'],
  ['entrega_contacto', 'Dirección de entrega', 'Persona que recibe'],
  ['entrega_telefono', 'Dirección de entrega', 'Teléfono'],
  ['entrega_direccion_1', 'Dirección de entrega', 'Dirección'],
  ['entrega_direccion_2', 'Dirección de entrega', 'Dirección (2)'],
  ['entrega_codigo_postal', 'Dirección de entrega', 'Código postal'],
  ['entrega_provincia', 'Dirección de entrega', 'Provincia'],
  ['entrega_pais', 'Dirección de entrega', 'País'],
  ['oferta_proforma', 'Documentos y condiciones', 'Oferta / proforma'],
  ['numero_factura', 'Documentos y condiciones', 'Nº factura'],
  ['numero_recibo', 'Documentos y condiciones', 'Nº recibo / albarán'],
  ['condiciones_entrega', 'Documentos y condiciones', 'Condiciones de entrega'],
  ['condiciones_pago', 'Documentos y condiciones', 'Condiciones de pago'],
];

const itemName = (it: { product_name?: string; quantity?: number }) => `${Number(it.quantity) || 0}× ${(it.product_name || '').trim() || 'Sin nombre'}`;
const logText = (e: SupplierEvent) => `${SUPPLIER_EVENT_LABEL[e.type]} ${dmy(e.date)}${e.note ? ` (${e.note})` : ''}`;

function diffItem(out: ChangeLine[], n: number, a: OrderFormItem, b: OrderFormItem, aStatus: ItemStatus) {
  const sec = `Producto ${n}`;
  const add = (label: string, x: string, y: string) => {
    if (x !== y) out.push({ section: sec, label, before: x, after: y });
  };
  add('Equipo y referencia', txt(a.product_name), txt(b.product_name));
  add('Cantidad', String(Number(a.quantity) || 0), String(Number(b.quantity) || 0));
  add('Precio venta ud.', money(a.tpv_unitario), money(b.tpv_unitario));
  add('Importe antes de dto.', money(a.total_sin_iva), money(b.total_sin_iva));
  add('Descuento', pct(a.descuento_porcentaje), pct(b.descuento_porcentaje));
  add('IVA', pct(a.vat_percentage), pct(b.vat_percentage));
  add('Coste ud.', money(a.costo_unitario), money(b.costo_unitario));
  add('Estado del producto', ITEM_STATUS_LABEL[aStatus], ITEM_STATUS_LABEL[b.item_status ?? 'none']);
  add('Fabricante', txt(a.supplier_name), txt(b.supplier_name));
  const before = new Map((a.supplier_log ?? []).map(e => [e.id, e]));
  const after = new Map((b.supplier_log ?? []).map(e => [e.id, e]));
  for (const [id, e] of after) if (!before.has(id)) out.push({ section: sec, label: 'Registro: apunte nuevo', before: EMPTY, after: logText(e) });
  for (const [id, e] of before) if (!after.has(id)) out.push({ section: sec, label: 'Registro: apunte quitado', before: logText(e), after: EMPTY });
}

function diffShipping(out: ChangeLine[], a: ShippingFormItem[], b: ShippingFormItem[]) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i];
    const y = b[i];
    const label = `Gasto de envío ${i + 1}`;
    const show = (s?: ShippingFormItem) => (s ? `${s.quantity > 1 ? `${s.quantity} × ` : ''}${(s.description || '').trim() || 'Envío'} · ${money(calculateShippingTotals(s).valor_con_iva)}` : EMPTY);
    if (!x || !y) out.push({ section: 'Envío', label, before: show(x), after: show(y) });
    else if (show(x) !== show(y) || pct(x.vat_percentage) !== pct(y.vat_percentage)) out.push({ section: 'Envío', label, before: `${show(x)} (IVA ${pct(x.vat_percentage)})`, after: `${show(y)} (IVA ${pct(y.vat_percentage)})` });
  }
}

/** Lista de cambios entre el pedido guardado y lo que hay en el editor */
export function diffOrder(
  before: Order,
  after: OrderFormData,
  opts: { manufacturers: Manufacturer[]; newDocuments: { name: string; kind: OrderDocument['kind'] }[]; grandTotal: number },
): ChangeLine[] {
  const out: ChangeLine[] = [];
  const push = (section: string, label: string, x: string, y: string) => {
    if (x !== y) out.push({ section, label, before: x, after: y });
  };

  // Pedido
  // (se compara por id: si solo cambió el nombre de la referencia en «Referencias de pedido», no es un cambio de este pedido)
  if (before.manufacturer_id !== after.manufacturer_id) {
    const mf = opts.manufacturers.find(m => m.id === after.manufacturer_id);
    out.push({ section: 'Pedido', label: 'Referencia de pedido', before: `${before.manufacturer_name} (${before.manufacturer_code})`, after: mf ? `${mf.name} (${mf.code})` : EMPTY });
  }
  push('Pedido', 'Año', String(before.year), String(after.year));
  // el estado que dicen los productos, antes y después («Enviado» → «Entregado parcialmente»)
  const afterStage = after.status === 'cancelled' ? null : stageFromItems(after.items);
  push('Pedido', 'Estado', orderStatusLabel(before), afterStage ? stageLabel(afterStage) : orderStatusLabel({ status: statusToSave(after.status, after.items) }));
  push('Pedido', 'Referencia', txt(before.custom_reference), txt(after.custom_reference));

  // Cliente, entrega, documentos y condiciones
  for (const [k, sec, label] of CUSTOMER_LABELS) push(sec, label, txt(before.customer?.[k]), txt(after.customer?.[k]));

  // Productos (línea a línea)
  const n = Math.max(before.items.length, after.items.length);
  for (let i = 0; i < n; i++) {
    const a = before.items[i];
    const b = after.items[i];
    if (a && !b) out.push({ section: `Producto ${i + 1}`, label: 'Producto quitado', before: `${itemName(a)} · ${money(a.valor_sin_iva)}`, after: EMPTY });
    else if (!a && b) out.push({ section: `Producto ${i + 1}`, label: 'Producto nuevo', before: EMPTY, after: `${itemName(b)} · ${money(calculateItemTotals(b).valor_sin_iva)}` });
    // el estado de antes, como se veía (en los pedidos de antes, el del pedido)
    else if (a && b) diffItem(out, i + 1, a, b, effectiveItemStatus(before, a));
  }

  // Envío
  diffShipping(out, before.shipping_items ?? [], after.shipping_items);
  push('Envío', 'Envío extra (importe fijo)', money(before.shipping_cost), money(after.shipping_cost));

  // Seguimiento
  push('Seguimiento', 'Fecha prevista', before.expected_date ? formatISODate(before.expected_date) : EMPTY, after.expected_date ? formatISODate(after.expected_date) : EMPTY);
  push('Seguimiento', 'Responsable', txt(before.owner), txt(after.owner));
  push('Seguimiento', 'Siguiente acción', txt(before.next_action), txt(after.next_action));

  // Notas (si el formulario no las trae, no han cambiado)
  push('Notas', 'Notas', txt(before.notes), txt(after.notes ?? before.notes));

  // Archivos
  const keep = new Set((after.documents ?? []).map(d => d.id));
  for (const d of before.documents ?? []) {
    const now = (after.documents ?? []).find(x => x.id === d.id);
    if (!keep.has(d.id)) out.push({ section: 'Archivos', label: 'Quitado del pedido', before: `${DOC_KIND_LABEL[d.kind]}: ${d.name}`, after: EMPTY });
    else if (now && now.kind !== d.kind) out.push({ section: 'Archivos', label: d.name, before: DOC_KIND_LABEL[d.kind], after: DOC_KIND_LABEL[now.kind] });
  }
  for (const d of opts.newDocuments) out.push({ section: 'Archivos', label: 'Archivo nuevo', before: EMPTY, after: `${DOC_KIND_LABEL[d.kind]}: ${d.name}` });

  // Total
  push('Total', 'Total con IVA', money(before.total_with_vat), money(opts.grandTotal));
  return out;
}

/** Forma estable del formulario para saber si hay cambios sin guardar (un campo vacío cuenta igual que no tenerlo) */
export function formFingerprint(f: OrderFormData, pendingIds: string[] = []): string {
  return JSON.stringify([f, pendingIds], (_k, v) => (v === '' || v === null ? undefined : v));
}
