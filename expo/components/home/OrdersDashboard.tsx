import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertTriangle, CalendarClock, ChevronDown, ChevronRight, Hourglass, Download, Factory, FileText, Mail, Tags, Package, Phone, SlidersHorizontal } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { ThemeColors , SystemTint } from '@/constants/colors';
import { panel, radius, zona } from '@/constants/theme';
import { fx, enter, useCountUp } from '@/constants/motion';
import { itemCountText, itemProgress, itemTone } from '@/constants/itemStatus';
import { effectiveItemStatus, hasItemStatuses, orderStage, orderStatusLabel } from '@/utils/orderStatus';
import { SUPPLIER_EVENT_TINT, orderIncidents, orderSupplierNames } from '@/constants/supplierLog';
import { OrderStatusBadge, STATUS_DOT, STATUS_ICONS, STATUS_ORDER, statusConfig } from '@/components/StatusBadge';
import SelectSheet, { SheetOption } from '@/components/SelectSheet';
import { usePageLayout } from '@/components/Page';
import type { Order, OrderStatus } from '@/types';
import { formatCurrency, formatDate } from '@/utils/calculations';
import { orderRef, orderRefLabel } from '@/utils/references';
import { exportOrdersToExcel } from '@/utils/exportExcel';
import { plural } from '@/utils/text';
import {
  ATTENTION_RULES,
  DEFAULT_FILTERS,
  OrderFilters,
  PERIOD_LABELS,
  PeriodKey,
  SORT_LABELS,
  SortKey,
  activeFilterCount,
  attentionReasons,
  filterOrders,
  formatISODate,
  overdueDays,
  itemsSummary,
} from '@/utils/orderFilters';

/** Rosa de las incidencias (pendiente de pago): tinte y borde de la línea de incidencia */
const INC = SUPPLIER_EVENT_TINT.payment_pending;

// Se conservan al volver de un pedido o al cambiar de vista
let savedFilters: OrderFilters = { ...DEFAULT_FILTERS };
let savedVisible = 50;

/** Color de sistema de cada estado (círculos de los contadores, como las listas de Recordatorios) */
export const STATUS_TINT: Record<OrderStatus, string> = {
  pending: SystemTint.orange,
  processing: SystemTint.yellow,
  shipped: '#0EA5E9', // azul cielo
  delivered: SystemTint.green,
  cancelled: SystemTint.red,
};

type SheetKind = 'manufacturer' | 'owner' | 'year' | 'period' | 'sort' | null;

