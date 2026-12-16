import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { fetchAllRows, normalizeOrder } from '@/contexts/DataContext';
import type { Order } from '@/types';

/** Un pedido borrado: cómo estaba justo antes de borrarlo, quién lo borró y cuándo */
export interface DeletedOrder {
  historyId: number;
  order: Order;
  deletedAt: string;
  deletedBy: string | null;
}

type Row = { id: number; order_id: string; snapshot: Record<string, unknown> | null; changed_by_name: string | null; changed_at: string };

/**
 * Papelera: al borrar un pedido, el servidor guarda una copia completa en el historial (order_history).
 * Aquí se lee la última copia de cada pedido borrado (si se borró, recuperó y volvió a borrar, cuenta la última).
 */
async function fetchDeletedOrders(): Promise<DeletedOrder[]> {
  const rows = await fetchAllRows<Row>((from, to) =>
    supabase
      .from('order_history')
      .select('id, order_id, snapshot, changed_by_name, changed_at')
      .eq('action', 'delete')
      .order('changed_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  );
  const seen = new Set<string>();
  const out: DeletedOrder[] = [];
  for (const r of rows) {
    if (!r.snapshot || seen.has(r.order_id)) continue;
    seen.add(r.order_id);
    out.push({ historyId: r.id, order: normalizeOrder(r.snapshot), deletedAt: r.changed_at, deletedBy: r.changed_by_name });
  }
  return out;
}

/** Pedidos borrados que no están ya otra vez en la lista (`liveIds`: ids de los pedidos actuales) */
export function useDeletedOrders(liveIds: Set<string>, enabled = true) {
  const query = useQuery({ queryKey: ['deleted-orders'], queryFn: fetchDeletedOrders, enabled, staleTime: 0, refetchOnMount: 'always' });
  const items = (query.data ?? []).filter(d => !liveIds.has(d.order.id));
  return { ...query, items };
}
