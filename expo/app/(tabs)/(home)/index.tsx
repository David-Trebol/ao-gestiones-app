import React, { useState, useCallback, useRef, useEffect } from 'react';
import { ENTER_OFFSET, NATIVE_DRIVER, enterAnimation } from '@/constants/animation';
import { radius, type, webInputReset , canvas } from '@/constants/theme';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Modal,
  TextInput,
  Animated,
  Easing,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Plus } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import FolderTile from '@/components/home/FolderTile';
import EmptyState from '@/components/EmptyState';
import SectionHeader from '@/components/SectionHeader';
import * as Haptics from 'expo-haptics';
import OrdersDashboard from '@/components/home/OrdersDashboard';
import { CompactTitleBar, PageHeader, useCollapsingTitle, usePageLayout } from '@/components/Page';
import Button from '@/components/Button';
import { plural } from '@/utils/text';
import { AnimatedGridItem, CarpetasGrid, useCarpetasGrid } from '@/components/home/Carpetas';
import { hrefDe } from '@/components/home/Ruta';
import { setPedidosVista, usePedidosVista, type PedidosVista } from '@/hooks/usePedidosVista';

/**
 * Pedidos: «Resumen y lista» o «Por año y referencia». En la segunda, aquí solo se ven los años;
 * cada año y cada referencia es una página propia (/pedidos/2026, /pedidos/2026/ESP), como carpetas de un explorador.
 */
