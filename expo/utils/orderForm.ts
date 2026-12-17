import type { Order, OrderFormData } from '@/types';

/**
 * Datos de un pedido guardado tal como los usa el editor.
 * Sirve para abrir el editor, para comparar versiones del historial y para restaurar una versión anterior.
 */
export function orderToFormData(order: Order): OrderFormData {
  return {
    customer: { ...order.customer },
    manufacturer_id: order.manufacturer_id,
    year: order.year,
    status: order.status,
    shipping_cost: order.shipping_cost,
    custom_reference: order.custom_reference ?? '',
    expected_date: order.expected_date ?? null,
    owner: order.owner ?? '',
    next_action: order.next_action ?? '',
    notes: order.notes ?? '',
    items: (order.items ?? []).map(item => ({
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

/** Partes del editor a las que lleva cada «Editar» de la ficha (`/order-form?editOrderId=…&section=…`) */
export const EDIT_SECTIONS = ['pedido', 'archivos', 'cliente', 'documentos', 'notas', 'productos', 'envio', 'seguimiento'] as const;
export type EditSection = (typeof EDIT_SECTIONS)[number];
