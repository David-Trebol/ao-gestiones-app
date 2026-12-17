import type { ItemStatus, OrderItem, OrderStatus } from '@/types';
import type { ThemeColors } from '@/constants/colors';
import { effectiveItemStatus } from '@/utils/orderStatus';

/**
 * Estado de cada producto de un pedido: los MISMOS nombres y colores que el pedido (17/12/2026),
 * porque el estado del pedido sale de sus productos (`utils/orderStatus.ts`).
 * - Pendiente (sin valor guardado): el color normal, no se ha hecho nada con él
 * - Procesando (`pending`): amarillo, pedido al fabricante
 * - Enviado (`shipped`): azul cielo
 * - Entregado (`delivered`): verde
 */
export const ITEM_STATUS_ORDER: ItemStatus[] = ['none', 'pending', 'shipped', 'delivered'];

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  none: 'Pendiente',
  pending: 'Procesando',
  shipped: 'Enviado',
  delivered: 'Entregado',
};

/** Para los recuentos: «2 pendientes», «1 en proceso», «3 enviados»… */
export const ITEM_STATUS_COUNT: Record<ItemStatus, [string, string]> = {
  none: ['pendiente', 'pendientes'],
  pending: ['en proceso', 'en proceso'],
  shipped: ['enviado', 'enviados'],
  delivered: ['entregado', 'entregados'],
};
export const itemCountText = (st: ItemStatus, n: number): string => `${n} ${ITEM_STATUS_COUNT[st][n === 1 ? 0 : 1]}`;

export const ITEM_STATUS_HINT: Record<ItemStatus, string> = {
  none: 'Todavía no se ha hecho nada con este producto',
  pending: 'Pedido al fabricante, en marcha',
  shipped: 'Ya ha salido hacia el cliente',
  delivered: 'El cliente ya lo tiene',
};

export interface ItemTone { text: string; bg: string; border: string; dot: string; row: string }

export function itemTone(st: ItemStatus | undefined, c: ThemeColors, isDark: boolean): ItemTone {
  switch (st) {
    case 'delivered':
      return { text: c.statusDeliveredText, bg: c.statusDeliveredBg, border: isDark ? 'rgba(48,209,88,0.40)' : 'rgba(52,199,89,0.45)', dot: isDark ? '#30D158' : '#22A447', row: isDark ? 'rgba(48,209,88,0.08)' : 'rgba(52,199,89,0.07)' };
    case 'shipped':
      return { text: c.statusShippedText, bg: c.statusShippedBg, border: isDark ? 'rgba(56,189,248,0.45)' : 'rgba(14,165,233,0.42)', dot: isDark ? '#38BDF8' : '#0EA5E9', row: isDark ? 'rgba(56,189,248,0.09)' : 'rgba(14,165,233,0.07)' };
    case 'pending':
      return { text: c.statusProcessingText, bg: c.statusProcessingBg, border: isDark ? 'rgba(255,204,0,0.38)' : 'rgba(230,180,0,0.55)', dot: isDark ? '#FFCC00' : '#F2B705', row: isDark ? 'rgba(255,204,0,0.07)' : 'rgba(255,204,0,0.09)' };
    default:
      return { text: c.textSecondary, bg: c.fill, border: c.border, dot: isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,42,57,0.28)', row: 'transparent' };
  }
}

/** Estado guardado del producto (sin valor = Pendiente). Para el que se ve en un pedido guardado, `effectiveItemStatus`. */
export const itemStatusOf = (it: Pick<OrderItem, 'item_status'>): ItemStatus => it.item_status ?? 'none';

/**
 * Recuento de productos por estado, tal como se ven: con `orderStatus`, si ningún producto tiene estado propio,
 * todos cuentan con el del pedido (pedidos de antes del 17/12/2026).
 */
export function itemProgress(items: Pick<OrderItem, 'item_status'>[], orderStatus?: OrderStatus): { total: number; shipped: number; delivered: number; pending: number; none: number; out: number } {
  const r = { total: items.length, shipped: 0, delivered: 0, pending: 0, none: 0, out: 0 };
  for (const it of items) r[orderStatus ? effectiveItemStatus({ status: orderStatus, items }, it) : itemStatusOf(it)]++;
  // «out»: ya han salido (enviados o entregados)
  r.out = r.shipped + r.delivered;
  return r;
}
