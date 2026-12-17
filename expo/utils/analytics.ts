import type { Order, OrderItem } from '@/types';
import { calculateItemTotals, calculateShippingTotals } from './calculations';
import { isFullyDelivered, isOrderOpen } from './orderStatus';

/**
 * Cifras de la sección Gráficos (solo administradores).
 *
 * - Cuenta como facturado **solo lo entregado** (decisión del propietario, 16/12/2026), y desde el 17/12/2026
 *   solo lo entregado del todo: un pedido «Entregado parcialmente» sigue en curso (`utils/orderStatus.ts`).
 * - Los importes salen de las mismas fórmulas que la ficha (`calculateItemTotals`, `calculateShippingTotals`).
 * - Coste y beneficio solo de los productos que tienen apuntado su coste: un producto sin coste no se cuenta
 *   como beneficio entero (se avisa aparte de cuánta venta no tiene coste).
 */

export const isInvoiced = (o: Pick<Order, 'status' | 'items'>) => isFullyDelivered(o);
export const isInProgress = (o: Pick<Order, 'status' | 'items'>) => isOrderOpen(o);

export interface Figures {
  /** pedidos distintos */
  orders: number;
  /** líneas de producto */
  lines: number;
  /** unidades vendidas */
  units: number;
  /** venta de los productos sin IVA */
  base: number;
  /** IVA de los productos */
  vat: number;
  /** envíos con su IVA + envío extra (importe fijo) */
  shipping: number;
  /** lo que paga el cliente: productos + IVA + envíos */
  total: number;
  /** venta sin IVA de los productos con coste apuntado */
  costedBase: number;
  /** coste de esos productos (lo que nos cuestan) */
  cost: number;
  /** beneficio bruto de esos productos (venta sin IVA − coste) */
  profit: number;
  /** productos sin coste apuntado: cuántas líneas y cuánta venta sin IVA */
  uncostedLines: number;
  uncostedBase: number;
}

export interface Group extends Figures {
  key: string;
  name: string;
  /** código de la referencia de pedido (ESP, ONS…) */
  code?: string;
}

export interface Bucket extends Figures {
  key: string;
  label: string;
  /** etiqueta corta para el eje («nov», «2026») */
  short: string;
}

export interface Analytics {
  /** pedidos entregados (lo facturado) */
  invoiced: Figures;
  /** pendientes, procesando y enviados: aún sin facturar */
  inProgress: Figures;
  cancelled: number;
  byReference: Group[];
  bySupplier: Group[];
  byProduct: Group[];
  /** por mes de alta del pedido en la app, del primero al último (meses vacíos incluidos) */
  byMonth: Bucket[];
  /** por año del pedido (todos los años, sin filtrar) */
  byYear: Bucket[];
}

export const NO_SUPPLIER = 'Sin fabricante asignado';
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function emptyFigures(): Figures {
  return { orders: 0, lines: 0, units: 0, base: 0, vat: 0, shipping: 0, total: 0, costedBase: 0, cost: 0, profit: 0, uncostedLines: 0, uncostedBase: 0 };
}

/** Margen sobre la venta con coste apuntado (null si no hay ninguna) */
export const margin = (f: Pick<Figures, 'profit' | 'costedBase'>) => (f.costedBase > 0 ? f.profit / f.costedBase : null);

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Importes de una línea: los guardados con el pedido (los mismos que enseña la ficha); si faltara alguno,
 * se calculan con la misma fórmula que al guardar.
 */
export function lineAmounts(item: OrderItem) {
  let base = finite(item.valor_sin_iva);
  let total = finite(item.valor_con_iva);
  let profit = finite(item.beneficio_bruto);
  if (base === null || total === null || profit === null) {
    const t = calculateItemTotals(item);
    base = t.valor_sin_iva;
    total = t.valor_con_iva;
    profit = t.beneficio_bruto;
  }
  const qty = Number(item.quantity) || 0;
  const unitCost = Number(item.costo_unitario) || 0;
  const costed = unitCost > 0;
  return { qty, base, vat: total - base, total, costed, cost: costed ? unitCost * qty : 0, profit: costed ? profit : 0 };
}

