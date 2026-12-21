import React, { useCallback } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useNavigation, useRouter } from 'expo-router';
import { StackActions, type NavigationState } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { glass, zona } from '@/constants/theme';
import { reducedMotion } from '@/constants/motion';
import { PAGE_MAX, usePageLayout } from '@/components/Page';
import { DESDE, hrefDe, lugarDeRuta, mismoLugar, type Desde, type Lugar, type Tramo } from '@/utils/ruta';

export * from '@/utils/ruta';

/**
 * Navegación de Pedidos como un explorador de archivos (20/12/2026):
 * Pedidos › 2026 › ESP › ESP-633. Cada carpeta es una página con su dirección (/pedidos/2026/ESP),
 * así que «atrás» (botón, gesto del iPhone o navegador) sube un nivel y al recargar se sigue en el mismo sitio.
 */

/** Botón de volver: adónde lleva (lo que se lee) y qué hace */
export type Volver = { label: string; run: () => void };

/**
 * Abre una carpeta o un pedido desde otra pestaña («?desde=buscador»): su «‹ Buscador» vuelve allí tal como estaba.
 * Con Pedidos debajo aunque aún no se hubiera abierto (withAnchor): así «Pedidos» del menú lo cierra y lleva al principio.
 */
export function useAbrirDesde(desde: Desde) {
  const router = useRouter();
  return useCallback(
    (href: string) => {
      router.push(`${href}${href.includes('?') ? '&' : '?'}desde=${desde}` as never, { withAnchor: true });
    },
    [router, desde],
  );
}

type EstadoPestanas = { type?: string; index: number; routes: { key: string; name: string }[]; history?: { type: string; key: string }[] };
type NavPadre = { getParent?: () => NavPadre | undefined; getState?: () => unknown };

export function useRuta() {
  const navigation = useNavigation();
  const router = useRouter();

  const pila = useCallback((): NavigationState | undefined => {
    const st = navigation.getState() as NavigationState | undefined;
    return st && st.type === 'stack' ? st : undefined;
  }, [navigation]);

  /**
   * Va a un sitio de Pedidos. Si está debajo en la pila, vuelve hasta él (como «atrás»: el historial del navegador
   * sigue cuadrando); si no (al recargar, o desde un pedido abierto desde otra pestaña), lo pone en lugar de esta pantalla.
   * No cambia la vista de Pedidos (lista o carpetas): eso lo deciden las carpetas al subir hasta Pedidos.
   */
  const irA = useCallback(
    (destino: Lugar) => {
      const st = pila();
      if (st) {
        for (let i = st.index - 1; i >= 0; i--) {
          const l = lugarDeRuta(st.routes[i]);
          if (l && mismoLugar(l, destino)) {
            navigation.dispatch({ ...StackActions.pop(st.index - i), target: st.key });
            return;
          }
        }
      }
      router.replace(hrefDe(destino) as never);
    },
    [navigation, pila, router],
  );

  /** La pantalla de debajo en la pila de Pedidos (de dónde se vino) */
  const anterior = useCallback(() => {
    const st = pila();
    return st && st.index > 0 ? st.routes[st.index - 1] : undefined;
  }, [pila]);

  /** ¿El paso anterior fue esa pestaña (Pedidos se abrió justo desde ella)? Lo dice el historial de las pestañas */
  const vinoDe = useCallback(
    (d: Desde) => {
      let nav = navigation.getParent() as NavPadre | undefined;
      while (nav) {
        const st = nav.getState?.() as EstadoPestanas | undefined;
        if (st?.type === 'tab') {
          const h = (st.history ?? []).filter(x => x.type === 'route');
          const ahora = h[h.length - 1];
          const antes = h[h.length - 2];
          return !!antes && ahora?.key === st.routes[st.index]?.key && st.routes.find(r => r.key === antes.key)?.name === DESDE[d].tab;
        }
        nav = nav.getParent?.();
      }
      return false;
    },
    [navigation],
  );

  /**
   * Vuelve a la pestaña de la que se vino (Buscador, Papelera, Fabricantes). En la web, si se vino justo de ella,
   * con el historial del navegador: la pestaña queda tal como estaba (lo buscado, el desplazamiento) y Pedidos, como antes.
   * Si no (al recargar, o se pasó luego por otra pestaña), se va a ella.
   */
  const volverDesde = useCallback(
    (d: Desde) => {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history.length > 1 && vinoDe(d)) window.history.back();
      else router.navigate(DESDE[d].href as never);
    },
    [router, vinoDe],
  );

  /** Cierra esta pantalla (y los pedidos o formularios de debajo) hasta la carpeta más cercana, o Pedidos */
  const cerrarHastaCarpeta = useCallback(() => {
    const st = pila();
    if (st) {
      for (let i = st.index - 1; i >= 0; i--) {
        if (lugarDeRuta(st.routes[i])) {
          navigation.dispatch({ ...StackActions.pop(st.index - i), target: st.key });
          return;
        }
      }
    }
    router.replace('/' as never);
  }, [navigation, pila, router]);

  /** Atrás dentro de Pedidos (la pantalla de debajo) */
  const atras = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else router.replace('/' as never);
  }, [navigation, router]);

  return { irA, anterior, volverDesde, atras, cerrarHastaCarpeta };
}

