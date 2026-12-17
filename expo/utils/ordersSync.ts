import type { Order } from '@/types';

/**
 * Sincronización de pedidos por partes: cuando alguien cambia un pedido, la app trae solo ese pedido
 * y lo encaja en la lista que ya tiene, en lugar de volver a descargarlos todos.
 */

/** Mismo orden que devuelve el servidor: fecha de creación y, a igualdad, id */
export function compareOrders(a: Pick<Order, 'created_at' | 'id'>, b: Pick<Order, 'created_at' | 'id'>): number {
  const ta = Date.parse(a.created_at), tb = Date.parse(b.created_at);
  if (ta !== tb) return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Encaja en `prev` los pedidos traídos del servidor.
 * - `asked`: ids que se pidieron; si alguno no ha vuelto, es que ya no existe y se quita.
 * - `deleted`: ids que el servidor avisó como borrados.
 * Los pedidos que no cambian conservan el mismo objeto, así React no los vuelve a pintar.
 */
export function mergeOrders(prev: Order[], fetched: Order[], asked: string[] = [], deleted: string[] = []): Order[] {
  const byId = new Map(prev.map(o => [o.id, o] as const));
  const back = new Set(fetched.map(o => o.id));
  let changed = false;
  let added = false;
  for (const id of asked) if (!back.has(id) && byId.delete(id)) changed = true;
  for (const id of deleted) if (!back.has(id) && byId.delete(id)) changed = true;
  for (const o of fetched) {
    const old = byId.get(o.id);
    // mismo «última modificación»: no ha cambiado, se queda el objeto que ya había
    if (old && old.updated_at === o.updated_at) continue;
    if (!old) added = true;
    byId.set(o.id, o);
    changed = true;
  }
  if (!changed) return prev;
  // Si solo se cambiaron o quitaron pedidos, el orden no se mueve; si hay nuevos, se ordena como el servidor
  return added ? [...byId.values()].sort(compareOrders) : prev.filter(o => byId.has(o.id)).map(o => byId.get(o.id)!);
}

/** Fecha más reciente de «última modificación» de la lista (o null si no hay) */
export function latestUpdate(orders: Pick<Order, 'updated_at' | 'created_at'>[]): number | null {
  let max = -Infinity;
  for (const o of orders) {
    const t = Date.parse(o.updated_at || o.created_at);
    if (!isNaN(t) && t > max) max = t;
  }
  return max === -Infinity ? null : max;
}

/** Parte una lista en trozos (para no pasar cientos de ids en una sola dirección) */
export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Ejecuta tareas con un máximo de `limit` a la vez y devuelve los resultados en el mismo orden */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => PromiseLike<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
