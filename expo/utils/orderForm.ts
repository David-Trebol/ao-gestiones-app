import type { Customer, Order, OrderFormData } from '@/types';
import { statusToSave, withEffectiveItemStatus } from '@/utils/orderStatus';

/**
 * Datos de un pedido guardado tal como los usa el editor.
 * Sirve para abrir el editor, para comparar versiones del historial y para restaurar una versión anterior.
 */
export function orderToFormData(order: Order): OrderFormData {
  // pedidos de antes, sin estado en ningún producto: sus productos toman el del pedido (se ven igual que en la ficha)
  const items = withEffectiveItemStatus(order.status, order.items ?? []);
  return {
    customer: { ...order.customer },
    manufacturer_id: order.manufacturer_id,
    year: order.year,
    // el que dicen sus productos (Cancelado se queda): así cancelar y quitar la cancelación no deja cambios de más
    status: statusToSave(order.status, items),
    shipping_cost: order.shipping_cost,
    custom_reference: order.custom_reference ?? '',
    expected_date: order.expected_date ?? null,
    owner: order.owner ?? '',
    next_action: order.next_action ?? '',
    notes: order.notes ?? '',
    items: items.map(item => ({
      item_status: item.item_status,
      supplier_id: item.supplier_id,
      supplier_name: item.supplier_name,
      supplier_log: item.supplier_log,
      product_name: item.product_name,
      quantity: item.quantity,
      costo_unitario: item.costo_unitario,
      tpv_unitario: item.tpv_unitario,
      total_sin_iva: item.total_sin_iva,
      descuento_porcentaje: item.descuento_porcentaje,
      vat_percentage: item.vat_percentage,
    })),
    shipping_items: (order.shipping_items || []).map(s => ({
      description: s.description,
      quantity: s.quantity,
      costo_unitario: s.costo_unitario,
      total_sin_iva: s.total_sin_iva,
      vat_percentage: s.vat_percentage,
    })),
    documents: [...(order.documents ?? [])],
  };
}

/**
 * Datos del cliente para «Nuevo pedido para este cliente»: todo lo suyo (también la entrega y las condiciones de
 * siempre), sin los números que son de cada pedido (su nº de pedido, oferta, factura y recibo).
 */
export function customerForNewOrder(c: Customer): Customer {
  return { ...c, numero_referencia_pedido: '', oferta_proforma: '', numero_factura: '', numero_recibo: '' };
}

/** Partes del editor a las que lleva cada «Editar» de la ficha (`/order-form?editOrderId=…&section=…`) */
export const EDIT_SECTIONS = ['pedido', 'archivos', 'cliente', 'documentos', 'notas', 'productos', 'envio', 'seguimiento'] as const;
export type EditSection = (typeof EDIT_SECTIONS)[number];