export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { width, content, mobile, bottomSpace } = usePageLayout();
  // ancho del control segmentado (para la pastilla que se desliza)
  const [segW, setSegW] = useState(0);
  const { shown: compactShown, scrollProps } = useCollapsingTitle();
  const { itemWidth } = useCarpetasGrid();

  const {
    orders,
    manufacturers,
    years,
    isLoading,
    loadError,
    refresh,
    getOrdersByYear,
    getManufacturersForYear,
    addYear,
    duplicateOrders,
  } = useData();

  // Vista elegida: se recuerda también al recargar
  const mode = usePedidosVista();
  const setMode = (m: PedidosVista) => setPedidosVista(m);
  const [refreshing, setRefreshing] = useState(false);
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [yearInput, setYearInput] = useState(String(new Date().getFullYear()));

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(ENTER_OFFSET)).current;
  const modalScale = useRef(new Animated.Value(0.7)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const modalSlide = useRef(new Animated.Value(40)).current;

  // Entrada suave y corta (estilo Apple): aparece y sube unos píxeles
  useEffect(() => {
    enterAnimation(fadeAnim, slideAnim).start();
  }, [fadeAnim, slideAnim]);

  useEffect(() => {
    if (yearModalOpen) {
      modalScale.setValue(0.7);
      modalOpacity.setValue(0);
      modalSlide.setValue(40);
      Animated.parallel([
        Animated.spring(modalScale, { toValue: 1, friction: 5, tension: 70, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(modalOpacity, { toValue: 1, duration: 250, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE_DRIVER }),
        Animated.spring(modalSlide, { toValue: 0, friction: 6, tension: 60, useNativeDriver: NATIVE_DRIVER }),
      ]).start();
    }
  }, [modalOpacity, modalScale, modalSlide, yearModalOpen]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  const navigateToYear = useCallback((year: number) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(hrefDe({ year }) as never);
  }, [router]);

  // Enlaces de antes del 20/12/2026 («/?year=2026&ref=<id>&order=<id>&t=…», los del Buscador): llevan a la carpeta
  // o al pedido de ahora. Solo los que traen «t»: al recargar dentro de una carpeta, Pedidos (que queda debajo)
  // recibe también «year» y «ref», y eso no es un enlace antiguo.
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ year?: string; ref?: string; order?: string; t?: string }>();
  // el último enlace atendido (por su «t»), y el salto pendiente, que se anula si Pedidos se cierra antes
  const oldLinkDone = useRef<string | null>(null);
  const oldLinkTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(oldLinkTimer.current), []);
  useEffect(() => {
    if (!params.t || oldLinkDone.current === params.t || (!params.year && !params.order)) return;
    // la referencia aún no ha cargado: se espera a tenerla
    if (params.ref && !params.order && !manufacturers.length) return;
    oldLinkDone.current = params.t;
    const y = Number(params.year);
    const code = params.ref ? manufacturers.find(x => x.id === params.ref)?.code : undefined;
    const target = params.order
      ? `/order-detail?orderId=${encodeURIComponent(params.order)}`
      : Number.isInteger(y)
        ? hrefDe({ year: y, code, id: params.ref })
        : null;
    navigation.setParams({ year: undefined, ref: undefined, order: undefined, t: undefined } as never);
    if (!target) return;
    if (!params.order) setPedidosVista('carpetas');
    clearTimeout(oldLinkTimer.current);
    oldLinkTimer.current = setTimeout(() => router.push(target as never), 0);
  }, [params.t, params.year, params.ref, params.order, manufacturers, router, navigation]);

  // Esos parámetros heredados se quitan al volver a Pedidos, para que la dirección quede en «/»
  const paramsRef = useRef<Record<string, unknown>>(params);
  paramsRef.current = params;
  useFocusEffect(
    useCallback(() => {
      const extra = Object.keys(paramsRef.current).filter(k => paramsRef.current[k] != null);
      if (paramsRef.current.t || !extra.length) return;
      navigation.setParams(Object.fromEntries(extra.map(k => [k, undefined])) as never);
    }, [navigation]),
  );

  const handleAddYear = useCallback(() => {
    setYearInput(String(new Date().getFullYear()));
    setYearModalOpen(true);
  }, []);

  // «Año + pedidos» no se lanza dos veces a la vez (doble pulsación)
  const duplicatingRef = useRef(false);
  const handleDuplicateYear = useCallback((year: number) => {
    const nextYear = year + 1;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const copyOrders = async () => {
      if (duplicatingRef.current) return;
      duplicatingRef.current = true;
      const yearOrders = getOrdersByYear(year);
      try {
        await addYear(nextYear);
        const count = await duplicateOrders(yearOrders.map(o => o.id), nextYear);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert('Año duplicado', `${count === 1 ? 'Se ha copiado 1 pedido' : `Se han copiado ${count} pedidos`} al año ${nextYear} (como pendientes).`);
      } catch (e) {
        Alert.alert('Duplicado incompleto', `${(e as Error).message}\nRevisa el año ${nextYear}: algunos pedidos pueden haberse copiado.`);
      } finally {
        duplicatingRef.current = false;
      }
    };
    Alert.alert(
      `Duplicar año ${year}`,
      `¿Quieres crear el año ${nextYear} con una copia de los pedidos de ${year}?`,
      [
        { text: 'Solo año', onPress: async () => {
          try {
            const added = await addYear(nextYear);
            if (!added) Alert.alert('El año ya existe', `El año ${nextYear} ya estaba creado.`);
            else void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } catch (e) {
            Alert.alert('No se pudo crear el año', (e as Error).message);
          }
        }},
        { text: 'Año + pedidos', style: 'default', onPress: () => {
          // Si el año siguiente ya tiene pedidos, copiarlos otra vez los dejaría repetidos: se avisa antes
          const already = getOrdersByYear(nextYear).length;
          if (already > 0) {
            Alert.alert(
              `El año ${nextYear} ya tiene pedidos`,
              `${nextYear} ya tiene ${plural(already, 'pedido')}. Si sigues, se volverán a copiar los pedidos de ${year} (${getOrdersByYear(year).length}) y pueden quedar repetidos.`,
              [
                { text: 'Cancelar', style: 'cancel' },
                { text: 'Copiar igualmente', style: 'destructive', onPress: () => void copyOrders() },
              ],
            );
            return;
          }
          void copyOrders();
        }},
        { text: 'Cancelar', style: 'cancel' },
      ]
    );
  }, [addYear, getOrdersByYear, duplicateOrders]);

  const confirmAddYear = useCallback(async () => {
    const text = yearInput.trim();
    const year = Number(text);
    if (!/^\d{4}$/.test(text) || year < 2000 || year > 2100) {
      Alert.alert('Año no válido', 'Escribe un año de cuatro cifras, entre 2000 y 2100.');
      return;
    }
    try {
      const added = await addYear(year);
      if (!added) {
        Alert.alert('El año ya existe', `El año ${year} ya estaba creado.`);
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      setYearModalOpen(false);
    } catch (e) {
      Alert.alert('No se pudo añadir el año', (e as Error).message);
    }
  }, [yearInput, addYear]);

  if (isLoading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Cargando…</Text>
      </View>
    );
  }

  if (loadError && orders.length === 0 && years.length === 0) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background, padding: 24 }]}>
        <Text style={[styles.loadingText, { color: colors.text, fontWeight: '700', fontSize: 16 }]}>No se pudieron cargar los datos</Text>
        <Text style={[styles.loadingText, { color: colors.textSecondary, textAlign: 'center' }]}>{loadError}</Text>
        <Button label="Reintentar" variant="primary" onPress={() => void refresh()} testID="retry-load" style={{ marginTop: 8 }} />
      </View>
    );
  }

  const allYearSet = new Set([
    ...years,
    ...orders.map(o => o.year),
  ]);
  const allYears = Array.from(allYearSet).sort((a, b) => b - a);

  const renderYearsView = () => {
    if (allYears.length === 0) {
      return (
        <EmptyState
          title="No hay años creados"
          description="Crea tu primer año para comenzar a gestionar pedidos"
          actionLabel="Añadir Año"
          onAction={handleAddYear}
        />
      );
    }

    return (
      <>
        <SectionHeader
          title="Años"
          subtitle="Elige un año para ver sus referencias y pedidos"
          actionLabel="Añadir año"
          onAction={handleAddYear}
          secondary
        />
        <CarpetasGrid>
          {allYears.map((year, index) => {
            const yearOrders = getOrdersByYear(year);
            const manufacturersForYear = getManufacturersForYear(year);

            return (
              <AnimatedGridItem key={year} index={index} width={itemWidth}>
                <FolderTile
                  kind="year"
                  title={String(year)}
                  orders={yearOrders}
                  extraLabel="Referencias"
                  extraValue={String(manufacturersForYear.length)}
                  onPress={() => navigateToYear(year)}
                  onDuplicate={() => handleDuplicateYear(year)}
                  testID={`year-folder-${year}`}
                />
              </AnimatedGridItem>
            );
          })}
        </CarpetasGrid>
      </>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: canvas(colors) }]}>
      <CompactTitleBar title="Pedidos" shown={compactShown} />
      <ScrollView
        {...scrollProps}
        style={styles.scrollView}
        contentContainerStyle={[content, styles.scrollContent, { paddingBottom: bottomSpace }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        <PageHeader
          title="Pedidos"
          actions={
            mobile ? (
              <Button
                label="Nuevo"
                icon={Plus}
                variant="primary"
                onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); router.push('/order-form' as any); }}
                accessibilityLabel="Nuevo pedido"
                testID="header-new-order"
              />
            ) : undefined
          }
        />
        <View style={[styles.modeRow, mobile && { marginBottom: 12 }]}>
          {/* Control segmentado: la pastilla blanca se desliza a la opción elegida */}
          <View style={[styles.segment, { backgroundColor: colors.fill }]} accessibilityRole="tablist" onLayout={e => setSegW(e.nativeEvent.layout.width)}>
            {segW > 0 && (
              <View
                pointerEvents="none"
                style={[
                  styles.segThumb,
                  { width: (segW - 6) / 2, backgroundColor: isDark ? '#636366' : '#FFFFFF', transform: [{ translateX: mode === 'carpetas' ? (segW - 6) / 2 : 0 }] },
                  Platform.OS === 'web' && ({ transitionProperty: 'transform', transitionDuration: '450ms', transitionTimingFunction: 'cubic-bezier(0.34, 1.3, 0.5, 1)' } as any),
                ]}
              />
            )}
            {(['lista', 'carpetas'] as const).map(m => (
              <Pressable
                key={m}
                onPress={() => setMode(m)}
                style={[styles.segBtn, width < 360 && { paddingHorizontal: 6 }, segW === 0 && mode === m && [styles.segOn, { backgroundColor: isDark ? '#636366' : colors.surface }]]}
                accessibilityRole="tab"
                aria-selected={mode === m}
                testID={`home-mode-${m}`}
              >
                <Text style={[styles.segText, width < 360 && { fontSize: 13, letterSpacing: -0.2 }, { color: colors.text }, mode === m && { fontWeight: '600' }]} numberOfLines={1}>{m === 'lista' ? 'Resumen y lista' : 'Por año y referencia'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
          {mode === 'lista' ? <OrdersDashboard /> : renderYearsView()}
        </Animated.View>
      </ScrollView>

      <Modal visible={yearModalOpen} transparent animationType="none" onRequestClose={() => setYearModalOpen(false)}>
        <Animated.View style={[styles.modalOverlay, { backgroundColor: colors.overlay, opacity: modalOpacity }]}>
          <Animated.View style={[styles.modalContent, { backgroundColor: colors.surface, transform: [{ scale: modalScale }, { translateY: modalSlide }] }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Añadir año</Text>
            <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>Introduce el año que quieres crear:</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }]}
              value={yearInput}
              onChangeText={setYearInput}
              keyboardType="numeric"
              placeholder="Ej.: 2026"
              returnKeyType="done"
              onSubmitEditing={() => void confirmAddYear()}
              placeholderTextColor={colors.textTertiary}
              maxLength={4}
              selectTextOnFocus
              autoFocus
              testID="year-input"
            />
            <View style={[styles.modalActions, { borderTopColor: colors.divider }]}>
              <Pressable style={({ pressed }) => [styles.modalCancelBtn, { borderColor: colors.border, opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] }]} onPress={() => setYearModalOpen(false)} accessibilityRole="button">
                <Text style={[styles.modalCancelText, { color: colors.textSecondary }]}>Cancelar</Text>
              </Pressable>
              <Pressable style={({ pressed }) => [styles.modalConfirmBtn, { backgroundColor: colors.primaryFill, transform: [{ scale: pressed ? 0.9 : 1 }] }]} onPress={confirmAddYear} accessibilityRole="button" testID="year-confirm">
                <Text style={[styles.modalConfirmText, { color: colors.onPrimary }]}>Añadir</Text>
              </Pressable>
            </View>
          </Animated.View>
        </Animated.View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    ...type.callout,
  },
  scrollView: {
    flex: 1,
  },
  modeRow: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    width: '100%',
    maxWidth: 420,
  },
  segThumb: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: 9,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 3px 8px rgba(0,0,0,0.12), 0 1px 1px rgba(0,0,0,0.04)' } as any) : { elevation: 1 }),
  },
  segBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segOn: {
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 3px 8px rgba(0,0,0,0.12)' } as any) : { elevation: 1 }),
  },
  segText: {
    fontSize: 14,
    fontWeight: '500' as const,
    letterSpacing: -0.15,
  },
  scrollContent: {
    paddingBottom: 48,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' } as any) : {}),
  },
  modalContent: {
    width: '100%',
    maxWidth: 380,
    borderRadius: radius.xl,
    padding: 22,
  },
  modalTitle: {
    ...type.title3,
    marginBottom: 6,
  },
  modalSubtitle: {
    ...type.subhead,
    marginBottom: 16,
  },
  modalInput: {
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 22,
    fontWeight: '600' as const,
    textAlign: 'center' as const,
    letterSpacing: 1,
    borderWidth: 1,
    marginBottom: 18,
    ...webInputReset,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
    borderWidth: 1,
  },
  modalCancelText: {
    fontSize: 16,
    fontWeight: '600' as const,
  },
  modalConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  modalConfirmText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600' as const,
  },
});