export default function OrdersDashboard() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { width, short } = usePageLayout();
  const { orders, manufacturers, years } = useData();
  const table = width >= 1100; // tabla cuando cabe sin apretar (con la barra lateral)
  const twoCols = width >= 700 && !table;
  const [filters, setFiltersState] = useState<OrderFilters>(savedFilters);
  const [visible, setVisibleState] = useState(savedVisible);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [exporting, setExporting] = useState(false);
  const s = useMemo(() => makeStyles(colors), [colors]);

  const setFilters = (patch: Partial<OrderFilters>) => {
    const next = { ...filters, ...patch };
    savedFilters = next;
    setFiltersState(next);
    savedVisible = 50;
    setVisibleState(50);
  };
  const setVisible = (n: number) => {
    savedVisible = n;
    setVisibleState(n);
  };

  const now = Date.now();
  const counts = useMemo(() => {
    const c: Record<OrderStatus, { n: number; total: number }> = {
      pending: { n: 0, total: 0 },
      processing: { n: 0, total: 0 },
      shipped: { n: 0, total: 0 },
      delivered: { n: 0, total: 0 },
      cancelled: { n: 0, total: 0 },
    };
    for (const o of orders) {
      // el estado que dicen sus productos («Enviado parcialmente» cuenta en Enviado)
      const k = c[orderStage(o).status] ?? c.pending;
      k.n++;
      k.total += o.total_with_vat || 0;
    }
    return c;
  }, [orders]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- "now" cambia en cada render; basta con recalcular cuando cambian los pedidos
  const attentionCount = useMemo(() => orders.filter(o => attentionReasons(o, now).length).length, [orders]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lateCount = useMemo(() => orders.filter(o => (overdueDays(o, now) ?? 0) > 0).length, [orders]);
  // incidencias por resolver (de momento: productos pendientes de pago al fabricante)
  const incidents = useMemo(() => orders.flatMap(o => orderIncidents(o).map(x => ({ ...x, order: o }))), [orders]);
  const incidentOrders = useMemo(() => new Set(incidents.map(x => x.order.id)).size, [incidents]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => filterOrders(orders, filters, now), [orders, filters]);
  const shown = list.slice(0, visible);
  const nActive = activeFilterCount(filters);

  const allYears = useMemo(() => Array.from(new Set([...years, ...orders.map(o => o.year)])).sort((a, b) => b - a), [years, orders]);
  const owners = useMemo(() => Array.from(new Set(orders.map(o => o.owner?.trim()).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b, 'es')), [orders]);
  const mfName = manufacturers.find(m => m.id === filters.manufacturerId)?.name;
  const showReasons = filters.status === 'attention' || filters.status === 'overdue';

  const open = (o: Order) => router.push(`/order-detail?orderId=${o.id}` as never);

  const doExport = async () => {
    if (!list.length) return;
    setExporting(true);
    try {
      const name = await exportOrdersToExcel(list, manufacturers, nActive ? 'pedidos-filtrados' : 'pedidos');
      Alert.alert('Excel descargado', `${name} · ${list.length} pedido${list.length === 1 ? '' : 's'}.`);
    } catch (e) {
      Alert.alert('No se pudo exportar', (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const sheetProps = (): { title: string; options: SheetOption<string>[]; selected: string; onSelect: (v: string) => void } | null => {
    switch (sheet) {
      case 'manufacturer':
        return {
          title: 'Referencia de pedido',
          options: [{ value: '__all', label: 'Todas las referencias' }, ...manufacturers.map(m => ({ value: m.id, label: m.name, hint: m.code }))],
          selected: filters.manufacturerId || '__all',
          onSelect: v => setFilters({ manufacturerId: v === '__all' ? '' : v }),
        };
      case 'owner':
        return {
          title: 'Responsable',
          options: [{ value: '__all', label: 'Todos' }, { value: '__none', label: 'Sin responsable' }, ...owners.map(o => ({ value: o, label: o }))],
          selected: filters.owner || '__all',
          onSelect: v => setFilters({ owner: v === '__all' ? '' : v }),
        };
      case 'year':
        return {
          title: 'Año del pedido',
          options: [{ value: '__all', label: 'Todos los años' }, ...allYears.map(y => ({ value: String(y), label: String(y) }))],
          selected: filters.year || '__all',
          onSelect: v => setFilters({ year: v === '__all' ? '' : v }),
        };
      case 'period':
        return {
          title: 'Fecha de creación',
          options: (Object.keys(PERIOD_LABELS) as PeriodKey[]).map(k => ({ value: k, label: PERIOD_LABELS[k] })),
          selected: filters.period,
          onSelect: v => setFilters({ period: v as PeriodKey }),
        };
      case 'sort':
        return {
          title: 'Ordenar por',
          options: (Object.keys(SORT_LABELS) as SortKey[]).map(k => ({ value: k, label: SORT_LABELS[k] })),
          selected: filters.sort,
          onSelect: v => setFilters({ sort: v as SortKey }),
        };
      default:
        return null;
    }
  };
  const sp = sheetProps();

  const web = Platform.OS === 'web';
  const phone = width < 700;
  // Móvil tumbado (poca altura): resumen en dos filas bajas, para que el primer pedido se vea sin bajar
  const bajo = short && width >= 640;
  // Rojo de las incidencias y de «Ver las N» (≥ 4,5:1 sobre blanco y sobre #1C1C1E)
  const red = isDark ? '#FF6961' : '#C4001A';
  const hoverBg = isDark ? 'rgba(118,118,128,0.14)' : 'rgba(118,118,128,0.07)';

  const chip = (kind: Exclude<SheetKind, null>, label: string, active: boolean) => (
    <Pressable
      key={kind}
      onPress={() => setSheet(kind)}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        s.chip,
        !isDark && s.chipShadow,
        active ? { backgroundColor: colors.primarySoft, borderColor: colors.primarySoftAlt } : { backgroundColor: hovered || pressed ? colors.surfaceAlt : colors.surface },
        pressed && { transform: [{ scale: 0.95 }] },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Cambiar`}
    >
      <Text style={[s.chipText, active && { color: colors.primaryOnTint, fontWeight: '600' }]} numberOfLines={1}>
        {label}
      </Text>
      <ChevronDown size={15} color={active ? colors.primary : colors.textSecondary} />
    </Pressable>
  );

  /**
   * Aviso del móvil tumbado: una píldora que filtra la lista (en las demás pantallas son tarjetas). Cuenta todos los pedidos,
   * así que al pulsarla quita los otros filtros: con el año 2025 puesto, una incidencia de 2026 dejaba la lista vacía.
   */
  const aviso = (st: 'incidents' | 'attention' | 'overdue', Icon: typeof Hourglass, tint: string, label: string) => {
    const sel = filters.status === st;
    return (
      <Pressable
        onPress={() => setFilters(sel ? { status: 'all' } : { ...DEFAULT_FILTERS, sort: filters.sort, status: st })}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          s.chip,
          !isDark && s.chipShadow,
          sel ? { backgroundColor: colors.primarySoft, borderColor: colors.primarySoftAlt } : { backgroundColor: hovered || pressed ? colors.surfaceAlt : colors.surface },
        ]}
        accessibilityRole="button"
        {...({ 'aria-pressed': sel } as object)}
        accessibilityLabel={`${label}. ${sel ? 'Quitar filtro' : 'Ver estos pedidos'}`}
        testID={`filter-${st}`}
      >
        <Icon size={16} color={tint} strokeWidth={2.2} />
        <Text style={[s.chipText, { fontWeight: '600' }, sel && { color: colors.primaryOnTint }]} numberOfLines={1}>{label}</Text>
      </Pressable>
    );
  };

  // Móvil tumbado: los botones de la fila del título son más bajos (se tocan igual en 44 px), y «Excel» baja con los filtros si caben todos en una fila
  const excelAbajo = short && width >= 768;
  const bajito = short && { minHeight: 32 };
  const suZona = short ? zona(6) : {};
  const excel = web && list.length > 0 && (
    <Pressable onPress={doExport} disabled={exporting} {...(excelAbajo ? {} : suZona)} style={[s.textBtn, { flexDirection: 'row', gap: 6 }, !excelAbajo && bajito]} accessibilityRole="button" accessibilityLabel={`Exportar ${plural(list.length, 'pedido')} a Excel`} testID="export-excel">
      <Download size={17} color={colors.primary} />
      <Text style={s.link}>{exporting ? 'Exportando…' : 'Excel'}</Text>
    </Pressable>
  );

  const listTitle =
    filters.status === 'incidents' ? 'Incidencias por resolver' : filters.status === 'attention' ? 'Requieren atención' : filters.status === 'overdue' ? 'Con retraso' : filters.status !== 'all' ? statusConfig[filters.status].label : 'Todos los pedidos';

  // En el móvil, espacios algo más justos: el primer pedido tiene que verse sin bajar (390 × 844)
  return (
    <View style={{ gap: phone || short ? 10 : 14 }}>
      {/* Contadores por estado: abren la lista filtrada. En el móvil, los cinco dentro de una sola tarjeta */}
      {(() => {
        // < 360 px: tres y dos por fila. Por encima, los cinco en fila a 12 px: «Procesando» ocupa 67,5 px y en un móvil
        // de 360 cada quinta parte mide 65, así que hasta 379 px cada casilla mide lo que su contenido y los importes
        // de 10.000 € o más van sin céntimos (enteros en la lista y en el nombre accesible)
        const tiny = width < 360;
        const tight = !tiny && width < 380;
        // los cinco en una sola tarjeta: móvil de pie y tumbado
        const juntos = phone || bajo;
        const tiles = STATUS_ORDER.map((st, i) => {
          const sel = filters.status === st;
          const cfg = statusConfig[st];
          const Icon = STATUS_ICONS[st];
          const dot = STATUS_DOT[st][isDark ? 'dark' : 'light'];
          // icono blanco sobre su color; en «Procesando» (amarillo), marrón oscuro para que se vea
          const onDot = st === 'processing' ? '#3D2C00' : '#FFFFFF';
          const tone = colors[cfg.textKey];
          return (
            <Pressable
              key={st}
              onPress={() => setFilters({ status: sel ? 'all' : st })}
              style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
                bajo ? [s.tileBajo, width < 700 && { paddingHorizontal: 4 }] : phone ? (tiny ? s.tileTiny : [s.tileSm, tight && s.tileTight]) : [s.tile, panel(colors, isDark), enter(i, 'pop', { step: 55 })],
                // elegido: en el móvil, tinte y anillo en la casilla; en tableta y ordenador van en una capa sobre la
                // tarjeta blanca (sobre el fondo gris el texto no llegaba a 4,5:1)
                sel && juntos ? [{ backgroundColor: colors[cfg.bgKey] }, ring(dot)] : null,
                !sel && juntos && (hovered || pressed) ? { backgroundColor: colors.fill } : null,
                pressed && { transform: [{ scale: 0.97 }] },
                web && ({ cursor: 'pointer', transitionProperty: 'background-color, transform', transitionDuration: '200ms' } as object),
              ]}
              {...(!juntos && !sel ? fx('lift') : {})}
              accessibilityRole="button"
              aria-selected={sel}
              accessibilityLabel={
                juntos
                  ? `${cfg.label}: ${counts[st].n} pedidos, ${formatCurrency(counts[st].total)}. ${sel ? 'Quitar filtro' : 'Ver estos pedidos'}`
                  : `${cfg.label}: ${counts[st].n} pedidos. ${sel ? 'Quitar filtro' : 'Ver estos pedidos'}`
              }
              testID={`counter-${st}`}
            >
              {!juntos && sel && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 20, backgroundColor: colors[cfg.bgKey] }, ring(dot)]} />}
              {bajo ? (
                <>
                  <View style={[s.tileIcSm, { backgroundColor: dot }]}>
                    <Icon size={13} color={onDot} strokeWidth={2.5} />
                  </View>
                  <View style={{ flexShrink: 1, minWidth: 0 }}>
                    <View style={[s.tileSmTop, { alignItems: 'baseline' }]}>
                      <CountText style={[s.tileCntSm, { fontSize: 17, lineHeight: 20 }, sel && { color: tone }]} value={counts[st].n} />
                      <Text style={[s.tileLbSm, { marginTop: 0, flexShrink: 1 }, sel && { color: tone }]} numberOfLines={1}>
                        {cfg.label}
                      </Text>
                    </View>
                    <Text style={[s.tileAmSm, sel && { color: colors.text }]} numberOfLines={1}>
                      {phoneAmount(counts[st].total, 100000)}
                    </Text>
                  </View>
                </>
              ) : phone ? (
                <>
                  <View style={s.tileSmTop}>
                    <View style={[s.tileIcSm, { backgroundColor: dot }]}>
                      <Icon size={13} color={onDot} strokeWidth={2.5} />
                    </View>
                    <CountText style={[s.tileCntSm, sel && { color: tone }]} value={counts[st].n} />
                  </View>
                  <Text style={[s.tileLbSm, sel && { color: tone }]} numberOfLines={1}>
                    {cfg.label}
                  </Text>
                  <Text style={[s.tileAmSm, sel && { color: colors.text }]} numberOfLines={1}>
                    {phoneAmount(counts[st].total, tight ? 10000 : 100000)}
                  </Text>
                </>
              ) : (
                <>
                  <View style={s.tileTop}>
                    <View style={[s.tileIc, { backgroundColor: dot }]}>
                      <Icon size={19} color={onDot} strokeWidth={2.1} />
                    </View>
                    <CountText style={[s.tileCnt, sel && { color: tone }]} value={counts[st].n} />
                  </View>
                  <Text style={[s.tileLb, width < 900 && { fontSize: 14 }, sel && { color: tone }]} numberOfLines={1}>
                    {cfg.label}
                  </Text>
                  <Text style={[s.tileAm, sel && { color: colors.text }]} numberOfLines={1}>
                    {formatCurrency(counts[st].total)}
                  </Text>
                </>
              )}
            </Pressable>
          );
        });
        return juntos ? (
          // «status-strip»: los cinco en una fila; «status-grid»: tres y dos (320 px)
          <View style={[s.sumCard, bajo && s.sumCardBaja, panel(colors, isDark), tiny && { justifyContent: 'center' }, enter(0, 'pop')]} testID={tiny ? 'status-grid' : 'status-strip'}>
            {tiles}
          </View>
        ) : (
          <View style={s.sumRow}>{tiles}</View>
        );
      })()}

      {/* Móvil tumbado: incidencias y avisos en una fila de píldoras que filtran la lista (si no hay nada, no ocupa sitio) */}
      {short && (incidents.length > 0 || attentionCount > 0) && (
        <View style={[s.avisos, enter(1, 'pop', { step: 55 })]} testID="incidents-panel">
          {incidents.length > 0 && aviso('incidents', Hourglass, red, `${plural(incidents.length, 'incidencia')} por resolver`)}
          {attentionCount > 0 && aviso('attention', AlertTriangle, colors.warning, attentionCount === 1 ? '1 requiere atención' : `${attentionCount} requieren atención`)}
          {lateCount > 0 && aviso('overdue', CalendarClock, colors.error, `${lateCount} con retraso`)}
        </View>
      )}

      {/* Incidencias por resolver: resumen y filtro */}
      {!short && (() => {
        const sel = filters.status === 'incidents';
        const n = incidents.length;
        const wide = width >= 900;
        const max = wide ? 6 : 3;
        return (
          <View style={[s.card, phone && { paddingVertical: 14 }, panel(colors, isDark), enter(phone ? 1 : 5, 'pop', { step: 55 })]} testID="incidents-panel">
            <View style={s.incHead}>
              <View style={[s.ib, { backgroundColor: n ? colors.fill : colors.successBg }]}>
                <Hourglass size={21} color={n ? colors.textSecondary : colors.success} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.cardTitle} numberOfLines={2}>Incidencias por resolver</Text>
                <Text style={s.cardSub} numberOfLines={2}>
                  {n ? `${n} producto${n === 1 ? '' : 's'} pendiente${n === 1 ? '' : 's'} de pago · ${incidentOrders} pedido${incidentOrders === 1 ? '' : 's'}` : 'Todo al día: no hay pagos pendientes con fabricantes'}
                </Text>
              </View>
              {width >= 520 && <CountText style={[s.big, { color: n ? red : colors.success }]} value={n} />}
              {n > 0 && (
                <Pressable
                  onPress={() => setFilters({ status: sel ? 'all' : 'incidents' })}
                  style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [s.textBtn, (hovered || pressed) && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  aria-selected={sel}
                  testID="filter-incidents"
                >
                  <Text style={[s.link, sel && { fontWeight: '600' }]}>{sel ? 'Ver todos' : 'Filtrar'}</Text>
                </Pressable>
              )}
            </View>
            {n > 0 && (
              <View style={[s.incList, wide && s.incListWide]}>
                {incidents.slice(0, max).map((x, k) => (
                  <Pressable
                    key={`${x.order.id}-${x.index}`}
                    onPress={() => open(x.order)}
                    style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
                      s.incItem,
                      phone && { paddingVertical: 10 },
                      { borderTopColor: colors.divider },
                      wide && s.incItemWide,
                      (hovered || pressed) && { backgroundColor: hoverBg },
                      enter(k, 'rise', { base: 200, step: 45 }),
                    ]}
                    accessibilityRole="link"
                    testID={`incident-${x.order.id}-${x.index}`}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <View style={s.incItemHead}>
                        <Text style={s.incItemTitle} numberOfLines={2}>{x.product}</Text>
                        <Text style={s.incItemRef} numberOfLines={1}>{orderRefLabel(x.order)}</Text>
                      </View>
                      <View style={[s.iconLine, { alignItems: 'flex-start' }]}>
                        <Hourglass size={13} color={red} strokeWidth={2.4} style={{ marginTop: 2 }} />
                        <Text style={[s.incItemText, { color: red }]} numberOfLines={2}>{x.text}</Text>
                      </View>
                    </View>
                    <ChevronRight size={16} color={colors.textTertiary} />
                  </Pressable>
                ))}
                {n > max && !sel && (
                  <Pressable onPress={() => setFilters({ status: 'incidents' })} style={[s.textBtn, { alignSelf: 'flex-start', paddingHorizontal: 0 }]} accessibilityRole="button">
                    <Text style={[s.link, { color: red }]}>{`Ver las ${n}`}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        );
      })()}

      {/* Atención: tarjeta con el aviso y los filtros */}
      {!short && attentionCount > 0 && (
        <View style={[s.card, s.att, panel(colors, isDark), enter(phone ? 2 : 6, 'pop', { step: 55 })]}>
          <View style={s.attMain}>
            <View style={[s.ib, { backgroundColor: colors.warningBg }]}>
              <AlertTriangle size={21} color={colors.warning} strokeWidth={2} />
            </View>
            <Text style={s.attText}>
              <Text style={{ fontWeight: '600' }}>
                {attentionCount} {attentionCount === 1 ? 'pedido requiere' : 'pedidos requieren'} atención
              </Text>
              {lateCount > 0 ? <Text style={{ color: colors.error }}> · {lateCount} con retraso</Text> : null}
            </Text>
          </View>
          <View style={[s.attActions, phone && { marginTop: -8, marginBottom: -10 }]}>
            {lateCount > 0 && (
              <Pressable onPress={() => setFilters({ status: filters.status === 'overdue' ? 'all' : 'overdue' })} style={s.textBtn} accessibilityRole="button" testID="filter-overdue">
                <Text style={[s.link, { color: colors.error }]}>{filters.status === 'overdue' ? 'Ver todos' : 'Ver retrasados'}</Text>
              </Pressable>
            )}
            <Pressable onPress={() => setFilters({ status: filters.status === 'attention' ? 'all' : 'attention' })} style={s.textBtn} accessibilityRole="button" testID="filter-attention">
              <Text style={s.link}>{filters.status === 'attention' ? 'Ver todos' : 'Ver cuáles'}</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Lista */}
      <View style={{ marginTop: phone || short ? 4 : 12 }}>
        {/* por encima de la fila de filtros, para que su zona de toque responda entera */}
        <View style={[s.listHead, short && { zIndex: 1 }]}>
          <Text style={[s.sectionTitle, short && { fontSize: 17, lineHeight: 24, letterSpacing: -0.3 }]} accessibilityRole="header">
            {listTitle} <Text style={s.sectionCount}>{list.length}</Text>
          </Text>
          <View style={s.listHeadActions}>
            {nActive > 0 && (
              <Pressable onPress={() => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort })} style={[s.textBtn, bajito]} {...suZona} accessibilityRole="button" testID="clear-filters">
                <Text style={s.link}>Quitar filtros ({nActive})</Text>
              </Pressable>
            )}
            {!excelAbajo && excel}
          </View>
        </View>
        {showReasons && (
          <Text style={s.ruleNote}>
            Reglas: fecha prevista vencida; pendiente más de {ATTENTION_RULES.pendingDays} días sin cambios; procesando o enviado más de {ATTENTION_RULES.activeDays} días sin cambios; sin cliente o con importe 0 €.
          </Text>
        )}
        {/* En móvil, en varias filas y sin el icono (en una sola fila con desplazamiento lateral no se veía que había más) */}
        <View style={[s.chips, (phone || short) && [s.chipsWrap, { paddingTop: short ? 6 : 4, paddingBottom: 12 }]]}>
          {!phone && !short && (
            <View style={s.filterIcon}>
              <SlidersHorizontal size={17} color={colors.textSecondary} />
            </View>
          )}
          {chip('year', filters.year || 'Año', !!filters.year)}
          {chip('manufacturer', mfName ?? 'Referencia', !!filters.manufacturerId)}
          {(owners.length > 0 || !!filters.owner) && chip('owner', filters.owner === '__none' ? 'Sin responsable' : filters.owner || 'Responsable', !!filters.owner)}
          {chip('period', filters.period === 'all' ? 'Fecha' : PERIOD_LABELS[filters.period], filters.period !== 'all')}
          {chip('sort', SORT_LABELS[filters.sort], false)}
          {excelAbajo && excel}
        </View>

        {orders.length === 0 ? (
          <View style={[s.card, s.empty, panel(colors, isDark)]}>
            <Text style={s.emptyTitle}>Aún no hay pedidos</Text>
            <Text style={s.emptyText}>Crea el primero con «Nuevo pedido».</Text>
          </View>
        ) : list.length === 0 ? (
          <View style={[s.card, s.empty, panel(colors, isDark)]}>
            <Text style={s.emptyTitle}>Ningún pedido coincide</Text>
            <Text style={s.emptyText}>Prueba con otra búsqueda o quita los filtros.</Text>
            <Pressable onPress={() => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort })} style={[s.emptyBtn, { backgroundColor: colors.fill }]} accessibilityRole="button">
              <Text style={[s.link, { fontWeight: '600' }]}>Quitar filtros</Text>
            </Pressable>
          </View>
        ) : table ? (
          <OrderTable orders={shown} onOpen={open} showReasons={showReasons} />
        ) : (
          <OrderCards orders={shown} onOpen={open} twoCols={twoCols} showReasons={showReasons} />
        )}
        {list.length > shown.length && (
          <Pressable onPress={() => setVisible(visible + 50)} style={({ pressed }) => [s.moreBtn, { opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button">
            <Text style={[s.link, { fontWeight: '600' }]}>
              Mostrar más ({shown.length} de {list.length})
            </Text>
          </Pressable>
        )}
      </View>

      {sp && <SelectSheet visible title={sp.title} options={sp.options} selected={sp.selected} onSelect={sp.onSelect} onClose={() => setSheet(null)} />}
    </View>
  );
}

// ------------------------------------------------------------------ piezas reutilizables

/** Anillo interior de 2 px (contador elegido) */
function ring(color: string): object {
  return Platform.OS === 'web' ? { boxShadow: `inset 0 0 0 2px ${color}` } : { borderWidth: 2, borderColor: color };
}

const eurosSinCentimos = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0 });

/** Importe del resumen en el móvil: exacto por debajo de `whole`; desde ahí, sin céntimos o en millones, para que quepa sin cortarse (el exacto lo lee el lector de pantalla) */
function phoneAmount(v: number, whole: number): string {
  const a = Math.abs(v);
  if (a < whole) return formatCurrency(v);
  if (a < 1e6) return eurosSinCentimos.format(v);
  return `${(v / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 2 })} M€`;
}

/** Número que cuenta hasta su valor (contadores de estado) */
function CountText({ value, style }: { value: number; style: React.ComponentProps<typeof Text>['style'] }) {
  const v = useCountUp(value, 1100, 200);
  return <Text style={style}>{Math.round(v)}</Text>;
}

export function ExpectedText({ o, prefix = '' }: { o: Order; prefix?: string }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  if (!o.expected_date) return <Text style={s.tdSub}>—</Text>;
  const late = overdueDays(o);
  const isLate = late !== null && late > 0;
  return (
    <Text style={[s.tdSub, isLate && { color: colors.error, fontWeight: '600' }]} accessibilityLabel={isLate ? `Previsto ${formatISODate(o.expected_date)}, retrasado ${late} días` : undefined}>
      {prefix}
      {formatISODate(o.expected_date)}
      {isLate ? ` · ${late} d de retraso` : late === 0 ? ' · hoy' : ''}
    </Text>
  );
}

/** Referencia propia (ESP-620) con el año aparte, en gris; si no hay, la automática. */
function RefText({ o, style, yearStyle, lines = 1 }: { o: Order; style: TextStyle; yearStyle: TextStyle; lines?: number }) {
  const r = orderRef(o);
  return (
    <Text style={style} numberOfLines={lines} testID={`order-ref-${o.id}`}>
      {r.ref}
      {r.manual && !!o.year && <Text style={yearStyle}>{` (${o.year})`}</Text>}
    </Text>
  );
}

/** Nº de factura y nº de proforma, juntos en una línea (solo los que tenga el pedido) */
function DocRefs({ o }: { o: Order }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const c = o.customer;
  const refs = ([['Fra.', c?.numero_factura], ['Prof.', c?.oferta_proforma]] as const)
    .map(([k, v]) => [k, (v ?? '').trim()] as const)
    .filter(([, v]) => !!v);
  if (refs.length === 0) return null;
  return (
    <View style={s.docRefs} testID={`doc-refs-${o.id}`}>
      <FileText size={15} color={colors.textSecondary} />
      {refs.map(([k, v]) => (
        <Text key={k} style={[s.ctc, { flexShrink: 1 }]} numberOfLines={1}>
          <Text>{k} </Text>
          <Text style={{ color: colors.text, fontWeight: '600' }}>{v}</Text>
        </Text>
      ))}
    </View>
  );
}

/** Incidencias del pedido (productos pendientes de pago al fabricante), en rojo sobre un tinte rosado */
function IncidentLine({ o }: { o: Order }) {
  const { colors, isDark } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const inc = orderIncidents(o);
  if (inc.length === 0) return null;
  const tc = isDark ? '#FF6961' : '#C4001A';
  return (
    <View style={[s.incLine, { backgroundColor: INC + (isDark ? '26' : '17'), borderColor: INC + '59' }]} testID={`order-incidents-${o.id}`}>
      <Hourglass size={13} color={tc} strokeWidth={2.4} style={{ marginTop: 2 }} />
      <Text style={[s.incLineText, { color: tc }]} numberOfLines={2}>
        {inc.length === 1 ? `Pendiente de pago: ${inc[0]!.product}` : `${inc.length} productos pendientes de pago`}
      </Text>
    </View>
  );
}

/** Fabricantes reales de los productos del pedido (si se han elegido) */
function SupplierLine({ o }: { o: Order }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const names = orderSupplierNames(o.items);
  if (names.length === 0) return null;
  return (
    <View style={s.iconLine} testID={`order-suppliers-${o.id}`}>
      <Factory size={14} color={colors.textSecondary} />
      <Text style={[s.tdSub, { flexShrink: 1, color: colors.text }]} numberOfLines={1}>{names.join(', ')}</Text>
    </View>
  );
}

/** Una sola línea corta bajo el estado: «47 d de retraso», «Previsto hoy» o «Previsto 15/01» (la fila no crece) */
function LateLine({ o }: { o: Order }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  if (!o.expected_date) return o.owner ? <Text style={[s.tdSub, { textAlign: 'right' }]} numberOfLines={1}>{o.owner}</Text> : null;
  const late = overdueDays(o);
  if (late !== null && late > 0) return <Text style={[s.tdSub, { color: colors.error, fontWeight: '700', textAlign: 'right' }]} numberOfLines={1}>{late} d de retraso</Text>;
  return <Text style={[s.tdSub, { textAlign: 'right' }]} numberOfLines={1}>{late === 0 ? 'Previsto hoy' : `Previsto ${formatISODate(o.expected_date).slice(0, 5)}`}</Text>;
}

/**
 * Lista de pedidos (ordenador) como la hoja Excel del propietario: una tarjeta con cabecera y una fila por pedido,
 * de izquierda a derecha y de lo más importante a lo menos: quién es el cliente y cómo contactarle, qué pedido es,
 * qué se le vende y cuánto suma con su estado.
 */
export function OrderTable({ orders, onOpen, showReasons }: { orders: Order[]; onOpen: (o: Order) => void; showReasons?: boolean }) {
  const { colors, isDark } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const hoverBg = isDark ? 'rgba(118,118,128,0.14)' : 'rgba(118,118,128,0.07)';
  return (
    <View style={[s.table, panel(colors, isDark)]}>
      <View style={[s.tr, s.th]}>
        <Text style={[s.thText, s.cClient]}>Cliente y referencias</Text>
        <Text style={[s.thText, s.cRef]}>Pedido</Text>
        <Text style={[s.thText, s.cItems]}>Productos</Text>
        <Text style={[s.thText, s.cTotal, { textAlign: 'right' }]}>Total y estado</Text>
      </View>
      {orders.map((o, i) => {
        const reasons = showReasons ? attentionReasons(o) : [];
        const c = o.customer;
        const person = [c?.contacto, c?.departamento].filter(x => x?.trim()).join(' · ');
        const it = itemsSummary(o);
        return (
          <Pressable
            key={o.id}
            onPress={() => onOpen(o)}
            style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
              s.tr,
              s.trBody,
              enter(i, 'rise', { base: 120, step: 35 }),
              i > 0 && s.rowBorder,
              (hovered || pressed) && { backgroundColor: hoverBg },
              Platform.OS === 'web' && ({ cursor: 'pointer', transitionProperty: 'background-color', transitionDuration: '200ms' } as object),
            ]}
            accessibilityRole="link"
            accessibilityLabel={`Pedido ${orderRefLabel(o)}, ${c?.nombre_empresa || 'sin cliente'}, ${it.label}, ${orderStatusLabel(o)}, ${formatCurrency(o.total_with_vat)}`}
            testID={`order-row-${o.id}`}
          >
            <View style={[s.cClient, { gap: 2 }]}>
              <Text style={s.clientText} numberOfLines={1}>{c?.nombre_empresa || 'Sin cliente'}</Text>
              {reasons.length > 0 ? (
                <Text style={s.why} numberOfLines={2}>{reasons.join(' · ')}</Text>
              ) : person ? (
                <Text style={s.ctc} numberOfLines={1}>{person}</Text>
              ) : null}
              <DocRefs o={o} />
              <IncidentLine o={o} />
              {!!c?.telefono_1 && (
                <View style={s.iconLine}>
                  <Phone size={15} color={colors.textSecondary} />
                  <Text style={s.ctc} numberOfLines={1}>{c.telefono_1}</Text>
                </View>
              )}
              {!!c?.email && (
                <View style={s.iconLine}>
                  <Mail size={15} color={colors.textSecondary} />
                  <Text style={[s.ctc, { flexShrink: 1 }]} numberOfLines={1}>{c.email}</Text>
                </View>
              )}
            </View>
            <View style={[s.cRef, { gap: 2 }]}>
              <RefText o={o} style={s.refText} yearStyle={s.refYear} />
              <Text style={s.tdSub} numberOfLines={1}>
                {formatDate(o.created_at)}
              </Text>
              <View style={s.iconLine}>
                <Tags size={14} color={colors.textSecondary} />
                <Text style={[s.tdSub, { flexShrink: 1 }]} numberOfLines={1}>{o.manufacturer_name} · {o.year}</Text>
              </View>
              <SupplierLine o={o} />
            </View>
            <View style={[s.cItems, { gap: 3 }]}>
              <View style={s.iconLine}>
                <Package size={16} color={colors.textSecondary} />
                <Text style={s.itemsLabel} numberOfLines={1}>{it.label}</Text>
              </View>
              <ItemDots o={o} />
              {it.names.slice(0, 2).map((n, k) => (
                <Text key={k} style={s.td} numberOfLines={1}>{n}</Text>
              ))}
              {it.names.length > 2 && <Text style={s.tdSub}>y {it.names.length - 2} más</Text>}
            </View>
            <View style={[s.cTotal, { gap: 6, alignItems: 'flex-end' }]}>
              <Text style={s.totalText}>{formatCurrency(o.total_with_vat)}</Text>
              <View style={{ alignSelf: 'flex-end' }}><OrderStatusBadge order={o} size="sm" /></View>
              <LateLine o={o} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Pedidos como tarjetas: una columna en el móvil y dos en tableta (cada fila de dos, a la misma altura) */
export function OrderCards({ orders, onOpen, twoCols, showReasons }: { orders: Order[]; onOpen: (o: Order) => void; twoCols?: boolean; showReasons?: boolean }) {
  if (twoCols) {
    return (
      <View style={cards.two}>
        {orders.map((o, i) => (
          <View key={o.id} style={cards.cell}>
            <OrderCardItem order={o} onOpen={onOpen} showReasons={showReasons} index={i} fill />
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={cards.one}>
      {orders.map((o, i) => (
        <OrderCardItem key={o.id} order={o} onOpen={onOpen} showReasons={showReasons} index={i} />
      ))}
    </View>
  );
}

const cards = StyleSheet.create({
  one: { gap: 12 },
  two: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  cell: { width: '50%', paddingHorizontal: 6, paddingBottom: 12 },
});

/**
 * Pedido como tarjeta, de arriba abajo como el Excel: cliente, estado, referencia, contacto y documentos, productos,
 * seguimiento y, abajo, la referencia de pedido, el fabricante, la fecha y el total.
 */
export function OrderCardItem({ order: o, onOpen, showReasons, index = 0, fill }: { order: Order; onOpen: (o: Order) => void; showReasons?: boolean; index?: number; fill?: boolean }) {
  const { colors, isDark } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const reasons = showReasons ? attentionReasons(o) : [];
  const c = o.customer;
  const person = [c?.contacto, c?.departamento].filter(x => x?.trim()).join(' · ');
  const it = itemsSummary(o);
  return (
    <Pressable
      onPress={() => onOpen(o)}
      style={({ pressed }: { pressed: boolean; hovered?: boolean }) => [
        s.oCard,
        panel(colors, isDark),
        fill && { flex: 1 },
        enter(index, 'rise', { base: 120, step: 40 }),
        pressed && { transform: [{ scale: 0.985 }] },
        Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
      ]}
      accessibilityRole="link"
      accessibilityLabel={`Pedido ${orderRefLabel(o)}, ${c?.nombre_empresa || 'sin cliente'}, ${it.label}, ${orderStatusLabel(o)}, ${formatCurrency(o.total_with_vat)}`}
      testID={`order-card-${o.id}`}
      {...fx('lift')}
    >
      {/* El cliente primero (es lo que se busca); el estado y la referencia, debajo */}
      <Text style={s.oClient} numberOfLines={2}>{c?.nombre_empresa || 'Sin cliente'}</Text>
      <View style={s.oPill}>
        <OrderStatusBadge order={o} size="sm" />
      </View>
      {/* En dos líneas: una referencia manual larga no se corta con «…» */}
      <RefText o={o} style={s.oRef} yearStyle={s.refYear} lines={2} />
      <View style={s.oInfo}>
        {!!person && <Text style={s.ctc} numberOfLines={1}>{person}</Text>}
        <DocRefs o={o} />
        <IncidentLine o={o} />
        {!!c?.telefono_1 && (
          <View style={s.iconLine}>
            <Phone size={15} color={colors.textSecondary} />
            <Text style={s.ctc} numberOfLines={1}>{c.telefono_1}</Text>
          </View>
        )}
        {!!c?.email && (
          <View style={s.iconLine}>
            <Mail size={15} color={colors.textSecondary} />
            <Text style={[s.ctc, { flexShrink: 1 }]} numberOfLines={1}>{c.email}</Text>
          </View>
        )}
      </View>
      <View style={[s.oItems, { backgroundColor: colors.surfaceAlt }]}>
        <View style={s.iconLine}>
          <Package size={16} color={colors.textSecondary} />
          <Text style={s.itemsLabel} numberOfLines={1}>{it.label}</Text>
        </View>
        <ItemDots o={o} />
        {it.names.length > 0 && (
          <Text style={s.td} numberOfLines={2}>
            {it.names[0]}
            {it.names.length > 1 ? ` y ${it.names.length - 1} más` : ''}
          </Text>
        )}
      </View>
      {reasons.length > 0 && <Text style={[s.why, { marginTop: 8 }]}>{reasons.join(' · ')}</Text>}
      {(!!o.expected_date || !!o.owner || !!o.next_action) && (
        <View style={s.follow}>
          {!!o.expected_date && <ExpectedText o={o} prefix="Previsto " />}
          {!!o.owner && <Text style={s.tdSub}>{o.owner}</Text>}
          {!!o.next_action && (
            <Text style={[s.tdSub, { flexBasis: '100%', color: colors.text }]} numberOfLines={2}>
              → {o.next_action}
            </Text>
          )}
        </View>
      )}
      <View style={[s.iconLine, s.oRfn]}>
        <Tags size={14} color={colors.textSecondary} />
        <Text style={[s.tdSub, { flexShrink: 1 }]} numberOfLines={1}>{o.manufacturer_name} · {o.year}</Text>
      </View>
      <SupplierLine o={o} />
      <View style={s.oBottom}>
        <Text style={s.tdSub} numberOfLines={1}>{formatDate(o.created_at)}</Text>
        <Text style={s.oTotal}>{formatCurrency(o.total_with_vat)}</Text>
      </View>
    </Pressable>
  );
}

function makeStyles(c: ThemeColors) {
  const web = Platform.OS === 'web';
  return StyleSheet.create({
    // Contadores (ordenador y tableta): cinco tarjetas en fila
    sumRow: { flexDirection: 'row', gap: 12 },
    tile: { flex: 1, minWidth: 0, borderRadius: 20, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 14 },
    tileTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
    tileIc: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    tileCnt: { fontSize: 30, lineHeight: 34, fontWeight: '700', color: c.text, letterSpacing: -0.6, fontVariant: ['tabular-nums'], marginTop: -3 },
    tileLb: { marginTop: 12, fontSize: 15, fontWeight: '600', color: c.text, letterSpacing: -0.2 },
    tileAm: { fontSize: 13, color: c.textSecondary, fontVariant: ['tabular-nums'], marginTop: 1 },
    // Contadores (móvil): una tarjeta con los cinco en fila (tres y dos por debajo de 360 px)
    sumCard: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 2, rowGap: 6 },
    tileSm: { flex: 1, minWidth: 0, alignItems: 'center', borderRadius: 14, paddingTop: 6, paddingBottom: 5 },
    tileTight: { flexBasis: 'auto', flexShrink: 1 },
    // tumbado: cada estado en una línea (icono, número y nombre, y debajo el importe); el ancho, según su contenido
    tileBajo: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 14, paddingHorizontal: 8, paddingVertical: 3 },
    sumCardBaja: { flexWrap: 'nowrap', paddingVertical: 4, paddingHorizontal: 4 },
    avisos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tileTiny: { width: '33.333%', alignItems: 'center', borderRadius: 14, paddingTop: 6, paddingBottom: 5 },
    tileSmTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    tileIcSm: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    tileCntSm: { fontSize: 19, fontWeight: '700', color: c.text, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
    tileLbSm: { marginTop: 3, fontSize: 12, fontWeight: '600', color: c.text, letterSpacing: -0.25 },
    tileAmSm: { fontSize: 12, color: c.textSecondary, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
    // Tarjetas de aviso (incidencias y atención)
    card: { borderRadius: 22, paddingVertical: 16, paddingHorizontal: 18 },
    ib: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    cardTitle: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3, color: c.text },
    cardSub: { fontSize: 14, lineHeight: 19, color: c.textSecondary, marginTop: 1 },
    big: { fontSize: 30, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
    incHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    incList: { marginTop: 10 },
    incListWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24 },
    incItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 8, marginHorizontal: -8, borderTopWidth: StyleSheet.hairlineWidth, borderRadius: 10, ...(web ? ({ cursor: 'pointer', transitionProperty: 'background-color', transitionDuration: '200ms' } as object) : {}) },
    incItemWide: { flexBasis: 320, flexGrow: 1, maxWidth: '50%' } as object,
    incItemHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, rowGap: 1 },
    incItemTitle: { fontSize: 15, fontWeight: '600', color: c.text, letterSpacing: -0.2, flexShrink: 1 },
    incItemRef: { fontSize: 14, color: c.textSecondary, fontVariant: ['tabular-nums'] },
    incItemText: { fontSize: 13.5, fontWeight: '600', flexShrink: 1 },
    att: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 4, paddingVertical: 12 },
    attMain: { flexDirection: 'row', alignItems: 'center', gap: 12, flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 0 },
    attText: { flex: 1, minWidth: 0, fontSize: 15, lineHeight: 20, color: c.text },
    attActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 44 },
    textBtn: { minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, ...(web ? ({ cursor: 'pointer', transitionProperty: 'opacity', transitionDuration: '150ms' } as object) : {}) },
    link: { fontSize: 15, color: c.primary, fontWeight: '500', letterSpacing: -0.2 },
    // Cabecera de la lista y filtros
    listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: 18, flexWrap: 'wrap' },
    listHeadActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    sectionTitle: { fontSize: 22, fontWeight: '700', color: c.text, letterSpacing: -0.5, paddingHorizontal: 2 },
    sectionCount: { fontWeight: '600', color: c.textSecondary },
    ruleNote: { fontSize: 13, lineHeight: 18, color: c.textSecondary, paddingHorizontal: 2, marginBottom: 4 },
    chips: { flexDirection: 'row', gap: 8, paddingBottom: 14, paddingTop: 6, alignItems: 'center' },
    chipsWrap: { flexWrap: 'wrap' },
    filterIcon: { width: 28, alignItems: 'center' },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 44, paddingLeft: 15, paddingRight: 13, borderRadius: radius.pill, borderWidth: 1, borderColor: c.divider, maxWidth: 260, ...(web ? ({ cursor: 'pointer', transitionProperty: 'transform, background-color', transitionDuration: '250ms' } as object) : {}) },
    chipShadow: web ? ({ boxShadow: '0 1px 2px rgba(0,0,0,0.06)' } as object) : {},
    chipText: { fontSize: 14, color: c.text, fontWeight: '500', letterSpacing: -0.15 },
    empty: { padding: 28, alignItems: 'center', gap: 6 },
    emptyTitle: { fontSize: 17, fontWeight: '600', color: c.text },
    emptyText: { fontSize: 14, color: c.textSecondary, textAlign: 'center' },
    emptyBtn: { marginTop: 8, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', borderRadius: radius.pill },
    // Tabla (ordenador)
    table: { borderRadius: 22, overflow: 'hidden' },
    tr: { flexDirection: 'row', alignItems: 'flex-start', columnGap: 22, paddingHorizontal: 24 },
    th: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.divider },
    trBody: { paddingVertical: 18 },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider },
    thText: { fontSize: 13, fontWeight: '600', color: c.textSecondary },
    cClient: { flex: 1.5, minWidth: 0 },
    cRef: { flex: 1, minWidth: 0 },
    cItems: { flex: 1.3, minWidth: 0 },
    cTotal: { width: 150, flexShrink: 0 },
    clientText: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.text, letterSpacing: -0.3 },
    refText: { fontSize: 15, fontWeight: '600', color: c.reference, fontVariant: ['tabular-nums'] },
    refYear: { fontSize: 15, fontWeight: '500', color: c.textSecondary },
    totalText: { fontSize: 19, letterSpacing: -0.4, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'], ...(web ? ({ whiteSpace: 'nowrap' } as object) : {}) },
    // Piezas comunes de filas y tarjetas
    td: { fontSize: 14, lineHeight: 19, color: c.text },
    tdSub: { fontSize: 13, lineHeight: 18, color: c.textSecondary, fontVariant: ['tabular-nums'] },
    ctc: { fontSize: 14, lineHeight: 19, color: c.textSecondary, fontVariant: ['tabular-nums'] },
    why: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: c.warning },
    itemsLabel: { fontSize: 14, fontWeight: '600', color: c.text, flexShrink: 1 },
    iconLine: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
    docRefs: { flexDirection: 'row', alignItems: 'center', columnGap: 6, minWidth: 0, flexWrap: 'wrap' },
    // En dos líneas si hace falta (el producto no se corta), por eso no es una píldora
    incLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 5, alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, borderWidth: 1, marginTop: 3, marginBottom: 2 },
    incLineText: { fontSize: 13, lineHeight: 17, fontWeight: '600', flexShrink: 1 },
    // Tarjeta de pedido (móvil y tableta)
    oCard: { borderRadius: 22, paddingTop: 16, paddingBottom: 16, paddingHorizontal: 18 },
    oClient: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.text, letterSpacing: -0.35 },
    oPill: { flexDirection: 'row', marginTop: 6, marginBottom: 4 },
    oRef: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.reference, fontVariant: ['tabular-nums'], marginTop: 2 },
    oInfo: { gap: 1, marginTop: 8 },
    oItems: { gap: 3, marginTop: 12, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 14 },
    follow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 2, marginTop: 10 },
    oRfn: { marginTop: 12 },
    oBottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginTop: 'auto', paddingTop: 6 },
    oTotal: { flexShrink: 0, fontSize: 21, lineHeight: 24, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
    moreBtn: { alignSelf: 'center', marginTop: 12, minHeight: 44, paddingHorizontal: 18, justifyContent: 'center' },
  });
}

/** Un punto de color por producto (verde entregado, azul enviado, amarillo procesando, gris pendiente) y el recuento;
 *  solo si algún producto tiene estado propio (los pedidos de antes se ven como siempre) */
function ItemDots({ o }: { o: Order }) {
  const { colors, isDark } = useTheme();
  const items = o.items ?? [];
  const p = itemProgress(items, o.status);
  if (p.total === 0 || !hasItemStatuses(items)) return null;
  const parts = (['delivered', 'shipped', 'pending', 'none'] as const).filter(k => p[k] > 0).map(k => itemCountText(k, p[k]));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: 8, rowGap: 3, flexWrap: 'wrap' }} accessibilityLabel={parts.join(', ')}>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {items.slice(0, 10).map((x, k) => (
          <View key={k} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: itemTone(effectiveItemStatus(o, x), colors, isDark).dot }} />
        ))}
      </View>
      <Text style={{ fontSize: 12.5, fontWeight: '600', color: colors.textSecondary }} numberOfLines={1}>{parts.join(' · ')}</Text>
    </View>
  );
}
