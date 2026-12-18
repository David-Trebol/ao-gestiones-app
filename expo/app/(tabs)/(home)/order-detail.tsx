import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Briefcase, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronUp, Clock, Euro, Factory, FileText, History, IdCard, Mail, MapPin, MoreHorizontal, Package, Paperclip, Pencil, Phone, Receipt, Route, StickyNote, Tags, Truck, User, UserRound, XCircle } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { CompactTitleBar, PAGE_MAX, useCollapsingTitle, usePageLayout } from '@/components/Page';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL } from '@/components/AppNav';
import { canvas, heroFill, panel } from '@/constants/theme';
import { enter, fx, pulse, sheen, useCountUp } from '@/constants/motion';
import { ITEM_STATUS_COUNT, ITEM_STATUS_LABEL, itemCountText, itemProgress, itemTone } from '@/constants/itemStatus';
import { ITEM_OF_ORDER, effectiveItemStatus, lowestStageIndex, orderStage, stageCountText, stageLabel } from '@/utils/orderStatus';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { ThemeColors } from '@/constants/colors';
import { STATUS_ICONS, statusConfig } from '@/components/StatusBadge';
import SelectSheet from '@/components/SelectSheet';
import { showToast } from '@/components/Toast';
import { FileViewerModal, FilesGrid, fileKey, type FileEntry } from '@/components/editor/OrderFiles';
import HistoryList from '@/components/order/HistoryList';
import { SUPPLIER_EVENT_ICON, SUPPLIER_EVENT_LABEL, SUPPLIER_EVENT_SHORT, SUPPLIER_EVENT_TINT, SUPPLIER_PENDING_TINT, SUPPLIER_STEPS, SUPPLIER_TINT, dmy, isPaymentPending, nextSupplierStep, orderSupplierNames, sortedLog, supplierSteps } from '@/constants/supplierLog';
import type { Customer, ItemStatus, OrderItem, OrderStatus } from '@/types';
import { formatCurrency, formatDate } from '@/utils/calculations';
import { margin, orderFigures } from '@/utils/analytics';
import { orderRef, orderRefLabel } from '@/utils/references';
import { mailtoUrl, telUrl } from '@/utils/contact';
import { addressLine, formatISODate, itemsSummary, overdueDays } from '@/utils/orderFilters';
import type { EditSection } from '@/utils/orderForm';
import { buildHistory, historyDate, useOrderHistory, type HistoryItem } from '@/hooks/useOrderHistory';

