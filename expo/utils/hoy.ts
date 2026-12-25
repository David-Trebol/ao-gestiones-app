import { isPaymentPending, sortedLog } from '@/constants/supplierLog';
import type { Order, OrderItem } from '@/types';
import { daysUntil, isOpen } from '@/utils/orderFilters';

/**
 * Vista «Hoy» de Pedidos: qué toca hacer. Sale de lo que ya está apuntado en los pedidos (fecha prevista, siguiente
 * acción y pagos pendientes a fabricantes); no se inventa ninguna fecha. Los cobros a clientes no salen porque el pedido
 * no tiene fecha de vencimiento.
 */
export interface FilaFecha {
  order: Order;
  /** Días que faltan para la fecha prevista (negativo: días de retraso; null: sin fecha) */
  dias: number | null;
}
export interface FilaPago {
  order: Order;
  item: OrderItem;
  /** Fecha en la que se apuntó «Pendiente de pago» */
  desde: string;
  nota: string;
}
export interface Hoy {
  retrasados: FilaFecha[];
  hoy: FilaFecha[];
  proximos: FilaFecha[];
  /** Con siguiente acción apuntada, sin fecha o con fecha más adelante (los de arriba ya enseñan la suya) */
  acciones: FilaFecha[];
  pagos: FilaPago[];
  total: number;
}

/** Hasta cuántos días por delante cuenta como «próximo» */
export const DIAS_PROXIMOS = 7;

const creado = (o: Order) => new Date(o.created_at).getTime() || 0;

export function queTocaHoy(orders: Order[], now = Date.now()): Hoy {
  const r: Hoy = { retrasados: [], hoy: [], proximos: [], acciones: [], pagos: [], total: 0 };
  for (const order of orders) {
    (order.items ?? []).forEach(item => {
      if (!isPaymentPending(item)) return;
      const ev = sortedLog(item.supplier_log).find(e => e.type === 'payment_pending');
      r.pagos.push({ order, item, desde: ev?.date ?? '', nota: ev?.note?.trim() ?? '' });
    });
    if (!isOpen(order)) continue;
    const dias = daysUntil(order.expected_date, now);
    const fila = { order, dias };
    if (dias !== null && dias < 0) r.retrasados.push(fila);
    else if (dias === 0) r.hoy.push(fila);
    else if (dias !== null && dias <= DIAS_PROXIMOS) r.proximos.push(fila);
    else if (order.next_action?.trim()) r.acciones.push(fila);
  }
  // lo más urgente primero; a igual fecha, el pedido más antiguo
  const porFecha = (a: FilaFecha, b: FilaFecha) => (a.dias ?? Infinity) - (b.dias ?? Infinity) || creado(a.order) - creado(b.order);
  r.retrasados.sort(porFecha);
  r.hoy.sort(porFecha);
  r.proximos.sort(porFecha);
  // con fecha antes que sin fecha (Infinity − Infinity no es un número: se compara aparte)
  r.acciones.sort((a, b) => (a.dias === null ? 1 : 0) - (b.dias === null ? 1 : 0) || (a.dias ?? 0) - (b.dias ?? 0) || creado(a.order) - creado(b.order));
  r.pagos.sort((a, b) => a.desde.localeCompare(b.desde) || creado(a.order) - creado(b.order));
  r.total = r.retrasados.length + r.hoy.length + r.proximos.length + r.acciones.length + r.pagos.length;
  return r;
}

/** «3 días de retraso», «Es hoy», «Mañana», «En 5 días» */
export function cuandoTexto(dias: number): string {
  if (dias < 0) return `${-dias} ${dias === -1 ? 'día' : 'días'} de retraso`;
  if (dias === 0) return 'Es hoy';
  return dias === 1 ? 'Mañana' : `En ${dias} días`;
}
