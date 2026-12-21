import { useCallback, useRef, useState } from 'react';

/**
 * Guardar el formulario de una ventana, con el botón o con «Enter»:
 * - mientras se guarda no se repite (`busy` se entera tarde si se pulsa dos veces seguidas);
 * - una respuesta que llega tarde no cierra ni vacía el formulario que se haya abierto después: `abrir()` al abrir cada uno.
 */
export function useGuardado() {
  const turno = useRef(0);
  const enMarcha = useRef(false);
  const [busy, setBusy] = useState(false);

  const abrir = useCallback(() => {
    turno.current += 1;
    enMarcha.current = false;
    setBusy(false);
  }, []);

  const guardar = useCallback(async (accion: () => Promise<unknown>, alGuardar: () => void, alFallar: (e: Error) => void) => {
    if (enMarcha.current) return;
    const mio = turno.current;
    enMarcha.current = true;
    setBusy(true);
    try {
      await accion();
      if (turno.current === mio) alGuardar();
    } catch (e) {
      alFallar(e as Error);
    } finally {
      if (turno.current === mio) {
        enMarcha.current = false;
        setBusy(false);
      }
    }
  }, []);

  return { busy, abrir, guardar };
}
