import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View, ViewStyle, useWindowDimensions } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useRouter, usePathname } from 'expo-router';
import { StackActions } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChartColumn, Factory, FolderOpen, Plus, Search, Settings, Tags } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { liquidGlass } from '@/constants/theme';
import { enter } from '@/constants/motion';

const LOGO = require('@/assets/images/logo.png');

/** Transición del indicador de la pestaña activa: se desliza con un pequeño rebote */
const slide = (Platform.OS === 'web'
  ? { transitionProperty: 'transform, height, width', transitionDuration: '480ms', transitionTimingFunction: 'cubic-bezier(0.34, 1.3, 0.64, 1)' }
  : {}) as ViewStyle;

/** Ancho desde el que la navegación pasa a ser lateral */
export const NAV_SIDE_MIN = 768;
/** Ancho desde el que la barra lateral muestra textos */
export const NAV_FULL_MIN = 1200;
/** Ancho de la barra lateral (con textos / solo iconos) */
export const NAV_WIDTH_FULL = 248;
export const NAV_WIDTH_COMPACT = 84;
/** Espacio que ocupa la barra flotante de móvil (para que el final de las listas no quede debajo) */
export const TAB_BAR_SPACE = 96;

const ITEMS = [
  // Colores de la marca Alpha Omega: naranja, azul acero y gris pizarra
  { name: '(home)', label: 'Pedidos', Icon: FolderOpen, tint: '#FF8718', admin: false },
  { name: 'manufacturers', label: 'Referencias', Icon: Tags, tint: '#3F6E92', admin: false },
  { name: 'suppliers', label: 'Fabricantes', Icon: Factory, tint: '#0F8B8D', admin: false },
  // Gráficos de facturación: solo administradores (decisión del propietario, 16/12/2026)
  { name: 'graficos', label: 'Gráficos', Icon: ChartColumn, tint: '#2A6FB8', admin: true },
  { name: 'settings', label: 'Ajustes', Icon: Settings, tint: '#5B6B73', admin: false },
  // Buscador único: encuentra pedidos, clientes, productos, referencias, fabricantes y años (16/12/2026)
  { name: 'buscador', label: 'Buscador', Icon: Search, tint: '#6B5BB5', admin: false },
] as const;

const web = Platform.OS === 'web';
const pointer = web ? ({ cursor: 'pointer' } as ViewStyle) : null;