function addItem(f: Figures, item: OrderItem) {
  const a = lineAmounts(item);
  f.lines += 1;
  f.units += a.qty;
  f.base += a.base;
  f.vat += a.vat;
  f.total += a.total;
  if (a.costed) {
    f.costedBase += a.base;
    f.cost += a.cost;
    f.profit += a.profit;
  } else {
    f.uncostedLines += 1;
    f.uncostedBase += a.base;
  }
}

/** Envíos del pedido con su IVA, más el envío extra (importe fijo) */
function shippingOf(o: Order): number {
  const lines = (o.shipping_items ?? []).reduce((sum, s) => sum + (finite(s.valor_con_iva) ?? calculateShippingTotals(s).valor_con_iva), 0);
  return lines + (Number(o.shipping_cost) || 0);
}

function addOrder(f: Figures, o: Order) {
  f.orders += 1;
  for (const it of o.items ?? []) addItem(f, it);
  const ship = shippingOf(o);
  f.shipping += ship;
  f.total += ship;
}

const FIGURE_KEYS = Object.keys(emptyFigures()) as (keyof Figures)[];
function addFigures(into: Figures, f: Figures) {
  for (const k of FIGURE_KEYS) into[k] += f[k];
}

/** Suma de varias filas (para la fila de totales de las tablas) */
export function sumFigures(list: Figures[]): Figures {
  const f = emptyFigures();
  for (const x of list) addFigures(f, x);
  return f;
}

/** Junta los meses en trimestres («T4 2026»), del primero al último */
export function toQuarters(months: Bucket[]): Bucket[] {
  const out: Bucket[] = [];
  for (const m of months) {
    const [y, mm] = m.key.split('-').map(Number);
    const q = Math.floor((mm - 1) / 3) + 1;
    const key = `${y}-T${q}`;
    let b = out[out.length - 1];
    if (!b || b.key !== key) {
      b = { ...emptyFigures(), key, label: `${q}.º trimestre de ${y}`, short: `T${q} ${String(y).slice(2)}` };
      out.push(b);
    }
    addFigures(b, m);
  }
  return out;
}

export function orderFigures(o: Order): Figures {
  const f = emptyFigures();
  addOrder(f, o);
  return f;
}

const byAmount = (a: Figures, b: Figures) => b.base - a.base || b.total - a.total;
const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

/**
 * @param orders  todos los pedidos
 * @param year    año del pedido a mirar ('all' = todos)
 * @param names   nombre actual de cada referencia de pedido por id (si se renombró, se usa el nuevo)
 * @param supplierNames  nombre actual de cada fabricante por id (igual: si se renombró, el nuevo)
 */