const pctFmt = new Intl.NumberFormat('es-ES', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Pasos del pedido en la barra de progreso (Cancelado va aparte) */
const STEPS: OrderStatus[] = ['pending', 'processing', 'shipped', 'delivered'];

/** Porcentaje escrito como «21 %» o «10,5 %» */
const pctLabel = (r: number) => `${String(r).replace('.', ',')} %`;

/** Espacios que no parten la línea: así una cifra («456,00 €», «IVA 21 %») nunca queda partida en dos */
const nb = (t: string) => t.replace(/ /g, ' ');
/** Separador «·» pegado a lo de antes: si la línea se parte, el punto queda al final y nunca suelto al principio */
const SEP = ' · ';
/** Texto suave sobre el naranja de la cabecera con contraste suficiente (≥ 4,5:1) */
const HERO_SOFT_TEXT = 'rgba(0, 42, 57, 0.86)';

/** Tipos de IVA distintos de unas líneas, de mayor a menor */
function vatRates(lines: { vat_percentage: number }[]): number[] {
  return [...new Set(lines.map(l => Number(l.vat_percentage) || 0))].sort((a, b) => b - a);
}

/** IVA del pedido en palabras: «Con IVA 21 %», «Con IVA 21 % y 10 %» o «Sin IVA». Solo se muestra: no cambia ningún cálculo. */
function vatLabel(rates: number[]): string {
  const pos = rates.filter(r => r > 0);
  if (!pos.length) return 'Sin IVA';
  return `Con IVA ${pos.map(pctLabel).join(' y ')}${rates.includes(0) ? ' (y líneas sin IVA)' : ''}`;
}

/** Dirección de entrega en líneas (vacía si se entrega en la de facturación) */
function deliveryLines(c: Customer): string[] {
  const has = (v?: string | null): v is string => !!v && !!v.trim();
  const who = [c.entrega_contacto, c.entrega_telefono].filter(has).join(' · ');
  const city = [c.entrega_codigo_postal, c.entrega_provincia].filter(has).join(' ');
  return [c.entrega_nombre, who, c.entrega_direccion_1, c.entrega_direccion_2, city, c.entrega_pais].filter(has);
}

/**
 * Ficha del pedido: SOLO PARA VER. Aquí no se cambia nada (ni el estado, ni los fabricantes, ni la referencia),
 * para que nada se modifique ni se pierda sin querer. Cada bloque tiene «Editar», que abre el editor en esa parte.
 */
export default function OrderDetailScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const router = useRouter();
  const { orders, manufacturers, deleteOrder, restoreDeletedOrder, duplicateOrder, isLoading, loadError } = useData();
  const { colors, isDark } = useTheme();
  const { width, pad, content, bottomSpace } = usePageLayout();
  const { shown: compactShown, scrollProps } = useCollapsingTitle(90);
  const desktop = width >= 1024;
  const s = useMemo(() => makeStyles(colors), [colors]);
  const order = useMemo(() => orders.find(o => o.id === orderId), [orders, orderId]);
  // el total cuenta hasta su valor al abrir el pedido
  const totalShown = useCountUp(order?.total_with_vat ?? 0);
  // historial de cambios (se vuelve a leer cuando alguien guarda el pedido)
  const historyQuery = useOrderHistory(order?.id, order?.updated_at);
  const history = useMemo(() => (order && historyQuery.data ? buildHistory(historyQuery.data, order, manufacturers) : []), [order, historyQuery.data, manufacturers]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [tilesW, setTilesW] = useState(0);
  const [viewKey, setViewKey] = useState<string | null>(null);
  // Historial de cambios: plegado al abrir la ficha, para que no ocupe tanto (pedido por el propietario el 17/12/2026)
  const [historyOpen, setHistoryOpen] = useState(false);
  // Ancho real de la tabla de productos en ordenador: con él se eligen sus columnas
  const [invW, setInvW] = useState(0);

  const goBack = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), [router]);

  /** Abre el editor; con `section`, directamente en esa parte */
  const goEdit = useCallback(
    (section?: EditSection) => {
      if (order) router.push(`/order-form?editOrderId=${encodeURIComponent(order.id)}${section ? `&section=${section}` : ''}` as never);
    },
    [order, router],
  );

  /** «Restaurar»: abre el editor con el pedido como estaba antes de ese cambio (solo se guarda si se confirma) */
  const restoreVersion = useCallback(
    (h: HistoryItem) => {
      if (order) router.push(`/order-form?editOrderId=${encodeURIComponent(order.id)}&restore=${encodeURIComponent(String(h.entry.id))}` as never);
    },
    [order, router],
  );

  const handleDuplicate = useCallback(() => {
    if (!order) return;
    Alert.alert('Duplicar pedido', `Se creará una copia de ${orderRefLabel(order)} como pedido pendiente, sin nº de factura ni de recibo.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Duplicar',
        onPress: async () => {
          try {
            const copy = await duplicateOrder(order.id);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert('Pedido duplicado', `Se ha creado ${orderRefLabel(copy)}.`, [
              { text: 'Seguir aquí', style: 'cancel' },
              { text: 'Abrir la copia', onPress: () => router.replace(`/order-detail?orderId=${encodeURIComponent(copy.id)}` as never) },
            ]);
          } catch (e) {
            Alert.alert('No se pudo duplicar', (e as Error).message);
          }
        },
      },
    ]);
  }, [order, duplicateOrder, router]);

  const handleDelete = useCallback(() => {
    if (!order) return;
    Alert.alert('Eliminar pedido', `Se eliminará ${orderRefLabel(order)} y pasará a la papelera. Podrás recuperarlo cuando quieras desde Ajustes › Papelera de pedidos.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            const deleted = order; // el pedido tal como estaba, para poder deshacerlo
            await deleteOrder(deleted.id);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            goBack();
            // «Deshacer» durante unos segundos: lo vuelve a crear igual (mismo id, archivos e historial), sin ir a la Papelera
            showToast({
              message: `${orderRefLabel(deleted)} eliminado`,
              actionLabel: 'Deshacer',
              busyLabel: 'Recuperando…',
              duration: 10000,
              testID: 'undo-toast',
              onAction: async () => {
                try {
                  const { order: back, newReference } = await restoreDeletedOrder(deleted);
                  showToast({
                    message: newReference ? `Recuperado como ${orderRefLabel(back)} (su referencia ya la usaba otro pedido)` : `${orderRefLabel(back)} recuperado`,
                    actionLabel: 'Abrir',
                    duration: 6000,
                    testID: 'undo-done-toast',
                    onAction: () => router.push(`/order-detail?orderId=${encodeURIComponent(back.id)}` as never),
                  });
                } catch (e) {
                  Alert.alert('No se pudo deshacer', `${(e as Error).message} Puedes recuperarlo desde Ajustes › Papelera de pedidos.`);
                }
              },
            });
          } catch (e) {
            Alert.alert('No se pudo eliminar', (e as Error).message);
          }
        },
      },
    ]);
  }, [order, deleteOrder, restoreDeletedOrder, goBack, router]);

  if (!order) {
    // Al abrir la ficha desde un enlace o al recargar, los pedidos tardan un momento en llegar:
    // mientras tanto no se dice «no encontrado»
    return (
      <View style={[s.root, s.center]} testID="order-detail-missing">
        <Stack.Screen options={{ title: 'Pedido' }} />
        {isLoading ? (
          <>
            <ActivityIndicator color={colors.primary} />
            <Text style={[s.muted, { marginTop: 10 }]}>Cargando el pedido…</Text>
          </>
        ) : (
          <>
            <Text style={s.h2}>{loadError ? 'No se pudo cargar el pedido' : 'Pedido no encontrado'}</Text>
            <Text style={[s.muted, { textAlign: 'center', maxWidth: 360 }]}>
              {loadError
                ? 'Comprueba la conexión a internet e inténtalo de nuevo.'
                : 'Puede que se haya eliminado. Si fue así, puedes recuperarlo en Ajustes › Papelera de pedidos.'}
            </Text>
            <Pressable onPress={goBack} style={[s.btn, s.btnSecondary, { marginTop: 16 }]} accessibilityRole="button">
              <Text style={[s.btnText, { color: colors.text }]}>Volver</Text>
            </Pressable>
          </>
        )}
      </View>
    );
  }

  const late = overdueDays(order);
  const shipLines = order.shipping_items ?? [];
  const shipTotal = shipLines.reduce((a, x) => a + (x.valor_con_iva || 0), 0);
  // Coste y beneficio: solo de los productos con el coste apuntado (los demás no cuentan como beneficio entero),
  // igual que en Gráficos. El beneficio de cada línea es el guardado (venta sin IVA − coste).
  const fig = orderFigures(order);
  const profit = fig.profit;
  const profitMargin = margin(fig);
  const hasCost = order.items.some(i => i.costo_unitario > 0);
  const partialCost = hasCost && fig.uncostedLines > 0;
  const c = order.customer;

  const lateTone = late !== null && late > 0;
  const hasFollowUp = !!(order.expected_date || order.owner || order.next_action);
  // Cifras clave: las 4 en una fila si caben (180 px cada una); si no, 2 × 2 (en tablet salían 3 y la cuarta sola debajo)
  const mobileTiles = width < 760 || (tilesW > 0 && tilesW < 4 * 180 + 3 * 12);
  const narrow = width < 420;
  const tiny = width < 360; // móviles de 320 px: textos un punto más pequeños para que no se corten
  // Móvil y tablet: cabecera corta (sin dirección, sin productos y sin «N productos · M uds», que salen justo debajo)
  // para que los productos se vean al abrir la ficha (pedido por el propietario el 18/12/2026)
  const compactHero = !desktop;
  const phone = width < 600; // móvil en vertical: cifras clave más bajas
  const phones = [c.telefono_1, c.telefono_2].filter(v => !!v?.trim());
  const cityLine = [c.codigo_postal, c.provincia].filter(Boolean).join(' ');
  const addressLines = [c.direccion_1, c.direccion_2, cityLine, c.pais].filter(v => !!v?.trim());
  const delivery = deliveryLines(c);

  const person = [c.contacto, c.departamento].filter(v => !!v?.trim()).join(' · ');
  const addr = addressLine(c);
  const it = itemsSummary(order);
  // los productos con el estado que se ve (en pedidos de antes, sin estado en ninguno, el del pedido)
  const prog = itemProgress(order.items, order.status);
  const itemSt = (x: OrderItem) => effectiveItemStatus(order, x);
  // estado del pedido: lo dicen sus productos («Enviado parcialmente»…), salvo Cancelado
  const stage = orderStage(order);
  const stText = stageLabel(stage);
  // cifra «Productos»: cuántos han llegado a la etapa del pedido («3 de 4 enviados», «4 de 4 pendientes»)
  const stageItem = ITEM_OF_ORDER[stage.status];
  const prodValue = stage.status === 'cancelled' ? `${prog.out} de ${prog.total}` : `${stage.done} de ${stage.total}`;
  const prodWord = stage.status === 'cancelled' ? 'enviados' : ITEM_STATUS_COUNT[stageItem][stage.total === 1 ? 0 : 1];
  const supNames = orderSupplierNames(order.items);
  const st = statusConfig[stage.status];
  const StIcon = STATUS_ICONS[stage.status];
  const stColor = colors[st.textKey];
  // IVA a la vista (solo se muestra; los importes son los guardados)
  const productLines = order.items.filter(x => !!x.product_name?.trim() || Number(x.quantity) > 0);
  const prodRates = vatRates(productLines).filter(r => r > 0);
  const prodVatText = prodRates.length ? prodRates.map(pctLabel).join(' y ') : '0 %';
  const vat = vatLabel(vatRates([...productLines, ...shipLines]));
  const noVat = vat === 'Sin IVA';
  // archivos guardados con el pedido (se ven y se descargan; se cambian en «Editar»)
  const files: FileEntry[] = (order.documents ?? []).map(d => ({ key: fileKey({ saved: d }), saved: d }));
  const viewEntry = files.find(f => f.key === viewKey) ?? null;
  // color vivo de cada paso (punto y barra): el mismo que los puntos de los productos
  const stepTint = (k: OrderStatus): string =>
    k === 'pending' ? (isDark ? '#FF9F0A' : '#FF9500')
    : k === 'processing' ? (isDark ? '#FFCC00' : '#F2B705')
    : k === 'shipped' ? (isDark ? '#38BDF8' : '#0EA5E9')
    : k === 'delivered' ? (isDark ? '#30D158' : '#22A447')
    : colors.statusCancelledText;
  const stDot = stepTint(stage.status);
  // icono encima del amarillo: oscuro para que se lea
  const onDot = stage.status === 'processing' ? '#3D2C00' : '#FFFFFF';

  /** «Editar» de un bloque: abre el editor en esa parte (en móviles de 320 px, solo el lápiz) */
  const editBtn = (section: EditSection, label: string) => (
    <Pressable
      onPress={() => goEdit(section)}
      style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [s.editBtn, { backgroundColor: hovered || pressed ? colors.primarySoftAlt : colors.primarySoft }]}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`edit-block-${section}`}
    >
      <Pencil size={14} color={colors.primary} strokeWidth={2.4} />
      {!tiny && <Text style={[s.editBtnText, { color: colors.primary }]}>Editar</Text>}
    </Pressable>
  );

  // Estado del pedido: solo se ve (se cambia en «Editar»). En ordenador va arriba a la derecha, encima del total; en móvil, junto a la referencia.
  const statusBadge = (
    <View
      key={`st-${stage.status}-${stage.partial}`}
      style={[s.statusBadge, { backgroundColor: isDark ? '#0B2733' : '#FFFFFF' }, enter(0, 'bump', { base: 380 })]}
      accessibilityLabel={`Estado del pedido: ${stText}`}
      testID="order-status"
    >
      <View style={[s.statusIcon, { backgroundColor: stDot }]}>
        <StIcon size={17} color={onDot} strokeWidth={2.6} />
      </View>
      <Text style={[s.statusBtnText, { color: stColor }]}>{stText}</Text>
    </View>
  );

  /** «Editar pedido» de la cabecera (en móvil, a la derecha del total; baja a su línea si no cabe) */
  const editOrderBtn = (
    <Pressable
      onPress={() => goEdit()}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.btn, !desktop && { marginLeft: 'auto' }, { backgroundColor: hovered ? '#013A4F' : colors.onPrimary, opacity: pressed ? 0.85 : 1 }]}
      accessibilityRole="button"
      testID="edit-order-btn"
    >
      <Pencil size={16} color="#FFFFFF" />
      <Text style={[s.btnText, { color: '#FFFFFF' }]}>{narrow ? 'Editar' : 'Editar pedido'}</Text>
    </Pressable>
  );

  let tileN = 0;
  const tile =(Icon: typeof Euro, tint: string, label: string, value: string, sub: string, valueColor?: string) => (
    <View style={[s.tile, panel(colors, isDark), mobileTiles && s.tileHalf, phone && s.tilePhone, enter(++tileN, 'pop', { base: 120, step: 70 })]} testID={`kpi-${label}`} {...fx('lift')}>
      <View style={[s.tileHead, phone && { marginBottom: 2 }]}>
        <View style={[s.tileIcon, phone && s.tileIconPhone, { backgroundColor: tint }]}><Icon size={phone ? 13 : 15} color="#FFFFFF" strokeWidth={2.4} /></View>
        <Text style={[s.tileLabel, (tiny || phone) && { fontSize: 12 }]} numberOfLines={mobileTiles ? 2 : 1}>{label}</Text>
      </View>
      <Text style={[s.tileValue, mobileTiles && { fontSize: value.length > 12 ? 16 : 19, letterSpacing: -0.3 }, valueColor ? { color: valueColor } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[s.tileSub, tiny && { fontSize: 11 }]} numberOfLines={1}>{sub}</Text>
    </View>
  );

  /** Estado de un producto (solo se ve) */
  const itemChip = (i: number, item: OrderItem) => {
    const ist = itemSt(item);
    const tone = itemTone(ist, colors, isDark);
    return (
      <View
        key={`chip-${i}-${ist}`}
        style={[s.chip, { backgroundColor: tone.bg, borderColor: tone.border }, enter(0, 'bump', { base: 0 })]}
        accessibilityLabel={`Estado del producto: ${ITEM_STATUS_LABEL[ist]}`}
        testID={`item-status-${i}`}
      >
        <View style={[s.chipDot, { backgroundColor: tone.dot }]} />
        <Text style={[s.chipText, { color: tone.text }]} numberOfLines={1}>{ITEM_STATUS_LABEL[ist]}</Text>
      </View>
    );
  };
  /**
   * Fabricante y trámites del producto en un solo bloque: arriba el fabricante y debajo los tres trámites con su color
   * (pedido azul, recibido verde, pagado naranja; el que toca, amarillo). Solo se ve: se cambia en «Editar».
   */
  const supplierBlock = (i: number, item: OrderItem) => {
    const st = supplierSteps(item);
    const next = nextSupplierStep(item);
    const payPend = isPaymentPending(item);
    const has = !!item.supplier_name;
    const lastDone = [...SUPPLIER_STEPS].reverse().find(t => st[t]);
    // Sin fabricante y sin nada apuntado: una sola línea (antes, un recuadro con tres casillas vacías «—»)
    if (!has && !lastDone && !payPend) {
      return (
        <View style={s.supNone} testID={`item-supbox-${i}`}>
          <View style={s.supNoneHead} accessibilityLabel="Sin fabricante" testID={`item-supplier-${i}`}>
            <View style={[s.supIcon, s.supIconSm, { backgroundColor: colors.border }]}>
              <Factory size={12} color="#FFFFFF" strokeWidth={2.4} />
            </View>
            <Text style={s.supNoneText} numberOfLines={1}>Sin fabricante</Text>
          </View>
        </View>
      );
    }
    const tone =payPend ? SUPPLIER_EVENT_TINT.payment_pending : lastDone ? SUPPLIER_EVENT_TINT[lastDone] : has ? SUPPLIER_PENDING_TINT : null;
    return (
      <View
        style={[s.supBox, tone ? { borderColor: tone + '59', backgroundColor: tone + (isDark ? '1F' : '12') } : { borderColor: colors.border, backgroundColor: colors.fill }]}
        testID={`item-supbox-${i}`}
      >
        <View style={s.supHead} accessibilityLabel={has ? `Fabricante: ${item.supplier_name}` : 'Sin fabricante'} testID={`item-supplier-${i}`}>
          <View style={[s.supIcon, { backgroundColor: has ? SUPPLIER_TINT : colors.border }]}>
            <Factory size={13} color="#FFFFFF" strokeWidth={2.4} />
          </View>
          <Text style={[s.supName, !has && { color: colors.textSecondary, fontWeight: '600' }]} numberOfLines={2}>{item.supplier_name || 'Sin fabricante'}</Text>
        </View>
        <View style={s.supSteps}>
          {SUPPLIER_STEPS.map(t => {
            const d = st[t];
            const pp = t === 'paid' && payPend;
            const due = has && !d && t === next;
            const c = pp ? SUPPLIER_EVENT_TINT.payment_pending : d ? SUPPLIER_EVENT_TINT[t] : due ? SUPPLIER_PENDING_TINT : null;
            return (
              <View key={t} style={[s.supStep, pp ? { backgroundColor: c + '2E', borderColor: c! } : d ? { backgroundColor: c! } : due ? { backgroundColor: c + '29', borderColor: c + '99' } : { borderColor: colors.border, borderStyle: 'dashed' }]} testID={pp ? `item-paypend-${i}` : undefined}>
                <Text style={[s.supStepLabel, { color: pp ? (isDark ? '#FF8E9C' : '#C2283E') : d ? '#FFFFFF' : due ? (isDark ? '#FFD54A' : '#7A5800') : colors.textTertiary }]} numberOfLines={1}>{pp ? 'Pago' : SUPPLIER_EVENT_SHORT[t]}</Text>
                <Text style={[s.supStepDate, { color: pp ? (isDark ? '#FF8E9C' : '#C2283E') : d ? '#FFFFFF' : due ? (isDark ? '#FFD54A' : '#7A5800') : colors.textTertiary }]} numberOfLines={1}>{pp ? 'Pendiente' : d ? dmy(d).slice(0, 5) : due ? 'Falta' : '—'}</Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  };
  /** Registro con el fabricante: todos los apuntes a la vista, del más reciente al más antiguo */
  const logEntries = (i: number, item: OrderItem, chips?: boolean) =>
    sortedLog(item.supplier_log).map((e, k) => {
      const Icon = SUPPLIER_EVENT_ICON[e.type];
      const tint = SUPPLIER_EVENT_TINT[e.type];
      return (
        <View key={e.id || k} style={[chips ? s.logChip : s.logEntry, { borderColor: tint + '59', backgroundColor: tint + (isDark ? '1F' : '10') }]} testID={`item-logentry-${i}-${k}`}>
          <View style={[s.logIcon, { backgroundColor: tint }]}>
            <Icon size={12} color="#FFFFFF" strokeWidth={2.4} />
          </View>
          <Text style={s.logText} selectable>
            <Text style={s.logType}>{SUPPLIER_EVENT_LABEL[e.type]}</Text>
            <Text style={s.logDate}>{`  ${dmy(e.date)}`}</Text>
            {!!e.note && <Text style={s.logNote}>{` · ${e.note}`}</Text>}
          </Text>
        </View>
      );
    });
  /** Fondo y franja de color de la fila según el estado del producto */
  const rowTone = (item: OrderItem) => {
    const ist = itemSt(item);
    const tone = itemTone(ist, colors, isDark);
    return { backgroundColor: tone.row, borderLeftWidth: 4, borderLeftColor: ist === 'none' ? 'transparent' : tone.dot };
  };

  // ---------------------------------------------------------------- cabecera
  const header = (
    <View style={s.top}>
      <View style={s.topBar}>
        <Pressable onPress={goBack} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.backBtn, hovered && { backgroundColor: colors.fill }]} accessibilityRole="button" accessibilityLabel="Volver a Pedidos" testID="detail-back">
          <ChevronLeft size={24} color={colors.primary} strokeWidth={2.4} />
          <Text style={s.backText}>Pedidos</Text>
        </Pressable>
        <View style={s.topActions}>
          <Pressable onPress={() => setMenuOpen(true)} style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.roundBtn, (hovered || pressed) && { backgroundColor: colors.primarySoftAlt }]} accessibilityRole="button" accessibilityLabel="Más acciones: editar, duplicar o eliminar" testID="more-actions-btn">
            <MoreHorizontal size={20} color={colors.primary} />
          </Pressable>
        </View>
      </View>

      {/* Cabecera protagonista (la única tarjeta naranja): lo primero que se busca de un pedido, como en el Excel */}
      <View style={[s.heroCard, heroFill(colors), phone && { padding: 18, gap: 12 }, enter(0, 'pop')]} testID="hero-card">
        <View style={sheen(500)} pointerEvents="none" />
        <View style={s.heroMain}>
          <View style={s.heroTopRow}>
            <View style={{ minWidth: 0, flexShrink: 1 }}>
              <Text style={s.heroCaption}>Referencia</Text>
              <View style={s.refLine}>
                <Text style={[s.ref, { flexShrink: 1 }]} selectable accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit testID="hero-ref">
                  {orderRef(order).ref}
                </Text>
                {orderRef(order).manual && <Text style={s.refYear} testID="hero-ref-year">({order.year})</Text>}
              </View>
              {/* fecha del pedido (la misma que en la lista), debajo de la referencia: así el estado cabe al lado en el móvil */}
              {!!order.created_at && (
                <View style={s.refDate} accessibilityLabel={`Fecha del pedido: ${formatDate(order.created_at)}`} testID="hero-date">
                  <CalendarDays size={13} color={HERO_SOFT_TEXT} strokeWidth={2.4} />
                  <Text style={s.refDateText}>{formatDate(order.created_at)}</Text>
                </View>
              )}
            </View>
            {!desktop && statusBadge}
          </View>
          <Text style={[s.heroClient, narrow && { fontSize: 24, lineHeight: 29 }]} numberOfLines={2} selectable>
            {c.nombre_empresa || 'Sin nombre de empresa'}
          </Text>
          {!!person && <Text style={s.heroLine} numberOfLines={1}>{person}</Text>}
          <View style={[s.heroFacts, phone && { marginTop: 6, rowGap: 4 }]}>
            {!!addr && !compactHero && (
              <View style={s.heroFact}>
                <MapPin size={15} color={colors.onPrimary} />
                <Text style={s.heroFactText} numberOfLines={2}>{addr}</Text>
              </View>
            )}
            {!!phones[0] && (
              <Pressable style={s.heroFact} onPress={() => void Linking.openURL(telUrl(phones[0]))} accessibilityRole="link">
                <Phone size={15} color={colors.onPrimary} />
                <Text style={s.heroFactText} numberOfLines={1}>{phones[0]}</Text>
              </Pressable>
            )}
            {!!c.email && (
              <Pressable style={[s.heroFact, { flexShrink: 1 }]} onPress={() => void Linking.openURL(mailtoUrl(c.email))} accessibilityRole="link">
                <Mail size={15} color={colors.onPrimary} />
                <Text style={s.heroFactText} numberOfLines={1}>{c.email}</Text>
              </Pressable>
            )}
          </View>
          {it.names.length > 0 && !compactHero && (
            <View style={s.heroItems}>
              {order.items.filter(x => !!x.product_name?.trim() || Number(x.quantity) > 0).slice(0, 3).map((x, k) => (
                <View key={k} style={[s.heroItem, enter(k, 'pop', { base: 260, step: 70 })]}>
                  <View style={[s.heroDot, { backgroundColor: itemTone(itemSt(x), colors, isDark).dot }]} />
                  <Text style={s.heroItemText} numberOfLines={1}>{`${Number(x.quantity) || 1}× ${x.product_name?.trim() || 'Sin nombre'}`}</Text>
                </View>
              ))}
              {it.names.length > 3 && (
                <View style={s.heroItem}>
                  <Text style={s.heroItemText}>y {it.names.length - 3} más</Text>
                </View>
              )}
            </View>
          )}
        </View>
        {/* Ordenador: estado, total, IVA, productos y «Editar» a la derecha.
            Móvil y tablet: «Total» con su IVA al lado y debajo el importe con «Editar» (si no caben juntos, «Editar» baja a su línea y el total nunca se corta) */}
        <View style={[s.heroSide, desktop ? { alignItems: 'flex-end' } : { width: '100%', gap: 4 }]}>
          {desktop ? (
            <>
              <View style={{ marginBottom: 6 }}>{statusBadge}</View>
              <View>
                <Text style={[s.heroCaption, { textAlign: 'right' }]}>{noVat ? 'Total' : 'Total con IVA'}</Text>
                <Text style={[s.total, { textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`Total ${formatCurrency(order.total_with_vat)}`}>
                  {formatCurrency(totalShown)}
                </Text>
              </View>
              <View style={s.heroSideEnd}>
                <View style={{ flexShrink: 1, minWidth: 0, alignItems: 'flex-end' }}>
                  <View style={[s.vatPill, { alignSelf: 'flex-end' }]} testID="vat-badge">
                    <Text style={s.vatPillText} numberOfLines={2}>{vat}</Text>
                  </View>
                  <Text style={[s.heroLine, { marginTop: 4, textAlign: 'right' }]}>{it.label}</Text>
                </View>
                {editOrderBtn}
              </View>
            </>
          ) : (
            <>
              <View style={s.totalHead}>
                <Text style={s.heroCaption}>Total</Text>
                <View style={[s.vatPill, { marginTop: 0 }]} testID="vat-badge">
                  <Text style={s.vatPillText} numberOfLines={2}>{vat}</Text>
                </View>
              </View>
              <View style={s.totalLine}>
                <Text style={[s.total, narrow && { fontSize: 30 }, { flexShrink: 1, maxWidth: '100%' }]} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`Total ${formatCurrency(order.total_with_vat)}`}>
                  {formatCurrency(totalShown)}
                </Text>
                {editOrderBtn}
              </View>
            </>
          )}
        </View>
      </View>

      {/* Cifras clave: cada una con su color para distinguirlas de un vistazo */}
      <View style={s.tiles} onLayout={e => setTilesW(Math.round(e.nativeEvent.layout.width))}>
        {tile(Euro, '#FF8718', tiny ? 'Base' : 'Base sin IVA', formatCurrency(order.total_ex_vat), `+ IVA ${formatCurrency(order.total_vat)}`)}
        {hasCost
          ? tile(Receipt, '#22A447', 'Beneficio', formatCurrency(profit), profitMargin !== null ? `Margen ${pctFmt.format(profitMargin)}` : 'Venta − coste', profit >= 0 ? colors.success : colors.error)
          : tile(Truck, '#22A447', 'Envío', shipTotal > 0 ? formatCurrency(shipTotal) : 'Sin envío', shipLines.length ? `${shipLines.length} línea${shipLines.length === 1 ? '' : 's'}` : 'Incluido o no aplica')}
        {tile(Package, '#3F6E92', 'Productos', prodValue, prog.total === 0 ? 'Sin productos' : `${prodWord} · ${it.units} ud${it.units === 1 ? '' : 's'}.`)}
        {tile(Tags, '#3F6E92', 'Referencia de pedido', order.manufacturer_name || '—', `${order.manufacturer_code ? order.manufacturer_code + ' · ' : ''}año ${order.year}${supNames.length ? ' · ' + supNames.join(', ') : ''}`)}
      </View>
    </View>
  );

  // ---------------------------------------------------------------- bloques
  let cardN = 0;
  /** `sub`: línea pequeña bajo el título. `toggle`: toda la cabecera pliega y despliega el bloque (el historial) */
  const card = (
    title: string,
    icon: React.ReactNode,
    body: React.ReactNode,
    opts: { trailing?: React.ReactNode; footer?: string; flush?: boolean; grow?: boolean; tint?: string; testID?: string; sub?: string; toggle?: { open: boolean; onPress: () => void } } = {},
  ) => {
    const tg = opts.toggle;
    const shown = !tg || tg.open;
    const head = (
      <>
        <View style={[s.cardIcon, opts.tint ? { backgroundColor: opts.tint } : null]}>{icon}</View>
        <View style={s.cardTitleBox}>
          <Text style={s.cardTitle} accessibilityRole={tg ? undefined : 'header'}>{title}</Text>
          {!!opts.sub && <Text style={s.cardSub} numberOfLines={1}>{opts.sub}</Text>}
        </View>
        {opts.trailing}
        {tg && (tg.open ? <ChevronUp size={20} color={colors.textSecondary} /> : <ChevronDown size={20} color={colors.textSecondary} />)}
      </>
    );
    return (
      <View style={[s.card, panel(colors, isDark), opts.grow && { flexGrow: 1 }, enter(cardN++, 'rise', { base: 360, step: 90 })]} testID={opts.testID}>
        {tg ? (
          <View accessibilityRole="header">
            <Pressable
              onPress={tg.onPress}
              style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [s.cardHead, !tg.open && s.cardHeadClosed, (hovered || pressed) && { backgroundColor: colors.fill }]}
              accessibilityRole="button"
              aria-expanded={tg.open}
              accessibilityLabel={`${tg.open ? 'Plegar' : 'Desplegar'} ${title.toLowerCase()}`}
              testID={opts.testID ? `${opts.testID}-toggle` : undefined}
            >
              {head}
            </Pressable>
          </View>
        ) : (
          <View style={s.cardHead}>{head}</View>
        )}
        {shown && <View style={opts.flush ? undefined : s.cardBody}>{body}</View>}
        {shown && !!opts.footer && <Text style={s.footer}>{opts.footer}</Text>}
      </View>
    );
  };

  // ---- Progreso: pasos del pedido (los dicen sus productos) + productos
  const stepIdx = STEPS.indexOf(stage.status);
  // hasta dónde han llegado TODOS los productos: con «parcialmente», los pasos a los que solo ha llegado alguno van huecos
  // (con un producto entregado y otro sin empezar, «Enviado» no sale como hecho)
  const allIdx = stage.partial ? Math.max(lowestStageIndex(order), 0) : stepIdx;
  const fillPct = (i: number) => `${(Math.max(i, 0) / (STEPS.length - 1)) * 100}%` as const;
  const progress = card(
    'Progreso del pedido',
    <Route size={16} color="#FFFFFF" />,
    <View style={{ gap: 18 }}>
      {stage.status === 'cancelled' ? (
        <View style={[s.cancelBox, { backgroundColor: colors.statusCancelledBg }]} testID="cancelled-box">
          <XCircle size={22} color={colors.statusCancelledText} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[s.cancelTitle, { color: colors.statusCancelledText }]}>Pedido cancelado</Text>
            <Text style={s.muted}>No cuenta en la facturación. Para reactivarlo, quita la cancelación con «Editar».</Text>
          </View>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={s.steps} accessibilityRole={'list' as never}>
            <View style={[s.track, { backgroundColor: colors.fill }]}>
              {/* claro: hasta donde ha llegado alguno; fuerte: hasta donde han llegado todos */}
              {stage.partial && <View style={[s.trackFill, s.trackSome, { width: fillPct(stepIdx), backgroundColor: stDot + '59' }, enter(0, 'grow', { base: 500 })]} />}
              <View style={[s.trackFill, { width: fillPct(allIdx), backgroundColor: stDot }, enter(0, 'grow', { base: 500 })]} />
            </View>
            {STEPS.map((step, k) => {
              const cfg = statusConfig[step];
              const Icon = STATUS_ICONS[step];
              const current = k === stepIdx;
              // hecho: todos los productos lo han pasado
              const done = k < stepIdx && (!stage.partial || k < allIdx);
              // lleno sin marca: todos han llegado, pero alguno sigue aquí
              const floor = stage.partial && k === allIdx;
              // hueco: han llegado algunos productos, no todos
              const half = k <= stepIdx && k > allIdx;
              const col = current || done || half || floor ? stColor : colors.textTertiary;
              const note = current ? (half ? ' (estado actual, parcialmente)' : ' (estado actual)') : done ? ' (hecho)' : floor ? ' (todos han llegado)' : half ? ' (algunos productos)' : '';
              return (
                <View key={step} style={s.step} accessibilityLabel={`${cfg.label}${note}`} testID={`step-${step}`}>
                  <View
                    key={`${step}-${stage.status}-${stage.partial}`}
                    style={[
                      s.stepDot,
                      half ? { backgroundColor: colors.surface, borderColor: stDot } : current || done || floor ? { backgroundColor: stDot, borderColor: stDot } : { backgroundColor: colors.surface, borderColor: colors.border },
                      enter(k, 'bump', { base: 420, step: 110 }),
                      current && pulse(stDot + '88'),
                    ]}
                  >
                    {done ? <Check size={16} color={onDot} strokeWidth={3} /> : <Icon size={15} color={half ? stDot : current || floor ? onDot : colors.textTertiary} strokeWidth={2.4} />}
                  </View>
                  <Text style={[s.stepLabel, tiny && { fontSize: 11, letterSpacing: -0.2 }, { color: current ? col : done || half || floor ? colors.text : colors.textSecondary }, current && { fontWeight: '800' }]} numberOfLines={1}>{cfg.label}</Text>
                </View>
              );
            })}
          </View>
          {stage.partial && (
            <Text style={[s.muted, { textAlign: 'center' }]} testID="stage-partial">{`${stText}: ${stageCountText(stage)}`}</Text>
          )}
        </View>
      )}

      {prog.total > 0 && (
        <View style={s.prodProg}>
          <View style={s.prodProgHead}>
            <Text style={s.prodProgTitle}>Productos</Text>
            <View style={s.legend}>
              {(['delivered', 'shipped', 'pending', 'none'] as ItemStatus[]).filter(k => prog[k] > 0).map(k => (
                <View key={k} style={s.legendItem}>
                  <View style={[s.chipDot, { backgroundColor: itemTone(k, colors, isDark).dot }]} />
                  <Text style={s.legendText}>{itemCountText(k, prog[k])}</Text>
                </View>
              ))}
            </View>
          </View>
          <View style={s.segments}>
            {order.items.map((x, k) => (
              <View key={k} style={[s.segment, { backgroundColor: itemSt(x) === 'none' ? colors.fill : itemTone(itemSt(x), colors, isDark).dot }, enter(k, 'grow', { base: 600, step: 90, duration: 700 })]} {...fx('tint')} />
            ))}
          </View>
        </View>
      )}
    </View>,
    { tint: stColor, testID: 'progress-card', grow: true, trailing: editBtn('pedido', 'Editar estado y referencia del pedido') },
  );

  // ---- Cliente (el nombre ya está arriba): datos en bloques cortos. En ordenador, las dos direcciones van juntas
  // en la columna de la derecha (si no, la de entrega quedaba sola debajo, con un hueco encima).
  const wideClient = width >= 1024;
  const clientCols = wideClient ? 2 : width >= 360 ? 2 : 1;
  const contactCell = <Cell s={s} cols={clientCols} icon={<User size={14} color={colors.accent} />} label="Contacto" value={c.contacto} />;
  const deptCell = <Cell s={s} cols={clientCols} icon={<Briefcase size={14} color={colors.accent} />} label="Departamento" value={c.departamento} />;
  const nifCell = <Cell s={s} cols={clientCols} icon={<IdCard size={14} color={colors.accent} />} label="NIF" value={c.nif} />;
  const phoneCell = (
    <Cell s={s} cols={clientCols} icon={<Phone size={14} color={colors.accent} />} label={phones.length > 1 ? 'Teléfonos' : 'Teléfono'} value={phones.length ? undefined : ''}>
      {phones.map(t => (
        <Text key={t} style={[s.cellValue, s.link]} onPress={() => void Linking.openURL(telUrl(t))} accessibilityRole="link" selectable>
          {t}
        </Text>
      ))}
    </Cell>
  );
  const emailCell = (
    <Cell s={s} cols={clientCols} full={!wideClient} icon={<Mail size={14} color={colors.accent} />} label="Email" value={c.email ? undefined : ''}>
      {!!c.email && (
        <Text style={[s.cellValue, s.link]} onPress={() => void Linking.openURL(mailtoUrl(c.email))} accessibilityRole="link" selectable numberOfLines={2}>
          {c.email}
        </Text>
      )}
    </Cell>
  );
  const billingCell = <Cell s={s} cols={clientCols} full icon={<MapPin size={14} color={colors.accent} />} label="Dirección de facturación" value={addressLines.length ? addressLines.join('\n') : ''} />;
  const deliveryCell = (
    <Cell s={s} cols={clientCols} full icon={<Truck size={14} color={colors.accent} />} label="Dirección de entrega" value={delivery.length ? delivery.join('\n') : undefined} testID="delivery-cell">
      <Text style={[s.cellValue, s.empty]}>La misma que la de facturación</Text>
    </Cell>
  );
  const client = card(
    'Cliente',
    <UserRound size={16} color="#FFFFFF" />,
    wideClient ? (
      <View style={s.clientWide}>
        <View style={[s.grid, s.clientMain]}>
          {contactCell}
          {deptCell}
          {phoneCell}
          {emailCell}
          {nifCell}
        </View>
        <View style={[s.grid, s.clientSide]}>
          {billingCell}
          {deliveryCell}
        </View>
      </View>
    ) : (
      <View style={s.grid}>
        {contactCell}
        {deptCell}
        {nifCell}
        {phoneCell}
        {emailCell}
        {billingCell}
        {deliveryCell}
      </View>
    ),
    { grow: true, tint: '#3F6E92', trailing: editBtn('cliente', 'Editar cliente y direcciones') },
  );

  // ---- Pedido y documentos: rejilla de datos cortos, en todos los tamaños
  const docCols = desktop ? 2 : width >= 600 ? 3 : 2;
  const orderInfo = card(
    'Pedido y documentos',
    <FileText size={16} color="#FFFFFF" />,
    <>
      <View style={[s.grid, s.cardBody]}>
        <Cell s={s} cols={docCols} icon={<Receipt size={14} color={colors.accent} />} label="Nº pedido del cliente" value={c.numero_referencia_pedido} strong />
        <Cell s={s} cols={docCols} icon={<FileText size={14} color={colors.accent} />} label="Oferta / proforma" value={c.oferta_proforma} />
        <Cell s={s} cols={docCols} icon={<Receipt size={14} color={colors.accent} />} label="Nº factura" value={c.numero_factura} strong />
        <Cell s={s} cols={docCols} icon={<FileText size={14} color={colors.accent} />} label="Nº recibo / albarán" value={c.numero_recibo} />
        <Cell s={s} cols={docCols} icon={<Truck size={14} color={colors.accent} />} label="Condiciones de entrega" value={c.condiciones_entrega} />
        <Cell s={s} cols={docCols} icon={<Euro size={14} color={colors.accent} />} label="Condiciones de pago" value={c.condiciones_pago} />
        <Cell s={s} cols={docCols} icon={<CalendarDays size={14} color={colors.accent} />} label="Creado" value={formatDate(order.created_at)} />
        <Cell s={s} cols={docCols} icon={<CalendarDays size={14} color={colors.accent} />} label="Actualizado" value={formatDate(order.updated_at)} />
      </View>
      <View style={[s.row, s.rowSep]}>
        <Text style={s.rowLabel}>Referencia manual</Text>
        <Text style={[s.rowValue, !order.custom_reference && s.empty]} selectable testID="ref-value">{order.custom_reference ? orderRefLabel(order) : '—'}</Text>
      </View>
    </>,
    { flush: true, grow: true, tint: '#7B5CC4', trailing: editBtn('documentos', 'Editar documentos y condiciones') },
  );

  const followUp = card(
    'Seguimiento',
    <Clock size={16} color="#FFFFFF" />,
    hasFollowUp ? (
      <>
        <InfoRow s={s} first label="Fecha prevista" value={order.expected_date ? `${formatISODate(order.expected_date)}${late !== null ? (late > 0 ? ` · ${late} día${late === 1 ? '' : 's'} de retraso` : ' · es hoy') : ''}` : ''} tone={lateTone ? colors.error : undefined} />
        <InfoRow s={s} label="Responsable" value={order.owner} />
        <InfoRow s={s} label="Siguiente acción" value={order.next_action} stacked />
      </>
    ) : (
      <Text style={[s.muted, s.pad]}>Sin fecha prevista, responsable ni siguiente acción.</Text>
    ),
    { flush: true, grow: true, tint: lateTone ? colors.error : '#5B6B73', trailing: editBtn('seguimiento', 'Editar seguimiento') },
  );

  const finance = card(
    'Resumen económico',
    <Euro size={16} color="#FFFFFF" />,
    <>
      <Text style={s.finSection}>Lo que paga el cliente</Text>
      <InfoRow s={s} first label="Productos (sin IVA)" value={formatCurrency(order.total_ex_vat)} num />
      <InfoRow s={s} label={`IVA de los productos (${prodVatText})`} value={formatCurrency(order.total_vat)} num />
      {shipTotal > 0 && <InfoRow s={s} label="Gastos de envío (con IVA)" value={formatCurrency(shipTotal)} num />}
      {order.shipping_cost > 0 && <InfoRow s={s} label="Envío extra (importe fijo)" value={formatCurrency(order.shipping_cost)} num />}
      <View style={[s.row, s.rowSep, s.totalRow]}>
        <Text style={s.totalRowLabel}>Total</Text>
        <Text style={s.totalRowValue}>{formatCurrency(order.total_with_vat)}</Text>
      </View>
      <Text style={[s.finSection, s.finSectionGap]}>Lo que nos cuesta y lo que ganamos</Text>
      {hasCost ? (
        <View testID="finance-profit">
          <InfoRow s={s} first label={partialCost ? 'Venta sin IVA (productos con coste)' : 'Venta sin IVA'} value={formatCurrency(fig.costedBase)} num />
          <InfoRow s={s} label="Coste de los productos" value={`− ${formatCurrency(fig.cost)}`} num />
          <InfoRow s={s} label="Beneficio bruto" value={formatCurrency(profit)} num strong tone={profit >= 0 ? colors.success : colors.error} />
          {profitMargin !== null && <InfoRow s={s} label="Margen" value={pctFmt.format(profitMargin)} num />}
          {partialCost && (
            <Text style={[s.muted, s.pad, { paddingTop: 0 }]} testID="finance-partial-cost">
              {fig.uncostedLines === 1 ? '1 producto no tiene' : `${fig.uncostedLines} productos no tienen`} apuntado su coste ({formatCurrency(fig.uncostedBase)} de venta sin IVA): no cuenta{fig.uncostedLines === 1 ? '' : 'n'} en el beneficio.
            </Text>
          )}
        </View>
      ) : (
        <Text style={[s.muted, s.pad, { paddingTop: 0 }]} testID="finance-no-cost">
          Ningún producto tiene apuntado su coste. Apúntalo en «Editar productos» para ver lo que nos cuesta y el beneficio.
        </Text>
      )}
    </>,
    { flush: true, testID: 'finance-card', trailing: <View style={s.vatTag} testID="vat-tag"><Text style={s.vatTagText}>{vat}</Text></View> },
  );

  /** Dato pequeño de un producto en móvil: etiqueta arriba, cifra debajo */
  const metric = (label: string, value: string, tone?: string) => (
    <View style={s.metric}>
      <Text style={s.metricLabel}>{label}</Text>
      <Text style={[s.metricValue, tone ? { color: tone } : null]} numberOfLines={1}>{value}</Text>
    </View>
  );

  // Móvil y tablet: cada producto es un bloque con su color de estado, su fabricante y todo su registro
  const products = card(
    'Productos',
    <Package size={16} color="#FFFFFF" />,
    <View>
      {order.items.map((x, i) => (
        <View key={i} style={[s.item, i > 0 && s.rowSep, rowTone(x), enter(i, 'slide', { base: 520, step: 80 })]} {...fx('tint')} testID={`item-row-${i}`}>
          <View style={s.itemTop}>
            <View style={s.qtyPill}><Text style={s.qtyPillText}>{x.quantity}×</Text></View>
            <Text style={s.itemName} selectable>{x.product_name || 'Sin nombre'}</Text>
          </View>
          <View style={[s.itemMid, { flexWrap: 'wrap' }]}>
            {itemChip(i, x)}
            {/* el importe de la línea es sin IVA (el total de arriba es con IVA): se dice al lado, y debajo va con IVA */}
            <View style={s.itemAmounts}>
              <Text style={s.itemTotal} testID={`item-total-${i}`}>
                {formatCurrency(x.valor_sin_iva)}
                <Text style={s.itemTotalTag}> sin IVA</Text>
              </Text>
              <Text style={s.itemWithVat}>{`${formatCurrency(x.valor_con_iva)} con IVA`}</Text>
            </View>
          </View>
          {/* Cifras en dos líneas (antes, siete sueltas): precio neto, descuento e IVA; coste y beneficio. Solo se parten entre «·». */}
          <View style={s.figs} testID={`item-figs-${i}`}>
            <Text style={s.figLine}>
              <Text style={s.figNum}>{nb(`${x.quantity} × ${formatCurrency(x.pvp_neto_sin_iva)}`)}</Text>
              {' neto'}
              {!!x.descuento_porcentaje && (
                <>
                  {`${SEP}dto. `}
                  <Text style={s.figNum}>{nb(pctLabel(x.descuento_porcentaje))}</Text>
                </>
              )}
              {`${SEP}IVA `}
              <Text style={s.figNum}>{nb(pctLabel(x.vat_percentage))}</Text>
            </Text>
            {x.costo_unitario > 0 && (
              <Text style={s.figLine}>
                {'Coste '}
                <Text style={s.figNum}>{nb(formatCurrency(x.costo_unitario * x.quantity))}</Text>
                {x.quantity !== 1 ? ` ${nb(`(${formatCurrency(x.costo_unitario)} ud.)`)}` : ''}
                {`${SEP}Beneficio `}
                <Text style={[s.figNum, { color: x.beneficio_bruto >= 0 ? colors.success : colors.error }]}>{nb(formatCurrency(x.beneficio_bruto))}</Text>
              </Text>
            )}
          </View>
          <View style={s.supRow}>{supplierBlock(i, x)}</View>
          {(x.supplier_log?.length ?? 0) > 0 && (
            <View style={s.logList} testID={`item-loglist-${i}`}>
              <Text style={s.logTitle}>Registro con el fabricante</Text>
              {logEntries(i, x)}
            </View>
          )}
        </View>
      ))}
    </View>,
    { flush: true, trailing: <View style={s.trailRow}><Text style={s.cardCount}>{order.items.length}</Text>{editBtn('productos', 'Editar productos')}</View> },
  );

  const shipping = shipLines.length > 0 && card(
    'Gastos de envío',
    <Truck size={16} color="#FFFFFF" />,
    <View>
      {shipLines.map((x, i) => (
        <View key={i} style={[s.item, i > 0 && s.rowSep]}>
          <View style={s.itemMid}>
            <Text style={[s.itemName, { flex: 1 }]}>{x.description || 'Envío'}</Text>
            <Text style={s.itemTotal}>{formatCurrency(x.valor_con_iva)}</Text>
          </View>
          <View style={s.metrics}>
            {metric('Cantidad', String(x.quantity))}
            {metric('Coste ud.', formatCurrency(x.costo_unitario))}
            {metric('Sin IVA', formatCurrency(x.valor_sin_iva))}
            {metric('IVA', pctLabel(x.vat_percentage))}
          </View>
        </View>
      ))}
    </View>,
    { flush: true, trailing: <View style={s.trailRow}><Text style={s.cardCount}>{shipLines.length}</Text>{editBtn('envio', 'Editar gastos de envío')}</View>, tint: '#22A447' },
  );

  const hasUnitPrice = order.items.some(i => i.tpv_unitario > 0);
  const hasDiscount = order.items.some(i => !!i.descuento_porcentaje);
  /**
   * Ordenador: productos a todo el ancho, como una factura (líneas con su estado y su registro, gastos de envío y totales a la derecha).
   * Las columnas se eligen según el ancho que de verdad tiene la tarjeta, para que nunca se corte nada por la derecha
   * (17/12/2026: con precio por unidad, descuento y coste, «Beneficio» y «Con IVA» se salían de 1024 a 1440 px):
   * «full» fabricante y estado en columnas propias · «stack» estado y fabricante en una columna ·
   * «merge» además el descuento va bajo el precio y el IVA bajo el neto · «under» además estado y fabricante van bajo la línea.
   */
  // Importes: 100 px, o más si hay cifras muy largas («1.234.567,89 €»)
  const longest = Math.max(0, ...order.items.flatMap(x => [x.tpv_unitario > 0 ? formatCurrency(x.tpv_unitario) : '', formatCurrency(x.valor_sin_iva), x.costo_unitario > 0 ? formatCurrency(x.beneficio_bruto) : '', formatCurrency(x.valor_con_iva)]).map(t => t.length));
  const moneyW = Math.max(100, Math.ceil(longest * 8.6) + 6);
  const invNeed = (mode: 'full' | 'stack' | 'merge'): number => {
    const cols = [44, 200]; // cantidad y nombre (con sitio para leerlo)
    if (mode === 'full') cols.push(262, 140);
    else cols.push(206);
    if (mode === 'merge') cols.push(...(hasUnitPrice ? [moneyW] : hasDiscount ? [56] : []), moneyW);
    else cols.push(...(hasUnitPrice ? [moneyW] : []), ...(hasDiscount ? [56] : []), moneyW, 56);
    if (hasCost) cols.push(moneyW);
    cols.push(moneyW);
    return 32 + cols.reduce((a, b) => a + b, 0) + 12 * (cols.length - 1);
  };
  // Hasta medirla, el ancho que tendrá: el de la página menos el menú lateral y los márgenes
  const invAvail = invW || Math.min(PAGE_MAX, width - (width >= NAV_FULL_MIN ? NAV_WIDTH_FULL : width >= NAV_SIDE_MIN ? NAV_WIDTH_COMPACT : 0)) - pad * 2;
  const invMode = (['full', 'stack', 'merge'] as const).find(m => invNeed(m) <= invAvail) ?? 'under';
  const split = invMode === 'full' || invMode === 'stack';
  // Último recurso (cifras de cientos de millones en 1024 px): los importes se estrechan hasta caber y pueden partirse en dos líneas
  const nMoney = (hasUnitPrice ? 1 : 0) + (hasCost ? 1 : 0) + 2;
  const dtoOnly = hasDiscount && !hasUnitPrice ? 56 : 0;
  const underRoom = Math.floor((invAvail - 32 - 44 - 170 - dtoOnly - 12 * (nMoney + (dtoOnly ? 2 : 1))) / nMoney);
  const tight = invMode === 'under' && underRoom < moneyW;
  const mw = { width: tight ? Math.max(80, underRoom) : moneyW };
  const amountWrap = tight ? null : s.noWrap;
  const invoice = card(
    'Productos',
    <Package size={16} color="#FFFFFF" />,
    <View
      onLayout={e => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (Math.abs(w - invW) > 1) setInvW(w);
      }}
      testID={`invoice-${invMode}`}
    >
      <View style={[s.tr, s.th]}>
        <Text style={[s.thText, s.cQty]}>Cant.</Text>
        <Text style={[s.thText, s.cName]}>Equipo y referencia</Text>
        {invMode === 'full' && <Text style={[s.thText, s.cSup]}>Fabricante</Text>}
        {invMode === 'full' && <Text style={[s.thText, s.cState]}>Estado</Text>}
        {(invMode === 'stack' || invMode === 'merge') && <Text style={[s.thText, s.cState, s.cStack]}>Estado y fabricante</Text>}
        {hasUnitPrice && <Text style={[s.thText, s.cNum, mw]}>Precio ud.</Text>}
        {hasDiscount && (split || !hasUnitPrice) && <Text style={[s.thText, s.cDto]}>Dto.</Text>}
        <Text style={[s.thText, s.cNum, mw]}>Neto sin IVA</Text>
        {split && <Text style={[s.thText, s.cDto]}>IVA</Text>}
        {hasCost && <Text style={[s.thText, s.cNum, mw]}>Beneficio</Text>}
        <Text style={[s.thText, s.cNum, mw]}>Con IVA</Text>
      </View>
      {order.items.map((x, i) => (
        <View key={i} style={[s.rowSep, rowTone(x), enter(i, 'slide', { base: 520, step: 80 })]} {...fx('tint', 'hl')} testID={`item-row-${i}`}>
          <View style={s.tr}>
            <Text style={[s.td, s.cQty, s.tdStrong]}>{x.quantity}</Text>
            <View style={s.cName}>
              <Text style={[s.td, s.tdStrong, s.nameCompact]} selectable testID={`item-name-${i}`}>{x.product_name || 'Sin nombre'}</Text>
              {(x.total_sin_iva > 0 || x.costo_unitario > 0) && (
                <Text style={s.tdSub}>
                  {[x.total_sin_iva > 0 ? `Importe antes de dto.: ${formatCurrency(x.total_sin_iva)}` : '', x.costo_unitario > 0 ? `coste ${formatCurrency(x.costo_unitario * x.quantity)}${x.quantity !== 1 ? ` (${formatCurrency(x.costo_unitario)} ud.)` : ''}` : ''].filter(Boolean).join(' · ')}
                </Text>
              )}
            </View>
            {invMode === 'full' ? (
              <>
                <View style={s.cSup}>{supplierBlock(i, x)}</View>
                <View style={s.cState}>{itemChip(i, x)}</View>
              </>
            ) : invMode !== 'under' ? (
              <View style={[s.cState, s.cStack, { gap: 6 }]}>{itemChip(i, x)}{supplierBlock(i, x)}</View>
            ) : null}
            {hasUnitPrice && (
              <View style={[s.cNumBox, mw]}>
                <Text style={[s.td, amountWrap, !(x.tpv_unitario > 0) && s.dim]}>{x.tpv_unitario > 0 ? formatCurrency(x.tpv_unitario) : '—'}</Text>
                {!split && !!x.descuento_porcentaje && <Text style={[s.tdSub, s.noWrap]}>dto. {pctLabel(x.descuento_porcentaje)}</Text>}
              </View>
            )}
            {hasDiscount && (split || !hasUnitPrice) && <Text style={[s.td, s.cDto, s.noWrap, !x.descuento_porcentaje && s.dim]}>{x.descuento_porcentaje ? pctLabel(x.descuento_porcentaje) : '—'}</Text>}
            <View style={[s.cNumBox, mw]}>
              <Text style={[s.td, amountWrap, s.tdStrong]}>{formatCurrency(x.valor_sin_iva)}</Text>
              {!split && <Text style={[s.tdSub, s.noWrap]}>IVA {pctLabel(x.vat_percentage)}</Text>}
            </View>
            {split && <Text style={[s.td, s.cDto, s.noWrap]}>{pctLabel(x.vat_percentage)}</Text>}
            {hasCost && (
              <Text style={[s.td, s.cNum, mw, amountWrap, x.costo_unitario > 0 ? { color: x.beneficio_bruto >= 0 ? colors.success : colors.error, fontWeight: '600' } : s.dim]}>
                {x.costo_unitario > 0 ? formatCurrency(x.beneficio_bruto) : '—'}
              </Text>
            )}
            <Text style={[s.td, s.cNum, mw, amountWrap]}>{formatCurrency(x.valor_con_iva)}</Text>
          </View>
          {invMode === 'under' && (
            <View style={s.underRow} testID={`item-state-${i}`}>
              {itemChip(i, x)}
              <View style={s.underSup}>{supplierBlock(i, x)}</View>
            </View>
          )}
          {(x.supplier_log?.length ?? 0) > 0 && (
            <View style={s.logSub} testID={`item-loglist-${i}`}>
              <Text style={s.logSubTitle}>Registro con el fabricante</Text>
              {logEntries(i, x, true)}
            </View>
          )}
        </View>
      ))}

      {/* Pie de factura: gastos de envío a la izquierda, totales a la derecha */}
      <View style={[s.invoiceFoot, s.rowSep]} testID="finance-card">
        <View style={s.invoiceShip}>
          <View style={s.subHeadRow}>
            <Text style={[s.subHead, { flex: 1 }]}>Gastos de envío</Text>
            {editBtn('envio', 'Editar gastos de envío')}
          </View>
          {shipLines.length === 0 && order.shipping_cost <= 0 ? (
            <Text style={s.muted}>Sin gastos de envío.</Text>
          ) : (
            <>
              {shipLines.map((x, i) => (
                <View key={i} style={s.shipLine}>
                  <Text style={[s.td, { flex: 1, minWidth: 0 }]}>
                    {x.quantity > 1 ? `${x.quantity} × ` : ''}{x.description || 'Envío'}
                  </Text>
                  <Text style={[s.tdSub, s.noWrap]}>{formatCurrency(x.valor_sin_iva)} + IVA {pctLabel(x.vat_percentage)}</Text>
                  <Text style={[s.td, s.tdStrong, s.noWrap, { width: 100, textAlign: 'right' }]}>{formatCurrency(x.valor_con_iva)}</Text>
                </View>
              ))}
              {order.shipping_cost > 0 && (
                <View style={s.shipLine}>
                  <Text style={[s.td, { flex: 1 }]}>Envío extra (importe fijo, sin IVA)</Text>
                  <Text style={[s.td, s.tdStrong, s.noWrap, { width: 100, textAlign: 'right' }]}>{formatCurrency(order.shipping_cost)}</Text>
                </View>
              )}
            </>
          )}
          {/* Lo mismo que en el móvil: venta, coste, beneficio y margen de los productos con coste */}
          <View style={s.profitBox}>
            <Text style={s.subHead}>Lo que nos cuesta y lo que ganamos</Text>
            {hasCost ? (
              <View testID="finance-profit">
                <View style={s.totLine}><Text style={s.totLabel}>{partialCost ? 'Venta sin IVA (productos con coste)' : 'Venta sin IVA'}</Text><Text style={s.totValue}>{formatCurrency(fig.costedBase)}</Text></View>
                <View style={s.totLine}><Text style={s.totLabel}>Coste de los productos</Text><Text style={s.totValue}>{`− ${formatCurrency(fig.cost)}`}</Text></View>
                <View style={s.totLine}>
                  <Text style={[s.totLabel, { color: colors.text, fontWeight: '700' }]}>Beneficio bruto</Text>
                  <Text style={[s.totValue, { color: profit >= 0 ? colors.success : colors.error, fontWeight: '800' }]}>{formatCurrency(profit)}</Text>
                </View>
                {profitMargin !== null && <View style={s.totLine}><Text style={s.totLabel}>Margen</Text><Text style={s.totValue}>{pctFmt.format(profitMargin)}</Text></View>}
                {partialCost && (
                  <Text style={[s.muted, { marginTop: 6 }]} testID="finance-partial-cost">
                    {fig.uncostedLines === 1 ? '1 producto no tiene' : `${fig.uncostedLines} productos no tienen`} apuntado su coste ({formatCurrency(fig.uncostedBase)} de venta sin IVA): no cuenta{fig.uncostedLines === 1 ? '' : 'n'} en el beneficio.
                  </Text>
                )}
              </View>
            ) : (
              <Text style={s.muted} testID="finance-no-cost">Ningún producto tiene apuntado su coste. Apúntalo en «Editar productos» para ver lo que nos cuesta y el beneficio.</Text>
            )}
          </View>
        </View>
        <View style={s.totals}>
          <Text style={[s.subHead, { marginBottom: 2 }]}>Lo que paga el cliente</Text>
          <View style={s.totLine}><Text style={s.totLabel}>Productos (sin IVA)</Text><Text style={s.totValue}>{formatCurrency(order.total_ex_vat)}</Text></View>
          <View style={s.totLine}><Text style={s.totLabel}>{`IVA de los productos (${prodVatText})`}</Text><Text style={s.totValue}>{formatCurrency(order.total_vat)}</Text></View>
          {shipTotal > 0 && <View style={s.totLine}><Text style={s.totLabel}>Gastos de envío (con IVA)</Text><Text style={s.totValue}>{formatCurrency(shipTotal)}</Text></View>}
          {order.shipping_cost > 0 && <View style={s.totLine}><Text style={s.totLabel}>Envío extra</Text><Text style={s.totValue}>{formatCurrency(order.shipping_cost)}</Text></View>}
          <View style={[s.totLine, s.totGrand]}>
            <Text style={s.totalRowLabel}>{noVat ? 'Total (sin IVA)' : 'Total con IVA'}</Text>
            <Text style={s.totalRowValue}>{formatCurrency(order.total_with_vat)}</Text>
          </View>
        </View>
      </View>
    </View>,
    { flush: true, trailing: <View style={s.trailRow}><Text style={s.cardCount}>{order.items.length}</Text>{editBtn('productos', 'Editar productos')}</View> },
  );

  // ---- Archivos del pedido (oferta, proforma, factura, albarán): se ven y se descargan
  const filesCard = card(
    'Archivos del pedido',
    <Paperclip size={16} color="#FFFFFF" />,
    files.length ? (
      <FilesGrid entries={files} onView={setViewKey} />
    ) : (
      <Text style={s.muted}>Sin archivos. Con «Editar» puedes guardar aquí la oferta, la proforma, la factura o el albarán.</Text>
    ),
    { tint: '#D97706', testID: 'files-card', trailing: <View style={s.trailRow}>{files.length > 0 && <Text style={s.cardCount}>{files.length}</Text>}{editBtn('archivos', 'Editar archivos del pedido')}</View> },
  );

  // ---- Notas: texto libre del pedido (pedido por el propietario el 17/12/2026); el Buscador también busca aquí
  const notesText = (order.notes ?? '').trim();
  const notesCard = card(
    'Notas',
    <StickyNote size={16} color="#FFFFFF" />,
    notesText ? (
      <Text style={s.notesText} selectable testID="notes-text">{notesText}</Text>
    ) : (
      <Text style={s.muted} testID="notes-empty">Sin notas. Con «Editar» puedes apuntar lo que haga falta saber del pedido; por ejemplo, que va junto con otro pedido. El Buscador también busca aquí.</Text>
    ),
    { tint: '#0F7B6C', testID: 'notes-card', trailing: editBtn('notas', 'Editar notas') },
  );

  // ---- Historial: quién cambió qué y cuándo, con «Restaurar». Plegado al abrir: la cabecera dice cuál fue el último cambio
  const lastChange = history[0]?.entry;
  const historyCard = card(
    'Historial de cambios',
    <History size={16} color="#FFFFFF" />,
    <HistoryList items={history} createdAt={order.created_at} loading={historyQuery.isLoading} error={historyQuery.error ? (historyQuery.error as Error).message : null} onRestore={restoreVersion} />,
    {
      tint: '#5B6B73',
      testID: 'history-card',
      sub: historyOpen || historyQuery.isLoading ? undefined : historyQuery.error ? 'No se pudo cargar: despliégalo para ver por qué' : lastChange ? `Último: ${lastChange.changed_by_name || 'sin nombre'} · ${historyDate(lastChange.changed_at)}` : 'Sin cambios desde que se creó',
      trailing: history.length > 0 ? <Text style={s.cardCount}>{history.length}</Text> : undefined,
      toggle: { open: historyOpen, onPress: () => setHistoryOpen(v => !v) },
    },
  );

  const sideBySide = width >= 1280;

  return (
    <View style={s.root}>
      <Stack.Screen options={{ title: orderRefLabel(order), headerShown: false }} />
      <CompactTitleBar title={orderRefLabel(order)} shown={compactShown} />
      <ScrollView {...scrollProps} contentContainerStyle={[s.content, content, { paddingBottom: bottomSpace }]}>
        {header}
        {desktop ? (
          sideBySide ? (
            // Ordenador ancho: progreso | seguimiento, productos como una factura, cliente | pedido y documentos, notas, archivos e historial
            <>
              <View style={[s.cols, { alignItems: 'stretch' }]}>
                <View style={s.colMain}>{progress}</View>
                <View style={s.colSide}>{followUp}</View>
              </View>
              {invoice}
              <View style={[s.cols, { alignItems: 'stretch' }]}>
                <View style={s.colMain}>{client}</View>
                <View style={s.colSide}>{orderInfo}</View>
              </View>
              {notesCard}
              {filesCard}
              {historyCard}
            </>
          ) : (
            <>
              {progress}
              {invoice}
              {client}
              <View style={[s.cols, { alignItems: 'stretch' }]}>
                <View style={s.colHalf}>{orderInfo}</View>
                <View style={s.colHalf}>{followUp}</View>
              </View>
              {notesCard}
              {filesCard}
              {historyCard}
            </>
          )
        ) : (
          <>
            {/* Móvil y tablet: los productos justo debajo de la cabecera, para verlos al abrir la ficha; el progreso, después */}
            {products}
            {progress}
            {shipping}
            {finance}
            {client}
            {followUp}
            {orderInfo}
            {notesCard}
            {filesCard}
            {historyCard}
          </>
        )}
      </ScrollView>

      <SelectSheet
        visible={menuOpen}
        title={orderRefLabel(order)}
        options={[
          { value: 'edit', label: 'Editar pedido' },
          { value: 'duplicate', label: 'Duplicar pedido…', hint: 'Crea una copia como pedido pendiente' },
          { value: 'delete', label: 'Eliminar pedido…', destructive: true },
        ]}
        onSelect={v => {
          if (v === 'edit') goEdit();
          else if (v === 'duplicate') handleDuplicate();
          else if (v === 'delete') handleDelete();
        }}
        onClose={() => setMenuOpen(false)}
      />
      <FileViewerModal entry={viewEntry} onClose={() => setViewKey(null)} />
    </View>
  );
}

