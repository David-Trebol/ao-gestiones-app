import type { Dispatch, SetStateAction } from 'react';
import type { Customer, OrderFormData, OrderFormItem, ShippingFormItem } from '@/types';
import { calculateItemTotals, calculateShippingTotals } from '@/utils/calculations';
import { stageFromItems, type OrderStage } from '@/utils/orderStatus';

export type SetFormData = Dispatch<SetStateAction<OrderFormData>>;

export const emptyCustomer: Customer = {
  nombre_empresa: '',
  contacto: '',
  departamento: '',
  numero_referencia_pedido: '',
  direccion_1: '',
  direccion_2: '',
  codigo_postal: '',
  provincia: '',
  pais: 'España',
  telefono_1: '',
  telefono_2: '',
  email: '',
  nif: '',
  oferta_proforma: '',
  condiciones_entrega: '',
  condiciones_pago: '',
  numero_factura: '',
  numero_recibo: '',
};

export const emptyItem: OrderFormItem = {
  product_name: '',
  quantity: 1,
  costo_unitario: 0,
  tpv_unitario: 0,
  total_sin_iva: 0,
  descuento_porcentaje: 0,
  vat_percentage: 21,
};

export const emptyShipping: ShippingFormItem = {
  description: '',
  quantity: 1,
  costo_unitario: 0,
  total_sin_iva: 0,
  vat_percentage: 21,
};

/** Año que llega en el enlace (?year=): si no es un año válido, el actual */
export function yearFromParam(year?: string): number {
  const y = Number(year);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : new Date().getFullYear();
}

/** Lo que falta para poder guardar, por campo */
export function erroresDelPedido(formData: OrderFormData): Record<string, string> {
  const e: Record<string, string> = {};
  if (!formData.manufacturer_id) e.manufacturer = 'Elige la referencia de pedido.';
  if (!Number.isInteger(formData.year) || formData.year < 2000 || formData.year > 2100) e.year = 'Escribe un año entre 2000 y 2100.';
  formData.items.forEach((it, i) => {
    if (!it.product_name.trim()) e[`item_name_${i}`] = 'Escribe el nombre del producto.';
    if (!(it.quantity > 0)) e[`item_qty_${i}`] = 'La cantidad debe ser mayor que 0.';
  });
  return e;
}

/** Totales del pedido tal y como está en el formulario */
export function totalesDelPedido(formData: OrderFormData) {
  const itemTotals = formData.items.map(item => calculateItemTotals(item));
  const shippingTotals = formData.shipping_items.map(s => calculateShippingTotals(s));

  const totalExVat = itemTotals.reduce((sum, i) => sum + i.valor_sin_iva, 0);
  const totalVat = itemTotals.reduce((sum, i) => sum + (i.valor_con_iva - i.valor_sin_iva), 0);
  const shippingTotal = shippingTotals.reduce((sum, s) => sum + s.valor_con_iva, 0);

  return {
    totalExVat,
    totalVat,
    shippingTotal,
    grandTotal: totalExVat + totalVat + shippingTotal + formData.shipping_cost,
  };
}

/** Estado del pedido: lo dicen sus productos (utils/orderStatus.ts); en el editor solo se cancela o se quita la cancelación */
export function etapaDelPedido(formData: OrderFormData): OrderStage {
  if (formData.status === 'cancelled') return { status: 'cancelled', partial: false, done: 0, total: formData.items.length };
  return stageFromItems(formData.items) ?? { status: formData.status, partial: false, done: 0, total: 0 };
}
