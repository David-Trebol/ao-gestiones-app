import React, { useCallback } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useNavigation, useRouter } from 'expo-router';
import { StackActions, type NavigationState } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { type, zona } from '@/constants/theme';
import { BarraFija, PAGE_MAX, usePageLayout } from '@/components/Page';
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
export function BotonVolver({ volver, compacto, testID }: { volver: Volver; compacto?: boolean; testID?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={volver.run}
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
  style,
  testID = 'ruta',
}: {
  tramos: Tramo[];
  actual?: string;
  onIr?: (l: Lugar) => void;
  enLinea?: boolean;
  style?: ViewStyle;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[st.linea, enLinea && st.lineaUna, style]} accessibilityLabel="Ruta" testID={testID}>
      {tramos.map((t, i) => (
        <React.Fragment key={`${i}-${t.label}`}>
          <Pressable
            onPress={() => onIr?.(t.lugar)}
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
 * Cabecera de detalle, una de las dos de la app: la de lo que se abre desde una sección (una carpeta, la Papelera…).
 * Arriba «‹ adónde vuelve» y la acción; debajo la ruta, si la hay, el título grande y una línea de explicación.
 * La ficha del pedido lleva la misma fila de arriba y, debajo, sus datos. La otra cabecera es la de sección (`PageHeader`).
 */
export function CabeceraDetalle({
  volver,
  accion,
  tramos,
  onIr,
  titulo,
  subtitulo,
  testID = 'detalle',
}: {
  volver: Volver;
  /** Botón de la derecha */
  accion?: React.ReactNode;
  tramos?: Tramo[];
  onIr?: (l: Lugar) => void;
  titulo: string;
  subtitulo?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, short } = usePageLayout();
  return (
    <View style={[st.cab, { paddingTop: insets.top + (short ? 4 : 10) }]}>
      <View style={st.cabBarra}>
        <BotonVolver volver={volver} testID={`${testID}-volver`} />
        {!!accion && <View style={st.cabAccion}>{accion}</View>}
      </View>
      {!!tramos && <RutaLinea tramos={tramos} onIr={onIr} />}
      <Text
        style={[st.cabTitulo, { color: colors.text }, width >= 600 && !short && st.cabTituloAncho, short && { fontSize: 24, lineHeight: 30 }]}
        accessibilityRole="header"
        numberOfLines={2}
        testID={`${testID}-titulo`}
      >
        {titulo}
      </Text>
      {!!subtitulo && (
        <Text style={[st.cabSub, { color: colors.textSecondary }]} testID={`${testID}-subtitulo`}>
          {subtitulo}
        </Text>
      )}
    </View>
  );
}

/**
 * Barra fija de la cabecera de detalle: al bajar se queda arriba con «volver» y la ruta (como la de la ficha).
 */
export function RutaFija({ shown, volver, tramos = [], actual, onIr, accion }: { shown: boolean; volver: Volver; tramos?: Tramo[]; actual: string; onIr?: (l: Lugar) => void; accion?: React.ReactNode }) {
  const { colors } = useTheme();
  const { width, pad } = usePageLayout();
  return (
    <BarraFija shown={shown} desliza testID="ruta-fija-barra">
      <View style={[st.barInner, { maxWidth: PAGE_MAX, paddingLeft: Math.max(4, pad - 8), paddingRight: pad }]}>
        <BotonVolver volver={volver} compacto={width < 600} testID="ruta-fija-volver" />
        {tramos.length ? (
          <RutaLinea tramos={tramos} actual={actual} onIr={onIr} enLinea style={st.barRuta} testID="ruta-fija" />
        ) : (
          <Text style={[st.barTitulo, { color: colors.text }]} numberOfLines={1}>{actual}</Text>
        )}
        {accion}
      </View>
    </BarraFija>
  );
}

const st = StyleSheet.create({
  cab: { gap: 2, paddingBottom: 18 },
  cabBarra: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginLeft: -8, marginBottom: 6 },
  cabAccion: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  cabTitulo: { ...type.largeTitle, marginTop: 2 },
  cabTituloAncho: { fontSize: 40, lineHeight: 46, letterSpacing: -1.1 },
  cabSub: { fontSize: 15, lineHeight: 20, marginTop: 4, maxWidth: 760 },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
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
  barInner: { width: '100%', alignSelf: 'center', height: 58, flexDirection: 'row', alignItems: 'center', gap: 4 },
  barRuta: { flex: 1 },
  barTitulo: { flex: 1, minWidth: 0, fontSize: 17, fontWeight: '600', letterSpacing: -0.3, paddingHorizontal: 6 },
});
