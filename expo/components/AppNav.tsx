import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View, ViewStyle, useWindowDimensions } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useRouter, usePathname } from 'expo-router';
import { CommonActions, StackActions } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChartColumn, Factory, FolderOpen, Plus, Search, Settings, Tags } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { cardShadow, liquidGlass } from '@/constants/theme';
import { enter } from '@/constants/motion';
import { lugarDeRuta } from '@/utils/ruta';

const LOGO = require('@/assets/images/logo.png');

/** Transición del indicador de la pestaña activa: se desliza con un pequeño rebote */
const slide = (Platform.OS === 'web'
  ? { transitionProperty: 'transform, height, width', transitionDuration: '550ms', transitionTimingFunction: 'cubic-bezier(0.34, 1.45, 0.5, 1)' }
  : {}) as ViewStyle;

/** Ancho desde el que la navegación pasa a ser lateral */
export const NAV_SIDE_MIN = 768;
/** Ancho desde el que la barra lateral muestra textos */
export const NAV_FULL_MIN = 1200;
/** Ancho de la barra lateral (con textos / solo iconos) */
export const NAV_WIDTH_FULL = 248;
export const NAV_WIDTH_COMPACT = 88;
/** Espacio que ocupa la barra flotante de móvil (para que el final de las listas no quede debajo) */
export const TAB_BAR_SPACE = 96;

