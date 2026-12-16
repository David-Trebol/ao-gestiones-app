import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { supabase, SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase';
import { lastActivityHere, trackActivity } from '@/utils/activity';

/**
 * Bloqueo de edición de un pedido: mientras una persona lo tiene abierto en el editor, nadie más puede editarlo.
 * - El servidor guarda quién lo edita (tabla order_edit_locks) y lo suelta solo si no se renueva en 2 minutos.
 * - Se renueva cada 20 s mientras se usa el editor; tras 10 minutos sin tocar nada deja de renovarse
 *   para no tener el pedido bloqueado si alguien se olvida la pantalla abierta.
 * - Si no se puede comprobar (sin conexión, error), se deja editar: al guardar se vuelve a mirar
 *   y, además, nunca se guarda encima de cambios de otra persona sin avisar.
 */
export type EditLock =
  | { status: 'checking' }
  | { status: 'mine' }
  | { status: 'taken'; holder: string; since: string | null }
  | { status: 'unknown' };

const TICK_MS = 20_000;
const IDLE_MS = 10 * 60_000;

async function tryLock(orderId: string): Promise<EditLock> {
  const { data, error } = await supabase.rpc('lock_order_for_edit', { p_order_id: orderId });
  if (error) return { status: 'unknown' };
  const row = (Array.isArray(data) ? data[0] : data) as { ok?: boolean; holder_name?: string | null; holder_since?: string | null } | null;
  if (!row) return { status: 'unknown' };
  if (row.ok) return { status: 'mine' };
  return { status: 'taken', holder: row.holder_name?.trim() || 'Otra persona', since: row.holder_since ?? null };
}

const same = (a: EditLock, b: EditLock) =>
  a.status === b.status && (a.status !== 'taken' || (b.status === 'taken' && a.holder === b.holder && a.since === b.since));

export function useOrderEditLock(orderId: string | undefined) {
  const [lock, setLock] = useState<EditLock>(orderId ? { status: 'checking' } : { status: 'mine' });
  const lockRef = useRef(lock);
  lockRef.current = lock;
  const tokenRef = useRef<string | null>(null);

  const recheck = useCallback(async (): Promise<EditLock> => {
    if (!orderId) return { status: 'mine' };
    const next = await tryLock(orderId);
    void supabase.auth.getSession().then(({ data }) => {
      tokenRef.current = data.session?.access_token ?? null;
    });
    setLock(prev => (same(prev, next) ? prev : next));
    return next;
  }, [orderId]);

  useEffect(() => {
    if (!orderId) return;
    const stopTracking = trackActivity();
    void recheck();
    const timer = setInterval(() => {
      const s = lockRef.current.status;
      // Si es mío, solo se renueva mientras se usa; si lo tiene otra persona, se vuelve a mirar por si ya terminó
      if ((s === 'mine' || s === 'unknown') && Date.now() - lastActivityHere() > IDLE_MS) return;
      void recheck();
    }, TICK_MS);

    // Al cerrar la pestaña o recargar: aviso rápido para soltarlo (si no llega, caduca solo en 2 minutos)
    const releaseOnClose = () => {
      const token = tokenRef.current;
      if (!token || lockRef.current.status !== 'mine') return;
      try {
        void fetch(`${SUPABASE_URL}/rest/v1/rpc/unlock_order_for_edit`, {
          method: 'POST',
          keepalive: true,
          headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_order_id: orderId }),
        });
      } catch {
        // caduca solo
      }
    };
    if (Platform.OS === 'web') window.addEventListener('pagehide', releaseOnClose);

    return () => {
      clearInterval(timer);
      stopTracking();
      if (Platform.OS === 'web') window.removeEventListener('pagehide', releaseOnClose);
      // (las consultas de Supabase solo salen al pedir su resultado: por eso el .then)
      if (lockRef.current.status === 'mine') void supabase.rpc('unlock_order_for_edit', { p_order_id: orderId }).then(undefined, () => undefined);
    };
  }, [orderId, recheck]);

  return { lock, recheck };
}
