import type { Order, OrderStatus } from '@/types';
import { orderIncidents } from '@/constants/supplierLog';
import { isOrderOpen, orderStage, stageLabel } from '@/utils/orderStatus';

export type SortKey = 'created_desc' | 'created_asc' | 'updated_desc' | 'expected_asc' | 'amount_desc' | 'amount_asc';
export type PeriodKey = 'all' | '7' | '30' | '90' | 'year';

export interface OrderFilters {
  query: string;
  status: OrderStatus | 'all' | 'attention' | 'overdue' | 'incidents';
  manufacturerId: string; // '' = todos
  owner: string; // '' = todos
  year: string; // '' = todos
  period: PeriodKey;
  sort: SortKey;
}

export const DEFAULT_FILTERS: OrderFilters = { query: '', status: 'all', manufacturerId: '', owner: '', year: '', period: 'all', sort: 'created_desc' };

export const SORT_LABELS: Record<SortKey, string> = {
  created_desc: 'Más recientes',
  created_asc: 'Más antiguos',
  updated_desc: 'Última actualización',
  expected_asc: 'Fecha prevista (más próxima)',
  amount_desc: 'Importe: mayor primero',
  amount_asc: 'Importe: menor primero',
};

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  all: 'Cualquier fecha',
  '7': 'Últimos 7 días',
  '30': 'Últimos 30 días',
  '90': 'Últimos 90 días',
  year: 'Este año natural',
};

const DAY = 86_400_000;

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Texto en el que se busca: referencias, cliente, contacto, NIF, email, documentos y productos. */
function haystack(o: Order): string {
  const c = o.customer ?? ({} as Order['customer']);
  return fold(
    [
      o.reference_number,
      o.custom_reference,
      o.manufacturer_name,
      o.manufacturer_code,
      c.nombre_empresa,
      c.contacto,
      c.nif,
      c.email,
      c.telefono_1,
      c.numero_referencia_pedido,
      c.oferta_proforma,
      c.numero_factura,
      c.numero_recibo,
      o.owner,
      o.next_action,
      o.notes,
      ...(o.items ?? []).map(i => i.product_name),
    ]
      .filter(Boolean)
      .join(' · '),
  );
}

// ------------------------------------------------------------------ atención
/**
 * Reglas fijas y explicables, basadas solo en datos que ya existen (estado y fechas).
 * No se inventan fechas previstas ni responsables.
 */
export const ATTENTION_RULES = {
  // además: fecha prevista vencida (o que vence hoy) en pedidos no entregados ni cancelados
  pendingDays: 7,
  activeDays: 14,
};

