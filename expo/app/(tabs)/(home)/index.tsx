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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, Plus } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import FolderTile from '@/components/home/FolderTile';
import EmptyState from '@/components/EmptyState';
import SectionHeader from '@/components/SectionHeader';
import { NavigationView, Manufacturer, Order } from '@/types';
import * as Haptics from 'expo-haptics';
import OrdersDashboard, { OrderCards, OrderTable } from '@/components/home/OrdersDashboard';
import { CompactTitleBar, PageHeader, PAGE_MAX, useCollapsingTitle, usePageLayout } from '@/components/Page';
import Button from '@/components/Button';
import { sortByReferenceDesc } from '@/utils/references';
import { plural } from '@/utils/text';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL } from '@/components/AppNav';

// Vista elegida (se conserva al volver de un pedido)
let savedMode: 'lista' | 'carpetas' = 'lista';

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { width, pad, content, mobile, bottomSpace } = usePageLayout();
  // ancho del control segmentado (para la pastilla que se desliza)
  const [segW, setSegW] = useState(0);
  const { shown: compactShown, scrollProps } = useCollapsingTitle();
  // Ancho útil real: ventana menos la barra lateral, con el máximo común y sin márgenes
  const navWidth = width >= NAV_FULL_MIN ? NAV_WIDTH_FULL : width >= NAV_SIDE_MIN ? NAV_WIDTH_COMPACT : 0;
  const innerWidth = Math.min(width - navWidth, PAGE_MAX) - pad * 2;
  // Tantas columnas como quepan con un mínimo de 240 px por tarjeta (máx. 6)
  const gridColumns = Math.max(1, Math.min(5, Math.floor((innerWidth + 14) / 304)));
  const useTable = width >= 1100; // igual que la lista del inicio
  const twoCols = width >= 700 && !useTable;

  const {
    orders,
    manufacturers,
    years,
    isLoading,
    loadError,
    refresh,
    getOrdersByYear,
    getManufacturersForYear,
    getOrdersByManufacturerAndYear,
    addYear,
    duplicateOrders,
  } = useData();

  const [mode, setModeState] = useState<'lista' | 'carpetas'>(savedMode);
  const setMode = (m: 'lista' | 'carpetas') => {
    savedMode = m;
    setModeState(m);
  };
  const [currentView, setCurrentView] = useState<NavigationView>('years');
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedManufacturer, setSelectedManufacturer] = useState<Manufacturer | null>(null);
  // Una carpeta puede tener cientos de pedidos: se pintan de 50 en 50 para que la pantalla vaya fluida
  const [folderShown, setFolderShown] = useState(50);
  useEffect(() => setFolderShown(50), [selectedManufacturer?.id, selectedYear]);
  const [refreshing, setRefreshing] = useState(false);
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [yearInput, setYearInput] = useState(String(new Date().getFullYear()));

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(ENTER_OFFSET)).current;
  const modalScale = useRef(new Animated.Value(0.7)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const modalSlide = useRef(new Animated.Value(40)).current;
  const titleScale = useRef(new Animated.Value(0.8)).current;

  // Entrada suave y corta (estilo Apple): aparece y sube unos píxeles
  useEffect(() => {
    titleScale.setValue(1);
    enterAnimation(fadeAnim, slideAnim).start();
  }, [fadeAnim, slideAnim, titleScale]);

  const animateViewChange = useCallback(() => {
    fadeAnim.setValue(0);
    slideAnim.setValue(ENTER_OFFSET);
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
    setSelectedYear(year);
    setSelectedManufacturer(null);
    setCurrentView('manufacturers');
    animateViewChange();
  }, [animateViewChange]);

  const navigateToManufacturer = useCallback((manufacturer: Manufacturer) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedManufacturer(manufacturer);
    setCurrentView('orders');
    animateViewChange();
  }, [animateViewChange]);

  // Desde el Buscador: «/?year=2026&ref=<referencia>&order=<pedido>&t=…» abre «Por año y referencia» en ese año y
  // esa referencia y, si viene un pedido, su ficha encima (al volver, queda la lista de esa referencia en ese año).
  const params = useLocalSearchParams<{ year?: string; ref?: string; order?: string; t?: string }>();
  const handledJump = useRef<string | null>(null);
  useEffect(() => {
    const key = params.t ?? null;
    if (!key || !params.year || handledJump.current === key) return;
    const y = Number(params.year);
    if (!Number.isFinite(y)) return;
    const m = params.ref ? manufacturers.find(x => x.id === params.ref) ?? null : null;
    // la referencia aún no ha cargado: se espera a tenerla
    if (params.ref && !m && !manufacturers.length) return;
    handledJump.current = key;
    setMode('carpetas');
    setSelectedYear(y);
    setSelectedManufacturer(m);
    setCurrentView(m ? 'orders' : 'manufacturers');
    animateViewChange();
    const orderId = params.order;
    // Se espera un momento: al llegar desde otra pestaña, el navegador aún está moviendo su historial y, si la ficha
    // se abre a la vez, «atrás» del navegador se salía de Pedidos. Primero se limpia la dirección y después la ficha.
    setTimeout(() => {
      router.setParams({ year: undefined, ref: undefined, order: undefined, t: undefined });
      if (orderId) setTimeout(() => router.push(`/order-detail?orderId=${encodeURIComponent(orderId)}` as never), 0);
    }, 150);
  }, [params.t, params.year, params.ref, params.order, manufacturers, router, animateViewChange]);

  const navigateToOrder = useCallback((order: Order) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(`/order-detail?orderId=${encodeURIComponent(order.id)}` as any);
  }, [router]);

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

  const gridGap = 14;
  const totalGapWidth = gridGap * (gridColumns - 1);
  const gridItemWidth = Math.max(140, Math.floor((innerWidth - totalGapWidth) / gridColumns));

  const renderBreadcrumbs = () => {
    if (currentView === 'years') return null;

    return (
      <View style={styles.breadcrumbs} accessibilityLabel="Ruta">
        <Pressable onPress={() => { setCurrentView('years'); setSelectedYear(null); setSelectedManufacturer(null); animateViewChange(); }} style={styles.breadcrumbItem} accessibilityRole="link" testID="crumb-years">
          <Text style={[styles.breadcrumbText, { color: colors.primary }]}>Años</Text>
        </Pressable>

        {selectedYear !== null && (
          <>
            <ChevronRight size={15} color={colors.textSecondary} />
            <Pressable
              onPress={() => { setCurrentView('manufacturers'); setSelectedManufacturer(null); animateViewChange(); }}
              style={styles.breadcrumbItem}
              accessibilityRole="link"
              testID="crumb-year"
            >
              <Text style={[styles.breadcrumbText, { color: currentView === 'manufacturers' ? colors.text : colors.primary }, currentView === 'manufacturers' && styles.breadcrumbActiveFW]}>
                {selectedYear}
              </Text>
            </Pressable>
          </>
        )}

        {selectedManufacturer && (
          <>
            <ChevronRight size={15} color={colors.textSecondary} />
            <Text style={[styles.breadcrumbText, styles.breadcrumbActiveFW, { color: colors.text }]} numberOfLines={1}>
              {selectedManufacturer.name}
            </Text>
          </>
        )}
      </View>
    );
  };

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
        <Animated.View style={{ transform: [{ scale: titleScale }] }}>
          <SectionHeader
            title="Años"
            subtitle="Elige un año para ver sus referencias y pedidos"
            actionLabel="Añadir año"
            onAction={handleAddYear}
            secondary
          />
        </Animated.View>
        <View style={styles.grid}>
          {allYears.map((year, index) => {
            const yearOrders = getOrdersByYear(year);
            const manufacturersForYear = getManufacturersForYear(year);

            return (
              <AnimatedGridItem key={year} index={index} width={gridItemWidth}>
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
        </View>
      </>
    );
  };

  const renderManufacturersView = () => {
    if (selectedYear === null) return null;
    const manufacturersForYear = getManufacturersForYear(selectedYear);
    const yearOrders = getOrdersByYear(selectedYear);

    if (manufacturersForYear.length === 0) {
      return (
        <EmptyState
          title={`No hay referencias de pedido en ${selectedYear}`}
          description="Añade una referencia a este año desde «Referencias de pedido»"
        />
      );
    }

    return (
      <>
        <SectionHeader
          title={String(selectedYear)}
          subtitle="Elige una referencia para ver sus pedidos"
        />
        <View style={styles.grid}>
          {manufacturersForYear.map((manufacturer, index) => {
            const mfOrders = yearOrders.filter(o => o.manufacturer_id === manufacturer.id);

            return (
              <AnimatedGridItem key={manufacturer.id} index={index} width={gridItemWidth}>
                <FolderTile
                  kind="manufacturer"
                  title={manufacturer.name}
                  code={manufacturer.code}
                  orders={mfOrders}
                  onPress={() => navigateToManufacturer(manufacturer)}
                  testID={`manufacturer-folder-${manufacturer.code}`}
                />
              </AnimatedGridItem>
            );
          })}
        </View>
      </>
    );
  };

  const renderOrdersView = () => {
    if (selectedYear === null || selectedManufacturer === null) return null;
    const filteredOrders = sortByReferenceDesc(getOrdersByManufacturerAndYear(selectedManufacturer.id, selectedYear));

    if (filteredOrders.length === 0) {
      return (
        <EmptyState
          title="No hay pedidos"
          description="No se encontraron pedidos con esta referencia"
          actionLabel="Nuevo Pedido"
          onAction={() => router.push(`/order-form?manufacturerId=${encodeURIComponent(selectedManufacturer.id)}&year=${selectedYear}` as any)}
        />
      );
    }

    return (
      <>
        <SectionHeader
          title={selectedManufacturer.name}
          subtitle={`${filteredOrders.length} ${filteredOrders.length === 1 ? 'pedido' : 'pedidos'} en ${selectedYear}`}
          actionLabel="Nuevo"
          onAction={() => router.push(`/order-form?manufacturerId=${encodeURIComponent(selectedManufacturer.id)}&year=${selectedYear}` as any)}
        />
        {useTable ? (
          <OrderTable orders={filteredOrders.slice(0, folderShown)} onOpen={navigateToOrder} />
        ) : (
          <OrderCards orders={filteredOrders.slice(0, folderShown)} onOpen={navigateToOrder} twoCols={twoCols} />
        )}
        {filteredOrders.length > folderShown && (
          <Pressable onPress={() => setFolderShown(n => n + 50)} style={({ pressed }) => [styles.moreBtn, { opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button" testID="folder-more">
            <Text style={[styles.moreText, { color: colors.primaryOnTint }]}>
              Mostrar más ({folderShown} de {filteredOrders.length})
            </Text>
          </Pressable>
        )}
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
            mobile && !(mode === 'carpetas' && currentView === 'orders') ? (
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
                onPress={() => {
                  setMode(m);
                  if (m === 'lista') { setCurrentView('years'); setSelectedYear(null); setSelectedManufacturer(null); }
                }}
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
        {mode === 'carpetas' && renderBreadcrumbs()}
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
          {currentView === 'years' && mode === 'lista' && <OrdersDashboard />}
          {currentView === 'years' && mode === 'carpetas' && renderYearsView()}
          {mode === 'carpetas' && currentView === 'manufacturers' && renderManufacturersView()}
          {mode === 'carpetas' && currentView === 'orders' && renderOrdersView()}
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

function AnimatedGridItem({ children, index, width }: { children: React.ReactNode; index: number; width: number }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(ENTER_OFFSET)).current;

  useEffect(() => {
    enterAnimation(opacity, translateY, index).start();
  }, [opacity, translateY, index]);

  return (
    <Animated.View style={[styles.gridItem, { width, opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  moreBtn: { alignSelf: 'center', marginTop: 12, minHeight: 44, paddingHorizontal: 18, justifyContent: 'center' },
  moreText: { fontSize: 14, fontWeight: '600' },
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
  breadcrumbs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 4,
    marginBottom: 2,
    flexWrap: 'wrap',
  },
  breadcrumbItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 4,
  },
  breadcrumbText: {
    fontSize: 15,
    letterSpacing: -0.2,
  },
  breadcrumbActiveFW: {
    fontWeight: '500' as const,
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  gridItem: { flexDirection: 'row' },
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
