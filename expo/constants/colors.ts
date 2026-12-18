/**
 * Sistema de color de AO Gestiones (rediseño del 18/12/2026, elegido por el propietario):
 * - Grises neutros de Apple para fondos, tarjetas y textos; un único color de acción, el azul (#0071E3 en botones,
 *   #0066CC en enlaces). La marca Alpha Omega (naranja) queda solo en el logo.
 * - Fondo liso y tarjetas limpias; el vidrio, solo en las barras flotantes (pestañas, barra de título).
 * - Los estados mantienen sus colores (pendiente naranja, procesando amarillo, enviado azul cielo, entregado verde,
 *   cancelado rojo).
 * Contrastes comprobados (WCAG AA): textos ≥ 4,5:1 sobre blanco y sobre #F5F5F7; blanco sobre el azul de los
 * botones 4,7:1 (5,6:1 al pasar el ratón); en oscuro, el azul de los enlaces 5,6:1 sobre #1C1C1E.
 */
export interface ThemeColors {
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primarySoft: string;
  primarySoftAlt: string;
  accent: string;
  accentDark: string;
  accentLight: string;
  accentSoft: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  surfaceElevated: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  border: string;
  borderLight: string;
  divider: string;
  success: string;
  successBg: string;
  successBorder: string;
  warning: string;
  warningBg: string;
  warningBorder: string;
  error: string;
  errorBg: string;
  errorBorder: string;
  info: string;
  infoBg: string;
  infoBorder: string;
  statusPendingBg: string;
  statusPendingText: string;
  statusProcessingBg: string;
  statusProcessingText: string;
  statusShippedBg: string;
  statusShippedText: string;
  statusDeliveredBg: string;
  statusDeliveredText: string;
  statusCancelledBg: string;
  statusCancelledText: string;
  white: string;
  black: string;
  overlay: string;
  cardShadow: string;
  /** Barra superior (translúcida en web) */
  headerBackground: string;
  /** Barra de pestañas (translúcida en web) */
  tabBarBackground: string;
  /** Bloque oscuro para cifras clave (total del pedido, facturación) */
  heroTile: string;
  heroTileText: string;
  heroTileTextSecondary: string;
  /** Relleno de campos y controles (equivale a "fill" de iOS) */
  fill: string;
  /** Fondo de botones principales (texto blanco ≥ 4,5:1 también en oscuro) */
  primaryFill: string;
  /** Vidrio: fondo translúcido, borde claro y brillo superior */
  glass: string;
  glassStrong: string;
  glassBorder: string;
  glassHighlight: string;
  /** Imagen de fondo (CSS, solo web): «none», el fondo es liso */
  ambient: string;
  /** Texto sobre el botón principal (blanco sobre el azul, 4,7:1) */
  onPrimary: string;
  /** Texto sobre la tarjeta protagonista (`heroFill`): el mismo que el texto normal */
  onHero: string;
  /** Naranja de la marca: solo para el logo; no usar para texto ni para fondos con texto encima */
  brand: string;
  /** Color de las referencias de pedido (en el rediseño, el del texto: la referencia se distingue por el peso) */
  reference: string;
  /** Azul de texto sobre fondos tintados de azul (filtros activos, enlaces): más oscuro que `primary` para llegar a 4,5:1 */
  primaryOnTint: string;
  /** Barra lateral (tarjeta blanca en claro, gris en oscuro) y su texto */
  nav: string;
  navText: string;
  navMuted: string;
  navActiveBg: string;
  navActiveText: string;
  navDivider: string;
}

/** Colores del sistema para iconos de colores (como los de Ajustes de iOS) */
export const SystemTint = {
  blue: '#007AFF',
  indigo: '#5856D6',
  purple: '#AF52DE',
  pink: '#FF2D55',
  red: '#FF3B30',
  orange: '#FF9500',
  yellow: '#FFCC00',
  green: '#34C759',
  teal: '#30B0C7',
  gray: '#8E8E93',
} as const;

