import { Platform } from 'react-native';

/**
 * Última vez que se usó la app (ratón, teclado o toque).
 * - En esta pestaña: el bloqueo de edición solo se renueva mientras se usa el editor.
 * - En el navegador, compartida entre pestañas: para cerrar la sesión tras 8 horas sin uso.
 */
const KEY = '@ao_last_activity';
const web = Platform.OS === 'web' && typeof window !== 'undefined';
const loadedAt = Date.now();
let lastHere = 0;
let lastSaved = 0;

export function markActivity(force = false) {
  const now = Date.now();
  lastHere = now;
  if (!web || (!force && now - lastSaved < 30_000)) return;
  lastSaved = now;
  try {
    window.localStorage.setItem(KEY, String(now));
  } catch {
    // navegación privada sin almacenamiento: se usa solo la memoria
  }
}

/** Última actividad en esta pestaña (o cuándo se abrió, si aún no se ha tocado nada) */
export function lastActivityHere(): number {
  return lastHere || loadedAt;
}

/** Última actividad en cualquier pestaña de este navegador; null si no consta */
export function lastActivityAnywhere(): number | null {
  let stored = 0;
  if (web) {
    try {
      stored = Number(window.localStorage.getItem(KEY)) || 0;
    } catch {
      stored = 0;
    }
  }
  return Math.max(stored, lastHere) || null;
}

export function clearActivity() {
  lastHere = 0;
  lastSaved = 0;
  if (!web) return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // sin almacenamiento
  }
}

const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
const onEvent = () => markActivity();
let listeners = 0;

/** Empieza a apuntar el uso de la app; devuelve la función para dejar de hacerlo */
export function trackActivity(): () => void {
  if (!web) return () => {};
  if (listeners++ === 0) EVENTS.forEach(e => window.addEventListener(e, onEvent, { capture: true, passive: true }));
  return () => {
    if (--listeners === 0) EVENTS.forEach(e => window.removeEventListener(e, onEvent, { capture: true }));
  };
}
