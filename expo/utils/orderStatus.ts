import type { ItemStatus, Order, OrderStatus } from '@/types';

/**
 * Estado del pedido calculado con sus productos: «cada producto manda y el pedido lo resume»
 * (decisión del propietario, 17/12/2026).
 *
 * - Cada producto va por su cuenta: Pendiente → Procesando → Enviado → Entregado
 *   (`item_status`: sin valor, `pending`, `shipped`, `delivered`).
 * - El pedido toma la etapa más avanzada a la que ha llegado algún producto. Si no han llegado todos, va con
 *   «parcialmente» (3 de 4 enviados → «Enviado parcialmente»; 3 de 4 entregados → «Entregado parcialmente»).
 *   Si han llegado todos, la etapa sola («Entregado»).
 * - «Cancelado» se pone a mano en el pedido y manda sobre todo.
 * - Pedidos sin estado en ningún producto (los de antes de este cambio): sus productos siguen el estado guardado
 *   del pedido, así que se ven igual que antes hasta que se le da estado a algún producto.
 * - En `orders.status` se guarda la etapa, sin «parcialmente»: es lo que cuentan los resúmenes y los filtros.
 *   Lo facturado (Gráficos) es solo lo entregado del todo.
 */

type WithStatus = { item_status?: ItemStatus };

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Pendiente',
  processing: 'Procesando',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

const RANK: Record<ItemStatus, number> = { none: 0, pending: 1, shipped: 2, delivered: 3 };
const BY_RANK: ItemStatus[] = ['none', 'pending', 'shipped', 'delivered'];
/** Etapa del pedido que corresponde a cada estado de producto */
const STAGE_OF_ITEM: Record<ItemStatus, OrderStatus> = { none: 'pending', pending: 'processing', shipped: 'shipped', delivered: 'delivered' };
/** Estado de producto que corresponde a cada estado del pedido (para los productos que siguen al pedido) */
export const ITEM_OF_ORDER: Record<OrderStatus, ItemStatus> = { pending: 'none', processing: 'pending', shipped: 'shipped', delivered: 'delivered', cancelled: 'none' };

const own = (it: WithStatus): ItemStatus => it.item_status ?? 'none';

/** ¿Algún producto tiene estado propio? Si ninguno lo tiene, todos siguen el estado guardado del pedido. */
export const hasItemStatuses = (items: readonly WithStatus[] | undefined): boolean => (items ?? []).some(it => own(it) !== 'none');

/** Estado de un producto tal como se ve: el suyo o, si ningún producto del pedido tiene estado, el del pedido */
export function effectiveItemStatus(o: { status: OrderStatus; items?: readonly WithStatus[] }, it: WithStatus): ItemStatus {
  return hasItemStatuses(o.items) ? own(it) : ITEM_OF_ORDER[o.status];
}

/** Los productos con el estado que se ve (para abrir el editor: los que seguían al pedido pasan a tenerlo propio) */
export function withEffectiveItemStatus<T extends WithStatus>(status: OrderStatus, items: readonly T[]): T[] {
  if (hasItemStatuses(items)) return [...items];
  const st = ITEM_OF_ORDER[status];
  return items.map(it => {
    const { item_status: _old, ...rest } = it;
    return (st === 'none' ? rest : { ...rest, item_status: st }) as T;
  });
}

export interface OrderStage {
  /** etapa: la que se guarda y la que cuentan resúmenes y filtros */
  status: OrderStatus;
  /** no todos los productos han llegado a esa etapa */
  partial: boolean;
  /** productos que han llegado a esa etapa */
  done: number;
  /** productos del pedido */
  total: number;
}

/** Etapa calculada solo con los productos (todos sin estado = Pendiente). Sin productos: null. */
export function stageFromItems(items: readonly WithStatus[]): OrderStage | null {
  if (!items.length) return null;
  let top = 0;
  for (const it of items) top = Math.max(top, RANK[own(it)]);
  const done = items.filter(it => RANK[own(it)] === top).length;
  return { status: STAGE_OF_ITEM[BY_RANK[top]], partial: done < items.length, done, total: items.length };
}

/** Estado que se guarda al pulsar «Guardar»: Cancelado si se canceló; si no, el que dicen los productos */
export function statusToSave(status: OrderStatus, items: readonly WithStatus[]): OrderStatus {
  if (status === 'cancelled') return 'cancelled';
  return stageFromItems(items)?.status ?? status;
}

/** Estado de un pedido, calculado con sus productos */
export function orderStage(o: { status: OrderStatus; items?: readonly WithStatus[] }): OrderStage {
  const items = o.items ?? [];
  if (o.status === 'cancelled') return { status: 'cancelled', partial: false, done: 0, total: items.length };
  if (!hasItemStatuses(items)) return { status: o.status, partial: false, done: items.length, total: items.length };
  return stageFromItems(items) as OrderStage;
}

/** «Enviado», «Enviado parcialmente»… */
export const stageLabel = (st: Pick<OrderStage, 'status' | 'partial'>): string => ORDER_STATUS_LABEL[st.status] + (st.partial ? ' parcialmente' : '');

export const orderStatusLabel = (o: { status: OrderStatus; items?: readonly WithStatus[] }): string => stageLabel(orderStage(o));

const STAGE_WORD: Record<OrderStatus, [string, string]> = {
  pending: ['pendiente', 'pendientes'],
  processing: ['en proceso', 'en proceso'],
  shipped: ['enviado', 'enviados'],
  delivered: ['entregado', 'entregados'],
  cancelled: ['cancelado', 'cancelados'],
};

/** «3 de 4 enviados» con «parcialmente»; «4 entregados» o «1 entregado» con todos; '' si no hay productos o está cancelado */
export function stageCountText(st: OrderStage): string {
  if (!st.total || st.status === 'cancelled') return '';
  const [one, many] = STAGE_WORD[st.status];
  // «1 de 2 entregados»: concuerda con el total, como se dice
  return `${st.partial ? `${st.done} de ` : ''}${st.total} ${st.total === 1 ? one : many}`;
}

/**
 * Etapa a la que han llegado TODOS los productos (la del más atrasado), con el mismo orden que los pasos de la ficha:
 * 0 Pendiente, 1 Procesando, 2 Enviado, 3 Entregado; -1 si el pedido no tiene productos.
 */
export function lowestStageIndex(o: Pick<Order, 'status' | 'items'>): number {
  const items = o.items ?? [];
  if (items.length === 0) return -1;
  return Math.min(...items.map(it => RANK[effectiveItemStatus(o, it)]));
}

/** Entregado del todo: cuenta como facturado y el pedido queda cerrado */
export const isFullyDelivered = (o: Pick<Order, 'status' | 'items'>): boolean => {
  const st = orderStage(o);
  return st.status === 'delivered' && !st.partial;
};

/** Pedido abierto: ni cancelado ni entregado del todo */
export const isOrderOpen = (o: Pick<Order, 'status' | 'items'>): boolean => {
  const st = orderStage(o);
  return st.status !== 'cancelled' && !(st.status === 'delivered' && !st.partial);
};
