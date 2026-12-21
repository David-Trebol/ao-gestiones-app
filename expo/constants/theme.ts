import { Platform, type TextStyle, type ViewStyle } from 'react-native';

import type { ThemeColors } from './colors';

/**
 * Tokens de diseño con el lenguaje de Apple (rediseño del 18/12/2026): letra del sistema de Apple en iPhone y Mac
 * e Inter en el resto, escala tipográfica de iOS, radios amplios, espaciado base 4, tarjetas lisas con sombra muy
 * suave y vidrio solo en las barras flotantes.
 */

/** Letra del sistema de Apple (SF) en iPhone y Mac; en Windows y Android, Inter, servida por la propia web (public/fonts) */
export const FONT_FAMILY = Platform.select({
  web: '-apple-system, BlinkMacSystemFont, "Inter", system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  default: undefined,
});

/** Títulos grandes: la misma familia (en Apple, el sistema elige solo la versión «Display» a tamaños grandes) */
export const DISPLAY_FAMILY = FONT_FAMILY;

/** Fondo del contenido de una pantalla: transparente en web, porque el fondo lo pone la propia escena */
export function canvas(colors: ThemeColors): string {
  return Platform.OS === 'web' ? 'transparent' : colors.background;
}

/**
 * Fondo de cada escena de la navegación: SIEMPRE opaco. Las pantallas que no están activas siguen pintadas
 * debajo (pestañas y pila), así que un fondo transparente hacía que se vieran unas encima de otras.
 * Desde el rediseño del 18/12/2026, el mismo gris liso en web y en el móvil.
 */
export function sceneBackground(colors: ThemeColors): ViewStyle {
  return { backgroundColor: colors.background };
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, pill: 999 } as const;

/** Escala tipográfica (tamaños de iOS) */
export const type = {
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: -0.95, lineHeight: 40, ...(DISPLAY_FAMILY ? { fontFamily: DISPLAY_FAMILY } : {}) },
  title1: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, lineHeight: 32 },
  title2: { fontSize: 21, fontWeight: '700', letterSpacing: -0.35, lineHeight: 26 },
  title3: { fontSize: 18, fontWeight: '600', letterSpacing: -0.25, lineHeight: 23 },
  headline: { fontSize: 16, fontWeight: '600', letterSpacing: -0.2, lineHeight: 21 },
  body: { fontSize: 16, fontWeight: '400', letterSpacing: -0.2, lineHeight: 22 },
  callout: { fontSize: 15, fontWeight: '400', letterSpacing: -0.15, lineHeight: 20 },
  subhead: { fontSize: 14, fontWeight: '400', letterSpacing: -0.1, lineHeight: 19 },
  footnote: { fontSize: 13, fontWeight: '400', letterSpacing: -0.05, lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: '500', letterSpacing: 0, lineHeight: 16 },
} satisfies Record<string, TextStyle>;

/** Sombra muy suave para tarjetas (en oscuro no hace falta: las superficies ya se separan por tono) */
export const CARD_SHADOW_WEB = '0 1px 2px rgba(0,0,0,0.06), 0 8px 28px rgba(0,0,0,0.06)';
export function cardShadow(isDark: boolean): ViewStyle {
  if (isDark) return {};
  return Platform.select<ViewStyle>({
    web: { boxShadow: CARD_SHADOW_WEB } as ViewStyle,
    default: {
      shadowColor: '#000',
      shadowOpacity: 0.06,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 2,
    },
  })!;
}

/** Efecto vidrio (solo web): fondo translúcido + desenfoque del contenido de detrás */
export function glass(background: string, blur = 20): ViewStyle {
  if (Platform.OS !== 'web') return { backgroundColor: background };
  return {
    backgroundColor: background,
    backdropFilter: `saturate(180%) blur(${blur}px)`,
    WebkitBackdropFilter: `saturate(180%) blur(${blur}px)`,
  } as unknown as ViewStyle;
}

/**
 * Vidrio flotante (estilo Liquid Glass): translúcido, borde claro, brillo interior arriba y sombra amplia.
 * Solo para controles flotantes (barras, pestañas, botones), nunca para bloques de texto.
 */
export function liquidGlass(colors: ThemeColors, isDark: boolean, opts: { strong?: boolean; blur?: number } = {}): ViewStyle {
  const bg = opts.strong ? colors.glassStrong : colors.glass;
  if (Platform.OS !== 'web') return { backgroundColor: isDark ? colors.surface : colors.surface };
  const blur = opts.blur ?? 22;
  return {
    backgroundColor: bg,
    backdropFilter: `blur(${blur}px) saturate(180%)`,
    WebkitBackdropFilter: `blur(${blur}px) saturate(180%)`,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    boxShadow: `inset 0 1px 0 ${colors.glassHighlight}, 0 10px 30px rgba(0,0,0,${isDark ? 0.55 : 0.12}), 0 1px 3px rgba(0,0,0,${isDark ? 0.3 : 0.06})`,
  } as unknown as ViewStyle;
}

/**
 * Tarjeta lisa (rediseño): blanca en claro y gris #1C1C1E en oscuro, sin borde, con una sombra muy suave en claro.
 * Sin desenfoque: el vidrio queda solo para las barras flotantes (`liquidGlass`).
 */
export function panel(colors: ThemeColors, isDark: boolean): ViewStyle {
  return { backgroundColor: colors.surface, ...cardShadow(isDark) };
}

/**
 * Tarjeta protagonista de una pantalla (total del pedido, facturación, primer resultado del Buscador): en el rediseño
 * es una tarjeta lisa como las demás; destaca por el tamaño de sus cifras. El texto encima va en `colors.onHero`.
 */
export function heroFill(colors: ThemeColors): ViewStyle {
  if (Platform.OS !== 'web') return { backgroundColor: colors.surface };
  return { backgroundColor: colors.surface, boxShadow: CARD_SHADOW_WEB } as unknown as ViewStyle;
}

/**
 * Opción elegida de un selector (Resumen/Carpetas, periodos, rol): pastilla clara con un filo gris que se distingue 3:1
 * del fondo del selector; solo con la sombra apenas se notaba cuál estaba elegida.
 */
export function pastilla(isDark: boolean): ViewStyle {
  const backgroundColor = isDark ? '#636366' : '#FFFFFF';
  const filo = isDark ? '#8E8E93' : '#808085';
  if (Platform.OS !== 'web') return { backgroundColor, borderWidth: 1, borderColor: filo };
  return { backgroundColor, boxShadow: `0 0 0 1px ${filo}, 0 3px 8px rgba(0,0,0,0.12)` } as unknown as ViewStyle;
}

/**
 * Zona de toque más grande que el dibujo, para llegar a 44 px: `y` px por arriba y por abajo, `x` por los lados.
 * Se cuenta desde dentro del borde: un botón de 36 px con borde de 1 necesita `zona(5)`.
 * En la web `hitSlop` no hace nada (react-native-web lo ignora): se amplía con una capa invisible (`WebGlobalStyles`).
 */
export function zona(y: number, x = 0): object {
  return Platform.OS === 'web' ? { dataSet: { zy: String(y), zx: String(x) } } : { hitSlop: { top: y, bottom: y, left: x, right: x } };
}

/** Quita el contorno del navegador en campos de texto (el foco se marca con el borde del propio campo) */
export const webInputReset: TextStyle = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : {};