/** Icono de la app: degradado de color, como el icono de una app de Apple */
export function AppIcon({ size = 34 }: { size?: number }) {
  // Logo de AO Gestiones (el mismo que el icono de la web y del móvil)
  return (
    <Image
      source={LOGO}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

/** Icono en un cuadrado de color (como los de Ajustes de iOS y la barra lateral de macOS) */
export function TintChip({ Icon, tint, size = 28 }: { Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>; tint: string; size?: number }) {
  return (
    <View style={[styles.chip, { width: size, height: size, borderRadius: size * 0.27, backgroundColor: tint }]}>
      <Icon size={size * 0.58} color="#FFFFFF" strokeWidth={2.2} />
    </View>
  );
}

/**
 * Navegación principal con el lenguaje de Apple:
 * - ordenador (≥ 1200 px): barra lateral translúcida de macOS, con iconos de colores y «Nuevo pedido»
 * - tablet (768–1199 px): la misma barra, solo con iconos
 * - móvil: barra de pestañas flotante de vidrio (se oculta en el formulario, que tiene su barra de guardar)
 */
export default function AppNav({ state, navigation }: BottomTabBarProps) {
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { currentUser, isAdmin } = useAuth();
  const items = ITEMS.filter(i => !i.admin || isAdmin);
  const side = width >= NAV_SIDE_MIN;
  const full = width >= NAV_FULL_MIN;
  const { height } = useWindowDimensions();
  // Pantallas bajas (móvil en horizontal o ventana baja): todo más junto y, si no cabe (menos de 420 px de alto, o de
  // 400 con la barra ancha), sin el bloque del usuario, que solo informa (el perfil está en Ajustes). Antes, en
  // 844×390, la inicial del usuario tapaba «Ajustes».
  const low = height < 460;
  // Si las pestañas no caben a lo alto, se va quitando por orden: el bloque del usuario (solo informa; el perfil está
  // en Ajustes), el logo y, por último, los nombres bajo los iconos (siguen en la etiqueta de accesibilidad).
  // Se parte de una estimación y, si aun así la última pestaña se sale, se baja otro paso (medido en pantalla).
  const estimate = (low ? 128 : 168) + items.length * (full ? 48 : low ? 46 : 66) + 62;
  const room = height - 20;
  const startLevel = estimate <= room ? 0 : estimate - 62 <= room ? 1 : estimate - 62 - (low ? 48 : 60) <= room ? 2 : 3;
  const [fitLevel, setFitLevel] = useState(startLevel);
  // al cambiar el alto (girar la tablet, cambiar el tamaño de la ventana) se vuelve a empezar desde la estimación
  useEffect(() => setFitLevel(startLevel), [startLevel, height]);
  const showUser = fitLevel < 1;
  const showBrand = fitLevel < 2;
  const tight = !full && fitLevel >= 3;

  const go = (name: string) => {
    const route = state.routes.find(r => r.name === name);
    if (!route) return;
    const focused = state.routes[state.index]?.key === route.key;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (event.defaultPrevented) return;
    // «Pedidos» siempre lleva a la lista: si dentro quedó abierto un pedido o el formulario, se cierran
    // (antes, al volver desde otra sección o pulsar «Pedidos» con un pedido abierto, seguía el pedido).
    const nested = route.state as { key?: string; index?: number } | undefined;
    if (name === '(home)' && nested?.key && (nested.index ?? 0) > 0) {
      navigation.dispatch({ ...StackActions.popToTop(), target: nested.key });
      if (!focused) navigation.navigate(route.name);
      return;
    }
    if (focused && name === '(home)' && pathname !== '/') router.replace('/');
    else if (!focused) navigation.navigate(route.name, route.params);
  };
  const isActive = (name: string) => state.routes[state.index]?.name === name;
  const activeIdx = items.findIndex(i => isActive(i.name));
  // medidas para el indicador que se desliza entre pestañas
  const [barW, setBarW] = useState(0);
  const [rows, setRows] = useState<{ y: number; h: number }[]>([]);
  const [itemsBoxH, setItemsBoxH] = useState(0);
  // cada medida nueva de la barra lateral; el paso siguiente solo se decide con medidas frescas, no con las de antes
  const [measureTick, setMeasureTick] = useState(0);
  const handledTick = useRef(-1);
  const lastRow = rows[items.length - 1];
  const sideOverflow = side && itemsBoxH > 0 && !!lastRow && lastRow.y + lastRow.h > itemsBoxH + 1;
  useEffect(() => {
    if (measureTick === handledTick.current) return;
    handledTick.current = measureTick;
    if (sideOverflow) setFitLevel(l => Math.min(3, l + 1));
  }, [measureTick, sideOverflow]);
  // Barra de abajo (móvil): con cinco o seis pestañas, todo más junto; si los nombres no caben (necesitan unos 52 px
  // a 10 px, por «Referencias»), solo iconos
  const n = items.length;
  const dense = n >= 6 || (n >= 5 && barW > 0 && barW < 400);
  const PAD = dense ? 4 : 6;
  const GAP = dense ? 2 : 4;
  const tabW = barW > 0 ? (barW - PAD * 2 - GAP * (n - 1)) / n : 0;
  // Por debajo de 55 px por pestaña (móviles de 360 o menos), solo iconos, como se decidió para los móviles estrechos
  const iconsOnly = barW > 0 && tabW < 55;
  const crowded = barW > 0 && !iconsOnly && tabW < 64;
  // Con poco sitio, la letra más grande que deja entero «Referencias» (11 px a partir de 58 px por pestaña, como en un móvil de 390)
  const crowdedFont = tabW >= 58 ? 11 : tabW >= 55.5 ? 10.5 : 10;

  if (!side) {
    if (pathname.startsWith('/order-form')) return null;
    return (
      <View pointerEvents="box-none" style={[styles.bottomWrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View
          style={[styles.bottom, liquidGlass(colors, isDark), { padding: PAD, gap: GAP }]}
          onLayout={e => setBarW(e.nativeEvent.layout.width)}
          accessibilityRole={web ? ('navigation' as never) : undefined}
        >
          {activeIdx >= 0 && barW > 0 && (
            <View
              pointerEvents="none"
              style={[styles.bottomPill, { left: PAD, top: PAD, bottom: PAD, backgroundColor: colors.primarySoftAlt, width: tabW, transform: [{ translateX: activeIdx * (tabW + GAP) }] }, slide]}
            />
          )}
          {items.map(({ name, label, Icon }) => {
            const active = isActive(name);
            return (
              <Pressable
                key={name}
                onPress={() => go(name)}
                style={[styles.bottomItem, pointer]}
                accessibilityRole="tab"
                aria-selected={active}
                accessibilityLabel={label}
                testID={`nav-${label}`}
              >
                <View key={active ? 'on' : 'off'} style={active ? enter(0, 'bump') : undefined}>
                  <Icon size={iconsOnly ? 24 : 22} color={active ? colors.primary : colors.text} strokeWidth={active ? 2.3 : 1.8} />
                </View>
                {!iconsOnly && (
                  <Text numberOfLines={1} style={[styles.bottomLabel, crowded && [styles.bottomLabelCrowded, { fontSize: crowdedFont }], { color: active ? colors.primary : colors.text }, active && { fontWeight: '600' }]}>{label}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  // Barra lateral flotante: un panel navy de vidrio con esquinas redondeadas, separado del borde de la ventana
  return (
    <View style={[styles.sideWrap, { width: full ? NAV_WIDTH_FULL : NAV_WIDTH_COMPACT }]}>
    <View
      style={[
        styles.side,
        low && styles.sideLow,
        { backgroundColor: colors.nav },
        web &&
          ({
            backgroundColor: isDark ? 'rgba(0, 24, 33, 0.82)' : 'rgba(0, 42, 57, 0.88)',
            backdropFilter: 'blur(24px) saturate(160%)',
            WebkitBackdropFilter: 'blur(24px) saturate(160%)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10), 0 18px 40px rgba(0,42,57,0.22)',
          } as ViewStyle),
      ]}
      accessibilityRole={web ? ('navigation' as never) : undefined}
    >
      {showBrand && (
        <View style={[styles.brand, !full && styles.brandCompact, low && { marginBottom: 2 }]}>
          <AppIcon />
          {full && (
            <View style={{ minWidth: 0 }}>
              <Text style={[styles.brandText, { color: colors.brand }]}>ALPHAΩMEGA</Text>
              <Text style={[styles.brandSub, { color: colors.navMuted }]}>Libro de pedidos</Text>
            </View>
          )}
        </View>
      )}

      <Pressable
        onPress={() => router.push('/order-form' as never)}
        style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
          styles.newBtn,
          !full && styles.newBtnCompact,
          low && { marginBottom: 4 },
          { backgroundColor: hovered ? colors.primaryDark : colors.primaryFill, opacity: pressed ? 0.85 : 1 },
          web && ({ boxShadow: '0 1px 2px rgba(0,0,0,0.12), inset 0 1px 0 rgba(255,255,255,0.18)', cursor: 'pointer' } as ViewStyle),
        ]}
        accessibilityRole="button"
        accessibilityLabel="Nuevo pedido"
        testID="nav-new-order"
      >
        <Plus size={18} color={colors.onPrimary} strokeWidth={2.6} />
        {full && <Text style={[styles.newBtnText, { color: colors.onPrimary }]}>Nuevo pedido</Text>}
      </Pressable>

      <View
        style={styles.items}
        onLayout={e => {
          setItemsBoxH(e.nativeEvent.layout.height);
          setMeasureTick(t => t + 1);
        }}
      >
        {activeIdx >= 0 && rows[activeIdx] && (
          <View
            pointerEvents="none"
            style={[styles.sidePill, { backgroundColor: colors.navActiveBg, height: rows[activeIdx].h, transform: [{ translateY: rows[activeIdx].y }] }, slide]}
          >
            {full && <View style={[styles.activeBar, { backgroundColor: colors.brand }]} />}
          </View>
        )}
        {items.map(({ name, label, Icon, tint }, idx) => {
          const active = isActive(name);
          return (
            <Pressable
              key={name}
              onLayout={e => {
                const { y, height: h } = e.nativeEvent.layout;
                setRows(prev => (prev[idx]?.y === y && prev[idx]?.h === h ? prev : Object.assign([...prev], { [idx]: { y, h } })));
                setMeasureTick(t => t + 1);
              }}
              onPress={() => go(name)}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.item,
                !full && styles.itemCompact,
                !full && low && { minHeight: 44, paddingVertical: 2, gap: 3 },
                tight && { minHeight: 40 },
                !active && hovered ? { backgroundColor: 'rgba(255,255,255,0.06)' } : null,
                pointer,
              ]}
              accessibilityRole="tab"
              aria-selected={active}
              accessibilityLabel={label}
              testID={`nav-${label}`}
            >
              <TintChip Icon={Icon} tint={tint} size={full || low ? 26 : 30} />
              {tight ? null : full ? (
                <Text style={[styles.itemText, { color: active ? colors.navActiveText : colors.navText }, active && { fontWeight: '700' }]}>{label}</Text>
              ) : (
                <Text style={[styles.itemTextCompact, { color: active ? colors.navActiveText : colors.navMuted }, active && { fontWeight: '700' }]}>{label}</Text>
              )}
            </Pressable>
          );
        })}
      </View>

      {currentUser && showUser && (
        <View style={[styles.user, { borderTopColor: colors.navDivider }, !full && { justifyContent: 'center', paddingHorizontal: 0 }]}>
          <View style={[styles.avatar, { backgroundColor: 'rgba(255,255,255,0.12)' }]} accessibilityLabel={currentUser.displayName || currentUser.email || 'Usuario'}>
            <Text style={[styles.avatarText, { color: colors.navText }]}>{(currentUser.displayName || currentUser.email || '?').slice(0, 1).toUpperCase()}</Text>
          </View>
          {full && (
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.userName, { color: colors.navText }]} numberOfLines={1}>
                {currentUser.displayName || currentUser.email}
              </Text>
              <Text style={[styles.userMail, { color: colors.navMuted }]} numberOfLines={1}>
                {currentUser.role === 'admin' ? 'Administrador' : 'Usuario'}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { alignItems: 'center', justifyContent: 'center' },
  // 10 px a los lados (antes 16): más ancho para las pestañas, que así llevan la letra un punto mayor
  bottomWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: 10 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, borderRadius: 32, width: '100%', maxWidth: 420 },
  bottomPill: { position: 'absolute', left: 6, top: 6, bottom: 6, borderRadius: 26 },
  sidePill: { position: 'absolute', left: 0, right: 0, top: 0, borderRadius: 12, overflow: 'hidden' },
  bottomItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 52, borderRadius: 26 },
  bottomLabel: { fontSize: 12, fontWeight: '500', letterSpacing: -0.1 },
  bottomLabelCrowded: { fontSize: 10, letterSpacing: -0.3 },
  sideWrap: { height: '100%', paddingLeft: 10, paddingVertical: 10 },
  side: { flex: 1, borderRadius: 22, overflow: 'hidden', paddingTop: 18, paddingBottom: 14, paddingHorizontal: 10, gap: 8 },
  sideLow: { paddingTop: 10, paddingBottom: 10, gap: 6 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, marginBottom: 10, minHeight: 40 },
  brandCompact: { justifyContent: 'center', paddingHorizontal: 0 },
  brandText: { fontSize: 17, fontWeight: '800', letterSpacing: 0.6 },
  brandSub: { fontSize: 12, marginTop: 1 },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 999, marginBottom: 14 },
  newBtnCompact: { width: 48, alignSelf: 'center' },
  newBtnText: { fontSize: 15, fontWeight: '700', letterSpacing: -0.1 },
  items: { gap: 2, flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 10, borderRadius: 12, overflow: 'hidden' },
  activeBar: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 3, borderRadius: 2 },
  itemCompact: { flexDirection: 'column', gap: 4, paddingHorizontal: 0, paddingVertical: 8, minHeight: 64, justifyContent: 'center' },
  itemText: { fontSize: 15, letterSpacing: -0.2 },
  itemTextCompact: { fontSize: 10, fontWeight: '500', letterSpacing: -0.2 },
  user: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 14, fontWeight: '600' },
  userName: { fontSize: 14, fontWeight: '600' },
  userMail: { fontSize: 12 },
});
