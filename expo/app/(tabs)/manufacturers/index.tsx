import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  TextInput,
  Modal,
  Platform,
} from 'react-native';
import { Building2, Plus, Check, MoreHorizontal, Package, Euro, Layers } from '@/components/icons';
import { PageHeader, PAGE_MAX, usePageLayout } from '@/components/Page';
import Button from '@/components/Button';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL } from '@/components/AppNav';
import { CodeTile, StatTile } from '@/components/Tiles';
import EmptyState from '@/components/EmptyState';
import { canvas, panel, webInputReset } from '@/constants/theme';
import { enter, fx } from '@/constants/motion';
import SelectSheet from '@/components/SelectSheet';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { useGuardado } from '@/hooks/useGuardado';
import { useJumpTarget } from '@/hooks/useJumpTarget';
import { Manufacturer } from '@/types';
import { formatCurrency, formatDate } from '@/utils/calculations';
import { plural } from '@/utils/text';
import * as Haptics from 'expo-haptics';

/** Referencias de pedido (ESP, ONS…): cada una con sus pedidos, su importe y los años en los que se usa */
export default function ManufacturersScreen() {
  const { manufacturers, years, orders, isLoading, addManufacturer, updateManufacturer, deleteManufacturer, duplicateManufacturer } = useData();
  // Desde el Buscador: «?id=<referencia>» la resalta y la trae a la vista
  const flash = useJumpTarget(
    useCallback((id: string) => `edit-manufacturer-${id}`, []),
    useCallback((id: string) => manufacturers.some(m => m.id === id), [manufacturers]),
    !isLoading,
  );
  const { isAdmin } = useAuth();
  const { colors, isDark } = useTheme();
  const { width, pad, content, bottomSpace } = usePageLayout();
  // Ordenador: rejilla de tarjetas (2-4 columnas de ~300 px); móvil: lista agrupada como en iOS
  const grid = width >= 1024;
  const wideRow = width >= 600;
  const navWidth = width >= NAV_FULL_MIN ? NAV_WIDTH_FULL : width >= NAV_SIDE_MIN ? NAV_WIDTH_COMPACT : 0;
  const innerWidth = Math.min(width - navWidth, PAGE_MAX) - pad * 2;
  const GAP = 16;
  const cols = Math.max(1, Math.min(4, Math.floor((innerWidth + GAP) / (300 + GAP))));
  const cardWidth = Math.floor((innerWidth - GAP * (cols - 1)) / cols);

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [yearsDialogOpen, setYearsDialogOpen] = useState(false);
  const [selectedManufacturer, setSelectedManufacturer] = useState<Manufacturer | null>(null);

  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [selectedYears, setSelectedYears] = useState<number[]>([]);

  const { abrir, guardar } = useGuardado();
  const codeRef = useRef<TextInput>(null);

  const handleCreate = useCallback(async () => {
    if (!formName.trim() || !formCode.trim()) {
      Alert.alert('Error', 'Completa todos los campos');
      return;
    }
    await guardar(
      () => addManufacturer(formName.trim(), formCode.trim()),
      () => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setCreateDialogOpen(false);
        setFormName('');
        setFormCode('');
      },
      e => Alert.alert('No se pudo crear', e.message),
    );
  }, [formName, formCode, addManufacturer, guardar]);

  const handleEdit = useCallback(async () => {
    if (!selectedManufacturer || !formName.trim() || !formCode.trim()) {
      Alert.alert('Error', 'Completa todos los campos');
      return;
    }
    await guardar(
      () => updateManufacturer(selectedManufacturer.id, { name: formName.trim(), code: formCode.trim() }),
      () => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setEditDialogOpen(false);
        setSelectedManufacturer(null);
        setFormName('');
        setFormCode('');
      },
      e => Alert.alert('No se pudo guardar', e.message),
    );
  }, [selectedManufacturer, formName, formCode, updateManufacturer, guardar]);

  /** «Enter» en el nombre: guarda, o pasa al código si falta por escribir */
  const enterEnNombre = (alGuardar: () => Promise<void>) => () => {
    if (formName.trim() && !formCode.trim()) codeRef.current?.focus();
    else void alGuardar();
  };

  const handleDelete = useCallback((manufacturer: Manufacturer) => {
    Alert.alert(
      '¿Eliminar referencia de pedido?',
      `Se eliminará "${manufacturer.name}". Solo se puede eliminar si no tiene pedidos.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              const success = await deleteManufacturer(manufacturer.id);
              if (!success) {
                Alert.alert('No se puede eliminar', 'Esta referencia tiene pedidos asociados. Elimina o mueve sus pedidos primero.');
              } else {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              }
            } catch (e) {
              Alert.alert('No se pudo eliminar', (e as Error).message);
            }
          },
        },
      ]
    );
  }, [deleteManufacturer]);

  const handleDuplicate = useCallback(async (manufacturer: Manufacturer) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const created = await duplicateManufacturer(manufacturer);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Duplicado', `Se creó "${created.name}" con código "${created.code}"`);
    } catch (e) {
      Alert.alert('No se pudo duplicar', (e as Error).message);
    }
  }, [duplicateManufacturer]);

  const openEdit = useCallback((m: Manufacturer) => {
    abrir();
    setSelectedManufacturer(m);
    setFormName(m.name);
    setFormCode(m.code);
    setEditDialogOpen(true);
  }, [abrir]);

  const openYears = useCallback((m: Manufacturer) => {
    setSelectedManufacturer(m);
    setSelectedYears(m.active_years || []);
    setYearsDialogOpen(true);
  }, []);

  const toggleYear = useCallback((year: number) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedYears(prev =>
      prev.includes(year) ? prev.filter(y => y !== year) : [...prev, year]
    );
  }, []);

  const saveYears = useCallback(async () => {
    if (!selectedManufacturer) return;
    try {
      await updateManufacturer(selectedManufacturer.id, { active_years: [...selectedYears].sort((a, b) => b - a) });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setYearsDialogOpen(false);
      setSelectedManufacturer(null);
    } catch (e) {
      Alert.alert('No se pudo guardar', (e as Error).message);
    }
  }, [selectedManufacturer, selectedYears, updateManufacturer]);

  /** Datos de cada fabricante: nº de pedidos, importe (sin cancelados) y último pedido */
  const stats = useMemo(() => {
    const map = new Map<string, { count: number; amount: number; last: string | null; years: Set<number> }>();
    for (const o of orders) {
      const st = map.get(o.manufacturer_id) ?? { count: 0, amount: 0, last: null, years: new Set<number>() };
      st.count += 1;
      if (o.status !== 'cancelled') st.amount += o.total_with_vat || 0;
      if (!st.last || o.created_at > st.last) st.last = o.created_at;
      st.years.add(o.year);
      map.set(o.manufacturer_id, st);
    }
    return map;
  }, [orders]);

  const totals = useMemo(() => {
    let withOrders = 0;
    for (const m of manufacturers) if ((stats.get(m.id)?.count ?? 0) > 0) withOrders += 1;
    const amount = orders.filter(o => o.status !== 'cancelled').reduce((a, o) => a + (o.total_with_vat || 0), 0);
    return { withOrders, orders: orders.length, amount };
  }, [manufacturers, orders, stats]);

  /** Año: en gris si está asignado; con borde discontinuo si solo tiene pedidos de ese año */
  const yearBadge = useCallback(
    (year: number, assigned: boolean) => (
      <View style={[styles.yearBadge, assigned ? { backgroundColor: colors.fill } : [styles.yearBadgeLoose, { borderColor: colors.border }]]}>
        <Text style={[styles.yearBadgeText, { color: assigned ? colors.text : colors.textSecondary }]}>{year}</Text>
      </View>
    ),
    [colors],
  );

  /** Años asignados a mano + años en los que ya tiene pedidos sin estar asignados */
  const yearChips = useCallback((item: Manufacturer) => {
    const assigned = new Set(item.active_years ?? []);
    const withOrders = stats.get(item.id)?.years ?? new Set<number>();
    const all = Array.from(new Set([...assigned, ...withOrders])).sort((a, b) => b - a);
    if (!all.length) return <Text style={[styles.noYears, { color: colors.textSecondary }]}>Sin años ni pedidos</Text>;
    return all.map(year => {
      const onlyOrders = !assigned.has(year);
      return (
        <View key={year} accessibilityLabel={onlyOrders ? `${year}: tiene pedidos, sin asignar` : `${year}: asignado`}>
          {yearBadge(year, !onlyOrders)}
        </View>
      );
    });
  }, [stats, colors, yearBadge]);

  const [menuFor, setMenuFor] = useState<Manufacturer | null>(null);

  const menuButton = (item: Manufacturer) => (
    <Pressable
      onPress={() => setMenuFor(item)}
      style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.menuBtn, (hovered || pressed) && { backgroundColor: colors.fill }]}
      accessibilityRole="button"
      accessibilityLabel={`Más acciones para ${item.name}`}
      testID={`manufacturer-menu-${item.id}`}
    >
      <MoreHorizontal size={20} color={colors.textSecondary} />
    </Pressable>
  );

  /** Tarjeta de una referencia (ordenador): como su carpeta en Pedidos, con los años debajo del nombre y las cifras al pie */
  const renderCard = (item: Manufacturer, i: number) => {
    const st = stats.get(item.id);
    const count = st?.count ?? 0;
    const cell = (label: string, value: string, extra?: object) => (
      <View style={[styles.cardStat, extra]}>
        <Text style={[styles.cardStatValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
        <Text style={[styles.cardStatLabel, { color: colors.textSecondary }]} numberOfLines={1}>{label}</Text>
      </View>
    );
    return (
      <Pressable
        key={item.id}
        onPress={() => openEdit(item)}
        style={({ pressed }: { pressed: boolean; hovered?: boolean }) => [
          styles.card,
          panel(colors, isDark),
          { width: cardWidth, borderColor: flash === item.id ? colors.primary : 'transparent' },
          enter(i, 'rise', { base: 200, step: 45 }),
          pressed && { transform: [{ scale: 0.985 }] },
          Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, código ${item.code}, ${plural(count, 'pedido')}. Editar`}
        testID={`edit-manufacturer-${item.id}`}
        {...fx('lift')}
      >
        <View style={styles.cardTop}>
          <CodeTile code={item.code} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.cardName, { color: colors.text }]} numberOfLines={2}>{item.name}</Text>
            <Text style={[styles.mfCode, { color: colors.textSecondary }]}>Código {item.code}</Text>
          </View>
          {menuButton(item)}
        </View>
        <View style={styles.yearBadges}>{yearChips(item)}</View>
        <View style={[styles.cardStats, { borderTopColor: colors.divider }]}>
          {cell('Pedidos', String(count), { width: 64 })}
          {cell('Último pedido', st?.last ? formatDate(st.last) : '—', { flex: 1, minWidth: 96 })}
          {cell('Importe', formatCurrency(st?.amount ?? 0), styles.cardStatEnd)}
        </View>
      </Pressable>
    );
  };

  /** Fila de la lista agrupada (móvil y tablet) */
  const renderRow = (item: Manufacturer, index: number) => {
    const st = stats.get(item.id);
    const count = st?.count ?? 0;
    const first = index === 0;
    return (
      <Pressable
        key={item.id}
        onPress={() => openEdit(item)}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          styles.mRow,
          { backgroundColor: flash === item.id ? colors.primarySoft : pressed || hovered ? colors.surfaceAlt : 'transparent' },
          !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, código ${item.code}, ${plural(count, 'pedido')}. Editar`}
        testID={`edit-manufacturer-${item.id}`}
      >
        <CodeTile code={item.code} size={44} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={[styles.mfName, { color: colors.text }]} numberOfLines={2}>{item.name}</Text>
          <Text style={[styles.mfCode, { color: colors.textSecondary }]} numberOfLines={1}>
            {item.code} · {count} pedido{count !== 1 ? 's' : ''}
          </Text>
          {/* El importe: en su propia línea en el móvil (se cortaba a medias) y a la derecha en la tableta */}
          {!wideRow && <Text style={[styles.mfAmount, { color: colors.text }]} numberOfLines={1}>{formatCurrency(st?.amount ?? 0)}</Text>}
          <View style={[styles.yearBadges, { marginTop: 6 }]}>{yearChips(item)}</View>
        </View>
        {wideRow && <Text style={[styles.mfAmount, styles.mfAmountWide, { color: colors.text }]} numberOfLines={1}>{formatCurrency(st?.amount ?? 0)}</Text>}
        {menuButton(item)}
      </Pressable>
    );
  };

  const summary = [
    { label: 'Referencias', value: String(manufacturers.length), Icon: Building2 },
    { label: 'Con pedidos', value: String(totals.withOrders), Icon: Layers },
    { label: 'Pedidos en total', value: String(totals.orders), Icon: Package },
    { label: 'Importe total', value: formatCurrency(totals.amount), Icon: Euro, hint: 'sin cancelados' },
  ];
  const summaryTiles = summary.map((t, i) => (
    <StatTile key={t.label} Icon={t.Icon} label={t.label} value={t.value} sub={t.hint} compact={!grid} index={i} style={!grid && styles.tileHalf} />
  ));

  const legend = (
    <View style={styles.legend}>
      <View style={styles.legendItem}>
        {yearBadge(2026, true)}
        <Text style={[styles.legendText, { color: colors.textSecondary }]}>año asignado</Text>
      </View>
      <View style={styles.legendItem}>
        {yearBadge(2025, false)}
        <Text style={[styles.legendText, { color: colors.textSecondary }]}>tiene pedidos de ese año pero no está asignado</Text>
      </View>
    </View>
  );

  const openCreate = () => { abrir(); setFormName(''); setFormCode(''); setCreateDialogOpen(true); };

  // ---------- ventanas
  const modalButtons = (onCancel: () => void, onConfirm: () => void, confirmLabel: string) => (
    <View style={styles.modalActions}>
      <Pressable style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.modalBtn, { backgroundColor: hovered ? colors.surfaceAlt : colors.fill }]} onPress={onCancel} accessibilityRole="button">
        <Text style={[styles.modalBtnText, { color: colors.text }]}>Cancelar</Text>
      </Pressable>
      <Pressable style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.modalBtn, { backgroundColor: hovered ? colors.primaryDark : colors.primaryFill, opacity: pressed ? 0.85 : 1 }]} onPress={onConfirm} accessibilityRole="button">
        <Text style={[styles.modalBtnText, { color: colors.onPrimary }]}>{confirmLabel}</Text>
      </Pressable>
    </View>
  );
  const modalShell = (visible: boolean, onClose: () => void, title: string, subtitle: string | undefined, children: React.ReactNode, buttons: React.ReactNode) => (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
        <View style={[styles.modalContent, { backgroundColor: colors.surface }, enter(0, 'pop', { duration: 420 })]} accessibilityViewIsModal>
          <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">{title}</Text>
          {!!subtitle && <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>}
          {/* con muchos años o en el móvil tumbado se desplaza el contenido y los botones siguen a la vista */}
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollBody} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {buttons}
        </View>
      </View>
    </Modal>
  );
  const field = (label: string, input: React.ReactNode) => (
    <View style={styles.modalField}>
      <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>{label}</Text>
      {input}
    </View>
  );
  const inputStyle = [styles.modalInput, { backgroundColor: colors.fill, color: colors.text }];

  return (
    <View style={[styles.container, { backgroundColor: canvas(colors) }]}>
      <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={[content, { paddingBottom: bottomSpace }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <PageHeader
          title="Referencias de pedido"
          subtitle={`${manufacturers.length} referencia${manufacturers.length !== 1 ? 's' : ''} · el código va al principio de cada pedido`}
          actions={<Button label="Crear" icon={Plus} variant="primary" onPress={openCreate} accessibilityLabel="Crear referencia de pedido" testID="create-manufacturer-btn" />}
        />

        {manufacturers.length === 0 ? (
          <View style={[styles.emptyCard, panel(colors, isDark)]}>
            <EmptyState
              icon={<Building2 size={34} color={colors.textTertiary} strokeWidth={1.6} />}
              title="No hay referencias de pedido"
              description="Crea el primero para poder asignarle pedidos."
              actionLabel="Crear referencia"
              onAction={openCreate}
            />
          </View>
        ) : (
          <>
            {/* En móvil, 2 × 2 en vez de una fila que se corta por la derecha */}
            <View style={[styles.tiles, !grid && styles.tilesWrap]}>{summaryTiles}</View>

            {legend}

            {grid ? (
              <View style={[styles.cardGrid, { gap: GAP }]}>{manufacturers.map(renderCard)}</View>
            ) : (
              <View style={[styles.groupCard, panel(colors, isDark), enter(0, 'rise', { base: 200 })]}>{manufacturers.map(renderRow)}</View>
            )}
          </>
        )}
      </ScrollView>

      <SelectSheet
        visible={!!menuFor}
        title={menuFor ? menuFor.name : ''}
        options={[
          { value: 'edit', label: 'Editar nombre y código' },
          { value: 'years', label: 'Asignar años' },
          { value: 'duplicate', label: 'Duplicar referencia' },
          // Borrar referencias es solo de administrador (también lo impide la base de datos)
          ...(isAdmin ? [{ value: 'delete', label: 'Eliminar referencia', destructive: true }] : []),
        ]}
        onSelect={v => {
          const m = menuFor;
          if (!m) return;
          if (v === 'edit') openEdit(m);
          else if (v === 'years') openYears(m);
          else if (v === 'duplicate') void handleDuplicate(m);
          else if (v === 'delete') handleDelete(m);
        }}
        onClose={() => setMenuFor(null)}
      />

      {modalShell(createDialogOpen, () => setCreateDialogOpen(false), 'Crear referencia de pedido', 'El código va al principio de cada pedido (CÓDIGO-AÑO-NÚMERO).', (
        <>
          {field('Nombre *', <TextInput style={inputStyle} value={formName} onChangeText={setFormName} placeholder="Ej.: Acme Industries" placeholderTextColor={colors.textTertiary} accessibilityLabel="Nombre de la referencia" returnKeyType={formCode.trim() ? 'done' : 'next'} onSubmitEditing={enterEnNombre(handleCreate)} testID="create-name-input" />)}
          {field('Código *', <TextInput style={inputStyle} value={formCode} onChangeText={(v) => setFormCode(v.toUpperCase())} placeholder="Ej.: ACM" placeholderTextColor={colors.textTertiary} maxLength={30} autoCapitalize="characters" accessibilityLabel="Código de la referencia" ref={codeRef} returnKeyType="done" onSubmitEditing={() => void handleCreate()} testID="create-code-input" />)}
        </>
      ), modalButtons(() => setCreateDialogOpen(false), handleCreate, 'Crear'))}

      {modalShell(editDialogOpen, () => setEditDialogOpen(false), 'Editar referencia de pedido', selectedManufacturer?.name, (
        <>
          {field('Nombre *', <TextInput style={inputStyle} value={formName} onChangeText={setFormName} accessibilityLabel="Nombre de la referencia" returnKeyType={formCode.trim() ? 'done' : 'next'} onSubmitEditing={enterEnNombre(handleEdit)} testID="edit-name-input" />)}
          {field('Código *', <TextInput style={inputStyle} value={formCode} onChangeText={(v) => setFormCode(v.toUpperCase())} maxLength={30} autoCapitalize="characters" accessibilityLabel="Código de la referencia" ref={codeRef} returnKeyType="done" onSubmitEditing={() => void handleEdit()} testID="edit-code-input" />)}
        </>
      ), modalButtons(() => { setEditDialogOpen(false); setSelectedManufacturer(null); }, handleEdit, 'Actualizar'))}

      {modalShell(yearsDialogOpen, () => setYearsDialogOpen(false), 'Asignar años', selectedManufacturer?.name, (
        <>
          <Text style={[styles.modalDescription, { color: colors.textSecondary }]}>Elige los años en los que se usa esta referencia:</Text>
          <View style={styles.yearsGrid}>
            {years.map(year => {
              const on = selectedYears.includes(year);
              return (
                <Pressable
                  key={year}
                  style={({ pressed }) => [styles.yearToggle, { borderColor: on ? colors.primary : 'transparent', backgroundColor: on ? colors.primarySoft : colors.fill, opacity: pressed ? 0.8 : 1 }]}
                  onPress={() => toggleYear(year)}
                  accessibilityRole="checkbox"
                  aria-checked={on}
                  testID={`year-toggle-${year}`}
                >
                  {on && <Check size={15} color={colors.primaryOnTint} strokeWidth={2.6} />}
                  <Text style={[styles.yearToggleText, { color: on ? colors.primaryOnTint : colors.text }]}>{year}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ), modalButtons(() => { setYearsDialogOpen(false); setSelectedManufacturer(null); }, saveYears, 'Guardar'))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center' },
  // resumen
  tiles: { flexDirection: 'row', gap: 14, marginBottom: 20 },
  tilesWrap: { flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  tileHalf: { flexBasis: '40%' as unknown as number },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 8, marginBottom: 14, paddingHorizontal: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  legendText: { fontSize: 13, lineHeight: 17, flexShrink: 1 },
  // tarjetas (ordenador)
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  card: { borderRadius: 22, padding: 18, gap: 14, borderWidth: 2 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardName: { fontSize: 18, lineHeight: 22, fontWeight: '600' as const, letterSpacing: -0.35 },
  // mismas columnas que las carpetas de Pedidos: pedidos, último pedido e importe a la derecha
  cardStats: { flexDirection: 'row', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, marginTop: 'auto' },
  cardStat: { minWidth: 0, gap: 2 },
  cardStatEnd: { flexShrink: 0, maxWidth: '55%', alignItems: 'flex-end' },
  cardStatValue: { fontSize: 16, lineHeight: 19, fontWeight: '600' as const, letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  cardStatLabel: { fontSize: 13 },
  // lista (móvil y tableta)
  groupCard: { borderRadius: 22, overflow: 'hidden' },
  mRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8, paddingVertical: 14 },
  mfName: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const, letterSpacing: -0.35 },
  mfCode: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  mfAmount: { fontSize: 15, lineHeight: 20, fontWeight: '600' as const, letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  mfAmountWide: { fontSize: 17, lineHeight: 22 },
  menuBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  yearBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  yearBadge: { paddingHorizontal: 10, minHeight: 24, borderRadius: 999, justifyContent: 'center' },
  yearBadgeLoose: { borderWidth: 1, borderStyle: 'dashed', paddingHorizontal: 9 },
  yearBadgeText: { fontSize: 13, fontWeight: '600' as const, fontVariant: ['tabular-nums'] },
  noYears: { fontSize: 13 },
  // vacío
  emptyCard: { borderRadius: 22 },
  // ventanas
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalContent: { borderRadius: 22, padding: 24, width: '100%' as any, maxWidth: 460, maxHeight: '100%' as any },
  modalScroll: { flexGrow: 0, flexShrink: 1, marginHorizontal: -4 },
  modalScrollBody: { paddingHorizontal: 4 },
  modalTitle: { fontSize: 21, lineHeight: 26, fontWeight: '700' as const, letterSpacing: -0.4 },
  modalSubtitle: { fontSize: 14, lineHeight: 19, marginTop: 4 },
  modalDescription: { fontSize: 14, marginTop: 12, marginBottom: 14 },
  modalField: { marginTop: 16, gap: 6 },
  modalLabel: { fontSize: 13, fontWeight: '600' as const },
  modalInput: { borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', ...webInputReset, paddingHorizontal: 14, height: 48, fontSize: 16 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 24 },
  modalBtn: { flex: 1, minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  modalBtnText: { fontSize: 16, fontWeight: '600' as const },
  yearsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  yearToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, minHeight: 48, borderRadius: 14, borderWidth: 1, minWidth: 90, justifyContent: 'center' },
  yearToggleText: { fontSize: 16, fontWeight: '600' as const, fontVariant: ['tabular-nums'] },
});
