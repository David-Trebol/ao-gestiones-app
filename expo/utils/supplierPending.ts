import { isPaymentPending, supplierSteps } from '@/constants/supplierLog';
import type { Order, OrderItem } from '@/types';

/** Producto de un pedido al que le falta algo con su fabricante */
export interface PendingLine {
  order: Order;
  item: OrderItem;
  /** Fechas apuntadas (AAAA-MM-DD) o null */
  ordered: string | null;
  received: string | null;
  /** Tiene apuntado «Pendiente de pago» y no se ha pagado después */
  owed: boolean;
}
export interface SupplierPending {
  id: string;
  name: string;
  receive: PendingLine[];
  pay: PendingLine[];
}
export interface PendingSummary {
  suppliers: SupplierPending[];
  /** Productos sin recibir, sin pagar, y a los que les falta una cosa o la otra (cada uno, una vez) */
  receive: number;
  pay: number;
  products: number;
}

/** Sin «Recibido» en su registro */
export const isToReceive = (item: Pick<OrderItem, 'supplier_log'>): boolean => !supplierSteps(item).received;
/** Sin «Pagado» en su registro, o con un «Pendiente de pago» posterior */
export const isToPay = (item: Pick<OrderItem, 'supplier_log'>): boolean => !supplierSteps(item).paid || isPaymentPending(item);

const created = (l: PendingLine) => l.order.created_at ?? '';
/** Primero lo que más tiempo lleva: fecha apuntada más antigua; sin fecha, al final */
const byDate = (a: string | null, b: string | null) => (a ?? '9999').localeCompare(b ?? '9999');

/**
 * Lo que falta con cada fabricante (pedidos no cancelados), con la misma cuenta que las tarjetas de Fabricantes:
 * productos sin recibir y productos sin pagar. `names`: nombre actual de cada fabricante.
 */
export function supplierPending(orders: Order[], names: Map<string, string>): PendingSummary {
  let products = 0;
  const m = new Map<string, SupplierPending>();
  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    for (const item of order.items ?? []) {
      const id = item.supplier_id;
      if (!id) continue;
      const toReceive = isToReceive(item);
      const toPay = isToPay(item);
      if (!toReceive && !toPay) continue;
      products++;
      const g = m.get(id) ?? { id, name: names.get(id) ?? item.supplier_name?.trim() ?? '', receive: [], pay: [] };
      if (!g.name) g.name = 'Fabricante sin nombre';
      const st = supplierSteps(item);
      const line: PendingLine = { order, item, ordered: st.ordered, received: st.received, owed: isPaymentPending(item) };
      if (toReceive) g.receive.push(line);
      if (toPay) g.pay.push(line);
      m.set(id, g);
    }
  }
  const suppliers = [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  for (const g of suppliers) {
    g.receive.sort((a, b) => byDate(a.ordered, b.ordered) || created(a).localeCompare(created(b)));
    // lo apuntado como pendiente de pago, antes; luego lo ya recibido, lo pedido y lo que aún no se ha pedido
    g.pay.sort((a, b) => Number(b.owed) - Number(a.owed) || byDate(a.received, b.received) || byDate(a.ordered, b.ordered) || created(a).localeCompare(created(b)));
  }
  return { suppliers, receive: suppliers.reduce((n, g) => n + g.receive.length, 0), pay: suppliers.reduce((n, g) => n + g.pay.length, 0), products };
}
