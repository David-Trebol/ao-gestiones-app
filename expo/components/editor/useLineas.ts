import { useMemo, useState } from 'react';
import * as Haptics from 'expo-haptics';
import type { ItemStatus, OrderFormItem, ShippingFormItem } from '@/types';
import type { TrackingPatch } from './ItemTrackingEditor';
import { emptyItem, emptyShipping, type SetFormData } from './valores';

/** Cambios en los productos y en los gastos de envío del formulario (no se guarda nada hasta pulsar «Guardar») */
export function useLineas(setFormData: SetFormData) {
  // Avisos de números mal escritos en la tabla ancha de productos: uno por campo («línea|campo»), debajo de su línea.
  // Van aquí y no en el bloque para que no se pierdan al girar una tableta (el bloque cambia de sitio y empieza de cero)
  const [numWarn, setNumWarn] = useState<Record<string, string>>({});
  const cambios = useMemo(() => ({
    updateItem: (index: number, field: keyof OrderFormItem, value: string | number) => {
      setFormData(prev => {
        const newItems = [...prev.items];
        newItems[index] = { ...newItems[index], [field]: value };
        return { ...prev, items: newItems };
      });
    },
    addItem: () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setFormData(prev => ({ ...prev, items: [...prev.items, { ...emptyItem }] }));
    },
    removeItem: (index: number) => {
      setNumWarn({});
      setFormData(prev => (prev.items.length <= 1 ? prev : { ...prev, items: prev.items.filter((_, i) => i !== index) }));
    },
    /** Estado, fabricante y registro de un producto */
    updateItemTracking: (index: number, patch: TrackingPatch) => {
      setFormData(prev => {
        const items = [...prev.items];
        const next: OrderFormItem = { ...items[index], ...patch };
        // lo que se deja vacío se quita (sin estado, sin fabricante)
        (Object.keys(patch) as (keyof TrackingPatch)[]).forEach(k => {
          if (patch[k] === undefined) delete next[k];
        });
        items[index] = next;
        return { ...prev, items };
      });
    },
    /** «Estado de todos»: el mismo estado para todos los productos a la vez */
    setAllItemsStatus: (st: ItemStatus) => {
      setFormData(prev => ({
        ...prev,
        items: prev.items.map(it => {
          const { item_status: _old, ...rest } = it;
          return st === 'none' ? rest : { ...rest, item_status: st };
        }),
      }));
    },
    addShippingItem: () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setFormData(prev => ({ ...prev, shipping_items: [...prev.shipping_items, { ...emptyShipping }] }));
    },
    updateShippingItem: (index: number, field: keyof ShippingFormItem, value: string | number) => {
      setFormData(prev => {
        const newItems = [...prev.shipping_items];
        newItems[index] = { ...newItems[index], [field]: value };
        return { ...prev, shipping_items: newItems };
      });
    },
    removeShippingItem: (index: number) => {
      setFormData(prev => ({ ...prev, shipping_items: prev.shipping_items.filter((_, i) => i !== index) }));
    },
  }), [setFormData]);
  return { ...cambios, numWarn, setNumWarn };
}

export type Lineas = ReturnType<typeof useLineas>;
