import { useQuery } from '@tanstack/react-query';
import { describeError, supabase } from '@/lib/supabase';
import { normalizeOrder } from '@/contexts/DataContext';
import type { Manufacturer, Order, OrderHistoryEntry } from '@/types';
import { diffOrder, type ChangeLine } from '@/utils/orderDiff';
import { orderToFormData } from '@/utils/orderForm';
import { orderRefLabel } from '@/utils/references';

/** Cuántas versiones anteriores se leen de cada pedido */
export const HISTORY_LIMIT = 50;

/** Un cambio guardado: quién, cuándo, qué cambió y cómo estaba antes (lo que se restaura) */
export interface HistoryItem {
  entry: OrderHistoryEntry;
  before: Order;
  lines: ChangeLine[];
}

async function fetchHistory(orderId: string): Promise<OrderHistoryEntry[]> {
  const { data, error } = await supabase
    .from('order_history')
    .select('*')
    .eq('order_id', orderId)
    .eq('action', 'update')
    .order('changed_at', { ascending: false })
    .limit(HISTORY_LIMIT);
  if (error) throw new Error(describeError(error));
  return (data ?? [])
    .map(r => ({ ...r, snapshot: normalizeOrder(r.snapshot ?? {}) }) as OrderHistoryEntry)
    .sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)));
}

/**
 * Versiones anteriores de un pedido, de la más reciente a la más antigua.
 * `stamp` es la fecha de actualización del pedido: si cambia (alguien guardó), se vuelve a leer.
 */
export function useOrderHistory(orderId: string | undefined, stamp?: string) {
  return useQuery({
    queryKey: ['order-history', orderId ?? '', stamp ?? ''],
    queryFn: () => fetchHistory(orderId!),
    enabled: !!orderId,
    staleTime: 15_000,
  });
}

/** Qué cambió entre dos versiones guardadas del mismo pedido */
export function versionChanges(before: Order, after: Order, manufacturers: Manufacturer[]): ChangeLine[] {
  const had = new Set((before.documents ?? []).map(d => d.id));
  const lines = diffOrder(before, orderToFormData(after), {
    manufacturers,
    newDocuments: (after.documents ?? []).filter(d => !had.has(d.id)).map(d => ({ name: d.name, kind: d.kind })),
    grandTotal: after.total_with_vat,
  });
  // la numeración automática (p. ej. al cambiar de referencia de pedido) también cuenta
  const refBefore = orderRefLabel(before);
  const refAfter = orderRefLabel(after);
  if (refBefore !== refAfter && !lines.some(l => l.section === 'Pedido' && l.label === 'Referencia')) {
    lines.unshift({ section: 'Pedido', label: 'Referencia', before: refBefore, after: refAfter });
  }
  return lines;
}

/** Cada versión con lo que cambió después de ella (la más reciente se compara con el pedido actual) */
export function buildHistory(entries: OrderHistoryEntry[], current: Order, manufacturers: Manufacturer[]): HistoryItem[] {
  return entries.map((entry, i) => {
    const after = i === 0 ? current : entries[i - 1]!.snapshot;
    return { entry, before: entry.snapshot, lines: versionChanges(entry.snapshot, after, manufacturers) };
  });
}

/** «16/12/2026 · 18:42» en la hora local */
export function historyDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} · ${p(d.getHours())}:${p(d.getMinutes())}`;
}
