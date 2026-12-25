import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * Vista de Pedidos: «Hoy» (qué toca hacer), «Resumen y lista» o «Por año y referencia» (carpetas).
 * Se recuerda en este navegador, también al recargar la página (antes volvía siempre a la lista).
 * Al entrar en una carpeta pasa a «carpetas»: así, al subir hasta Pedidos se ven los años.
 */
export type PedidosVista = 'hoy' | 'lista' | 'carpetas';

const KEY = 'ao.pedidos.vista';
const listeners = new Set<() => void>();

function leer(): PedidosVista {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const v = window.localStorage.getItem(KEY);
      if (v === 'hoy' || v === 'lista' || v === 'carpetas') return v;
    } catch {
      // navegador sin almacenamiento (p. ej. privado): se queda en memoria
    }
  }
  return 'lista';
}

let actual: PedidosVista = leer();

export function getPedidosVista(): PedidosVista {
  return actual;
}

export function setPedidosVista(v: PedidosVista) {
  if (v === actual) return;
  actual = v;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(KEY, v);
    } catch {
      // sin almacenamiento: solo en memoria
    }
  }
  listeners.forEach(l => l());
}

function suscribir(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function usePedidosVista(): PedidosVista {
  return useSyncExternalStore(suscribir, getPedidosVista, getPedidosVista);
}