const ITEMS = [
  { name: '(home)', label: 'Pedidos', Icon: FolderOpen, admin: false },
  { name: 'manufacturers', label: 'Referencias', Icon: Tags, admin: false },
  { name: 'suppliers', label: 'Fabricantes', Icon: Factory, admin: false },
  // Gráficos de facturación: solo administradores (decisión del propietario, 16/12/2026)
  { name: 'graficos', label: 'Gráficos', Icon: ChartColumn, admin: true },
  { name: 'settings', label: 'Ajustes', Icon: Settings, admin: false },
  // Buscador único: encuentra pedidos, clientes, productos, referencias, fabricantes y años (16/12/2026)
  { name: 'buscador', label: 'Buscador', Icon: Search, admin: false },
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

/**
 * Navegación principal (rediseño del 18/12/2026):
 * - ordenador (≥ 1200 px): barra lateral como una tarjeta, con logo, «Nuevo pedido», pestañas y el usuario
 * - tablet (768–1199 px): carril flotante de vidrio con «Nuevo pedido» redondo y las pestañas con su nombre debajo
 * - móvil: barra de pestañas flotante de vidrio (se oculta en el formulario, que tiene su barra de guardar)
 * La pestaña activa se marca con una lente que se desliza (con «reducir movimiento», sin animación).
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
  // Si las pestañas no caben a lo alto se va quitando, por orden: en la barra ancha, el bloque del usuario (solo
  // informa; el perfil está en Ajustes) y el logo; en las dos, los nombres bajo los iconos (siguen en la etiqueta de
  // accesibilidad). Se parte de una estimación y, si aun así la última pestaña se sale, se baja otro paso (medido).
  const room = height - 20;
  const startLevel = full
    ? (() => {
        const est = 36 + 56 + 60 + items.length * 44 + 64;
        return est <= room ? 0 : est - 64 <= room ? 1 : est - 64 - 56 <= room ? 2 : 3;
      })()
    : // carril: normal (pestañas de 58 px), bajo (de 46 px, con nombre; p. ej. el móvil girado) o solo iconos
      28 + 52 + 12 + items.length * 62 <= room ? 0 : 20 + 44 + 8 + items.length * 48 <= room ? 2 : 3;
  const [fitLevel, setFitLevel] = useState(startLevel);
  // al cambiar el alto (girar la tablet, cambiar el tamaño de la ventana) se vuelve a empezar desde la estimación
  useEffect(() => setFitLevel(startLevel), [startLevel, height]);
  const showUser = full && fitLevel < 1;
  const showBrand = full && fitLevel < 2;
  const railLow = !full && fitLevel === 2;
  const tight = !full && fitLevel >= 3;

  const go = (name: string) => {
    const route = state.routes.find(r => r.name === name);
    if (!route) return;
    const focused = state.routes[state.index]?.key === route.key;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (event.defaultPrevented) return;
    // «Pedidos»: si dentro quedó abierto un pedido o el formulario, se cierran y se ve la carpeta en la que se estaba
    // (Pedidos › 2026 › ESP). Pulsarlo otra vez, ya en una carpeta, sube al principio de Pedidos (lo hace la propia pila).
    const nested = route.state as { key?: string; index?: number; routes?: { name: string; params?: object }[] } | undefined;
    if (name === '(home)' && nested?.key && nested.routes?.length) {
      const top = nested.index ?? nested.routes.length - 1;
      let i = top;
      while (i >= 0 && !lugarDeRuta(nested.routes[i]!)) i--;
      if (i < 0) {
        // sin ninguna carpeta debajo (p. ej. «Nuevo» sin haber pasado antes por Pedidos): al principio de Pedidos
        event.preventDefault();
        navigation.dispatch({ ...CommonActions.reset({ index: 0, routes: [{ name: 'index' }] }), target: nested.key });
      } else if (i < top) {
        // que la pila no suba además al principio: solo se cierran el pedido o el formulario
        event.preventDefault();
        navigation.dispatch({ ...StackActions.pop(top - i), target: nested.key });
      }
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
  const [tabWs, setTabWs] = useState<Record<string, number>>({});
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
    // en el carril (solo iconos) el único paso que cambia algo es quitar los nombres
    if (sideOverflow) setFitLevel(l => (full ? Math.min(3, l + 1) : l < 2 ? 2 : 3));
  }, [measureTick, sideOverflow, full]);
  // Barra de abajo (móvil): nombres a 12 px. A 390 px no caben en seis partes iguales («Referencias» ocupa 65 px y
  // tocaría a 62), así que cada pestaña mide lo que su nombre más una parte igual del hueco que sobra.
  const n = items.length;
  const dense = n >= 6 || (n >= 5 && barW > 0 && barW < 400);
  const PAD = dense ? 4 : 6;
  const GAP = dense ? 0 : 4;
  // la lente sobresale un poco de su pestaña: así «Pedidos» (el nombre corto) no toca el borde curvo
  const LENS = 3;
  const tabW = barW > 0 ? (barW - (PAD + LENS) * 2 - GAP * (n - 1)) / n : 0;
  // Con seis pestañas, los nombres juntos ocupan 313 px: a 390 px quedan unos 9 px entre ellos y a 375, unos 6.
  // A 360 y 320 px, solo iconos, como se decidió para los móviles estrechos (el nombre sigue en la etiqueta de accesibilidad)
  const iconsOnly = barW > 0 && tabW < 57.5;
  const crowded = barW > 0 && !iconsOnly && tabW < 66;
  // la lente se coloca con el ancho medido de cada pestaña
  const lens = activeIdx >= 0 && items.slice(0, activeIdx + 1).every(i => tabWs[i.name] > 0)
    ? { w: tabWs[items[activeIdx].name] + LENS * 2, x: PAD + items.slice(0, activeIdx).reduce((a, i) => a + tabWs[i.name] + GAP, 0) }
    : null;

  // Lente que marca la pestaña activa (gris en la barra de abajo y en el carril; azul tenue en la barra lateral)
  const lensBg = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.06)';
  // Azul de la pestaña activa: en oscuro, el claro (sobre la lente, 5,9:1; el normal se quedaba en 4:1)
  const activeTone = isDark ? colors.primaryOnTint : colors.primary;
  const hoverBg = isDark ? 'rgba(118,118,128,0.14)' : 'rgba(118,118,128,0.07)';

  if (!side) {
    if (pathname.startsWith('/order-form')) return null;
    return (
      <View pointerEvents="box-none" style={[styles.bottomWrap, width < 420 && { paddingHorizontal: 4 }, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View
          style={[styles.bottom, liquidGlass(colors, isDark), { paddingVertical: PAD, paddingHorizontal: PAD + LENS, gap: GAP }]}
          onLayout={e => setBarW(e.nativeEvent.layout.width)}
          accessibilityRole={web ? ('navigation' as never) : undefined}
        >
          {lens && (
            <View
              pointerEvents="none"
              style={[styles.bottomPill, { left: 0, top: PAD, bottom: PAD, backgroundColor: lensBg, width: lens.w, transform: [{ translateX: lens.x }] }, slide]}
            />
          )}
          {items.map(({ name, label, Icon }) => {
            const active = isActive(name);
            const tone = active ? activeTone : colors.textSecondary;
            return (
              <Pressable
                key={name}
                onPress={() => go(name)}
                onLayout={e => {
                  // en la web, con decimales: `layout` los redondea y la marca se iba desplazando hacia la última pestaña
                  const nodo = (e.nativeEvent as { target?: unknown }).target as { getBoundingClientRect?: () => { width: number } } | undefined;
                  const w = nodo?.getBoundingClientRect?.().width ?? e.nativeEvent.layout.width;
                  setTabWs(prev => (prev[name] === w ? prev : { ...prev, [name]: w }));
                }}
                style={[styles.bottomItem, pointer]}
                accessibilityRole="tab"
                aria-selected={active}
                accessibilityLabel={label}
                testID={`nav-${label}`}
              >
                <View key={active ? 'on' : 'off'} style={active ? enter(0, 'bump') : undefined}>
                  <Icon size={iconsOnly ? 25 : 24} color={tone} strokeWidth={active ? 2.1 : 1.7} />
                </View>
                {!iconsOnly && (
                  <Text numberOfLines={1} style={[styles.bottomLabel, crowded && styles.bottomLabelCrowded, { color: tone }]}>{label}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  // Tableta: carril de vidrio con «Nuevo pedido» redondo y las pestañas con su nombre debajo.
  // Ordenador: barra lateral como una tarjeta (logo, «Nuevo pedido», pestañas y el usuario abajo).
  return (
    <View style={[styles.sideWrap, { width: full ? NAV_WIDTH_FULL : NAV_WIDTH_COMPACT }]}>
    <View
      style={[
        styles.side,
        full ? [styles.sideFull, { backgroundColor: colors.nav }, cardShadow(isDark)] : [styles.sideRail, liquidGlass(colors, isDark)],
        (tight || railLow) && { paddingVertical: 10, gap: 8 },
      ]}
      accessibilityRole={web ? ('navigation' as never) : undefined}
    >
      {showBrand && (
        <View style={styles.brand}>
          <AppIcon size={38} />
          <View style={{ minWidth: 0 }}>
            <Text style={[styles.brandText, { color: colors.text }]}>ALPHAΩMEGA</Text>
            <Text style={[styles.brandSub, { color: colors.textSecondary }]}>Libro de pedidos</Text>
          </View>
        </View>
      )}

      <Pressable
        onPress={() => router.push('/order-form' as never)}
        style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
          styles.newBtn,
          full ? styles.newBtnFull : [styles.newBtnRound, (tight || railLow) && { width: 44, height: 44 }],
          { backgroundColor: hovered ? colors.primaryDark : colors.primaryFill, transform: [{ scale: pressed ? 0.94 : 1 }] },
          web && ({ cursor: 'pointer', transitionProperty: 'transform, background-color', transitionDuration: '250ms' } as ViewStyle),
        ]}
        accessibilityRole="button"
        accessibilityLabel="Nuevo pedido"
        testID="nav-new-order"
      >
        <Plus size={full ? 18 : 22} color={colors.onPrimary} strokeWidth={2.4} />
        {full && <Text style={[styles.newBtnText, { color: colors.onPrimary }]}>Nuevo pedido</Text>}
      </Pressable>

      <View
        style={[styles.items, !full && { paddingHorizontal: 3, gap: tight || railLow ? 2 : 4 }]}
        onLayout={e => {
          setItemsBoxH(e.nativeEvent.layout.height);
          setMeasureTick(t => t + 1);
        }}
      >
        {activeIdx >= 0 && rows[activeIdx] && (
          <View
            pointerEvents="none"
            style={[
              styles.sidePill,
              !full && { left: 3, right: 3, borderRadius: 16 },
              { backgroundColor: full ? colors.navActiveBg : lensBg, height: rows[activeIdx].h, transform: [{ translateY: rows[activeIdx].y }] },
              slide,
            ]}
          />
        )}
        {items.map(({ name, label, Icon }, idx) => {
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
                railLow && { minHeight: 46, gap: 2 },
                tight && { minHeight: 44, gap: 0 },
                !active && hovered ? { backgroundColor: hoverBg } : null,
                pointer,
              ]}
              accessibilityRole="tab"
              aria-selected={active}
              accessibilityLabel={label}
              testID={`nav-${label}`}
            >
              <Icon size={full ? 20 : railLow ? 22 : 24} color={active ? activeTone : colors.textSecondary} strokeWidth={active ? 2.1 : 1.7} />
              {tight ? null : full ? (
                <Text style={[styles.itemText, { color: active ? activeTone : colors.text }, active && { fontWeight: '600' }]}>{label}</Text>
              ) : (
                <Text style={[styles.itemTextCompact, { color: active ? activeTone : colors.textSecondary }, active && { fontWeight: '600' }]}>{label}</Text>
              )}
            </Pressable>
          );
        })}
      </View>

      {currentUser && showUser && (
        <View style={[styles.user, { borderTopColor: colors.divider }]}>
          <View style={[styles.avatar, { backgroundColor: colors.fill }]} accessibilityLabel={currentUser.displayName || currentUser.email || 'Usuario'}>
            <Text style={[styles.avatarText, { color: colors.text }]}>{(currentUser.displayName || currentUser.email || '?').slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.userName, { color: colors.text }]} numberOfLines={1}>
              {currentUser.displayName || currentUser.email}
            </Text>
            <Text style={[styles.userMail, { color: colors.textSecondary }]} numberOfLines={1}>
              {currentUser.role === 'admin' ? 'Administrador' : 'Usuario'}
            </Text>
          </View>
        </View>
      )}
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bottomWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: 12 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, borderRadius: 33, width: '100%', maxWidth: 440 },
  bottomPill: { position: 'absolute', borderRadius: 27 },
  sidePill: { position: 'absolute', left: 0, right: 0, top: 0, borderRadius: 11, overflow: 'hidden' },
  bottomItem: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 54, borderRadius: 27 },
  bottomLabel: { fontSize: 12, fontWeight: '500', letterSpacing: -0.1 },
  bottomLabelCrowded: { letterSpacing: -0.3 },
  sideWrap: { height: '100%', paddingLeft: 10, paddingVertical: 10 },
  side: { flex: 1, borderRadius: 24, overflow: 'hidden' },
  sideRail: { paddingVertical: 14, gap: 12 },
  sideFull: { paddingVertical: 18, paddingHorizontal: 12, gap: 4 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingTop: 4, paddingHorizontal: 8, paddingBottom: 14 },
  brandText: { fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  brandSub: { fontSize: 13, marginTop: 1 },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  newBtnFull: { minHeight: 44, borderRadius: 22, marginTop: 2, marginHorizontal: 4, marginBottom: 14 },
  newBtnRound: { width: 52, height: 52, borderRadius: 26, alignSelf: 'center' },
  newBtnText: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  items: { gap: 2, flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 12, borderRadius: 11, overflow: 'hidden' },
  itemCompact: { flexDirection: 'column', gap: 3, paddingHorizontal: 0, minHeight: 58, justifyContent: 'center', borderRadius: 16 },
  itemText: { fontSize: 15, fontWeight: '500', letterSpacing: -0.2 },
  itemTextCompact: { fontSize: 12, fontWeight: '500', letterSpacing: -0.3 },
  user: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, paddingHorizontal: 8, paddingBottom: 2, borderTopWidth: StyleSheet.hairlineWidth },
  avatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 14, fontWeight: '600' },
  userName: { fontSize: 14, fontWeight: '600' },
  userMail: { fontSize: 13 },
});
