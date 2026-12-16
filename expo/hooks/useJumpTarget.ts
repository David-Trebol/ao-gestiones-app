import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

/**
 * Llegada desde el Buscador: «?id=<id>&t=<marca>» resalta ese elemento unos segundos y lo trae a la vista.
 * - `has(id)`: si el elemento ya está en la lista (al abrir el enlace directamente, los datos llegan después).
 * - `loaded`: los datos ya han cargado (si el elemento no está, se ha borrado y no se espera más).
 * Devuelve el id resaltado, o null.
 */
export function useJumpTarget(testIdOf: (id: string) => string, has: (id: string) => boolean, loaded: boolean) {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; t?: string }>();
  const [flash, setFlash] = useState<string | null>(null);
  const handled = useRef<string | null>(null);
  const id = typeof params.id === 'string' ? params.id : undefined;
  const t = typeof params.t === 'string' ? params.t : undefined;
  const found = !!id && has(id);

  useEffect(() => {
    if (!id || !t || handled.current === t) return;
    if (!found && !loaded) return;
    handled.current = t;
    router.setParams({ id: undefined, t: undefined });
    if (!found) return;
    setFlash(id);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      // tras pintar (y desplegar la tarjeta, si se despliega); solo se desplaza si no se ve entero (abajo, en el móvil,
      // queda la barra de pestañas encima: unos 100 px)
      setTimeout(() => {
        const el = document.querySelector(`[data-testid="${testIdOf(id)}"]`);
        if (!el) return;
        const r = el.getBoundingClientRect();
        // una tarjeta más alta que la pantalla (fabricante desplegado con muchos productos) se enseña desde arriba
        if (r.top < 0 || r.bottom > window.innerHeight - 100) el.scrollIntoView({ block: r.height > window.innerHeight - 160 ? 'start' : 'center', behavior: 'smooth' });
      }, 350);
    }
  }, [id, t, found, loaded, router, testIdOf]);

  useEffect(() => {
    if (!flash) return undefined;
    const timer = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(timer);
  }, [flash]);

  return flash;
}