export const LightColors: ThemeColors = {
  primary: '#0066CC',
  // Fondo del botón al pasar el ratón: un azul más oscuro (el texto blanco sigue por encima de 4,5:1)
  primaryDark: '#0064D2',
  primaryLight: '#2997FF',
  primarySoft: 'rgba(0, 113, 227, 0.09)',
  primarySoftAlt: 'rgba(0, 113, 227, 0.16)',
  // Iconos y datos de apoyo: gris neutro (antes azul acero)
  accent: '#6E6E73',
  accentDark: '#1D1D1F',
  accentLight: '#AEAEB2',
  accentSoft: 'rgba(118, 118, 128, 0.12)',
  background: '#F5F5F7',
  surface: '#FFFFFF',
  surfaceAlt: '#F5F5F7',
  surfaceElevated: '#FFFFFF',
  text: '#1D1D1F',
  textSecondary: '#636366',
  textTertiary: '#6E6E73',
  border: 'rgba(0, 0, 0, 0.16)',
  borderLight: 'rgba(0, 0, 0, 0.06)',
  divider: 'rgba(0, 0, 0, 0.09)',
  success: '#1D7A34',
  successBg: 'rgba(52, 199, 89, 0.14)',
  successBorder: 'rgba(52, 199, 89, 0.32)',
  warning: '#A35200',
  warningBg: 'rgba(255, 149, 0, 0.14)',
  warningBorder: 'rgba(255, 149, 0, 0.32)',
  error: '#D70015',
  errorBg: 'rgba(255, 59, 48, 0.09)',
  errorBorder: 'rgba(255, 59, 48, 0.26)',
  info: '#0066CC',
  infoBg: 'rgba(0, 113, 227, 0.09)',
  infoBorder: 'rgba(0, 113, 227, 0.25)',
  statusPendingBg: 'rgba(255, 149, 0, 0.15)',
  statusPendingText: '#A35200',
  statusProcessingBg: 'rgba(255, 204, 0, 0.22)',
  statusProcessingText: '#7A5800',
  statusShippedBg: 'rgba(14, 165, 233, 0.14)',
  statusShippedText: '#0369A1',
  statusDeliveredBg: 'rgba(52, 199, 89, 0.15)',
  statusDeliveredText: '#1D7A34',
  statusCancelledBg: 'rgba(255, 59, 48, 0.13)',
  statusCancelledText: '#C4001A',
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0, 0, 0, 0.32)',
  cardShadow: 'rgba(0, 0, 0, 0.06)',
  headerBackground: 'rgba(250, 250, 252, 0.9)',
  tabBarBackground: 'rgba(250, 250, 252, 0.9)',
  heroTile: '#1D1D1F',
  heroTileText: '#FFFFFF',
  heroTileTextSecondary: 'rgba(245, 245, 247, 0.66)',
  fill: 'rgba(118, 118, 128, 0.12)',
  primaryFill: '#0071E3',
  glass: 'rgba(250, 250, 252, 0.9)',
  glassStrong: 'rgba(250, 250, 252, 0.92)',
  glassBorder: 'rgba(0, 0, 0, 0.09)',
  glassHighlight: 'rgba(255, 255, 255, 0.6)',
  onPrimary: '#FFFFFF',
  onHero: '#1D1D1F',
  brand: '#FF8718',
  reference: '#1D1D1F',
  primaryOnTint: '#0058B0',
  nav: '#FFFFFF',
  navText: '#1D1D1F',
  navMuted: '#6E6E73',
  navActiveBg: 'rgba(0, 113, 227, 0.09)',
  navActiveText: '#0066CC',
  navDivider: 'rgba(0, 0, 0, 0.09)',
  // Fondo liso (antes, un brillo cálido difuminado)
  ambient: 'none',
};

export const DarkColors: ThemeColors = {
  primary: '#2997FF',
  primaryDark: '#0064D2',
  primaryLight: '#64ACFF',
  primarySoft: 'rgba(41, 151, 255, 0.17)',
  primarySoftAlt: 'rgba(41, 151, 255, 0.26)',
  accent: '#A1A1A6',
  accentDark: '#F5F5F7',
  accentLight: '#636366',
  accentSoft: 'rgba(118, 118, 128, 0.24)',
  background: '#000000',
  surface: '#1C1C1E',
  surfaceAlt: '#2C2C2E',
  surfaceElevated: '#2C2C2E',
  text: '#F5F5F7',
  textSecondary: '#A1A1A6',
  textTertiary: '#98989D',
  border: 'rgba(255, 255, 255, 0.18)',
  borderLight: 'rgba(255, 255, 255, 0.08)',
  divider: 'rgba(255, 255, 255, 0.11)',
  success: '#5CDB7E',
  successBg: 'rgba(48, 209, 88, 0.16)',
  successBorder: 'rgba(48, 209, 88, 0.32)',
  warning: '#FFB340',
  warningBg: 'rgba(255, 159, 10, 0.16)',
  warningBorder: 'rgba(255, 159, 10, 0.32)',
  error: '#FF6961',
  errorBg: 'rgba(255, 69, 58, 0.16)',
  errorBorder: 'rgba(255, 69, 58, 0.32)',
  info: '#2997FF',
  infoBg: 'rgba(41, 151, 255, 0.17)',
  infoBorder: 'rgba(41, 151, 255, 0.34)',
  statusPendingBg: 'rgba(255, 159, 10, 0.19)',
  statusPendingText: '#FFB340',
  statusProcessingBg: 'rgba(255, 204, 0, 0.18)',
  statusProcessingText: '#FFD54A',
  statusShippedBg: 'rgba(56, 189, 248, 0.18)',
  statusShippedText: '#7DD3FC',
  statusDeliveredBg: 'rgba(48, 209, 88, 0.18)',
  statusDeliveredText: '#5CDB7E',
  statusCancelledBg: 'rgba(255, 69, 58, 0.2)',
  statusCancelledText: '#FF8A82',
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0, 0, 0, 0.55)',
  cardShadow: 'rgba(0, 0, 0, 0.0)',
  headerBackground: 'rgba(30, 30, 32, 0.88)',
  tabBarBackground: 'rgba(30, 30, 32, 0.88)',
  heroTile: '#2C2C2E',
  heroTileText: '#F5F5F7',
  heroTileTextSecondary: 'rgba(245, 245, 247, 0.62)',
  fill: 'rgba(118, 118, 128, 0.24)',
  primaryFill: '#0071E3',
  glass: 'rgba(30, 30, 32, 0.88)',
  glassStrong: 'rgba(30, 30, 32, 0.92)',
  glassBorder: 'rgba(255, 255, 255, 0.11)',
  glassHighlight: 'rgba(255, 255, 255, 0.10)',
  onPrimary: '#FFFFFF',
  onHero: '#F5F5F7',
  brand: '#FF8718',
  reference: '#F5F5F7',
  primaryOnTint: '#6CB4FF',
  nav: '#1C1C1E',
  navText: '#F5F5F7',
  navMuted: '#A1A1A6',
  navActiveBg: 'rgba(41, 151, 255, 0.17)',
  navActiveText: '#2997FF',
  navDivider: 'rgba(255, 255, 255, 0.11)',
  ambient: 'none',
};

export const Colors = LightColors;