/** Celda de una rejilla de datos: icono + etiqueta pequeña encima y valor (o hijos, p. ej. enlaces) */
function Cell({ s, cols, icon, label, value, children, full, strong, testID }: { s: Styles; cols: number; icon: React.ReactNode; label: string; value?: string; children?: React.ReactNode; full?: boolean; strong?: boolean; testID?: string }) {
  const empty = value !== undefined && !value.trim();
  return (
    <View style={[s.cell, { flexBasis: full || cols === 1 ? '100%' : cols === 2 ? '44%' : '29%' }]} testID={testID}>
      <View style={s.cellHead}>
        {icon}
        <Text style={s.cellLabel}>{label}</Text>
      </View>
      {value !== undefined ? (
        <Text style={[s.cellValue, strong && !empty && { fontWeight: '700' }, empty && s.empty]} selectable>
          {empty ? '—' : value}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

function InfoRow({ s, label, value, tone, first, num, stacked, strong }: { s: Styles; label: string; value?: string; tone?: string; first?: boolean; num?: boolean; stacked?: boolean; strong?: boolean }) {
  const empty = !value?.trim();
  return (
    <View style={[s.row, !first && s.rowSep, stacked && !empty && s.rowStacked]}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text
        style={[
          s.rowValue,
          stacked && !empty && { textAlign: 'left' },
          num && { fontVariant: ['tabular-nums'] },
          strong && !empty && { fontWeight: '700' },
          tone ? { color: tone, fontWeight: '600' } : null,
          empty && s.empty,
        ]}
        selectable
      >
        {empty ? '—' : value}
      </Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: canvas(c) },
    center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
    content: { gap: 20, width: '100%', alignSelf: 'center', paddingBottom: 48 },
    cols: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
    colMain: { flex: 1.7, gap: 20, minWidth: 0 },
    colSide: { flex: 1, gap: 20, minWidth: 0 },
    colHalf: { flex: 1, gap: 20, minWidth: 0 },
    // cabecera
    top: { gap: 12 },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, marginLeft: -8 },
    backBtn: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingRight: 10, paddingLeft: 2, borderRadius: 10 },
    backText: { fontSize: 17, color: c.primary, letterSpacing: -0.3, fontWeight: '600' },
    topActions: { flexDirection: 'row', gap: 10 },
    roundBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft },
    heroCard: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 20, borderRadius: 26, padding: 24, overflow: 'hidden' },
    // base 240 (no 320): en móviles de 320 px la cabecera se salía de la tarjeta
    heroMain: { flexGrow: 1, flexBasis: 240, minWidth: 0, maxWidth: '100%', gap: 4 },
    heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 6 },
    heroSide: { gap: 10, alignItems: 'flex-start' },
    heroCaption: { fontSize: 13, fontWeight: '700', color: 'rgba(0, 42, 57, 0.72)' },
    ref: { fontSize: 20, lineHeight: 25, fontWeight: '800', color: c.onPrimary, letterSpacing: 0.2, fontVariant: ['tabular-nums'] },
    refLine: { flexDirection: 'row', alignItems: 'baseline', gap: 6, minWidth: 0 },
    refDate: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
    refDateText: { fontSize: 13.5, fontWeight: '600', color: HERO_SOFT_TEXT, fontVariant: ['tabular-nums'] },
    refYear: { fontSize: 15, fontWeight: '600', color: c.onPrimary, opacity: 0.82, fontVariant: ['tabular-nums'] },
    // la flecha va dentro de la misma píldora que el estado, sobre un vidrio claro para que se lea encima del naranja
    // estado del pedido (solo se ve): píldora clara que se lee bien encima del naranja
    statusBadge: {
      flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 48, paddingLeft: 6, paddingRight: 16, borderRadius: 999,
      ...(Platform.OS === 'web' ? ({ boxShadow: '0 6px 18px rgba(0,42,57,0.22), inset 0 1px 0 rgba(255,255,255,0.6)' } as object) : {}),
    },
    // IVA del pedido, debajo del total
    vatPill: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.55)', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4, marginTop: 6, maxWidth: '100%' },
    vatPillText: { fontSize: 13.5, fontWeight: '800', color: c.onPrimary },
    vatTag: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: c.fill, flexShrink: 1 },
    vatTagText: { fontSize: 12.5, fontWeight: '700', color: c.textSecondary },
    // «Editar» de cada bloque
    editBtn: {
      flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, paddingHorizontal: 11, borderRadius: 999, flexShrink: 0,
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}),
    },
    editBtnText: { fontSize: 13.5, fontWeight: '700' },
    statusIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    statusBtnText: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
    heroDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.9)' },
    // chapa de estado de un producto
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1, maxWidth: '100%' },
    chipDot: { width: 9, height: 9, borderRadius: 5 },
    chipText: { fontSize: 13.5, fontWeight: '700' },
    // progreso
    steps: { flexDirection: 'row', alignItems: 'flex-start', position: 'relative' },
    track: { position: 'absolute', top: 17, left: '12.5%', right: '12.5%', height: 4, borderRadius: 2, overflow: 'hidden' },
    trackFill: { height: '100%', borderRadius: 2 },
    trackSome: { position: 'absolute', left: 0, top: 0 },
    step: { flex: 1, alignItems: 'center', gap: 8, minWidth: 0 },
    stepDot: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    stepLabel: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
    cancelBox: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, flexWrap: 'wrap' },
    cancelTitle: { fontSize: 16, fontWeight: '800' },
    prodProg: { gap: 10 },
    prodProgHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
    prodProgTitle: { fontSize: 14.5, fontWeight: '700', color: c.text },
    legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    legendText: { fontSize: 13, color: c.textSecondary, fontWeight: '600' },
    segments: { flexDirection: 'row', gap: 5, height: 10 },
    segment: { flex: 1, borderRadius: 5, ...(Platform.OS === 'web' ? ({ transformOrigin: 'left center' } as object) : {}) },
    heroClient: { fontSize: 32, lineHeight: 37, fontWeight: '800', color: c.onPrimary, letterSpacing: -0.9 },
    heroLine: { fontSize: 15, color: 'rgba(0, 42, 57, 0.78)', fontWeight: '600' },
    heroFacts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 6, marginTop: 8 },
    heroFact: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%', minHeight: 28 },
    heroFactText: { fontSize: 15, color: c.onPrimary, fontWeight: '500', flexShrink: 1 },
    heroItems: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
    heroItem: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(255,255,255,0.42)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, maxWidth: '100%' },
    heroItemText: { fontSize: 13.5, fontWeight: '600', color: c.onPrimary, flexShrink: 1 },
    totalHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
    totalLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 6, width: '100%' },
    heroSideEnd: { alignItems: 'flex-end', gap: 10 },
    total: { fontSize: 40, fontWeight: '800', color: c.onPrimary, letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
    // cifras clave
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    tile: { flexGrow: 1, flexBasis: 0, minWidth: 180, borderRadius: 20, padding: 16, gap: 4 },
    tileHalf: { flexBasis: '45%' as unknown as number, minWidth: 0 },
    tilePhone: { padding: 10, paddingHorizontal: 12, gap: 2, borderRadius: 18 },
    tileIconPhone: { width: 22, height: 22, borderRadius: 7 },
    tileHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
    tileIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    tileLabel: { fontSize: 13.5, fontWeight: '700', color: c.textSecondary, flexShrink: 1 },
    tileValue: { fontSize: 24, fontWeight: '800', color: c.text, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    tileSub: { fontSize: 12.5, color: c.textSecondary },
    btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: 20, borderRadius: 999, marginTop: 4 },
    btnSecondary: { backgroundColor: c.fill },
    btnText: { fontSize: 15, fontWeight: '700' },
    // tarjetas
    card: { backgroundColor: c.surface, borderRadius: 22, overflow: 'hidden' },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
    cardIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.brand },
    cardTitleBox: { flex: 1, minWidth: 0 },
    cardTitle: { fontSize: 18, fontWeight: '800', color: c.text, letterSpacing: -0.3 },
    cardSub: { fontSize: 13, color: c.textSecondary, marginTop: 1 },
    cardHeadClosed: { paddingBottom: 14 },
    notesText: { fontSize: 15.5, lineHeight: 23, color: c.text, maxWidth: 920 },
    cardCount: { fontSize: 15, fontWeight: '700', color: c.textSecondary },
    trailRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1, minWidth: 0 },
    cardBody: { paddingHorizontal: 16, paddingBottom: 16 },
    footer: { fontSize: 13, color: c.textSecondary, lineHeight: 18, paddingHorizontal: 16, paddingBottom: 14 },
    pad: { padding: 16, paddingTop: 4 },
    // cliente
    grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: 14 },
    clientWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
    clientMain: { flex: 2, minWidth: 0 },
    clientSide: { flex: 1, minWidth: 0 },
    cell: { flexGrow: 1, minWidth: 0, gap: 3 },
    cellHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    cellLabel: { fontSize: 12.5, fontWeight: '600', color: c.textSecondary },
    cellValue: { fontSize: 16, color: c.text, lineHeight: 22, letterSpacing: -0.1 },
    link: { color: c.primary, fontWeight: '600' },
    empty: { color: c.textTertiary },
    // filas
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 16, paddingVertical: 9 },
    rowStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
    rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider },
    rowLabel: { fontSize: 14.5, color: c.textSecondary, flexShrink: 0, maxWidth: '45%' },
    rowValue: { flex: 1, minWidth: 0, fontSize: 15.5, color: c.text, textAlign: 'right', lineHeight: 21 },
    rowRight: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, minWidth: 0 },
    totalRow: { minHeight: 54, backgroundColor: c.primarySoft },
    totalRowLabel: { flex: 1, fontSize: 17, fontWeight: '700', color: c.text },
    totalRowValue: { fontSize: 22, fontWeight: '800', color: c.text, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
    // tabla de productos
    tr: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 48 },
    th: { minHeight: 36, paddingVertical: 8, backgroundColor: c.fill },
    thText: { fontSize: 12.5, fontWeight: '700', color: c.textSecondary },
    td: { fontSize: 14.5, color: c.text, fontVariant: ['tabular-nums'] },
    tdStrong: { fontWeight: '600' },
    tdSub: { fontSize: 12.5, color: c.textSecondary, marginTop: 2 },
    cQty: { width: 44, textAlign: 'center' },
    cName: { flex: 1, minWidth: 170 },
    cSup: { width: 262, flexShrink: 0, paddingRight: 10 },
    cStack: { width: 206, paddingRight: 8 },
    supRow: { marginTop: 2 },
    // registro con el fabricante, a la vista
    logList: { gap: 6 },
    logTitle: { fontSize: 12.5, fontWeight: '700', color: c.textSecondary },
    logEntry: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6 },
    logChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingLeft: 4, paddingRight: 11, paddingVertical: 3, minHeight: 30, maxWidth: '100%' },
    logIcon: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
    logText: { flexShrink: 1, minWidth: 0, fontSize: 13.5, lineHeight: 19, color: c.text },
    logType: { fontWeight: '700' },
    logDate: { fontWeight: '700', color: c.textSecondary, fontVariant: ['tabular-nums'] },
    logNote: { color: c.textSecondary },
    // en la tabla de ordenador, debajo de la fila del producto, alineado con «Equipo y referencia»
    logSub: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingLeft: 72, paddingRight: 16, paddingBottom: 12, marginTop: -4 },
    logSubTitle: { fontSize: 12.5, fontWeight: '700', color: c.textSecondary, marginRight: 4 },
    nameCompact: { fontSize: 14, lineHeight: 19 },
    supBox: { borderWidth: 1, borderRadius: 14, padding: 6, gap: 6, alignSelf: 'stretch' },
    supHead: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 30, paddingHorizontal: 2, borderRadius: 9 },
    supIcon: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    supIconSm: { width: 20, height: 20, borderRadius: 6 },
    supNone: { alignSelf: 'flex-start', maxWidth: '100%' },
    supNoneHead: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 24 },
    supNoneText: { fontSize: 13.5, fontWeight: '600', color: c.textSecondary, flexShrink: 1 },
    supName: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '800', letterSpacing: -0.2, color: c.text },
    supSteps: { flexDirection: 'row', gap: 4, borderRadius: 9 },
    supStep: { flex: 1, minWidth: 0, minHeight: 36, paddingHorizontal: 4, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
    supStepLabel: { fontSize: 11.5, fontWeight: '800', letterSpacing: -0.1 },
    supStepDate: { fontSize: 11.5, fontWeight: '600', fontVariant: ['tabular-nums'], opacity: 0.92 },
    // Importes: ancho fijo y sin partir («912,00 €» no debe quedar en dos líneas); el concepto se estrecha
    cNum: { width: 100, flexShrink: 0, textAlign: 'right', paddingLeft: 6 },
    noWrap: (Platform.OS === 'web' ? { whiteSpace: 'nowrap' } : {}) as object,
    cDto: { width: 56, textAlign: 'right' },
    // importe con una línea pequeña debajo («dto. 7,5 %», «IVA 21 %») cuando no caben en columnas propias
    cNumBox: { width: 100, flexShrink: 0, paddingLeft: 6, alignItems: 'flex-end' },
    // pantallas justas: estado y fabricante debajo de la línea, alineados con «Equipo y referencia»
    underRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10, paddingLeft: 72, paddingRight: 16, paddingBottom: 12, marginTop: -4 },
    underSup: { width: 252, maxWidth: '100%' },
    dim: { color: c.textTertiary },
    invoiceFoot: { flexDirection: 'row', gap: 32, padding: 16, paddingTop: 18, alignItems: 'flex-start' },
    invoiceShip: { flex: 1, minWidth: 0, gap: 6 },
    subHead: { fontSize: 13, fontWeight: '700', color: c.textSecondary, marginBottom: 2 },
    subHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
    shipLine: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
    totals: { width: 360, maxWidth: '45%', gap: 2 },
    totLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 34 },
    totLabel: { fontSize: 15, color: c.textSecondary },
    totValue: { fontSize: 15.5, color: c.text, fontVariant: ['tabular-nums'], fontWeight: '600' },
    totGrand: { marginTop: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: c.primarySoft },
    // móvil
    item: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
    itemTop: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
    itemMid: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    qtyPill: { minWidth: 34, height: 26, paddingHorizontal: 7, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft },
    qtyPillText: { fontSize: 13.5, fontWeight: '800', color: c.reference, fontVariant: ['tabular-nums'] },
    metrics: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 8 },
    metric: { gap: 1, flexBasis: '20%' as unknown as number, flexGrow: 1, minWidth: 70 },
    metricLabel: { fontSize: 11.5, fontWeight: '600', color: c.textTertiary },
    metricValue: { fontSize: 14, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    cState: { width: 140, flexShrink: 0 },
    itemName: { flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: '600', color: c.text, lineHeight: 21 },
    itemTotal: { fontSize: 17, fontWeight: '800', color: c.text, fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
    itemAmounts: { alignItems: 'flex-end', marginLeft: 'auto' },
    itemTotalTag: { fontSize: 12.5, fontWeight: '600', color: c.textSecondary, letterSpacing: 0 },
    itemWithVat: { fontSize: 12.5, fontWeight: '600', color: c.textSecondary, fontVariant: ['tabular-nums'] },
    figs: { gap: 3 },
    figLine: { fontSize: 13, lineHeight: 19, fontWeight: '600', color: c.textSecondary },
    figNum: { fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    muted: { fontSize: 13, color: c.textSecondary, lineHeight: 18 },
    profitBox: { marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider, maxWidth: 420 },
    finSection: { fontSize: 12, fontWeight: '700', color: c.textSecondary, textTransform: 'uppercase', letterSpacing: 0.4, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6 },
    finSectionGap: { paddingTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider },
    h2: { fontSize: 20, fontWeight: '600', color: c.text, marginBottom: 6 },
  });
}
