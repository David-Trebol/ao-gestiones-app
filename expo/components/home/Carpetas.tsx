import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, RefreshControl, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ENTER_OFFSET, enterAnimation } from '@/constants/animation';
import { canvas, type } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { useCollapsingTitle, usePageLayout, useRejilla } from '@/components/Page';
import Button from '@/components/Button';
import BotonNuevo from '@/components/BotonNuevo';
import { CabeceraDetalle, RutaFija, nombreDe, tramosDe, useRuta, type Lugar, type Volver } from '@/components/home/Ruta';
import { setPedidosVista } from '@/hooks/usePedidosVista';

const GAP = 14;

/** Cuadrícula de carpetas (la rejilla común, con hasta 5 columnas de 290 px o más) y la lista de pedidos según el ancho */
export function useCarpetasGrid() {
  const { width } = usePageLayout();
  const { itemWidth } = useRejilla({ min: 290, max: 5, gap: GAP });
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
 * Página de una carpeta de Pedidos (un año o una referencia de un año), con la cabecera de detalle:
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
  const { content, mobile, bottomSpace } = usePageLayout();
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

  return (
    <View style={[st.container, { backgroundColor: canvas(colors) }]}>
      <RutaFija
        shown={shown}
        volver={volver}
        tramos={tramos}
        actual={nombreDe(lugar)}
        onIr={onIr}
        accion={
          // en móvil solo el «+», para que quepa la ruta
          onNuevo ? <BotonNuevo que="pedido" onPress={onNuevo} soloIcono={mobile} testID="ruta-fija-nuevo" /> : undefined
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
        <CabeceraDetalle
          volver={volver}
          accion={onNuevo ? <BotonNuevo que="pedido" onPress={onNuevo} testID="carpeta-nuevo" /> : undefined}
          tramos={tramos}
          onIr={onIr}
          titulo={titulo}
          subtitulo={subtitulo}
          testID="carpeta"
        />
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  gridItem: { flexDirection: 'row' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, ...type.callout },
});