/** Fecha local de hoy en formato AAAA-MM-DD */
export function todayISO(now = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(fromISO: string, toISO: string): number {
  const [a, b] = [fromISO, toISO].map(x => {
    const [y, m, d] = x.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / DAY);
}

export function isOpen(o: Order): boolean {
  // abierto: ni cancelado ni entregado del todo («Entregado parcialmente» sigue abierto)
  return isOrderOpen(o);
}

/** Días de retraso respecto a la fecha prevista (0 = vence hoy, null = sin fecha o cerrado o aún no vence) */
export function overdueDays(o: Order, now = Date.now()): number | null {
  if (!o.expected_date || !isOpen(o)) return null;
  const d = daysBetween(o.expected_date.slice(0, 10), todayISO(now));
  return d >= 0 ? d : null;
}

/** "dd/mm/aaaa" a partir de "aaaa-mm-dd" */
export function formatISODate(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
}

export function attentionReasons(o: Order, now = Date.now()): string[] {
  if (!isOpen(o)) return [];
  const out: string[] = [];
  const late = overdueDays(o, now);
  if (late !== null) out.push(late === 0 ? `Fecha prevista hoy (${formatISODate(o.expected_date)})` : `Retrasado ${late} día${late === 1 ? '' : 's'} (previsto ${formatISODate(o.expected_date)})`);
  const idle = Math.floor((now - new Date(o.updated_at || o.created_at).getTime()) / DAY);
  const st = orderStage(o);
  if (st.status === 'pending' && idle > ATTENTION_RULES.pendingDays) out.push(`Pendiente sin cambios hace ${idle} días`);
  if (st.status !== 'pending' && idle > ATTENTION_RULES.activeDays) out.push(`${stageLabel(st)} sin cambios hace ${idle} días`);
  if (!o.customer?.nombre_empresa?.trim()) out.push('Sin cliente');
  if (!(o.total_with_vat > 0)) out.push('Importe 0 €');
  return out;
}

/** ¿El pedido contiene todas las palabras de la búsqueda? (sin acentos ni mayúsculas; mismos campos que el buscador del inicio) */
export function matchesQuery(order: Order, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const h = haystack(order);
  return q.split(/\s+/).every(t => h.includes(t));
}

export function filterOrders(orders: Order[], f: OrderFilters, now = Date.now()): Order[] {
  const q = fold(f.query.trim());
  const terms = q ? q.split(/\s+/) : [];
  const minDate =
    f.period === 'all' ? 0 : f.period === 'year' ? new Date(new Date(now).getFullYear(), 0, 1).getTime() : now - Number(f.period) * DAY;
  const out = orders.filter(o => {
    if (f.status === 'incidents') {
      if (!orderIncidents(o).length) return false;
    } else if (f.status === 'attention') {
      if (!attentionReasons(o, now).length) return false;
    } else if (f.status === 'overdue') {
      const late = overdueDays(o, now);
      if (late === null || late === 0) return false;
    } else if (f.status !== 'all' && orderStage(o).status !== f.status) return false;
    if (f.manufacturerId && o.manufacturer_id !== f.manufacturerId) return false;
    if (f.owner && (f.owner === '__none' ? !!o.owner?.trim() : o.owner?.trim() !== f.owner)) return false;
    if (f.year && String(o.year) !== f.year) return false;
    if (minDate && new Date(o.created_at).getTime() < minDate) return false;
    if (terms.length) {
      const h = haystack(o);
      if (!terms.every(t => h.includes(t))) return false;
    }
    return true;
  });
  return sortOrders(out, f.sort);
}

export function sortOrders(list: Order[], sort: SortKey): Order[] {
  const t = (s: string) => new Date(s).getTime() || 0;
  const arr = list.slice();
  switch (sort) {
    case 'created_asc':
      return arr.sort((a, b) => t(a.created_at) - t(b.created_at));
    case 'updated_desc':
      return arr.sort((a, b) => t(b.updated_at) - t(a.updated_at));
    case 'expected_asc':
      // Primero los que tienen fecha (la más próxima o más atrasada), luego los que no
      return arr.sort((a, b) => (a.expected_date ? t(a.expected_date) : Infinity) - (b.expected_date ? t(b.expected_date) : Infinity) || t(b.created_at) - t(a.created_at));
    case 'amount_desc':
      return arr.sort((a, b) => b.total_with_vat - a.total_with_vat);
    case 'amount_asc':
      return arr.sort((a, b) => a.total_with_vat - b.total_with_vat);
    default:
      return arr.sort((a, b) => t(b.created_at) - t(a.created_at));
  }
}

export function activeFilterCount(f: OrderFilters): number {
  return [f.status !== 'all', !!f.manufacturerId, !!f.owner, !!f.year, f.period !== 'all', !!f.query.trim()].filter(Boolean).length;
}

/** Resumen de productos para la lista y la cabecera: cuántas líneas, cuántas unidades y «2× Nombre» de cada una */
export function itemsSummary(o: Order): { count: number; units: number; names: string[]; label: string } {
  const items = (o.items ?? []).filter(i => !!i.product_name?.trim() || Number(i.quantity) > 0);
  const units = items.reduce((a, i) => a + (Number(i.quantity) || 0), 0);
  const names = items.map(i => `${Number(i.quantity) || 1}× ${i.product_name?.trim() || 'Sin nombre'}`);
  const count = items.length;
  const label = count === 0 ? 'Sin productos' : `${count} producto${count === 1 ? '' : 's'}${units > count ? ` · ${units} uds` : ''}`;
  return { count, units, names, label };
}

/** Dirección en una línea: «Calle…, 28001 Madrid» (o el país si no hay más) */
export function addressLine(c: Order['customer'] | undefined): string {
  if (!c) return '';
  const place = [c.codigo_postal, c.provincia].filter(x => x?.trim()).join(' ');
  return [c.direccion_1, place || c.pais].filter(x => x?.trim()).join(', ');
}
