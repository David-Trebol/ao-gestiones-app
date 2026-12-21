import React, { useCallback, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Platform, StyleSheet, Text, View, ViewStyle, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { enter, reducedMotion } from '@/constants/motion';
import { useTheme } from '@/contexts/ThemeContext';
import { glass, type } from '@/constants/theme';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL, TAB_BAR_SPACE } from '@/components/AppNav';

/** Ancho máximo común de todas las pantallas */
export const PAGE_MAX = 1600;

/** Márgenes según el ancho: móvil 16, tablet 24, ordenador 32 */
export function usePageLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pad = width >= 1200 ? 32 : width >= 768 ? 24 : 16;
  const mobile = width < 768;
  const content: ViewStyle = { width: '100%', maxWidth: PAGE_MAX, alignSelf: 'center', paddingHorizontal: pad };
  /** Espacio al final de las listas: en móvil, lo que ocupa la barra flotante de vidrio */
  const bottomSpace = mobile ? TAB_BAR_SPACE + insets.bottom : 48;
  /** Móvil tumbado: poca altura y, como poco, el ancho del más pequeño (568). Una ventana baja y estrecha se queda como el móvil de pie */
  const short = height < 500 && width >= 560;
  return { width, height, pad, content, mobile, desktop: width >= 1024, short, bottomSpace };
}

/**
 * Rejilla común de tarjetas (carpetas de Pedidos, Referencias y Fabricantes): columnas iguales, tantas como quepan,
 * que llenan todo el ancho útil (ventana menos la navegación, con el máximo común y sin los márgenes).
 */
export function useRejilla({ min = 300, max = 4, gap = 16 } = {}) {
  const { width, pad } = usePageLayout();
  const navWidth = width >= NAV_FULL_MIN ? NAV_WIDTH_FULL : width >= NAV_SIDE_MIN ? NAV_WIDTH_COMPACT : 0;
  const inner = Math.min(width - navWidth, PAGE_MAX) - pad * 2;
  const cols = Math.max(1, Math.min(max, Math.floor((inner + gap) / (min + gap))));
  return { cols, gap, itemWidth: Math.floor((inner - gap * (cols - 1)) / cols) };
}

interface Props {
  title: string;
  subtitle?: string;
  /** Botones a la derecha del título */
  actions?: React.ReactNode;
  /** Pantallas sin barra superior: añade el margen del notch en móvil */
  topInset?: boolean;
}

/**
 * Cabecera de sección, una de las dos de la app: título grande y acciones a la derecha. La llevan las seis pestañas.
 * Lo que se abre desde ellas (una carpeta, un pedido, la Papelera) usa la de detalle: `CabeceraDetalle` (home/Ruta).
 */
export function PageHeader({ title, subtitle, actions, topInset = true }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { pad, short } = usePageLayout();
  const { width } = useWindowDimensions();
  // En los móviles más estrechos, con un botón al lado, el título se reduce: «Fabricantes» se partía («Fabricante / s»)
  const narrow = width < 375 && !short && !!actions;
  return (
    <View style={[styles.wrap, enter(0, 'fade', { duration: 380 }), { paddingTop: (topInset ? insets.top : 0) + (short ? 12 : pad > 16 ? 28 : 16) }, short && { paddingBottom: 10 }]}>
      {/* alto mínimo de 44 px: el título no salta al aparecer o desaparecer el botón de la derecha */}
      <View style={{ flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' }}>
        <Text style={[styles.title, { color: colors.text }, width >= 600 && !short && styles.titleWide, short && { fontSize: 22, lineHeight: 28 }, narrow && { fontSize: 28, lineHeight: 33 }]} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        )}
      </View>
      {!!actions && <View style={styles.actions}>{actions}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 16 },
  title: { ...type.largeTitle },
  // En tableta y ordenador, el título grande un poco mayor (como en la maqueta: 40 px)
  titleWide: { fontSize: 40, lineHeight: 46, letterSpacing: -1.1 },
  subtitle: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
});

/**
 * Título que se encoge al desplazarse (como en iOS): el título grande se va con el contenido y,
 * al pasar de 48 px, aparece arriba una barra de vidrio con el título pequeño.
 */
export function useCollapsingTitle(threshold = 48) {
  const [shown, setShown] = useState(false);
  const ref = useRef(false);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = e.nativeEvent.contentOffset.y > threshold;
    if (next !== ref.current) {
      ref.current = next;
      setShown(next);
    }
  }, [threshold]);
  return { shown, scrollProps: { onScroll, scrollEventThrottle: 16 } };
}

/**
 * Barra que se queda arriba al bajar: con el título de la sección (`CompactTitleBar`), la ruta (`RutaFija`) o el pedido (ficha).
 * `desliza`: entra con un deslizamiento corto desde arriba; con «reducir movimiento», solo aparece.
 * Escondida lleva `visibility: hidden`, que la quita también de los clics y del tabulador. No basta con `pointerEvents`:
 * un botón con `disabled` devuelve los clics a su texto, y así la barra tapaba el «‹ volver» y el «Editar» de debajo.
 */
export function BarraFija({ shown, desliza, testID, children }: { shown: boolean; desliza?: boolean; testID?: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const web = Platform.OS === 'web';
  const slide = web && !!desliza && !reducedMotion();
  return (
    <View
      pointerEvents={shown ? 'box-none' : 'none'}
      aria-hidden={!shown}
      testID={testID}
      style={[
        compact.bar,
        { paddingTop: insets.top, borderBottomColor: colors.divider, opacity: shown ? 1 : 0 },
        // El desenfoque solo mientras se ve (oculto seguiría costando en cada fotograma del desplazamiento)
        shown ? glass(colors.headerBackground, 24) : { backgroundColor: 'transparent' },
        slide && { transform: [{ translateY: shown ? 0 : -14 }] },
        web &&
          ({
            visibility: shown ? 'visible' : 'hidden',
            transitionProperty: slide ? 'opacity, transform, visibility' : 'opacity, visibility',
            transitionDuration: slide ? '320ms' : '180ms',
            transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
          } as ViewStyle),
      ]}
    >
      {children}
    </View>
  );
}

export function CompactTitleBar({ title, shown, actions }: { title: string; shown: boolean; actions?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <BarraFija shown={shown}>
      <View style={compact.inner}>
        <Text style={[compact.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
        {!!actions && <View style={compact.actions}>{actions}</View>}
      </View>
    </BarraFija>
  );
}

const compact = StyleSheet.create({
  bar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, borderBottomWidth: StyleSheet.hairlineWidth },
  inner: { height: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 56 },
  title: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  actions: { position: 'absolute', right: 12, top: 4, flexDirection: 'row', gap: 8 },
});