/** «‹ ESP»: dice adónde vuelve. `compacto`: solo la flecha (barra fija en móvil). */
export function BotonVolver({ volver, compacto, disabled, testID }: { volver: Volver; compacto?: boolean; disabled?: boolean; testID?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={volver.run}
      disabled={disabled}
      style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [st.back, hovered && { backgroundColor: colors.fill }, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={`Volver a ${volver.label}`}
      testID={testID}
    >
      <ChevronLeft size={26} color={colors.primary} strokeWidth={2.2} />
      {!compacto && (
        <Text style={[st.backText, { color: colors.primary }]} numberOfLines={1}>
          {volver.label}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * Ruta: «Pedidos › 2026 › ESP › ESP-633». Cada tramo lleva a ese sitio; `actual` (si se da) es donde se está, sin enlace.
 * Sin `actual`, la ruta acaba en «›» y lo que sigue es el título grande de la página.
 * `enLinea`: en una sola línea (barra fija); si no cabe, se acorta el último tramo.
 */
export function RutaLinea({
  tramos,
  actual,
  onIr,
  enLinea,
  disabled,
  style,
  testID = 'ruta',
}: {
  tramos: Tramo[];
  actual?: string;
  onIr: (l: Lugar) => void;
  enLinea?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[st.linea, enLinea && st.lineaUna, style]} accessibilityLabel="Ruta" testID={testID}>
      {tramos.map((t, i) => (
        <React.Fragment key={`${i}-${t.label}`}>
          <Pressable
            onPress={() => onIr(t.lugar)}
            disabled={disabled}
            {...zona(4, 2)}
            style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [st.tramo, hovered && { backgroundColor: colors.fill }, pressed && { opacity: 0.6 }]}
            accessibilityRole="link"
            accessibilityLabel={`Ir a ${t.label}`}
            testID={`${testID}-${i}`}
          >
            <Text style={[st.tramoText, { color: colors.primary }]} numberOfLines={1}>
              {t.label}
            </Text>
          </Pressable>
          <ChevronRight size={14} color={colors.textTertiary} strokeWidth={2.2} />
        </React.Fragment>
      ))}
      {!!actual && (
        <Text style={[st.tramoText, st.actual, enLinea && st.actualUna, { color: colors.textSecondary }]} numberOfLines={1} testID={`${testID}-actual`}>
          {actual}
        </Text>
      )}
    </View>
  );
}

/**
 * Barra fija de las carpetas: al bajar se queda arriba con «volver» y la ruta (como la de la ficha).
 * Entra con un deslizamiento corto; con «reducir movimiento», solo aparece.
 */
export function RutaFija({ shown, volver, tramos, actual, onIr, accion }: { shown: boolean; volver: Volver; tramos: Tramo[]; actual: string; onIr: (l: Lugar) => void; accion?: React.ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, pad } = usePageLayout();
  const web = Platform.OS === 'web';
  const slide = web && !reducedMotion();
  return (
    <View
      pointerEvents={shown ? 'box-none' : 'none'}
      aria-hidden={!shown}
      testID="ruta-fija-barra"
      style={[
        st.bar,
        { paddingTop: insets.top, borderBottomColor: colors.divider, opacity: shown ? 1 : 0 },
        // El desenfoque solo mientras se ve (oculto seguiría costando en cada fotograma del desplazamiento)
        shown ? glass(colors.headerBackground, 24) : { backgroundColor: 'transparent' },
        slide && { transform: [{ translateY: shown ? 0 : -14 }] },
        web && ({ transitionProperty: slide ? 'opacity, transform' : 'opacity', transitionDuration: slide ? '320ms' : '160ms', transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)' } as ViewStyle),
      ]}
    >
      <View style={[st.barInner, { maxWidth: PAGE_MAX, paddingLeft: Math.max(4, pad - 8), paddingRight: pad }]}>
        <BotonVolver volver={volver} compacto={width < 600} disabled={!shown} testID="ruta-fija-volver" />
        <RutaLinea tramos={tramos} actual={actual} onIr={onIr} enLinea disabled={!shown} style={st.barRuta} testID="ruta-fija" />
        {accion}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 1,
    minHeight: 44,
    minWidth: 44,
    maxWidth: 260,
    paddingLeft: 4,
    paddingRight: 12,
    borderRadius: 12,
    flexShrink: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'opacity', transitionDuration: '200ms' } as object) : {}),
  },
  backText: { fontSize: 17, letterSpacing: -0.4, flexShrink: 1 },
  linea: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: 8, marginLeft: -6 },
  lineaUna: { flexWrap: 'nowrap', flex: 1, minWidth: 0, marginLeft: 0 },
  tramo: {
    minHeight: 36,
    paddingHorizontal: 6,
    borderRadius: 8,
    justifyContent: 'center',
    flexShrink: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'opacity', transitionDuration: '200ms' } as object) : {}),
  },
  tramoText: { fontSize: 15, letterSpacing: -0.2 },
  actual: { fontWeight: '500', paddingHorizontal: 6 },
  actualUna: { flexShrink: 1, minWidth: 0 },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, borderBottomWidth: StyleSheet.hairlineWidth },
  barInner: { width: '100%', alignSelf: 'center', height: 58, flexDirection: 'row', alignItems: 'center', gap: 4 },
  barRuta: { flex: 1 },
});
