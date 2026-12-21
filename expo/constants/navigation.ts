import type { ThemeColors } from '@/constants/colors';
import { sceneBackground } from '@/constants/theme';

/** Evento de la ventana: lleva el cursor al campo del Buscador (atajo Ctrl + K / Cmd + K) */
export const FOCUS_SEARCH_EVENT = 'ao:focus-search';

/**
 * Opciones de todas las pilas de pantallas: sin la cabecera del sistema. Cada pantalla pinta la suya, y solo hay dos:
 * la de sección (`PageHeader`) y la de detalle, con «‹ adónde vuelve» (`CabeceraDetalle`).
 */
export function pilaOptions(colors: ThemeColors) {
  return { headerShown: false, contentStyle: sceneBackground(colors) };
}
