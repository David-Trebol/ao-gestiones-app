import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarDays, Check, ChevronDown, ChevronLeft, Euro, Factory, FileText, History, Mail, MapPin, Package, Pencil, Phone, Plus, Tags, TrendingUp, Truck, XCircle } from '@/components/icons';
import { BarraFija, PAGE_MAX, useCollapsingTitle, usePageLayout } from '@/components/Page';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL } from '@/components/AppNav';
import { canvas, panel, zona } from '@/constants/theme';
import { enter, fx, pulse, useCountUp } from '@/constants/motion';
import { ITEM_STATUS_COUNT, ITEM_STATUS_LABEL, itemCountText, itemProgress, itemTone } from '@/constants/itemStatus';
import { ITEM_OF_ORDER, effectiveItemStatus, lowestStageIndex, orderStage, stageCountText, stageLabel } from '@/utils/orderStatus';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { ThemeColors } from '@/constants/colors';
import StatusBadge, { STATUS_ICONS, statusConfig } from '@/components/StatusBadge';
import { FileViewerModal, FilesGrid, fileKey, type FileEntry } from '@/components/editor/OrderFiles';
import HistoryList from '@/components/order/HistoryList';
import { SUPPLIER_EVENT_ICON, SUPPLIER_EVENT_LABEL, SUPPLIER_EVENT_SHORT, SUPPLIER_EVENT_TINT, SUPPLIER_PENDING_TINT, SUPPLIER_STEPS, dmy, isPaymentPending, nextSupplierStep, orderSupplierNames, sortedLog, supplierInk, supplierSteps } from '@/constants/supplierLog';
import type { Customer, ItemStatus, OrderItem, OrderStatus } from '@/types';
import { formatCurrency, formatDate } from '@/utils/calculations';
import { margin, orderFigures } from '@/utils/analytics';
import { orderRef, orderRefLabel } from '@/utils/references';
import { mailtoUrl, telUrl } from '@/utils/contact';
import { addressLine, formatISODate, itemsSummary, overdueDays } from '@/utils/orderFilters';
import type { EditSection } from '@/utils/orderForm';
import { buildOrderSheet, loadSheetLogo, orderSheetName } from '@/utils/orderSheet';
import { buildHistory, historyDate, useOrderHistory, type HistoryItem } from '@/hooks/useOrderHistory';
import { BotonVolver, DESDE, RutaLinea, esDesde, lugarDeRuta, nombreDe, tramosDe, useRuta, type Lugar, type Volver } from '@/components/home/Ruta';
import { usePedidosVista } from '@/hooks/usePedidosVista';

