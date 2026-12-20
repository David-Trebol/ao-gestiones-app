import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, RefreshControl, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ENTER_OFFSET, enterAnimation } from '@/constants/animation';
import { canvas, type } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { PAGE_MAX, useCollapsingTitle, usePageLayout } from '@/components/Page';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL } from '@/components/AppNav';
import Button from '@/components/Button';
import { Plus } from '@/components/icons';
import { BotonVolver, RutaFija, RutaLinea, nombreDe, tramosDe, useRuta, type Lugar, type Volver } from '@/components/home/Ruta';
import { setPedidosVista } from '@/hooks/usePedidosVista';

const GAP = 14;

/** Cuadrícula de carpetas: tantas columnas como quepan (mín. ~290 px por tarjeta, máx. 5) y la lista de pedidos según el ancho */
export function useCarpetasGrid() {
  const { width, pad } = usePageLayout();
  // Ancho útil real: ventana menos la barra lateral, con el máximo común y sin márgenes
  const navWidth = width >= NAV_FULL_MIN ? NAV_WIDTH_FULL : width >= NAV_SIDE_MIN ? NAV_WIDTH_COMPACT : 0;
  const innerWidth = Math.min(width - navWidth, PAGE_MAX) - pad * 2;
  const columns = Math.max(1, Math.min(5, Math.floor((innerWidth + GAP) / 304)));
  const itemWidth = Math.max(140, Math.floor((innerWidth - GAP * (columns - 1)) / columns));
  const useTable = width >= 1100; // igual que la lista del inicio
  return { itemWidth, useTable, twoCols: width >= 700 && !useTable };
}

export function CarpetasGrid({ children }: { children: React.ReactNode }) {
  return <View style={st.grid}>{children}</View>;
}