export function buildAnalytics(
  orders: Order[],
  year: number | 'all',
  names?: Map<string, { name: string; code: string }>,
  supplierNames?: Map<string, string>,
): Analytics {
  const inYear = (o: Order) => year === 'all' || o.year === year;
  const invoicedOrders = orders.filter(o => isInvoiced(o) && inYear(o));

  const invoiced = emptyFigures();
  const inProgress = emptyFigures();
  for (const o of invoicedOrders) addOrder(invoiced, o);
  for (const o of orders) if (isInProgress(o) && inYear(o)) addOrder(inProgress, o);
  const cancelled = orders.filter(o => o.status === 'cancelled' && inYear(o)).length;

  // Por referencia de pedido (el pedido entero)
  const refs = new Map<string, Group>();
  for (const o of invoicedOrders) {
    const key = o.manufacturer_id || o.manufacturer_code || '—';
    const current = names?.get(o.manufacturer_id);
    let g = refs.get(key);
    if (!g) {
      g = { ...emptyFigures(), key, name: current?.name || o.manufacturer_name || 'Sin referencia', code: current?.code || o.manufacturer_code || undefined };
      refs.set(key, g);
    }
    addOrder(g, o);
  }

  // Por fabricante de cada producto y por producto (líneas; los envíos no son de ningún fabricante)
  const sups = new Map<string, Group & { ids: Set<string> }>();
  // Mismo producto escrito de varias formas («Bomba 2CV» y «bomba 2cv»): se enseña la forma más usada y, si empatan,
  // la del pedido más reciente (suele ser la corregida)
  const prods = new Map<string, Group & { ids: Set<string>; spellings: Map<string, { n: number; last: string }> }>();
  for (const o of invoicedOrders) {
    for (const it of o.items ?? []) {
      const supName = it.supplier_name?.trim() || '';
      const sKey = it.supplier_id || (supName ? `n:${normName(supName)}` : '—');
      let s = sups.get(sKey);
      if (!s) {
        const current = it.supplier_id ? supplierNames?.get(it.supplier_id) : undefined;
        s = { ...emptyFigures(), key: sKey, name: current || supName || NO_SUPPLIER, ids: new Set() };
        sups.set(sKey, s);
      }
      addItem(s, it);
      s.ids.add(o.id);

      const raw = (it.product_name || '').trim().replace(/\s+/g, ' ') || 'Producto sin nombre';
      const pKey = normName(raw);
      let p = prods.get(pKey);
      if (!p) {
        p = { ...emptyFigures(), key: pKey, name: raw, ids: new Set(), spellings: new Map() };
        prods.set(pKey, p);
      }
      addItem(p, it);
      p.ids.add(o.id);
      const sp = p.spellings.get(raw);
      const when = o.created_at || '';
      p.spellings.set(raw, { n: (sp?.n ?? 0) + 1, last: sp && sp.last > when ? sp.last : when });
    }
  }
  const bySupplier: Group[] = [...sups.values()].map(({ ids, ...g }) => ({ ...g, orders: ids.size })).sort(byAmount);
  const byProduct: Group[] = [...prods.values()]
    .map(({ ids, spellings, ...g }) => ({
      ...g,
      orders: ids.size,
      name: [...spellings.entries()].sort((a, b) => b[1].n - a[1].n || (b[1].last > a[1].last ? 1 : b[1].last < a[1].last ? -1 : 0))[0]?.[0] ?? g.name,
    }))
    .sort(byAmount);

  // Por mes de alta (del primero al último, con los meses vacíos para que el eje sea continuo)
  const months = new Map<string, Bucket>();
  for (const o of invoicedOrders) {
    const d = new Date(o.created_at);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    let m = months.get(key);
    if (!m) {
      m = { ...emptyFigures(), key, label: `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`, short: MONTHS[d.getMonth()] };
      months.set(key, m);
    }
    addOrder(m, o);
  }
  const byMonth: Bucket[] = [];
  const keys = [...months.keys()].sort();
  if (keys.length) {
    let [y, m] = keys[0].split('-').map(Number);
    const [ly, lm] = keys[keys.length - 1].split('-').map(Number);
    while (y < ly || (y === ly && m <= lm)) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      byMonth.push(months.get(key) ?? { ...emptyFigures(), key, label: `${MONTHS_LONG[m - 1]} ${y}`, short: MONTHS[m - 1] });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  }

  // Por año del pedido (siempre todos los años)
  const years = new Map<number, Bucket>();
  for (const o of orders) {
    if (!isInvoiced(o)) continue;
    let b = years.get(o.year);
    if (!b) {
      b = { ...emptyFigures(), key: String(o.year), label: String(o.year), short: String(o.year) };
      years.set(o.year, b);
    }
    addOrder(b, o);
  }
  const byYear = [...years.entries()].sort((a, b) => a[0] - b[0]).map(([, b]) => b);

  return { invoiced, inProgress, cancelled, byReference: [...refs.values()].sort(byAmount), bySupplier, byProduct, byMonth, byYear };
}