const pctFmt = new Intl.NumberFormat('es-ES', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Pasos del pedido en la barra de progreso (Cancelado va aparte) */
const STEPS: OrderStatus[] = ['pending', 'processing', 'shipped', 'delivered'];

/** Porcentaje escrito como «21 %» o «10,5 %» */
const pctLabel = (r: number) => `${String(r).replace('.', ',')} %`;

/** Espacios que no parten la línea: así una cifra («456,00 €», «IVA 21 %») nunca queda partida en dos */
const nb = (t: string) => t.replace(/ /g, ' ');
/** Separador «·» pegado a lo de antes: si la línea se parte, el punto queda al final y nunca suelto al principio */
const SEP = ' · ';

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
  const { orderId, desde: desdeParam } = useLocalSearchParams<{ orderId: string; desde?: string }>();
  const router = useRouter();
  const { orders, manufacturers, isLoading, loadError } = useData();
  const { colors, isDark } = useTheme();
  const { width, pad, content, bottomSpace } = usePageLayout();
  // La barra fija (volver, referencia, cliente y «Editar») aparece en cuanto «Editar» de arriba se va con el desplazamiento
  const { shown: compactShown, scrollProps } = useCollapsingTitle(44);
  const desktop = width >= 1024;
  const s = useMemo(() => makeStyles(colors), [colors]);
  const order = useMemo(() => orders.find(o => o.id === orderId), [orders, orderId]);
  // historial de cambios (se vuelve a leer cuando alguien guarda el pedido)
  const historyQuery = useOrderHistory(order?.id, order?.updated_at);
  const history = useMemo(() => (order && historyQuery.data ? buildHistory(historyQuery.data, order, manufacturers) : []), [order, historyQuery.data, manufacturers]);

  const [tilesW, setTilesW] = useState(0);
  const [viewKey, setViewKey] = useState<string | null>(null);
  // Hoja de pedido en PDF: se hace al pulsar el botón, con el pedido tal como está guardado, y se enseña antes de enviarla
  const [hoja, setHoja] = useState<FileEntry | null>(null);
  const [haciendoHoja, setHaciendoHoja] = useState(false);
  // Historial de cambios: plegado al abrir la ficha, para que no ocupe tanto (pedido por el propietario el 17/12/2026)
  const [historyOpen, setHistoryOpen] = useState(false);
  // Ancho real de la tabla de productos en ordenador: con él se eligen sus columnas
  const [invW, setInvW] = useState(0);

  // «Atrás» sube un nivel, como en un explorador de archivos (20/12/2026): a la carpeta de debajo (Pedidos › 2026 › ESP),
  // a la lista si se vino de ella, o a la pestaña de la que se vino (Buscador, Papelera, Fabricantes).
  const vista = usePedidosVista();
  const { irA, anterior, volverDesde, atras } = useRuta();
  const desde = esDesde(desdeParam) ? desdeParam : undefined;
  // la carpeta del pedido: su año y su referencia
  const carpeta = useMemo<Lugar | null>(() => {
    if (!order) return null;
    const code = manufacturers.find(m => m.id === order.manufacturer_id)?.code || order.manufacturer_code || undefined;
    return { year: order.year, code, id: order.manufacturer_id };
  }, [order, manufacturers]);
  // nombre de la carpeta de debajo: su código (aunque su dirección lleve el identificador, por un código raro)
  const nombreCarpeta = useCallback(
    (l: Lugar) => {
      const c = l.code;
      if (!c || manufacturers.some(m => m.code.toUpperCase() === c.toUpperCase())) return nombreDe(l);
      const m = manufacturers.find(x => x.id === c);
      return nombreDe(m ? { ...l, code: m.code } : l);
    },
    [manufacturers],
  );
  const volver = useMemo<Volver>(() => {
    if (desde) return { label: DESDE[desde].label, run: () => volverDesde(desde) };
    const prev = anterior();
    const debajo = prev ? lugarDeRuta(prev) : null;
    if (debajo && debajo.year != null) return { label: nombreCarpeta(debajo), run: atras };
    if (debajo && vista !== 'carpetas') return { label: 'Pedidos', run: atras };
    // al recargar o al llegar por un enlace: a su carpeta
    if (carpeta) return { label: nombreDe(carpeta), run: () => irA(carpeta) };
    return { label: 'Pedidos', run: atras };
  }, [desde, anterior, vista, carpeta, irA, atras, volverDesde, nombreCarpeta]);
  const goBack = volver.run;

  /** Abre el editor; con `section`, directamente en esa parte */
  const goEdit = useCallback(
    (section?: EditSection) => {
      if (order) router.push(`/order-form?editOrderId=${encodeURIComponent(order.id)}${section ? `&section=${section}` : ''}` as never);
    },
    [order, router],
  );

  const abrirHoja = useCallback(async () => {
    if (!order) return;
    setHaciendoHoja(true);
    try {
      const pdf = buildOrderSheet(order, await loadSheetLogo());
      const id = `hoja-${Date.now()}`;
      setHoja({ key: id, pending: { id, name: orderSheetName(order), mime: 'application/pdf', size: pdf.length, kind: 'pedido', blob: new Blob([pdf as BlobPart], { type: 'application/pdf' }) } });
    } catch (e) {
      Alert.alert('No se pudo crear la hoja', (e as Error).message);
    } finally {
      setHaciendoHoja(false);
    }
  }, [order]);

  /** «Restaurar»: abre el editor con el pedido como estaba antes de ese cambio (solo se guarda si se confirma) */
  const restoreVersion = useCallback(
    (h: HistoryItem) => {
      if (order) router.push(`/order-form?editOrderId=${encodeURIComponent(order.id)}&restore=${encodeURIComponent(String(h.entry.id))}` as never);
    },
    [order, router],
  );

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
  const mobileTiles = width < 760 || (tilesW > 0 && tilesW < 4 * 180 + 3 * 14);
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

  /** «Editar» de un bloque: enlace azul a la derecha del título, que abre el editor en esa parte */
  const editBtn = (section: EditSection, label: string) => (
    <Pressable
      onPress={() => goEdit(section)}
      style={({ pressed }: { pressed: boolean; hovered?: boolean }) => [s.editBtn, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`edit-block-${section}`}
    >
      {({ hovered }: { pressed: boolean; hovered?: boolean }) => <Text style={[s.editBtnText, hovered && s.underline]}>Editar</Text>}
    </Pressable>
  );

  // Estado del pedido: solo se ve (se cambia en «Editar»). La misma píldora que en la lista: en ordenador, más grande, arriba a la derecha
  // y encima del total; en móvil, junto a la referencia.
  const statusBadge = (
    <View key={`st-${stage.status}-${stage.partial}`} style={enter(0, 'bump', { base: 380 })} accessibilityLabel={`Estado del pedido: ${stText}`} testID="order-status">
      <StatusBadge status={stage.status} partial={stage.partial} size={desktop ? 'lg' : 'default'} />
    </View>
  );

  /** «Editar pedido», arriba a la derecha (20/12/2026: sustituye al menú «…»; duplicar y eliminar están en el editor) */
  const editOrderBtn = (
    <Pressable
      onPress={() => goEdit()}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.btn, { minHeight: 44 }, width < 380 && { paddingHorizontal: 16 }, { backgroundColor: hovered ? colors.primaryDark : colors.primaryFill }, pressed && { transform: [{ scale: 0.96 }] }]}
      accessibilityRole="button"
      testID="edit-order-btn"
    >
      <Pencil size={17} color="#FFFFFF" strokeWidth={2.2} />
      <Text style={[s.btnText, { color: '#FFFFFF' }]}>{narrow ? 'Editar' : 'Editar pedido'}</Text>
    </Pressable>
  );

  /** «Hoja en PDF»: solo en la web (es la que sabe enseñar y guardar el archivo) */
  const hojaBtn = Platform.OS === 'web' && (
    <Pressable
      onPress={() => void abrirHoja()}
      disabled={haciendoHoja}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.btn, s.btnSecondary, { minHeight: 44, paddingHorizontal: width < 380 ? 14 : 18 }, hovered && { backgroundColor: colors.surfaceAlt }, pressed && { transform: [{ scale: 0.96 }] }, haciendoHoja && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel="Hoja de pedido en PDF"
      aria-busy={haciendoHoja}
      testID="order-sheet-btn"
    >
      {width >= 360 && <FileText size={17} color={colors.text} strokeWidth={2.2} />}
      <Text style={[s.btnText, { color: colors.text }]}>{width < 600 ? 'PDF' : 'Hoja en PDF'}</Text>
    </Pressable>
  );

  // Cifras clave (como en la maqueta): icono gris junto a la etiqueta y la cifra grande debajo. En el móvil, más bajas para ver el primer producto.
  let tileN = 0;
  // Ancho útil de cada cifra clave: los importes largos encogen en vez de cortarse («123.456,78 €» a 320 px)
  const tileInner = tilesW > 0 ? (mobileTiles ? (tilesW - 10) / 2 : (tilesW - 3 * 14) / 4) - (phone ? 28 : 36) : 0;
  const fitFs = (text: string, max: number) => (tileInner > 0 ? Math.max(13, Math.min(max, Math.floor(tileInner / (text.length * 0.62)))) : max);
  const tile = (Icon: typeof Euro, label: string, value: string, sub: string, valueColor?: string, text?: boolean) => (
    <View style={[s.tile, panel(colors, isDark), mobileTiles && s.tileHalf, phone && s.tilePhone, enter(++tileN, 'rise', { base: 160, step: 70 })]} testID={`kpi-${label}`} {...fx('lift')}>
      <View style={s.tileHead}>
        <Icon size={phone ? 14 : 16} color={colors.textSecondary} strokeWidth={2.2} />
        <Text style={[s.tileLabel, (tiny || phone) && { fontSize: 12 }]} numberOfLines={2}>{label}</Text>
      </View>
      <Text
        style={[
          s.tileValue,
          text && s.tileValueText,
          phone && (text ? s.tileValueTextPhone : s.tileValuePhone),
          !text && { fontSize: fitFs(value, phone ? 20 : 27) },
          valueColor ? { color: valueColor } : null,
        ]}
        numberOfLines={text ? 2 : 1}
      >
        {value}
      </Text>
      <Text style={[s.tileSub, tiny && { fontSize: 12 }]} numberOfLines={1}>{sub}</Text>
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
   * Fabricante y trámites del producto: arriba el fabricante y debajo los tres trámites como etiquetas de su color
   * (pedido azul, recibido verde, pagado naranja; el que toca, amarillo; pago pendiente, rojo). Solo se ve: se cambia en «Editar».
   * Si no caben en una línea, cada etiqueta pone la fecha debajo.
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
            <Factory size={16} color={colors.textSecondary} strokeWidth={2} />
            <Text style={s.supNoneText} numberOfLines={1}>Sin fabricante</Text>
          </View>
        </View>
      );
    }
    const red = isDark ? '#FF8E9C' : '#C2283E';
    const amber = isDark ? '#FFD54A' : '#7A5800';
    return (
      <View style={s.supBox} testID={`item-supbox-${i}`}>
        <View style={s.supHead} accessibilityLabel={has ? `Fabricante: ${item.supplier_name}` : 'Sin fabricante'} testID={`item-supplier-${i}`}>
          <Factory size={16} color={colors.textSecondary} strokeWidth={2} />
          <Text style={[s.supName, !has && { color: colors.textSecondary }]} numberOfLines={2}>{item.supplier_name || 'Sin fabricante'}</Text>
        </View>
        <View style={[s.supSteps, tiny && { gap: 4 }]}>
          {SUPPLIER_STEPS.map(t => {
            const d = st[t];
            const pp = t === 'paid' && payPend;
            const due = has && !d && t === next;
            const tint = SUPPLIER_EVENT_TINT[t];
            const fg = pp ? red : d ? supplierInk(t, isDark) : due ? amber : colors.textSecondary;
            const look = pp
              ? { backgroundColor: isDark ? 'rgba(255,142,156,0.16)' : 'rgba(239,84,104,0.12)', borderColor: red, borderWidth: 1.5 }
              : d
                ? { backgroundColor: tint + '26' }
                : due
                  ? { backgroundColor: SUPPLIER_PENDING_TINT + '29', borderColor: SUPPLIER_PENDING_TINT + '8C' }
                  : { borderColor: colors.border };
            return (
              <View key={t} style={[s.supStep, tiny && { paddingHorizontal: 8, gap: 4 }, look]} testID={pp ? `item-paypend-${i}` : undefined}>
                {!!d && !pp && <Check size={13} color={fg} strokeWidth={2.6} />}
                <Text style={[s.supStepLabel, { color: fg }]} numberOfLines={1}>{pp ? 'Pago' : SUPPLIER_EVENT_SHORT[t]}</Text>
                <Text style={[s.supStepDate, { color: fg }]} numberOfLines={1}>{pp ? 'Pendiente' : d ? dmy(d).slice(0, 5) : due ? 'Falta' : '—'}</Text>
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
      const fg = supplierInk(e.type, isDark);
      return (
        <View key={e.id || k} style={chips ? [s.logChip, { backgroundColor: tint + (isDark ? '24' : '17') }] : s.logEntry} testID={`item-logentry-${i}-${k}`}>
          <View style={[s.logIcon, { backgroundColor: tint + (isDark ? '33' : '26') }]}>
            <Icon size={13} color={fg} strokeWidth={2.3} />
          </View>
          <Text style={s.logText} selectable>
            <Text style={s.logType}>{SUPPLIER_EVENT_LABEL[e.type]}</Text>
            <Text style={s.logDate}>{`  ${dmy(e.date)}`}</Text>
            {!!e.note && <Text style={s.logNote}>{` · ${e.note}`}</Text>}
          </Text>
        </View>
      );
    });

  // ---------------------------------------------------------------- cabecera
  // Tamaños de la maqueta: el cliente de 30 a 56 px y el total de 34 a 54 px según el ancho (28 px en móviles de menos de 380 px)
  const clientFs = Math.min(56, Math.max(30, Math.round(width * 0.043)));
  const totalFs = desktop ? Math.min(54, Math.max(34, Math.round(width * 0.038))) : width < 380 ? 28 : 34;
  const totalStyle = { fontSize: totalFs, lineHeight: Math.round(totalFs * 1.12), letterSpacing: -0.034 * totalFs };
  const header = (
    <View style={s.top}>
      <View style={s.topBar}>
        <BotonVolver volver={volver} testID="detail-back" />
        <View style={s.topActions}>{hojaBtn}{editOrderBtn}</View>
      </View>

      {/* Cabecera protagonista, sobre el fondo y sin tarjeta: lo primero que se busca de un pedido, como en el Excel.
          Ordenador: los datos a la izquierda; estado, total, IVA y productos a la derecha.
          Móvil y tablet: el total con su IVA va debajo en su tarjeta. «Editar» está arriba, en la barra. */}
      <View style={[s.hero, desktop && s.heroWide]} testID="hero-card">
        <View style={[s.heroMain, enter(0, 'rise', { base: 40 })]}>
          {/* ruta de su carpeta: Pedidos › 2026 › ESP › (cada parte lleva allí) */}
          {carpeta ? <RutaLinea tramos={tramosDe(carpeta)} onIr={irA} /> : <Text style={s.heroCaption}>Referencia</Text>}
          <View style={s.refLine}>
            <Text style={[s.ref, { flexShrink: 1 }]} selectable accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit testID="hero-ref">
              {orderRef(order).ref}
            </Text>
            {orderRef(order).manual && <Text style={s.refYear} testID="hero-ref-year">({order.year})</Text>}
            {!desktop && statusBadge}
          </View>
          {/* fecha del pedido (la misma que en la lista), debajo de la referencia */}
          {!!order.created_at && (
            <View style={s.refDate} accessibilityLabel={`Fecha del pedido: ${formatDate(order.created_at)}`} testID="hero-date">
              <CalendarDays size={16} color={colors.textSecondary} strokeWidth={2.2} />
              <Text style={s.refDateText}>{formatDate(order.created_at)}</Text>
            </View>
          )}
          <Text style={[s.heroClient, { fontSize: clientFs, lineHeight: Math.round(clientFs * 1.12), letterSpacing: -0.032 * clientFs }, phone && { marginTop: 12 }]} numberOfLines={3} selectable accessibilityRole="header">
            {c.nombre_empresa || 'Sin nombre de empresa'}
          </Text>
          {!!person && <Text style={[s.heroLine, phone && { fontSize: 16, marginTop: 6 }]} numberOfLines={1}>{person}</Text>}
          <View style={[s.heroFacts, phone && { marginTop: 1 }]}>
            {!!addr && !compactHero && (
              <View style={s.heroFact}>
                <MapPin size={17} color={colors.textSecondary} strokeWidth={2} />
                <Text style={[s.heroFactText, { color: colors.textSecondary }]} numberOfLines={2}>{addr}</Text>
              </View>
            )}
            {!!phones[0] && (
              <Pressable style={s.heroFact} onPress={() => void Linking.openURL(telUrl(phones[0]))} accessibilityRole="link">
                {({ hovered }: { pressed: boolean; hovered?: boolean }) => (
                  <>
                    <Phone size={17} color={colors.primary} strokeWidth={2} />
                    <Text style={[s.heroFactText, hovered && s.underline]} numberOfLines={1}>{phones[0]}</Text>
                  </>
                )}
              </Pressable>
            )}
            {!!c.email && (
              <Pressable style={[s.heroFact, { flexShrink: 1 }]} onPress={() => void Linking.openURL(mailtoUrl(c.email))} accessibilityRole="link">
                {({ hovered }: { pressed: boolean; hovered?: boolean }) => (
                  <>
                    <Mail size={17} color={colors.primary} strokeWidth={2} />
                    <Text style={[s.heroFactText, hovered && s.underline]} numberOfLines={1}>{c.email}</Text>
                  </>
                )}
              </Pressable>
            )}
          </View>
          {it.names.length > 0 && !compactHero && (
            <View style={s.heroItems}>
              {order.items.filter(x => !!x.product_name?.trim() || Number(x.quantity) > 0).slice(0, 3).map((x, k) => (
                <View key={k} style={[s.heroItem, enter(k, 'pop', { base: 300, step: 70 })]}>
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
        {desktop ? (
          <View style={[s.heroSide, enter(1, 'rise', { base: 40, step: 80 })]}>
            {statusBadge}
            <Text style={[s.heroCaption, { textAlign: 'right', marginTop: 6 }]}>{noVat ? 'Total' : 'Total con IVA'}</Text>
            <Text style={[s.total, totalStyle, { textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`Total ${formatCurrency(order.total_with_vat)}`}>
              <TotalCount value={order.total_with_vat} />
            </Text>
            <View style={s.vatPill} testID="vat-badge">
              <Text style={s.vatPillText} numberOfLines={2}>{vat}</Text>
            </View>
            <Text style={[s.heroLine, { marginTop: 0, fontSize: 15, textAlign: 'right' }]}>{it.label}</Text>
          </View>
        ) : (
          <View style={[s.totalCard, panel(colors, isDark), width < 380 && s.totalCardNarrow, enter(1, 'rise', { base: 40, step: 80 })]}>
            <View style={s.totalLeft}>
              <View style={s.totalHead}>
                <Text style={s.heroCaption}>Total</Text>
                <View style={s.vatPill} testID="vat-badge">
                  <Text style={s.vatPillText} numberOfLines={2}>{vat}</Text>
                </View>
              </View>
              <Text style={[s.total, totalStyle, { maxWidth: '100%' }]} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`Total ${formatCurrency(order.total_with_vat)}`}>
                <TotalCount value={order.total_with_vat} />
              </Text>
            </View>
          </View>
        )}
      </View>

      {/* Cifras clave: 4 en fila en ordenador y 2 × 2 en tableta y móvil */}
      <View style={[s.tiles, mobileTiles && { gap: 10 }]} onLayout={e => setTilesW(Math.round(e.nativeEvent.layout.width))}>
        {tile(Euro, tiny ? 'Base' : 'Base sin IVA', formatCurrency(order.total_ex_vat), `+ IVA ${formatCurrency(order.total_vat)}`)}
        {hasCost
          ? tile(TrendingUp, 'Beneficio', formatCurrency(profit), profitMargin !== null ? `Margen ${pctFmt.format(profitMargin)}` : 'Venta − coste', profit >= 0 ? colors.success : colors.error)
          : tile(Truck, 'Envío', shipTotal > 0 ? formatCurrency(shipTotal) : 'Sin envío', shipLines.length ? `${shipLines.length} línea${shipLines.length === 1 ? '' : 's'}` : 'Incluido o no aplica')}
        {tile(Package, 'Productos', prodValue, prog.total === 0 ? 'Sin productos' : `${prodWord} · ${it.units} ud${it.units === 1 ? '' : 's'}.`)}
        {tile(Tags, 'Referencia de pedido', order.manufacturer_name || '—', `${order.manufacturer_code ? order.manufacturer_code + ' · ' : ''}año ${order.year}${supNames.length ? ' · ' + supNames.join(', ') : ''}`, undefined, true)}
      </View>
    </View>
  );

  // ---------------------------------------------------------------- bloques
  let cardN = 0;
  /**
   * Tarjeta de un bloque (como en la maqueta): título, su número al lado (`count`) y «Editar» a la derecha (`trailing`).
   * `small`: título más pequeño (importes y envío). `sub`: línea pequeña bajo el título.
   * `toggle`: toda la cabecera pliega y despliega el bloque (el historial), con su icono (`icon`) en un cuadro gris.
   */
  const card = (
    title: string,
    body: React.ReactNode,
    opts: { trailing?: React.ReactNode; footer?: string; flush?: boolean; grow?: boolean; testID?: string; sub?: string; count?: number; small?: boolean; icon?: React.ReactNode; toggle?: { open: boolean; onPress: () => void } } = {},
  ) => {
    const tg = opts.toggle;
    const shown = !tg || tg.open;
    const small = opts.small || !!tg;
    const head = (
      <>
        {!!opts.icon && <View style={[s.cardIcon, { backgroundColor: colors.fill }]}>{opts.icon}</View>}
        <View style={s.cardTitleBox}>
          <View style={s.cardTitleRow}>
            <Text style={[s.cardTitle, small && s.cardTitleSmall]} accessibilityRole={tg ? undefined : 'header'}>{title}</Text>
            {opts.count !== undefined && <Text style={[s.cardCount, small && { fontSize: 15 }]}>{opts.count}</Text>}
          </View>
          {!!opts.sub && <Text style={s.cardSub} numberOfLines={1}>{opts.sub}</Text>}
        </View>
        {opts.trailing}
        {tg && (
          <View style={[s.chev, tg.open && { transform: [{ rotate: '180deg' }] }]}>
            <ChevronDown size={22} color={colors.textSecondary} />
          </View>
        )}
      </>
    );
    return (
      <View style={[s.card, panel(colors, isDark), opts.grow && { flexGrow: 1 }, enter(cardN++, 'rise', { base: 360, step: 90 })]} testID={opts.testID}>
        {tg ? (
          <View accessibilityRole="header">
            <Pressable
              onPress={tg.onPress}
              style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [s.cardHead, s.cardHeadToggle, (hovered || pressed) && { backgroundColor: colors.fill }]}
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
    <View style={{ gap: 20 }}>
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
          {/* a 320 px, los pasos usan parte del margen de la tarjeta: «Procesando» entero a 12 px */}
          <View style={[s.steps, tiny && { marginHorizontal: -10 }]} accessibilityRole={'list' as never}>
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
                  <Text style={[s.stepLabel, tiny && { fontSize: 12, letterSpacing: -0.35 }, { color: current ? col : done || half || floor ? colors.text : colors.textSecondary }, current && { fontWeight: '700' }]} numberOfLines={1}>{cfg.label}</Text>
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
    { testID: 'progress-card', grow: true, trailing: editBtn('pedido', 'Editar estado y referencia del pedido') },
  );

  // ---- Cliente (el nombre ya está arriba): datos cortos en dos columnas (una en móviles de menos de 360 px) y las direcciones a lo ancho.
  // En el móvil, el email va a lo ancho; en ordenador, teléfono y email lado a lado (como en la maqueta).
  const wideClient = desktop;
  const clientCols = width >= 360 ? 2 : 1;
  const contactCell = <Cell s={s} cols={clientCols} label="Contacto" value={c.contacto} />;
  const deptCell = <Cell s={s} cols={clientCols} label="Departamento" value={c.departamento} />;
  const nifCell = <Cell s={s} cols={clientCols} label="NIF" value={c.nif} />;
  const phoneCell = (
    <Cell s={s} cols={clientCols} label={phones.length > 1 ? 'Teléfonos' : 'Teléfono'} value={phones.length ? undefined : ''}>
      {phones.map((t, i) => (
        <CellLink key={t} s={s} text={t} url={telUrl(t)} first={i === 0} last={i === phones.length - 1} />
      ))}
    </Cell>
  );
  const emailCell = (
    <Cell s={s} cols={clientCols} full={!wideClient} label="Email" value={c.email ? undefined : ''}>
      {!!c.email && <CellLink s={s} text={c.email} url={mailtoUrl(c.email)} first last />}
    </Cell>
  );
  const billingCell = <Cell s={s} cols={clientCols} full label="Dirección de facturación" value={addressLines.length ? addressLines.join('\n') : ''} />;
  const deliveryCell = (
    <Cell s={s} cols={clientCols} full label="Dirección de entrega" value={delivery.length ? delivery.join('\n') : undefined} testID="delivery-cell">
      <Text style={[s.cellValue, s.empty]}>La misma que la de facturación</Text>
    </Cell>
  );
  const client = card(
    'Cliente',
    <>
      <View style={s.grid}>
        {contactCell}
        {deptCell}
        {wideClient ? phoneCell : nifCell}
        {wideClient ? emailCell : phoneCell}
        {wideClient ? nifCell : emailCell}
        {billingCell}
        {deliveryCell}
      </View>
      {/* repetir cliente: pedido nuevo con sus datos ya puestos (el resto, vacío) */}
      {!!c.nombre_empresa?.trim() && (
        <Pressable
          onPress={() => router.push(`/order-form?clienteDe=${encodeURIComponent(order.id)}` as never)}
          style={({ pressed }: { pressed: boolean; hovered?: boolean }) => [s.newForClient, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          testID="new-order-same-client"
        >
          {({ hovered }: { pressed: boolean; hovered?: boolean }) => (
            <>
              <Plus size={18} color={colors.primary} strokeWidth={2.3} />
              <Text style={[s.editBtnText, hovered && s.underline]}>Nuevo pedido para este cliente</Text>
            </>
          )}
        </Pressable>
      )}
    </>,
    { grow: true, trailing: editBtn('cliente', 'Editar cliente y direcciones') },
  );

  // ---- Pedido y documentos: rejilla de datos cortos (2 columnas; 3 en tableta; 1 en móviles de menos de 360 px)
  const docCols = desktop ? 2 : width >= 600 ? 3 : width >= 360 ? 2 : 1;
  const orderInfo = card(
    'Pedido y documentos',
    <View style={s.grid}>
      <Cell s={s} cols={docCols} label="Nº pedido del cliente" value={c.numero_referencia_pedido} strong />
      <Cell s={s} cols={docCols} label="Oferta / proforma" value={c.oferta_proforma} />
      <Cell s={s} cols={docCols} label="Nº factura" value={c.numero_factura} strong />
      <Cell s={s} cols={docCols} label="Nº recibo / albarán" value={c.numero_recibo} />
      <Cell s={s} cols={docCols} label="Condiciones de entrega" value={c.condiciones_entrega} />
      <Cell s={s} cols={docCols} label="Condiciones de pago" value={c.condiciones_pago} />
      <Cell s={s} cols={docCols} label="Creado" value={formatDate(order.created_at)} />
      <Cell s={s} cols={docCols} label="Actualizado" value={formatDate(order.updated_at)} />
      <View style={[s.cell, { flexBasis: '100%' }]}>
        <Text style={s.cellLabel}>Referencia manual</Text>
        <Text style={[s.cellValue, !order.custom_reference && s.empty]} selectable testID="ref-value">{order.custom_reference ? orderRefLabel(order) : '—'}</Text>
      </View>
    </View>,
    { grow: true, trailing: editBtn('documentos', 'Editar documentos y condiciones') },
  );

  // ---- Seguimiento: fecha prevista (el retraso, en rojo), responsable y siguiente acción
  const fuCols = width >= 360 ? 2 : 1;
  const followUp = card(
    'Seguimiento',
    hasFollowUp ? (
      <View style={s.grid}>
        <View style={[s.cell, { flexBasis: fuCols === 2 ? '44%' : '100%' }]}>
          <Text style={s.cellLabel}>Fecha prevista</Text>
          <Text style={[s.cellValue, !order.expected_date && s.empty]} selectable>
            {order.expected_date ? formatISODate(order.expected_date) : '—'}
            {!!order.expected_date && late !== null && <Text style={lateTone ? { color: colors.error, fontWeight: '600' } : undefined}>{(late > 0 ? ` · ${late} día${late === 1 ? '' : 's'} de retraso` : ' · es hoy')}</Text>}
          </Text>
        </View>
        <Cell s={s} cols={fuCols} label="Responsable" value={order.owner ?? ''} />
        <Cell s={s} cols={fuCols} full label="Siguiente acción" value={order.next_action ?? ''} />
      </View>
    ) : (
      <Text style={s.emptyText}>Sin fecha prevista, responsable ni siguiente acción.</Text>
    ),
    { grow: true, trailing: editBtn('seguimiento', 'Editar seguimiento') },
  );

  // ---- Lo que nos cuesta y lo que paga el cliente: dos tarjetas (antes, «Resumen económico» en el móvil y el pie de la tabla en el ordenador).
  // En ordenador van lado a lado debajo de los productos, con los totales a la derecha como en una factura.
  const costCard = card(
    'Lo que nos cuesta y lo que ganamos',
    hasCost ? (
      <View testID="finance-profit">
        <InfoRow s={s} first label={partialCost ? 'Venta sin IVA (productos con coste)' : 'Venta sin IVA'} value={formatCurrency(fig.costedBase)} />
        <InfoRow s={s} label="Coste de los productos" value={`− ${formatCurrency(fig.cost)}`} />
        <InfoRow s={s} total label="Beneficio bruto" value={formatCurrency(profit)} tone={profit >= 0 ? colors.success : colors.error} />
        {profitMargin !== null && <InfoRow s={s} label="Margen" value={pctFmt.format(profitMargin)} />}
        {partialCost && (
          <Text style={[s.muted, { marginTop: 8 }]} testID="finance-partial-cost">
            {fig.uncostedLines === 1 ? '1 producto no tiene' : `${fig.uncostedLines} productos no tienen`} apuntado su coste ({formatCurrency(fig.uncostedBase)} de venta sin IVA): no cuenta{fig.uncostedLines === 1 ? '' : 'n'} en el beneficio.
          </Text>
        )}
      </View>
    ) : (
      <Text style={s.emptyText} testID="finance-no-cost">
        Ningún producto tiene apuntado su coste. Apúntalo en «Editar productos» para ver lo que nos cuesta y el beneficio.
      </Text>
    ),
    { small: true, grow: true, testID: 'cost-card' },
  );
  const payCard = card(
    'Lo que paga el cliente',
    <View>
      <InfoRow s={s} first label="Productos (sin IVA)" value={formatCurrency(order.total_ex_vat)} />
      <InfoRow s={s} label={`IVA de los productos (${prodVatText})`} value={formatCurrency(order.total_vat)} />
      {shipTotal > 0 && <InfoRow s={s} label="Gastos de envío (con IVA)" value={formatCurrency(shipTotal)} />}
      {order.shipping_cost > 0 && <InfoRow s={s} label={desktop ? 'Envío extra' : 'Envío extra (importe fijo)'} value={formatCurrency(order.shipping_cost)} />}
      <InfoRow s={s} total label={desktop ? (noVat ? 'Total (sin IVA)' : 'Total con IVA') : 'Total'} value={formatCurrency(order.total_with_vat)} />
    </View>,
    {
      small: true,
      grow: true,
      testID: 'pay-card',
      trailing: desktop ? undefined : (
        <View style={s.vatTag} testID="vat-tag">
          <Text style={s.vatTagText}>{vat}</Text>
        </View>
      ),
    },
  );

  /** Dato pequeño de un producto en móvil: etiqueta arriba, cifra debajo */
  const metric = (label: string, value: string, tone?: string) => (
    <View style={s.metric}>
      <Text style={s.metricLabel}>{label}</Text>
      <Text style={[s.metricValue, tone ? { color: tone } : null]} numberOfLines={1}>{value}</Text>
    </View>
  );

  // Móvil y tablet: cada producto con su estado, sus cifras, su fabricante y todo su registro
  const products = card(
    'Productos',
    <View>
      {order.items.map((x, i) => (
        <View key={i} style={[s.item, i > 0 ? s.rowSep : s.itemFirst, enter(i, 'slide', { base: 520, step: 80 })]} {...fx('tint')} testID={`item-row-${i}`}>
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
    { flush: true, count: order.items.length, trailing: editBtn('productos', 'Editar productos') },
  );

  const shipping = shipLines.length > 0 && card(
    'Gastos de envío',
    <View>
      {shipLines.map((x, i) => (
        <View key={i} style={[s.item, i > 0 ? s.rowSep : s.itemFirst]}>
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
    { flush: true, small: true, count: shipLines.length, trailing: editBtn('envio', 'Editar gastos de envío') },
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
    return 36 + cols.reduce((a, b) => a + b, 0) + 12 * (cols.length - 1);
  };
  // Hasta medirla, el ancho que tendrá: el de la página menos el menú lateral y los márgenes
  const invAvail = invW || Math.min(PAGE_MAX, width - (width >= NAV_FULL_MIN ? NAV_WIDTH_FULL : width >= NAV_SIDE_MIN ? NAV_WIDTH_COMPACT : 0)) - pad * 2;
  const invMode = (['full', 'stack', 'merge'] as const).find(m => invNeed(m) <= invAvail) ?? 'under';
  const split = invMode === 'full' || invMode === 'stack';
  // Último recurso (cifras de cientos de millones en 1024 px): los importes se estrechan hasta caber y pueden partirse en dos líneas
  const nMoney = (hasUnitPrice ? 1 : 0) + (hasCost ? 1 : 0) + 2;
  const dtoOnly = hasDiscount && !hasUnitPrice ? 56 : 0;
  const underRoom = Math.floor((invAvail - 36 - 44 - 170 - dtoOnly - 12 * (nMoney + (dtoOnly ? 2 : 1))) / nMoney);
  const tight = invMode === 'under' && underRoom < moneyW;
  const mw = { width: tight ? Math.max(80, underRoom) : moneyW };
  const amountWrap = tight ? null : s.noWrap;
  // El ancho que sobra en la tabla (hasta 60 o 120 px) se lo lleva el fabricante, para que sus trámites quepan en menos líneas
  const supW = { width: (invMode === 'full' ? 262 : 206) + (invMode === 'under' ? 0 : Math.min(invMode === 'full' ? 120 : 60, Math.max(0, Math.floor(invAvail - invNeed(invMode))))) };
  const invoice = card(
    'Productos',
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
        {invMode === 'full' && <Text style={[s.thText, s.cSup, supW]}>Fabricante</Text>}
        {invMode === 'full' && <Text style={[s.thText, s.cState]}>Estado</Text>}
        {(invMode === 'stack' || invMode === 'merge') && <Text style={[s.thText, s.cState, s.cStack, supW]}>Estado y fabricante</Text>}
        {hasUnitPrice && <Text style={[s.thText, s.cNum, mw]}>Precio ud.</Text>}
        {hasDiscount && (split || !hasUnitPrice) && <Text style={[s.thText, s.cDto]}>Dto.</Text>}
        <Text style={[s.thText, s.cNum, mw]}>Neto sin IVA</Text>
        {split && <Text style={[s.thText, s.cDto]}>IVA</Text>}
        {hasCost && <Text style={[s.thText, s.cNum, mw]}>Beneficio</Text>}
        <Text style={[s.thText, s.cNum, mw]}>Con IVA</Text>
      </View>
      {order.items.map((x, i) => (
        <View key={i} style={[i > 0 && s.rowSep, enter(i, 'slide', { base: 520, step: 80 })]} {...fx('tint', 'hl')} testID={`item-row-${i}`}>
          <View style={s.tr}>
            <View style={s.cQtyBox}>
              <View style={s.qtyPill}><Text style={s.qtyPillText}>{x.quantity}</Text></View>
            </View>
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
                <View style={[s.cSup, supW]}>{supplierBlock(i, x)}</View>
                <View style={s.cState}>{itemChip(i, x)}</View>
              </>
            ) : invMode !== 'under' ? (
              <View style={[s.cState, s.cStack, supW, { gap: 6 }]}>{itemChip(i, x)}{supplierBlock(i, x)}</View>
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
            <Text style={[s.td, s.cNum, mw, amountWrap, s.tdBold]}>{formatCurrency(x.valor_con_iva)}</Text>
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

      {/* Pie: gastos de envío (los totales van debajo, en «Lo que nos cuesta y lo que ganamos» y «Lo que paga el cliente») */}
      <View style={[s.invoiceShip, s.rowSep]} testID="invoice-ship">
        <View style={s.shipHead}>
          <Text style={s.shipTitle}>Gastos de envío</Text>
          {shipLines.length > 0 && <Text style={[s.cardCount, { fontSize: 15 }]}>{shipLines.length}</Text>}
          <View style={{ marginLeft: 'auto' }}>{editBtn('envio', 'Editar gastos de envío')}</View>
        </View>
        {shipLines.length === 0 && order.shipping_cost <= 0 ? (
          <Text style={s.emptyText}>Sin gastos de envío.</Text>
        ) : (
          <>
            {shipLines.map((x, i) => (
              <View key={i} style={s.shipLine}>
                <Text style={[s.shipText, { flex: 1, minWidth: 0 }]}>
                  {x.quantity > 1 ? `${x.quantity} × ` : ''}{x.description || 'Envío'}
                </Text>
                <Text style={[s.shipSub, s.noWrap]}>{formatCurrency(x.valor_sin_iva)} + IVA {pctLabel(x.vat_percentage)}</Text>
                <Text style={[s.shipText, s.tdStrong, s.noWrap, s.shipAmount]}>{formatCurrency(x.valor_con_iva)}</Text>
              </View>
            ))}
            {order.shipping_cost > 0 && (
              <View style={s.shipLine}>
                <Text style={[s.shipText, { flex: 1 }]}>Envío extra (importe fijo, sin IVA)</Text>
                <Text style={[s.shipText, s.tdStrong, s.noWrap, s.shipAmount]}>{formatCurrency(order.shipping_cost)}</Text>
              </View>
            )}
          </>
        )}
      </View>
    </View>,
    { flush: true, count: order.items.length, trailing: editBtn('productos', 'Editar productos') },
  );

  // ---- Archivos del pedido (oferta, proforma, factura, albarán): se ven y se descargan
  const filesCard = card(
    'Archivos del pedido',
    files.length ? (
      <FilesGrid entries={files} onView={setViewKey} />
    ) : (
      <Text style={s.emptyText}>Sin archivos. Con «Editar» puedes guardar aquí la oferta, la proforma, la factura o el albarán.</Text>
    ),
    { grow: true, testID: 'files-card', count: files.length > 0 ? files.length : undefined, trailing: editBtn('archivos', 'Editar archivos del pedido') },
  );

  // ---- Notas: texto libre del pedido (pedido por el propietario el 17/12/2026); el Buscador también busca aquí
  const notesText = (order.notes ?? '').trim();
  const notesCard = card(
    'Notas',
    notesText ? (
      <Text style={s.notesText} selectable testID="notes-text">{notesText}</Text>
    ) : (
      <Text style={s.emptyText} testID="notes-empty">Sin notas. Con «Editar» puedes apuntar lo que haga falta saber del pedido; por ejemplo, que va junto con otro pedido. El Buscador también busca aquí.</Text>
    ),
    { grow: true, testID: 'notes-card', trailing: editBtn('notas', 'Editar notas') },
  );

  // ---- Historial: quién cambió qué y cuándo, con «Restaurar». Plegado al abrir: la cabecera dice cuál fue el último cambio
  const lastChange = history[0]?.entry;
  const historyCard = card(
    'Historial de cambios',
    <HistoryList items={history} createdAt={order.created_at} loading={historyQuery.isLoading} error={historyQuery.error ? (historyQuery.error as Error).message : null} onRestore={restoreVersion} />,
    {
      icon: <History size={20} color={colors.textSecondary} strokeWidth={2} />,
      testID: 'history-card',
      sub: historyOpen || historyQuery.isLoading ? undefined : historyQuery.error ? 'No se pudo cargar: despliégalo para ver por qué' : lastChange ? `Último: ${lastChange.changed_by_name || 'sin nombre'} · ${historyDate(lastChange.changed_at)}` : 'Sin cambios desde que se creó',
      count: history.length > 0 ? history.length : undefined,
      toggle: { open: historyOpen, onPress: () => setHistoryOpen(v => !v) },
    },
  );

  // Lo que nos cuesta | lo que paga el cliente (mismo identificador que el antiguo «Resumen económico», que tenía las dos cosas)
  const gapY = desktop ? 20 : 14;
  const finance = (
    <View style={desktop ? [s.cols, { alignItems: 'stretch' }] : { gap: gapY }} testID="finance-card">
      <View style={desktop ? s.colHalf : undefined}>{costCard}</View>
      <View style={desktop ? s.colHalf : undefined}>{payCard}</View>
    </View>
  );
  /** Dos bloques lado a lado y a la misma altura (ordenador) */
  const pair = (a: React.ReactNode, b: React.ReactNode) => (
    <View style={[s.cols, { alignItems: 'stretch' }]}>
      <View style={s.colHalf}>{a}</View>
      <View style={s.colHalf}>{b}</View>
    </View>
  );

  return (
    <View style={s.root}>
      <Stack.Screen options={{ title: orderRefLabel(order), headerShown: false }} />
      <StickyOrderBar
        shown={compactShown}
        refLabel={orderRefLabel(order)}
        client={order.customer?.nombre_empresa?.trim() || order.customer?.contacto?.trim() || ''}
        onBack={goBack}
        backLabel={volver.label}
        onEdit={() => goEdit()}
        width={width}
        pad={pad}
      />
      <ScrollView {...scrollProps} contentContainerStyle={[s.content, content, { paddingBottom: bottomSpace, gap: gapY }]}>
        {header}
        {desktop ? (
          // Ordenador (como en la maqueta): progreso | seguimiento, productos a todo el ancho, lo que nos cuesta | lo que paga el cliente,
          // cliente | pedido y documentos, notas | archivos, y el historial
          <>
            {pair(progress, followUp)}
            {invoice}
            {finance}
            {pair(client, orderInfo)}
            {pair(notesCard, filesCard)}
            {historyCard}
          </>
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

      <FileViewerModal entry={viewEntry} onClose={() => setViewKey(null)} />
      <FileViewerModal entry={hoja} onClose={() => setHoja(null)} titulo="Hoja de pedido" enviar />
    </View>
  );
}

/** El total contando hasta su valor. Va aparte para que, mientras cuenta, solo se repinte esta cifra y no toda la ficha. */
function TotalCount({ value }: { value: number }) {
  const shown = useCountUp(value);
  return <>{formatCurrency(shown)}</>;
}

/** Barra fija de la ficha (20/12/2026): al bajar se queda arriba con «volver», la referencia, el cliente y «Editar». */
function StickyOrderBar({ shown, refLabel, client, onBack, backLabel, onEdit, width, pad }: { shown: boolean; refLabel: string; client: string; onBack: () => void; backLabel: string; onEdit: () => void; width: number; pad: number }) {
  const { colors } = useTheme();
  const wide = width >= 600;
  return (
    <BarraFija shown={shown} desliza testID="sticky-order-bar">
      <View style={[sb.inner, { maxWidth: PAGE_MAX, paddingLeft: Math.max(4, pad - 8), paddingRight: pad }]}>
        <Pressable
          onPress={onBack}
          style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [sb.back, hovered && { backgroundColor: colors.fill }, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={`Volver a ${backLabel}`}
          testID="sticky-back"
        >
          <ChevronLeft size={26} color={colors.primary} strokeWidth={2.2} />
          {/* adónde vuelve (ESP, Buscador…); en móviles estrechos, solo si es corto: la referencia tiene que verse entera */}
          {(wide || (width >= 375 && backLabel.length <= 8)) && (
            <Text style={[sb.backText, { color: colors.primary, maxWidth: 200 }]} numberOfLines={1}>
              {backLabel}
            </Text>
          )}
        </Pressable>
        <View style={sb.titles}>
          <Text style={[sb.title, { color: colors.text }]} numberOfLines={1} testID="sticky-ref">{refLabel}</Text>
          {!!client && <Text style={[sb.client, { color: colors.textSecondary }]} numberOfLines={1} testID="sticky-client">{client}</Text>}
        </View>
        <Pressable
          onPress={onEdit}
          {...zona(2)}
          style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [sb.edit, { backgroundColor: hovered ? colors.primaryDark : colors.primaryFill }, pressed && { transform: [{ scale: 0.96 }] }]}
          accessibilityRole="button"
          testID="sticky-edit-btn"
        >
          <Pencil size={15} color="#FFFFFF" strokeWidth={2.2} />
          <Text style={sb.editText}>{wide ? 'Editar pedido' : 'Editar'}</Text>
        </Pressable>
      </View>
    </BarraFija>
  );
}

const sb = StyleSheet.create({
  inner: { width: '100%', alignSelf: 'center', height: 58, flexDirection: 'row', alignItems: 'center', gap: 6 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 1, minHeight: 44, minWidth: 44, paddingLeft: 4, paddingRight: 8, borderRadius: 12, flexShrink: 0, ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'opacity', transitionDuration: '200ms' } as object) : {}) },
  backText: { fontSize: 17, letterSpacing: -0.4 },
  titles: { flex: 1, minWidth: 0, justifyContent: 'center' },
  title: { fontSize: 16, lineHeight: 20, fontWeight: '700', letterSpacing: -0.3 },
  client: { fontSize: 13, lineHeight: 17, marginTop: 1 },
  edit: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 16, borderRadius: 999, flexShrink: 0, ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'transform, background-color', transitionDuration: '160ms' } as object) : {}) },
  editText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});

/**
 * Teléfono o email de una rejilla: se ve como una línea de texto y se toca en 44 px de alto. Lo que sobra por arriba y
 * por abajo se descuenta con márgenes; entre dos teléfonos quedan 44 px, para no llamar al que no es.
 */
function CellLink({ s, text, url, first, last }: { s: Styles; text: string; url: string; first?: boolean; last?: boolean }) {
  return (
    <Pressable onPress={() => void Linking.openURL(url)} style={[s.cellLink, first && { marginTop: -12 }, last && { marginBottom: -12 }]} accessibilityRole="link">
      <Text style={[s.cellValue, s.link]} numberOfLines={2} selectable>{text}</Text>
    </Pressable>
  );
}

/** Dato de una rejilla: etiqueta pequeña encima y valor (o hijos, p. ej. enlaces) */
function Cell({ s, cols, label, value, children, full, strong, testID }: { s: Styles; cols: number; label: string; value?: string; children?: React.ReactNode; full?: boolean; strong?: boolean; testID?: string }) {
  const empty = value !== undefined && !value.trim();
  return (
    <View style={[s.cell, { flexBasis: full || cols === 1 ? '100%' : cols === 2 ? '44%' : '29%' }]} testID={testID}>
      <Text style={s.cellLabel}>{label}</Text>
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

/** Fila de importes: concepto a la izquierda y cifra a la derecha. `total`: la fila que cierra el bloque, más grande */
function InfoRow({ s, label, value, tone, first, total }: { s: Styles; label: string; value: string; tone?: string; first?: boolean; total?: boolean }) {
  return (
    <View style={[s.row, first ? s.rowFirst : s.rowSep, total && s.rowTotal]}>
      <Text style={[s.rowLabel, total && s.rowTotalText]}>{label}</Text>
      <Text style={[s.rowValue, total && s.rowTotalText, tone ? { color: tone } : null]} selectable>
        {value}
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
    colHalf: { flex: 1, gap: 20, minWidth: 0 },
    // cabecera
    top: { gap: 12 },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, marginLeft: -8 },
    topActions: { flexDirection: 'row', gap: 8 },
    // sin tarjeta: sobre el fondo (en ordenador, datos a la izquierda y total a la derecha, alineados abajo)
    hero: { gap: 18, paddingTop: 2, paddingBottom: 10 },
    heroWide: { flexDirection: 'row', alignItems: 'flex-end', gap: 48, paddingTop: 10, paddingBottom: 22 },
    heroMain: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
    heroSide: { alignItems: 'flex-end', gap: 8, flexShrink: 0, maxWidth: '45%' },
    heroCaption: { fontSize: 13, lineHeight: 16, fontWeight: '600', color: c.textSecondary },
    ref: { fontSize: 19, lineHeight: 24, fontWeight: '600', color: c.text, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
    refLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 9, rowGap: 6, marginTop: 4, minWidth: 0 },
    refYear: { fontSize: 19, lineHeight: 24, fontWeight: '500', color: c.textSecondary, fontVariant: ['tabular-nums'] },
    refDate: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
    refDateText: { fontSize: 15, color: c.textSecondary, fontVariant: ['tabular-nums'] },
    heroClient: { marginTop: 16, fontWeight: '700', color: c.text },
    heroLine: { fontSize: 17, lineHeight: 22, color: c.textSecondary, marginTop: 8 },
    // filas de 44 px para tocar el teléfono y el email; los márgenes descuentan lo que sobra de cada línea
    heroFacts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, marginTop: 7, marginBottom: -7 },
    heroFact: { flexDirection: 'row', alignItems: 'center', gap: 7, minWidth: 0, maxWidth: '100%', minHeight: 44, ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'opacity', transitionDuration: '200ms' } as object) : {}) },
    heroFactText: { fontSize: 15, color: c.primary, flexShrink: 1 },
    heroItems: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
    heroItem: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.fill, borderRadius: 999, minHeight: 32, paddingLeft: 11, paddingRight: 13, maxWidth: '100%' },
    heroItemText: { fontSize: 13, fontWeight: '500', color: c.text, flexShrink: 1 },
    heroDot: { width: 8, height: 8, borderRadius: 4 },
    // total en el móvil y la tableta: su tarjeta, con «Editar» a la derecha (o debajo si no cabe)
    totalCard: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 10, borderRadius: 22, paddingVertical: 16, paddingHorizontal: 20 },
    totalCardNarrow: { paddingHorizontal: 16 },
    totalLeft: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 4 },
    totalHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
    total: { fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    // IVA del pedido, junto al total
    vatPill: { flexDirection: 'row', alignItems: 'center', minHeight: 26, paddingHorizontal: 10, borderRadius: 999, backgroundColor: c.fill, maxWidth: '100%' },
    vatPillText: { fontSize: 13, fontWeight: '600', color: c.text },
    vatTag: { minHeight: 26, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 999, backgroundColor: c.fill, flexShrink: 1 },
    vatTagText: { fontSize: 13, fontWeight: '600', color: c.textSecondary },
    // «Editar» de cada bloque: enlace
    editBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, flexShrink: 0, ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'opacity', transitionDuration: '200ms' } as object) : {}) },
    newForClient: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', minHeight: 44, marginTop: 8, marginBottom: -8, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}) },
    editBtnText: { fontSize: 15, fontWeight: '500', color: c.primary },
    underline: { textDecorationLine: 'underline' },
    btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 48, paddingHorizontal: 22, borderRadius: 999, ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'transform, background-color', transitionDuration: '250ms' } as object) : {}) },
    btnSecondary: { backgroundColor: c.fill },
    btnText: { fontSize: 16, fontWeight: '600' },
    h2: { fontSize: 20, fontWeight: '600', color: c.text, marginBottom: 6 },
    // chapa de estado de un producto
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 28, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, maxWidth: '100%' },
    chipDot: { width: 8, height: 8, borderRadius: 4 },
    chipText: { fontSize: 13, fontWeight: '600' },
    // progreso
    steps: { flexDirection: 'row', alignItems: 'flex-start', position: 'relative' },
    track: { position: 'absolute', top: 16.5, left: '12.5%', right: '12.5%', height: 3, borderRadius: 2, overflow: 'hidden' },
    trackFill: { height: '100%', borderRadius: 2 },
    trackSome: { position: 'absolute', left: 0, top: 0 },
    step: { flex: 1, alignItems: 'center', gap: 8, minWidth: 0 },
    stepDot: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    stepLabel: { fontSize: 13, fontWeight: '500', textAlign: 'center' },
    cancelBox: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14, flexWrap: 'wrap' },
    cancelTitle: { fontSize: 16, fontWeight: '700' },
    prodProg: { gap: 9 },
    prodProgHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
    prodProgTitle: { fontSize: 14, fontWeight: '700', color: c.text },
    legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    legendText: { fontSize: 13, color: c.textSecondary },
    segments: { flexDirection: 'row', gap: 4, height: 8 },
    segment: { flex: 1, borderRadius: 4, ...(Platform.OS === 'web' ? ({ transformOrigin: 'left center' } as object) : {}) },
    // cifras clave
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    tile: { flexGrow: 1, flexBasis: 0, minWidth: 180, borderRadius: 20, paddingVertical: 16, paddingHorizontal: 18 },
    tileHalf: { flexBasis: '45%' as unknown as number, minWidth: 0 },
    tilePhone: { paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18 },
    tileHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    tileLabel: { fontSize: 13, fontWeight: '600', color: c.textSecondary, flexShrink: 1 },
    tileValue: { marginTop: 9, fontSize: 27, lineHeight: 32, fontWeight: '700', color: c.text, letterSpacing: -0.7, fontVariant: ['tabular-nums'] },
    tileValueText: { fontSize: 21, lineHeight: 26, letterSpacing: -0.4 },
    tileValuePhone: { marginTop: 6, fontSize: 20, lineHeight: 25, letterSpacing: -0.5 },
    tileValueTextPhone: { marginTop: 6, fontSize: 16, lineHeight: 21, letterSpacing: -0.3 },
    tileSub: { marginTop: 4, fontSize: 13, color: c.textSecondary },
    // tarjetas
    card: { backgroundColor: c.surface, borderRadius: 22, overflow: 'hidden' },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 6 },
    cardHeadToggle: { gap: 12, paddingTop: 14, paddingBottom: 14, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}) },
    cardIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    cardTitleBox: { flex: 1, minWidth: 0 },
    cardTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
    cardTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700', color: c.text, letterSpacing: -0.44, flexShrink: 1 },
    cardTitleSmall: { fontSize: 17, lineHeight: 22, letterSpacing: -0.3 },
    cardCount: { fontSize: 17, fontWeight: '600', color: c.textSecondary, fontVariant: ['tabular-nums'] },
    cardSub: { fontSize: 13, color: c.textSecondary, marginTop: 2 },
    chev: { ...(Platform.OS === 'web' ? ({ transitionProperty: 'transform', transitionDuration: '450ms', transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)' } as object) : {}) },
    cardBody: { paddingHorizontal: 18, paddingTop: 2, paddingBottom: 18 },
    footer: { fontSize: 13, color: c.textSecondary, lineHeight: 18, paddingHorizontal: 18, paddingBottom: 14 },
    notesText: { fontSize: 15, lineHeight: 22, color: c.text, maxWidth: 920 },
    emptyText: { fontSize: 15, lineHeight: 21, color: c.textSecondary },
    muted: { fontSize: 13, color: c.textSecondary, lineHeight: 18 },
    // datos en rejilla (cliente, pedido y documentos, seguimiento)
    grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 14 },
    cell: { flexGrow: 1, minWidth: 0, gap: 2 },
    // con relleno (no con altura fija): un correo largo en dos líneas crece hacia abajo y no pisa su etiqueta
    cellLink: { minHeight: 44, paddingVertical: 12, maxWidth: '100%', alignSelf: 'flex-start' },
    cellLabel: { fontSize: 13, lineHeight: 17, fontWeight: '500', color: c.textSecondary },
    cellValue: { fontSize: 15, lineHeight: 20, fontWeight: '500', color: c.text, ...(Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as object) : {}) },
    link: { color: c.primary },
    empty: { color: c.textTertiary },
    // filas de importes (lo que nos cuesta, lo que paga el cliente)
    row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, paddingVertical: 10 },
    rowFirst: { paddingTop: 4 },
    rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider },
    rowLabel: { flexShrink: 1, fontSize: 15, lineHeight: 20, color: c.text },
    rowValue: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.text, textAlign: 'right', fontVariant: ['tabular-nums'], ...(Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as object) : {}) },
    rowTotal: { paddingTop: 12 },
    rowTotalText: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
    // tabla de productos (ordenador)
    tr: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 14, minHeight: 52 },
    th: { minHeight: 36, paddingTop: 4, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.divider },
    thText: { fontSize: 13, fontWeight: '600', color: c.textSecondary },
    td: { fontSize: 14.5, color: c.text, fontVariant: ['tabular-nums'] },
    tdStrong: { fontWeight: '600' },
    tdBold: { fontWeight: '700' },
    tdSub: { fontSize: 13, color: c.textSecondary, marginTop: 2 },
    cQty: { width: 44, textAlign: 'center' },
    cQtyBox: { width: 44, alignItems: 'center' },
    cName: { flex: 1, minWidth: 170 },
    cSup: { width: 262, flexShrink: 0, paddingRight: 10 },
    cStack: { width: 206, paddingRight: 8 },
    cState: { width: 140, flexShrink: 0 },
    supRow: { marginTop: 4 },
    // registro con el fabricante, a la vista
    logList: { gap: 7, marginTop: 4 },
    logTitle: { fontSize: 13, fontWeight: '600', color: c.textSecondary },
    logEntry: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
    logChip: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 999, paddingLeft: 4, paddingRight: 12, paddingVertical: 3, minHeight: 30, maxWidth: '100%' },
    logIcon: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
    logText: { flexShrink: 1, minWidth: 0, fontSize: 14, lineHeight: 20, color: c.text, paddingTop: 2 },
    logType: { fontWeight: '600' },
    logDate: { color: c.textSecondary, fontVariant: ['tabular-nums'] },
    logNote: { color: c.textSecondary },
    // en la tabla de ordenador, debajo de la fila del producto, alineado con «Equipo y referencia»
    logSub: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingLeft: 74, paddingRight: 18, paddingBottom: 14, marginTop: -6 },
    logSubTitle: { fontSize: 13, fontWeight: '600', color: c.textSecondary, marginRight: 4 },
    nameCompact: { fontSize: 15, lineHeight: 20 },
    // fabricante y trámites
    supBox: { gap: 8, alignSelf: 'stretch' },
    supHead: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 22 },
    supNone: { alignSelf: 'flex-start', maxWidth: '100%' },
    supNoneHead: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 24 },
    supNoneText: { fontSize: 14, fontWeight: '500', color: c.textSecondary, flexShrink: 1 },
    supName: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 18, fontWeight: '600', color: c.text },
    supSteps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    supStep: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 28, maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 9, borderWidth: 1, borderColor: 'transparent' },
    supStepLabel: { fontSize: 12.5, fontWeight: '600', letterSpacing: -0.1 },
    supStepDate: { fontSize: 12.5, fontWeight: '500', fontVariant: ['tabular-nums'] },
    // Importes: ancho fijo y sin partir («912,00 €» no debe quedar en dos líneas); el concepto se estrecha
    cNum: { width: 100, flexShrink: 0, textAlign: 'right', paddingLeft: 6 },
    noWrap: (Platform.OS === 'web' ? { whiteSpace: 'nowrap' } : {}) as object,
    cDto: { width: 56, textAlign: 'right' },
    // importe con una línea pequeña debajo («dto. 7,5 %», «IVA 21 %») cuando no caben en columnas propias
    cNumBox: { width: 100, flexShrink: 0, paddingLeft: 6, alignItems: 'flex-end' },
    // pantallas justas: estado y fabricante debajo de la línea, alineados con «Equipo y referencia»
    underRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10, paddingLeft: 74, paddingRight: 18, paddingBottom: 14, marginTop: -6 },
    underSup: { flexGrow: 1, flexShrink: 1, minWidth: 220, maxWidth: 400 },
    dim: { color: c.textTertiary },
    // pie de la tabla: gastos de envío
    invoiceShip: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 14, gap: 2 },
    shipHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
    shipTitle: { fontSize: 16, fontWeight: '700', color: c.text },
    shipLine: { flexDirection: 'row', alignItems: 'baseline', gap: 24, minHeight: 30 },
    shipText: { fontSize: 15, color: c.text, fontVariant: ['tabular-nums'] },
    shipSub: { fontSize: 14, color: c.textSecondary, fontVariant: ['tabular-nums'] },
    shipAmount: { minWidth: 110, textAlign: 'right' },
    // productos en el móvil y la tableta
    item: { paddingHorizontal: 18, paddingVertical: 16, gap: 8 },
    itemFirst: { paddingTop: 6 },
    itemTop: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
    itemMid: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    qtyPill: { minWidth: 36, height: 26, paddingHorizontal: 7, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill },
    qtyPillText: { fontSize: 13, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    metrics: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 8 },
    metric: { gap: 1, flexBasis: '20%' as unknown as number, flexGrow: 1, minWidth: 70 },
    metricLabel: { fontSize: 12, color: c.textSecondary },
    metricValue: { fontSize: 14, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    itemName: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '600', color: c.text, lineHeight: 21, letterSpacing: -0.3, paddingTop: 2 },
    itemTotal: { fontSize: 17, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
    itemAmounts: { alignItems: 'flex-end', marginLeft: 'auto' },
    itemTotalTag: { fontSize: 13, fontWeight: '400', color: c.textSecondary, letterSpacing: 0 },
    itemWithVat: { fontSize: 13, color: c.textSecondary, fontVariant: ['tabular-nums'] },
    figs: { gap: 1 },
    figLine: { fontSize: 14, lineHeight: 20, color: c.textSecondary },
    figNum: { fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
  });
}