/** Cada carpeta aparece y sube unos píxeles, una detrás de otra */
export function AnimatedGridItem({ children, index, width }: { children: React.ReactNode; index: number; width: number }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(ENTER_OFFSET)).current;
  useEffect(() => {
    enterAnimation(opacity, translateY, index).start();
  }, [opacity, translateY, index]);
  return <Animated.View style={[st.gridItem, { width, opacity, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/**
 * Página de una carpeta de Pedidos (un año o una referencia de un año):
 * arriba «‹ adónde vuelve» y la acción; debajo la ruta («Pedidos › 2026 ›») encima del título grande.
 * Al bajar, la ruta se queda fija arriba en una barra de vidrio.
 */
export function CarpetaPagina({
  lugar,
  titulo,
  subtitulo,
  volver,
  onNuevo,
  children,
}: {
  lugar: Lugar;
  titulo: string;
  subtitulo?: string;
  volver: Volver;
  /** «Nuevo» pedido a la derecha (arriba y en la barra fija) */
  onNuevo?: () => void;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { content, width, short, mobile, bottomSpace } = usePageLayout();
  const { refresh } = useData();
  const { irA } = useRuta();
  // la barra fija aparece cuando «volver» y la ruta ya no se ven
  const { shown, scrollProps } = useCollapsingTitle(84);
  // Al volver de un pedido, la carpeta sigue donde estaba. Hace falta guardarlo: mientras el pedido está encima,
  // la carpeta queda oculta y el navegador pierde su posición (Chrome la devolvía al final de la lista).
  const scrollRef = useRef<ScrollView>(null);
  const offset = useRef(0);
  const focused = useRef(true);
  const onScroll = scrollProps.onScroll;
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (focused.current) offset.current = e.nativeEvent.contentOffset.y;
      onScroll(e);
    },
    [onScroll],
  );
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      const y = offset.current;
      let raf = 0;
      if (y > 0) {
        scrollRef.current?.scrollTo({ y, animated: false });
        raf = requestAnimationFrame(() => scrollRef.current?.scrollTo({ y, animated: false }));
      }
      return () => {
        focused.current = false;
        cancelAnimationFrame(raf);
      };
    }, []),
  );
  const [refreshing, setRefreshing] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(ENTER_OFFSET)).current;
  useEffect(() => {
    enterAnimation(fade, slide).start();
  }, [fade, slide]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  // tramos de arriba (sin el sitio actual, que es el título); subir hasta «Pedidos» desde una carpeta enseña los años
  const tramos = tramosDe(lugar).slice(0, -1);
  const onIr = useCallback(
    (l: Lugar) => {
      if (l.year == null) setPedidosVista('carpetas');
      irA(l);
    },
    [irA],
  );
  const wide = width >= 600 && !short;

  return (
    <View style={[st.container, { backgroundColor: canvas(colors) }]}>
      <RutaFija
        shown={shown}
        volver={volver}
        tramos={tramos}
        actual={nombreDe(lugar)}
        onIr={onIr}
        accion={
          onNuevo ? (
            // en móvil solo el «+», para que quepa la ruta
            <Button label={mobile ? undefined : 'Nuevo'} icon={Plus} variant="primary" onPress={onNuevo} disabled={!shown} accessibilityLabel="Nuevo pedido" testID="ruta-fija-nuevo" />
          ) : undefined
        }
      />
      <ScrollView
        ref={scrollRef}
        {...scrollProps}
        onScroll={handleScroll}
        style={st.scroll}
        contentContainerStyle={[content, { paddingBottom: bottomSpace }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        <View style={[st.top, { paddingTop: insets.top + (short ? 4 : 10) }]}>
          <View style={st.topBar}>
            <BotonVolver volver={volver} testID="carpeta-volver" />
            {!!onNuevo && (
              <View style={st.actions}>
                <Button label="Nuevo" icon={Plus} variant="primary" onPress={onNuevo} accessibilityLabel="Nuevo pedido" testID="carpeta-nuevo" />
              </View>
            )}
          </View>
          <RutaLinea tramos={tramos} onIr={onIr} />
          <Text
            style={[st.title, { color: colors.text }, wide && st.titleWide, short && { fontSize: 24, lineHeight: 30 }]}
            accessibilityRole="header"
            numberOfLines={2}
            testID="carpeta-titulo"
          >
            {titulo}
          </Text>
          {!!subtitulo && (
            <Text style={[st.subtitle, { color: colors.textSecondary }]} numberOfLines={2} testID="carpeta-subtitulo">
              {subtitulo}
            </Text>
          )}
        </View>
        <Animated.View style={{ opacity: fade, transform: [{ translateY: slide }] }}>{children}</Animated.View>
      </ScrollView>
    </View>
  );
}

/** Mientras cargan los datos */
export function CarpetaCargando() {
  const { colors } = useTheme();
  return (
    <View style={[st.center, { backgroundColor: colors.background }]}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[st.loadingText, { color: colors.textSecondary }]}>Cargando…</Text>
    </View>
  );
}

/** Si no se pudieron cargar los datos */
export function CarpetaError({ message }: { message: string }) {
  const { colors } = useTheme();
  const { refresh } = useData();
  return (
    <View style={[st.center, { backgroundColor: colors.background, padding: 24 }]}>
      <Text style={[st.loadingText, { color: colors.text, fontWeight: '700', fontSize: 16 }]}>No se pudieron cargar los datos</Text>
      <Text style={[st.loadingText, { color: colors.textSecondary, textAlign: 'center' }]}>{message}</Text>
      <Button label="Reintentar" variant="primary" onPress={() => void refresh()} testID="retry-load" style={{ marginTop: 8 }} />
    </View>
  );
}

const st = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  top: { gap: 2, paddingBottom: 18 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginLeft: -8, marginBottom: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  title: { ...type.largeTitle, marginTop: 2 },
  titleWide: { fontSize: 40, lineHeight: 46, letterSpacing: -1.1 },
  subtitle: { fontSize: 15, lineHeight: 20, marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  gridItem: { flexDirection: 'row' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, ...type.callout },
});
