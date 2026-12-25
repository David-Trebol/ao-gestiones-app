import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useId } from 'react';
import { NATIVE_DRIVER } from '@/constants/animation';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Animated,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter, Stack } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight, ChevronUp, Copy, Eye, History, Lock, Plus, Trash2, ScanLine, Truck, X } from '@/components/icons';
import { useOrderActions } from '@/hooks/useOrderActions';
import SelectSheet from '@/components/SelectSheet';
import { LightColors as StaticColors } from '@/constants/colors';
import { PAGE_MAX, usePageLayout } from '@/components/Page';
import { canvas, glass, panel, webInputReset, zona } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { OrderConflictError, useData } from '@/contexts/DataContext';
import { useOrderEditLock, type EditLock } from '@/hooks/useOrderEditLock';
import EditLockScreen from '@/components/editor/EditLockScreen';
import Button from '@/components/Button';
import { plural } from '@/utils/text';
import { readTypedNumber } from '@/utils/numbers';
import { OrderFormData, OrderFormItem, ShippingFormItem, OrderStatus, Customer, DELIVERY_KEYS, type ItemStatus, type OrderDocKind, type OrderDocument, type OrderHistoryEntry } from '@/types';
import { calculateItemTotals, calculateShippingTotals, formatCurrency, generateId } from '@/utils/calculations';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DocumentReview from '@/components/DocumentReview';
import DateField from '@/components/DateField';
import ManualRefField from '@/components/ManualRefField';
import ItemTrackingEditor, { type TrackingPatch } from '@/components/editor/ItemTrackingEditor';
import OrderStageBox from '@/components/editor/OrderStageBox';
import { stageFromItems, statusToSave, type OrderStage } from '@/utils/orderStatus';
import { FilesList, FilesPanel, FileViewerModal, type FileEntry } from '@/components/editor/OrderFiles';
import ChangesReview from '@/components/editor/ChangesReview';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL } from '@/components/AppNav';
import { diffOrder, formFingerprint, type ChangeLine } from '@/utils/orderDiff';
import { customerForNewOrder, orderToFormData, type EditSection } from '@/utils/orderForm';
import { emailWarning, nifOtherName, nifWarning } from '@/utils/nif';
import { historyDate, useOrderHistory } from '@/hooks/useOrderHistory';
import { ITEM_STATUS_HINT, ITEM_STATUS_LABEL, ITEM_STATUS_ORDER, itemStatusOf } from '@/constants/itemStatus';
import { DOC_ACCEPT, DOC_MAX_BYTES, guessDocKind, mimeOf, prepareForUpload, uploadOrderDocument, type PendingDocument } from '@/utils/orderDocuments';
import { manualRefOwner, nextManualRef, normalizeManualRef, orderRefLabel } from '@/utils/references';
import { useAuth } from '@/contexts/AuthContext';
import { formatISODate, todayISO } from '@/utils/orderFilters';
import { reducedMotion } from '@/constants/motion';
import { DOC_READ_SUPPORTED, DocReadError, readDocument, releaseReader, type ReadInput } from '@/utils/docread/read';
import { applyReview, buildReview, type ReviewState } from '@/utils/docread/review';
import type { ParsedDoc, ReadResult } from '@/utils/docread/types';

/** Parte del editor a la que se llega desde un «Editar» de la ficha (se abre, se enseña y se resalta un momento) */
const SectionFocus = createContext<string | null>(null);

/** Separación entre la etiqueta y su casilla (`formFieldStyles.label`) */
const LABEL_GAP = 6;
type LabelCell = { y: number; h: number };
const LabelAlign = createContext<{ minFor: (id: string) => number; report: (id: string, cell: LabelCell | null) => void } | null>(null);

/**
 * Rejilla de casillas: en cada fila, todas las etiquetas ocupan lo que la más alta, así las casillas quedan a la misma
 * altura aunque una etiqueta parta en dos líneas. Los avisos que salen bajo una casilla no mueven a las de al lado.
 */
function FieldGrid({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [cells, setCells] = useState<Record<string, LabelCell>>({});
  const report = useCallback((id: string, cell: LabelCell | null) => {
    setCells((prev) => {
      const old = prev[id];
      if (!cell) {
        if (!old) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      }
      if (old && Math.abs(old.y - cell.y) < 1 && Math.abs(old.h - cell.h) < 1) return prev;
      return { ...prev, [id]: cell };
    });
  }, []);
  const value = useMemo(
    () => ({
      report,
      minFor: (id: string) => {
        const me = cells[id];
        if (!me) return 0;
        let max = 0;
        for (const c of Object.values(cells)) if (Math.abs(c.y - me.y) < 2) max = Math.max(max, c.h);
        return max;
      },
    }),
    [cells, report],
  );
  return (
    <LabelAlign.Provider value={value}>
      <View style={style}>{children}</View>
    </LabelAlign.Provider>
  );
}

const emptyCustomer: Customer = {
  nombre_empresa: '',
  contacto: '',
  departamento: '',
  numero_referencia_pedido: '',
  direccion_1: '',
  direccion_2: '',
  codigo_postal: '',
  provincia: '',
  pais: 'España',
  telefono_1: '',
  telefono_2: '',
  email: '',
  nif: '',
  oferta_proforma: '',
  condiciones_entrega: '',
  condiciones_pago: '',
  numero_factura: '',
  numero_recibo: '',
};

const emptyItem: OrderFormItem = {
  product_name: '',
  quantity: 1,
  costo_unitario: 0,
  tpv_unitario: 0,
  total_sin_iva: 0,
  descuento_porcentaje: 0,
  vat_percentage: 21,
};

const emptyShipping: ShippingFormItem = {
  description: '',
  quantity: 1,
  costo_unitario: 0,
  total_sin_iva: 0,
  vat_percentage: 21,
};

/**
 * Editor de pedidos. Al editar uno que ya existe, antes se comprueba que nadie más lo está editando
 * (bloqueo de edición): si otra persona lo tiene abierto, se espera a que termine.
 */
export default function OrderFormScreen() {
  const { editOrderId } = useLocalSearchParams<{ editOrderId?: string }>();
  const { lock, recheck } = useOrderEditLock(editOrderId || undefined);
  const queryClient = useQueryClient();
  const { orders, isLoading } = useData();
  const [ready, setReady] = useState(!editOrderId);
  // Un enlace para editar un pedido que no existe (mal copiado o ya eliminado) no abre un pedido nuevo vacío.
  // Se comprueba una vez, al llegar los datos; si lo eliminan mientras se edita, se avisa al guardar.
  const [exists, setExists] = useState<boolean | null>(editOrderId ? null : true);
  useEffect(() => {
    if (exists !== null || isLoading) return;
    setExists(orders.some(o => o.id === editOrderId));
  }, [exists, isLoading, orders, editOrderId]);
  const waitedRef = useRef(false);
  useEffect(() => {
    if (ready) return;
    if (lock.status === 'taken') {
      waitedRef.current = true;
      return;
    }
    if (lock.status === 'checking') return;
    if (!waitedRef.current) {
      setReady(true);
      return;
    }
    // Estaba esperando a otra persona: antes de abrir, se trae lo que acaba de guardar
    let alive = true;
    void queryClient.refetchQueries({ queryKey: ['orders'] }).finally(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [lock.status, ready, queryClient]);
  if (exists === false) return <MissingOrderScreen />;
  if (!ready || exists === null) return <EditLockScreen lock={lock} onRetry={() => void recheck()} />;
  return <OrderEditor lock={lock} recheckLock={recheck} />;
}

/** Enlace de edición a un pedido que no existe */
function MissingOrderScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <View style={[styles.missing, { backgroundColor: canvas(colors) }]} testID="order-form-missing">
      <Stack.Screen options={{ title: 'Pedido no encontrado' }} />
      <Text style={[styles.missingTitle, { color: colors.text }]}>Pedido no encontrado</Text>
      <Text style={[styles.missingText, { color: colors.textSecondary }]}>
        Puede que se haya eliminado o que el enlace esté mal. Si se eliminó, puedes recuperarlo en Ajustes › Papelera de pedidos.
      </Text>
      <Button label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ marginTop: 10 }} />
    </View>
  );
}

/** Año que llega en el enlace (?year=): si no es un año válido, el actual */
function yearFromParam(year?: string): number {
  const y = Number(year);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : new Date().getFullYear();
}

function OrderEditor({ lock, recheckLock }: { lock: EditLock; recheckLock: () => Promise<EditLock> }) {
  const { colors, isDark } = useTheme();
  const { editOrderId, manufacturerId, year, section, restore, clienteDe } = useLocalSearchParams<{
    editOrderId?: string;
    manufacturerId?: string;
    year?: string;
    /** Parte del editor que se abre (desde «Editar» de un bloque de la ficha) */
    section?: EditSection;
    /** Versión del historial que se quiere restaurar (id de `order_history`) */
    restore?: string;
    /** Pedido nuevo con los datos del cliente de este otro (id): «Nuevo pedido para este cliente» de la ficha */
    clienteDe?: string;
  }>();
  const router = useRouter();
  const { orders, manufacturers, addOrder, updateOrder, isLoading } = useData();
  const { width, height, pad } = usePageLayout();
  // Móvil en horizontal: una sola barra arriba (Cancelar · título y total · Guardar) para dejar sitio al formulario
  const compact = height < 500;
  // Móviles muy estrechos (320 px): total más pequeño y botón corto para que el importe quepa entero
  const tiny = width < 360;
  // Ordenador ancho: dos columnas (cliente y productos | pedido, total y guardar) y productos en tabla
  // (si el documento se ve al lado, el formulario pasa a una columna: ver «split» más abajo)
  const wideScreen = width >= 1200;
  // La tabla editable de productos necesita ~950 px de columna: solo en pantallas muy anchas; si no, tarjetas
  const tableScreen = width >= 1680;
  // Mismo ancho máximo que el resto de pantallas
  const insets = useSafeAreaInsets();

  const editingOrder = useMemo(
    () => (editOrderId ? orders.find(o => o.id === editOrderId) : null),
    [orders, editOrderId]
  );

  // «Restaurar» desde el historial de la ficha: el editor se abre con el pedido como estaba antes de ese cambio.
  // No se guarda nada hasta pulsar «Guardar» y confirmar el resumen de cambios.
  const historyQuery = useOrderHistory(restore ? editOrderId : undefined, editingOrder?.updated_at);
  const restoreEntry = useMemo(() => (restore ? historyQuery.data?.find(e => String(e.id) === String(restore)) ?? null : null), [restore, historyQuery.data]);
  const restoreWaiting = !!restore && !restoreEntry && !historyQuery.isError && (historyQuery.isPending || historyQuery.isFetching);
  const [restoredFrom, setRestoredFrom] = useState<OrderHistoryEntry | null>(null);
  const [restoreMissing, setRestoreMissing] = useState(false);
  // «Nuevo pedido para este cliente»: el pedido del que salen sus datos
  const origenCliente = useMemo(() => (!editOrderId && clienteDe ? orders.find(o => o.id === clienteDe) ?? null : null), [orders, clienteDe, editOrderId]);
  const [copiadoDe, setCopiadoDe] = useState<string | null>(null);
  // Avisos de números mal escritos en la tabla ancha de productos: uno por campo, debajo de su línea (se borran al quitar una línea)
  const [numWarn, setNumWarn] = useState<Record<string, string>>({});
  const rowWarn = (i: number) => (m: string | null, campo: string) => setNumWarn(w => {
    const k = `${i}|${campo}`;
    if ((w[k] ?? null) === m) return w;
    const n = { ...w };
    if (m) n[k] = m; else delete n[k];
    return n;
  });
  const rowWarnings = (i: number) => Object.keys(numWarn).filter(k => k.startsWith(`${i}|`)).map(k => numWarn[k]);

  const [formData, setFormData] = useState<OrderFormData>({
    customer: { ...emptyCustomer },
    manufacturer_id: '', // siempre empieza en «Seleccionar referencia» (también desde una carpeta)
    year: yearFromParam(year),
    status: 'pending' as OrderStatus,
    shipping_cost: 0,
    custom_reference: '',
    items: [{ ...emptyItem }],
    shipping_items: [],
    expected_date: null,
    owner: '',
    next_action: '',
    notes: '',
  });
  const refCode = useMemo(() => manufacturers.find(m => m.id === formData.manufacturer_id)?.code ?? '', [manufacturers, formData.manufacturer_id]);
  const refSuggestion = useMemo(() => nextManualRef(orders, refCode, editingOrder?.id), [orders, refCode, editingOrder?.id]);
  const editingId = editingOrder?.id;
  const refDuplicate = useMemo(() => { const o = manualRefOwner(orders, formData.custom_reference, refCode, editingId); return o ? `${orderRefLabel(o)} ya existe (pedido de ${o.customer?.nombre_empresa || 'otro cliente'}). Revisa el número antes de guardar.` : null; }, [orders, formData.custom_reference, refCode, editingId]);

  const [selectedManufacturerIndex, setSelectedManufacturerIndex] = useState<number>(-1);
  const [mfSheetOpen, setMfSheetOpen] = useState(false);
  const [scan, setScan] = useState<{ step: string; fraction?: number; fileName: string } | null>(null);
  const isExtracting = !!scan;
  const [scanError, setScanError] = useState<string | null>(null);
  // Archivos nuevos (aún sin subir: se suben al guardar) y visor
  const [pendingDocs, setPendingDocs] = useState<PendingDocument[]>([]);
  const [viewKey, setViewKey] = useState<string | null>(null);
  const [panelKey, setPanelKey] = useState<string | null>(null);
  const [panelHidden, setPanelHidden] = useState(false);
  const [attaching, setAttaching] = useState(false);
  // Resumen de cambios antes de guardar (solo al editar un pedido que ya existe)
  const [changes, setChanges] = useState<ChangeLine[] | null>(null);
  // Dirección de entrega distinta de la de facturación
  const [showDelivery, setShowDelivery] = useState(false);
  // Para saber si hay cambios sin guardar: así estaba el formulario al abrirlo
  const initialPrintRef = useRef<string | null>(null);
  const leavingRef = useRef(false);
  const newOrderIdRef = useRef(generateId());
  // Cómo estaba guardado el pedido al abrirlo: si alguien guarda después, se avisa antes de escribir encima
  const baseUpdatedAtRef = useRef<string | null>(null);
  const [review, setReview] = useState<{ read: ReadResult; doc: ParsedDoc; state: ReviewState; fileName: string } | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const pulseAnim = useRef(new Animated.Value(0.4)).current;
  const scanSignalRef = useRef<{ aborted: boolean }>({ aborted: false });
  const lastFileRef = useRef<ReadInput | null>(null);
  const formRef = useRef(formData);
  formRef.current = formData;

  // Liberar el lector (memoria del OCR) al salir del formulario
  useEffect(() => () => {
    scanSignalRef.current.aborted = true;
    void releaseReader();
  }, []);

  useEffect(() => {
    if (isExtracting) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: NATIVE_DRIVER }),
          Animated.timing(pulseAnim, { toValue: 0.4, duration: 800, useNativeDriver: NATIVE_DRIVER }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }
  }, [isExtracting, pulseAnim]);

  // Rellenar el formulario UNA sola vez (si llegan cambios en tiempo real no se pierde lo que estás escribiendo)
  const initializedRef = useRef<string | null>(null);
  const blankRef = useRef(formData);
  useEffect(() => {
    const initKey = editingOrder ? `edit:${editingOrder.id}` : `new:${manufacturerId ?? ''}`;
    if (initializedRef.current === initKey) return;
    if (editingOrder) {
      if (restoreWaiting) return; // esperando la versión del historial
      initializedRef.current = initKey;
      baseUpdatedAtRef.current = editingOrder.updated_at ?? null;
      const current = orderToFormData(editingOrder);
      const initial = restoreEntry ? orderToFormData(restoreEntry.snapshot) : current;
      setFormData(initial);
      // Los cambios se cuentan respecto a cómo está guardado ahora (al restaurar, todo lo que vuelve atrás cuenta como cambio)
      initialPrintRef.current = formFingerprint(current);
      setRestoredFrom(restoreEntry);
      setRestoreMissing(!!restore && !restoreEntry);
      setShowDelivery(DELIVERY_KEYS.some(k => !!initial.customer?.[k]?.trim()));
      const mIdx = manufacturers.findIndex(m => m.id === initial.manufacturer_id);
      setSelectedManufacturerIndex(mIdx);
    } else if (clienteDe && !editOrderId && !origenCliente && isLoading) {
      return; // al recargar: los pedidos aún no han llegado
    } else if (origenCliente && initialPrintRef.current === null) {
      const copiado = { ...emptyCustomer, ...customerForNewOrder(origenCliente.customer) };
      // si se ha escrito algo antes de que llegaran los pedidos (conexión lenta), manda lo escrito
      const escrito = Object.fromEntries(Object.entries(formRef.current.customer).filter(([k, v]) => v !== blankRef.current.customer[k as keyof typeof copiado]));
      const next = { ...formRef.current, customer: { ...copiado, ...escrito } };
      setFormData(next);
      // los datos copiados no cuentan como cambios (si se sale sin tocar nada, no se pregunta); lo escrito, sí
      initialPrintRef.current = formFingerprint({ ...blankRef.current, customer: copiado });
      setShowDelivery(DELIVERY_KEYS.some(k => !!next.customer[k]?.trim()));
      setCopiadoDe(orderRefLabel(origenCliente));
    } else if (initialPrintRef.current === null) {
      initialPrintRef.current = formFingerprint(formRef.current);
    }
    if (!editingOrder && manufacturers.length > 0) initializedRef.current = initKey;
  }, [editingOrder, manufacturerId, manufacturers, restore, restoreEntry, restoreWaiting, clienteDe, editOrderId, origenCliente, isLoading]);

  // «Editar» de un bloque de la ficha: cuando el pedido ya está cargado, el editor va a esa parte
  const formReady = !!editingOrder && initializedRef.current === `edit:${editingOrder.id}`;
  const focusSection = formReady && section ? section : null;

  // ¿Hay cambios sin guardar? (comparado con cómo estaba al abrirlo)
  const dirty = initialPrintRef.current !== null && formFingerprint(formData, pendingDocs.map(d => d.id)) !== initialPrintRef.current;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Salir con cambios sin guardar (Cancelar, «Pedidos», volver atrás): se pregunta antes
  const navigation = useNavigation();
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', e => {
      if (leavingRef.current || !dirtyRef.current) return;
      e.preventDefault();
      Alert.alert('¿Salir sin guardar?', 'Has cambiado datos de este pedido y todavía no están guardados. Si sales ahora, se pierden esos cambios.', [
        { text: 'Seguir editando', style: 'cancel' },
        {
          text: 'Salir sin guardar',
          style: 'destructive',
          onPress: () => {
            leavingRef.current = true;
            navigation.dispatch(e.data.action);
          },
        },
      ]);
    });
    return unsubscribe;
  }, [navigation]);
  // «Duplicar» y «Eliminar» (antes en el menú «…» de la ficha). Tras eliminar se sale sin preguntar por los cambios.
  const markLeaving = useCallback(() => {
    leavingRef.current = true;
  }, []);
  // Eliminar respeta el bloqueo de edición igual que «Guardar»: si otra persona lo está editando ahora, no se borra
  const lockAllowsDelete = useCallback(async () => {
    const st = await recheckLock();
    if (st.status !== 'taken') return true;
    Alert.alert('Ahora no se puede eliminar', `${st.holder} está editando este pedido en este momento. Podrás eliminarlo cuando termine.`);
    return false;
  }, [recheckLock]);
  const { duplicate: duplicateThis, remove: removeThis, busy: actionBusy } = useOrderActions({ beforeLeave: markLeaving, beforeDelete: lockAllowsDelete });
  // En la web, también al cerrar la pestaña o recargar
  useEffect(() => {
    if (Platform.OS !== 'web' || !dirty) return;
    const warn = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Si el pedido llegó antes que la lista de fabricantes, marcar su fabricante en cuanto llegue
  useEffect(() => {
    if (selectedManufacturerIndex !== -1 || !formData.manufacturer_id || manufacturers.length === 0) return;
    const mIdx = manufacturers.findIndex(m => m.id === formData.manufacturer_id);
    if (mIdx !== -1) setSelectedManufacturerIndex(mIdx);
  }, [selectedManufacturerIndex, formData.manufacturer_id, manufacturers]);

  const updateCustomer = useCallback((field: keyof Customer, value: string) => {
    setFormData(prev => ({
      ...prev,
      customer: { ...prev.customer, [field]: value },
    }));
  }, []);

  const updateItem = useCallback((index: number, field: keyof OrderFormItem, value: string | number) => {
    setFormData(prev => {
      const newItems = [...prev.items];
      newItems[index] = { ...newItems[index], [field]: value };
      return { ...prev, items: newItems };
    });
  }, []);

  const addItem = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, { ...emptyItem }],
    }));
  }, []);

  const removeItem = useCallback((index: number) => {
    setNumWarn({});
    setFormData(prev => {
      if (prev.items.length <= 1) return prev;
      return { ...prev, items: prev.items.filter((_, i) => i !== index) };
    });
  }, []);

  const addShippingItem = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFormData(prev => ({
      ...prev,
      shipping_items: [...prev.shipping_items, { ...emptyShipping }],
    }));
  }, []);

  const updateShippingItem = useCallback((index: number, field: keyof ShippingFormItem, value: string | number) => {
    setFormData(prev => {
      const newItems = [...prev.shipping_items];
      newItems[index] = { ...newItems[index], [field]: value };
      return { ...prev, shipping_items: newItems };
    });
  }, []);

  const removeShippingItem = useCallback((index: number) => {
    setFormData(prev => ({
      ...prev,
      shipping_items: prev.shipping_items.filter((_, i) => i !== index),
    }));
  }, []);

  /** Estado, fabricante y registro de un producto (se guardan con el resto al pulsar «Guardar») */
  const updateItemTracking = useCallback((index: number, patch: TrackingPatch) => {
    setFormData(prev => {
      const items = [...prev.items];
      const next: OrderFormItem = { ...items[index], ...patch };
      // lo que se deja vacío se quita (sin estado, sin fabricante)
      (Object.keys(patch) as (keyof TrackingPatch)[]).forEach(k => {
        if (patch[k] === undefined) delete next[k];
      });
      items[index] = next;
      return { ...prev, items };
    });
  }, []);

  /** Activar o quitar la dirección de entrega aparte (al quitarla se vacían sus campos) */
  const toggleDelivery = useCallback(() => {
    if (showDelivery) {
      setFormData(prev => {
        const c = { ...prev.customer };
        DELIVERY_KEYS.forEach(k => {
          delete c[k];
        });
        return { ...prev, customer: c };
      });
    }
    setShowDelivery(!showDelivery);
  }, [showDelivery]);

  // ---------- Archivos del pedido
  const addPendingDoc = useCallback((doc: PendingDocument) => {
    setPendingDocs(prev => (prev.some(d => d.name === doc.name && d.size === doc.size) ? prev : [...prev, doc]));
    setPanelKey(`p:${doc.id}`);
    setPanelHidden(false);
  }, []);

  /** Prepara un archivo elegido (o leído) para guardarlo con el pedido */
  const makePending = useCallback(async (raw: Blob, name: string, givenMime?: string, extra?: Partial<PendingDocument>): Promise<PendingDocument | string> => {
    const mime = mimeOf(raw, name, givenMime);
    if (!DOC_ACCEPT.includes(mime)) return `«${name}»: formato no admitido. Usa PDF o una foto (JPG, PNG, WEBP).`;
    const prepared = await prepareForUpload(raw, name, mime);
    if (prepared.blob.size > DOC_MAX_BYTES) return `«${name}» pesa ${(prepared.blob.size / 1048576).toFixed(1)} MB. El máximo es 25 MB.`;
    return { id: generateId(), name: prepared.name, mime: prepared.mime, size: prepared.blob.size, kind: guessDocKind(name), blob: prepared.blob, ...(prepared.originalSize ? { original_size: prepared.originalSize } : {}), ...extra };
  }, []);

  const handleAttach = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: true });
      if (result.canceled || !result.assets?.length) return;
      setAttaching(true);
      const problems: string[] = [];
      for (const asset of result.assets) {
        const raw: Blob = (asset as { file?: File }).file ?? (await (await fetch(asset.uri)).blob());
        const made = await makePending(raw, asset.name || 'documento', asset.mimeType ?? undefined);
        if (typeof made === 'string') problems.push(made);
        else addPendingDoc(made);
      }
      if (problems.length) Alert.alert('No se pudo añadir', problems.join('\n'));
    } catch {
      Alert.alert('No se pudo añadir', 'No se pudo abrir el archivo.');
    } finally {
      setAttaching(false);
    }
  }, [makePending, addPendingDoc]);

  const fileEntries: FileEntry[] = useMemo(
    () => [
      ...(formData.documents ?? []).map(d => ({ key: `s:${d.id}`, saved: d })),
      ...pendingDocs.map(d => ({ key: `p:${d.id}`, pending: d })),
    ],
    [formData.documents, pendingDocs],
  );

  const setFileKind = useCallback((key: string, kind: OrderDocKind) => {
    const id = key.slice(2);
    if (key.startsWith('s:')) setFormData(prev => ({ ...prev, documents: (prev.documents ?? []).map(d => (d.id === id ? { ...d, kind } : d)) }));
    else setPendingDocs(prev => prev.map(d => (d.id === id ? { ...d, kind } : d)));
  }, []);

  const removeFile = useCallback((key: string) => {
    const id = key.slice(2);
    if (key.startsWith('s:')) setFormData(prev => ({ ...prev, documents: (prev.documents ?? []).filter(d => d.id !== id) }));
    else setPendingDocs(prev => prev.filter(d => d.id !== id));
    setViewKey(k => (k === key ? null : k));
  }, []);

  const selectManufacturer = useCallback((index: number) => {
    setSelectedManufacturerIndex(index);
    setFormData(prev => ({ ...prev, manufacturer_id: manufacturers[index]?.id || '' }));
  }, [manufacturers]);

  // Cancelar el pedido o quitar la cancelación: al quitarla, vuelve lo que dicen sus productos
  // (y, en un pedido sin productos, el estado que tenía antes de cancelarlo)
  const beforeCancelRef = useRef<OrderStatus>('pending');
  const toggleCancel = useCallback(() => {
    const now = formRef.current.status;
    if (now === 'cancelled') {
      setFormData(prev => ({ ...prev, status: statusToSave(beforeCancelRef.current, prev.items) }));
    } else {
      beforeCancelRef.current = now;
      setFormData(prev => ({ ...prev, status: 'cancelled' }));
    }
  }, []);

  // «Estado de todos»: el mismo estado para todos los productos a la vez (como antes en la ficha)
  const [itemsSheet, setItemsSheet] = useState(false);
  const setAllItemsStatus = useCallback((st: ItemStatus) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.map(it => {
        const { item_status: _old, ...rest } = it;
        return st === 'none' ? rest : { ...rest, item_status: st };
      }),
    }));
  }, []);

  /** Lee el documento en el navegador y abre la pantalla de revisión (no toca el formulario). */
  const startRead = useCallback(async (input: ReadInput) => {
    const signal = { aborted: false };
    scanSignalRef.current.aborted = true;
    scanSignalRef.current = signal;
    lastFileRef.current = input;
    setScanError(null);
    setScan({ step: 'Abriendo el archivo…', fileName: input.name || 'documento' });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const seen = new Set<string>();
      const knownCustomers = orders
        .map(o => ({ name: o.customer?.nombre_empresa ?? '', nif: o.customer?.nif ?? '' }))
        .filter(c => (c.name || c.nif) && !seen.has(c.name + c.nif) && seen.add(c.name + c.nif));
      const { read, parsed } = await readDocument(
        input,
        { manufacturers: manufacturers.map(m => ({ id: m.id, name: m.name, code: m.code })), knownCustomers, ownNames: ['AO Gestiones'], fileName: input.name },
        prog => {
          if (!signal.aborted) setScan(prev => (prev ? { ...prev, step: prog.step, fraction: prog.fraction } : prev));
        },
        signal,
      );
      if (signal.aborted) return;
      setReview({ read, doc: parsed, fileName: input.name || 'documento', state: buildReview(parsed, formRef.current, formRef.current.manufacturer_id) });
    } catch (e) {
      if (signal.aborted) return;
      const msg = (e as Error)?.message;
      setScanError(e instanceof DocReadError ? msg : `No se pudo leer el documento${msg ? `: ${msg}` : ''}.`);
    } finally {
      if (!signal.aborted) setScan(null);
    }
  }, [orders, manufacturers]);

  // El progreso y los fallos de la lectura salen arriba del todo: se sube hasta ellos, porque el botón puede estar más abajo
  const formScroll = useRef<ScrollView>(null);
  const leyendo = !!scan;
  useEffect(() => {
    if (leyendo || scanError) formScroll.current?.scrollTo({ y: 0, animated: !reducedMotion() });
  }, [leyendo, scanError]);

  const handleScanAction = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      await startRead({ uri: asset.uri, mimeType: asset.mimeType ?? undefined, name: asset.name });
    } catch {
      setScanError('No se pudo abrir el selector de archivos.');
    }
  }, [startRead]);

  const cancelExtraction = useCallback(() => {
    scanSignalRef.current.aborted = true;
    setScan(null);
  }, []);

  const applyReviewToForm = useCallback(() => {
    if (!review) return;
    const { form, summary } = applyReview(formRef.current, review.state);
    setFormData(form);
    if (form.manufacturer_id !== formRef.current.manufacturer_id) {
      setSelectedManufacturerIndex(manufacturers.findIndex(m => m.id === form.manufacturer_id));
    }
    // El documento leído se queda como archivo del pedido (se sube al guardar; se puede quitar)
    const input = lastFileRef.current;
    const read = review.read;
    const detected = review.doc.docType;
    setReview(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void (async () => {
      let kept = false;
      if (input) {
        try {
          const raw = await (await fetch(input.uri)).blob();
          const made = await makePending(raw, input.name || review.fileName, input.mimeType, {
            kind: guessDocKind(input.name || review.fileName, detected),
            previews: read.previews,
            aspects: read.previews.map((_, i) => {
              const pg = read.pages[i];
              return pg?.width && pg?.height ? pg.width / pg.height : 0.707;
            }),
          });
          if (typeof made !== 'string') {
            addPendingDoc(made);
            kept = true;
          }
        } catch {
          // si no se puede guardar el archivo, los datos aplicados siguen ahí
        }
      }
      Alert.alert(
        'Datos aplicados',
        `Se han aplicado ${summary}.${kept ? ' El documento queda en «Archivos del pedido» y se guardará con él.' : ''} Revisa el pedido y pulsa «Guardar» para guardarlo.`,
      );
    })();
  }, [review, manufacturers, makePending, addPendingDoc]);

  const totals = useMemo(() => {
    const itemTotals = formData.items.map(item => calculateItemTotals(item));
    const shippingTotals = formData.shipping_items.map(s => calculateShippingTotals(s));

    const totalExVat = itemTotals.reduce((sum, i) => sum + i.valor_sin_iva, 0);
    const totalVat = itemTotals.reduce((sum, i) => sum + (i.valor_con_iva - i.valor_sin_iva), 0);
    const shippingTotal = shippingTotals.reduce((sum, s) => sum + s.valor_con_iva, 0);

    return {
      totalExVat,
      totalVat,
      shippingTotal,
      grandTotal: totalExVat + totalVat + shippingTotal + formData.shipping_cost,
    };
  }, [formData.items, formData.shipping_items, formData.shipping_cost]);

  // Errores junto a cada campo (se muestran después del primer intento de guardar)
  const [showErrors, setShowErrors] = useState(false);
  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (!formData.manufacturer_id) e.manufacturer = 'Elige la referencia de pedido.';
    if (!Number.isInteger(formData.year) || formData.year < 2000 || formData.year > 2100) e.year = 'Escribe un año entre 2000 y 2100.';
    formData.items.forEach((it, i) => {
      if (!it.product_name.trim()) e[`item_name_${i}`] = 'Escribe el nombre del producto.';
      if (!(it.quantity > 0)) e[`item_qty_${i}`] = 'La cantidad debe ser mayor que 0.';
    });
    return e;
  }, [formData]);
  // Avisos del NIF y del email: nunca impiden guardar. Mientras se escribe no salen (a medias siempre estaría mal), solo al pasar a otra casilla
  const [escribiendo, setEscribiendo] = useState<'nif' | 'email' | null>(null);
  const { nif, pais, email, nombre_empresa: empresa } = formData.customer;
  const warnings = useMemo(() => {
    const w: { nif?: string; email?: string } = {};
    if (escribiendo !== 'email') w.email = emailWarning(email) ?? undefined;
    if (escribiendo !== 'nif') {
      const otro = nifOtherName(orders, nif, empresa, editingId);
      w.nif = [nifWarning(nif, pais), otro && `Este NIF ya está en ${orderRefLabel(otro)} con otro nombre: «${otro.customer.nombre_empresa.trim()}».`].filter(Boolean).join(' ') || undefined;
    }
    return w;
  }, [escribiendo, nif, pais, email, empresa, orders, editingId]);
  const errorCount = Object.keys(errors).length;
  const err = (k: string) => (showErrors ? errors[k] : undefined);

  // Responsables: usuarios de la app + nombres ya usados en otros pedidos
  const { users, currentUser } = useAuth();
  const ownerOptions = useMemo(() => {
    const names = new Set<string>();
    if (currentUser?.displayName) names.add(currentUser.displayName);
    users.forEach(u => u.active && u.displayName && names.add(u.displayName));
    orders.forEach(o => o.owner?.trim() && names.add(o.owner.trim()));
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'es'));
  }, [users, currentUser, orders]);
  // Estado del pedido: lo dicen sus productos (utils/orderStatus.ts); aquí solo se cancela o se quita la cancelación
  const formStage: OrderStage = formData.status === 'cancelled'
    ? { status: 'cancelled', partial: false, done: 0, total: formData.items.length }
    : stageFromItems(formData.items) ?? { status: formData.status, partial: false, done: 0, total: 0 };
  // abierto: ni cancelado ni entregado del todo (un pedido «Entregado parcialmente» puede ir con retraso)
  const formStageOpen = formStage.status !== 'cancelled' && !(formStage.status === 'delivered' && !formStage.partial);
  const expectedLate = !!formData.expected_date && formData.expected_date < todayISO() && formStageOpen;

  // Autocompletar cliente con pedidos anteriores
  const [empresaFocused, setEmpresaFocused] = useState(false);
  const [autofillNote, setAutofillNote] = useState<string | null>(null);
  const customerSuggestions = useMemo(() => {
    const q = formData.customer.nombre_empresa.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set<string>();
    return [...orders]
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      .filter(o => o.id !== editOrderId && o.customer?.nombre_empresa && o.customer.nombre_empresa.toLowerCase().includes(q) && o.customer.nombre_empresa.toLowerCase() !== q)
      .filter(o => {
        const k = `${o.customer.nombre_empresa.toLowerCase()}|${o.customer.nif}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 5);
  }, [orders, formData.customer.nombre_empresa, editOrderId]);

  const pickCustomer = useCallback((o: (typeof orders)[number]) => {
    const keys: (keyof Customer)[] = ['contacto', 'departamento', 'direccion_1', 'direccion_2', 'codigo_postal', 'provincia', 'pais', 'telefono_1', 'telefono_2', 'email', 'nif', ...DELIVERY_KEYS];
    let n = 0;
    setFormData(prev => {
      const c = { ...prev.customer, nombre_empresa: o.customer.nombre_empresa };
      for (const k of keys) {
        const empty = !c[k]?.trim() || (k === 'pais' && c[k] === 'España' && !prev.customer.direccion_1);
        if (empty && o.customer[k]?.trim() && c[k] !== o.customer[k]) {
          c[k] = o.customer[k] as string;
          n++;
        }
      }
      return { ...prev, customer: c };
    });
    if (DELIVERY_KEYS.some(k => !!o.customer[k]?.trim())) setShowDelivery(true);
    setEmpresaFocused(false);
    setTimeout(() => setAutofillNote(n ? `Se han completado ${n} campos vacíos con los datos del pedido ${o.reference_number}. Los que ya tenías no se han cambiado.` : `Cliente elegido. No había campos vacíos que completar.`), 0);
  }, []);

  /** Sube los archivos nuevos y guarda el pedido */
  const savingRef = useRef(false);
  const persist = useCallback(async (opts?: { force?: boolean }) => {
    // Doble pulsación muy rápida en «Guardar»: la segunda no hace nada
    if (saving || savingRef.current) return;
    // El pedido se ha eliminado mientras se editaba: no se crea otro nuevo por error
    if (editOrderId && !editingOrder) {
      setChanges(null);
      Alert.alert('No se pudo guardar', 'Este pedido se ha eliminado mientras lo editabas. Puedes recuperarlo en Ajustes › Papelera de pedidos y volver a hacer los cambios. Mientras no salgas, tus cambios siguen en el formulario.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      // Si mientras tanto otra persona ha abierto este pedido para editarlo, no se guarda encima
      if (editingOrder) {
        const st = await recheckLock();
        if (st.status === 'taken') {
          setChanges(null);
          Alert.alert('Ahora no se puede guardar', `${st.holder} está editando este pedido en este momento. Tus cambios siguen en el formulario: podrás guardarlos cuando termine.`);
          return;
        }
      }
      const orderId = editingOrder?.id ?? newOrderIdRef.current;
      const uploaded: OrderDocument[] = [];
      for (const d of pendingDocs) {
        const up = await uploadOrderDocument(orderId, d, currentUser?.displayName || undefined);
        uploaded.push(up);
        // si algo falla después, este archivo no se vuelve a subir al reintentar
        setPendingDocs(prev => prev.map(x => (x.id === d.id ? { ...x, uploaded: up } : x)));
      }
      const toSave: OrderFormData = {
        ...formData,
        custom_reference: normalizeManualRef(formData.custom_reference, refCode),
        documents: [...(formData.documents ?? []), ...uploaded],
      };
      if (editingOrder) await updateOrder(editingOrder.id, toSave, { expectedUpdatedAt: baseUpdatedAtRef.current, force: opts?.force === true });
      else await addOrder(toSave, { id: orderId });
      leavingRef.current = true;
      setChanges(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // «Nuevo pedido para este cliente»: se abre la ficha del nuevo, no la del pedido del que salieron los datos
      if (copiadoDe) router.replace(`/order-detail?orderId=${encodeURIComponent(orderId)}` as never);
      else if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setChanges(null);
      if (e instanceof OrderConflictError && e.deleted) {
        Alert.alert('No se pudo guardar', 'Este pedido se ha eliminado mientras lo editabas. Puedes recuperarlo en Ajustes › Papelera de pedidos y volver a hacer los cambios. Mientras no salgas, tus cambios siguen en el formulario.');
      } else if (e instanceof OrderConflictError) {
        const when = e.at ? ` (${historyDate(e.at)})` : '';
        Alert.alert(
          'Alguien ha guardado antes que tú',
          `${e.by || 'Otra persona'} ha guardado cambios en este pedido${when} después de que lo abrieras. Si guardas los tuyos, sustituyen a los suyos; los suyos quedan en el historial del pedido y se pueden restaurar.`,
          [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Guardar los míos', style: 'destructive', onPress: () => void persistRef.current({ force: true }) },
          ],
        );
      } else {
        Alert.alert('No se pudo guardar', `${(e as Error).message}\n\nNo se ha perdido nada: tus cambios siguen en el formulario.`);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [saving, editOrderId, editingOrder, pendingDocs, formData, refCode, updateOrder, addOrder, router, currentUser, recheckLock, copiadoDe]);
  const persistRef = useRef(persist);
  persistRef.current = persist;

  const handleSubmit = useCallback(async () => {
    if (Object.keys(errors).length) {
      setShowErrors(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (saving || savingRef.current) return;
    if (editingOrder) {
      // Antes de guardar un pedido que ya existe, se enseña qué cambia
      const toSave = { ...formData, custom_reference: normalizeManualRef(formData.custom_reference, refCode) };
      const list = diffOrder(editingOrder, toSave, { manufacturers, newDocuments: pendingDocs.map(d => ({ name: d.name, kind: d.kind })), grandTotal: totals.grandTotal });
      // Por si cambió algo que el resumen no sabe describir: nunca impedir guardar
      if (!list.length && dirty) list.push({ section: 'Pedido', label: 'Otros datos del pedido', before: 'Como estaban', after: 'Cambiados' });
      setChanges(list);
      return;
    }
    await persist();
  }, [formData, errors, editingOrder, saving, refCode, manufacturers, pendingDocs, totals.grandTotal, persist, dirty]);

  const docsList = [
    formData.customer.numero_referencia_pedido && `Pedido ${formData.customer.numero_referencia_pedido}`,
    formData.customer.oferta_proforma && `Oferta ${formData.customer.oferta_proforma}`,
    formData.customer.numero_factura && `Factura ${formData.customer.numero_factura}`,
    formData.customer.numero_recibo && `Recibo ${formData.customer.numero_recibo}`,
    formData.customer.condiciones_entrega && 'Condiciones de entrega',
    formData.customer.condiciones_pago && 'Condiciones de pago',
  ].filter(Boolean) as string[];
  const docsHaveData = docsList.length > 0;
  const docsSummary = docsHaveData ? docsList.join(' · ') : undefined;
  const followList = [
    formData.expected_date && `Previsto ${formatISODate(formData.expected_date)}`,
    formData.owner && formData.owner,
    formData.next_action && formData.next_action,
  ].filter(Boolean) as string[];

  const documentsSection = (
    <FormSection
      anchor="documentos"
      title="Documentos y condiciones"
      subtitle="Opcional"
      collapsible
      startOpen={docsHaveData}
      summary={docsSummary}
    >
      <FormField label="Oferta / proforma" value={formData.customer.oferta_proforma} onChangeText={(v) => updateCustomer('oferta_proforma', v)} />
      <FieldGrid style={styles.fieldRow}>
        <FormField label="Nº factura" value={formData.customer.numero_factura} onChangeText={(v) => updateCustomer('numero_factura', v)} half />
        <FormField label="Nº recibo / albarán" value={formData.customer.numero_recibo} onChangeText={(v) => updateCustomer('numero_recibo', v)} half />
      </FieldGrid>
      <FormField label="Condiciones de entrega" value={formData.customer.condiciones_entrega} onChangeText={(v) => updateCustomer('condiciones_entrega', v)} multiline placeholder="Ej.: 3-4 semanas, portes pagados" />
      <FormField label="Condiciones de pago" value={formData.customer.condiciones_pago} onChangeText={(v) => updateCustomer('condiciones_pago', v)} multiline placeholder="Ej.: transferencia a 30 días" />
    </FormSection>
  );

  // Notas: texto libre del pedido; el Buscador también busca aquí (p. ej. la referencia de otro pedido relacionado)
  const notesSection = (
    <FormSection anchor="notas" title="Notas" subtitle="Opcional · lo que haga falta saber del pedido. El Buscador también busca aquí: si apuntas la referencia de otro pedido, al buscarla salen los dos.">
      <FormField label="Notas del pedido" value={formData.notes ?? ''} onChangeText={v => setFormData(prev => ({ ...prev, notes: v }))} placeholder="Ej.: se sirve junto con el pedido ESP-2026-0012" multiline lines={5} testID="notes-input" />
    </FormSection>
  );

  // Ordenador ancho con archivos: el documento a la izquierda y el formulario a la derecha (como en el lector)
  const navWidth = width >= NAV_FULL_MIN ? NAV_WIDTH_FULL : width >= NAV_SIDE_MIN ? NAV_WIDTH_COMPACT : 0;
  const canSplit = Platform.OS === 'web' && width >= 1440 && !compact;
  const split = canSplit && fileEntries.length > 0 && !panelHidden;
  const panelWidth = Math.round(Math.min(680, Math.max(420, (width - navWidth) * 0.4)));
  const wideForm = wideScreen && !split;
  const productTable = tableScreen && !split;
  // Ancho útil de la columna de productos: con sitio, el seguimiento de cada producto va en dos columnas
  const areaW = width - navWidth;
  const formColW = (split ? Math.min(980, areaW - panelWidth - pad) : Math.min(PAGE_MAX, areaW)) - pad * 2;
  const cardWide = (wideForm ? ((formColW - 20) * 1.9) / 2.9 : formColW) >= 820;
  // Un solo «Leer documento» a la vez: este botón grande en un pedido nuevo; al editar o con archivos, en «Archivos del pedido»
  const bigScanVisible = DOC_READ_SUPPORTED && !editingOrder && !scan && fileEntries.length === 0;

  const filesSection = (
    <FormSection
      anchor="archivos"
      title="Archivos del pedido"
      count={fileEntries.length || undefined}
      subtitle="Oferta, proforma, factura o albarán. Se guardan con el pedido al pulsar «Guardar»."
      action={
        canSplit && panelHidden && fileEntries.length > 0 ? (
          <Pressable {...zona(5)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.addBtn, { backgroundColor: hovered ? colors.primarySoftAlt : colors.primarySoft }]} onPress={() => setPanelHidden(false)} accessibilityRole="button" testID="files-panel-show">
            <Eye size={14} color={colors.primary} />
            <Text style={[styles.addBtnText, { color: colors.primaryOnTint }]}>Ver al lado</Text>
          </Pressable>
        ) : undefined
      }
    >
      <FilesList
        entries={fileEntries}
        onKind={setFileKind}
        onRemove={removeFile}
        onView={key => (split ? setPanelKey(key) : setViewKey(key))}
        onAttach={() => void handleAttach()}
        onRead={DOC_READ_SUPPORTED && !bigScanVisible ? handleScanAction : undefined}
        busy={attaching || !!scan}
      />
    </FormSection>
  );

  const submitButton = (
    <Pressable
      {...(compact ? zona(4) : {})}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.submitBtn, compact && styles.submitBtnCompact, { backgroundColor: hovered ? colors.primaryDark : colors.primaryFill, opacity: saving ? 0.6 : pressed ? 0.85 : 1 }]}
      onPress={handleSubmit}
      disabled={saving}
      testID="submit-order-btn"
      accessibilityRole="button"
      aria-disabled={saving} aria-busy={saving}
    >
      {saving && <ActivityIndicator size="small" color={colors.onPrimary} />}
      <Text style={[styles.submitBtnText, { color: colors.onPrimary }, (compact || tiny) && { fontSize: 15 }]}>{saving ? 'Guardando…' : compact || tiny ? (editingOrder ? 'Guardar' : 'Crear') : editingOrder ? 'Guardar cambios' : 'Crear pedido'}</Text>
    </Pressable>
  );

  // Duplicar y eliminar, al final del editor (20/12/2026: la ficha ya no tiene el menú «…»). Solo en un pedido que ya existe.
  const orderActions = editingOrder ? (
    <FormSection title="Duplicar o eliminar" subtitle="«Duplicar» crea una copia como pedido pendiente. «Eliminar» lo manda a la papelera: se recupera desde Ajustes › Papelera de pedidos.">
      <View style={styles.orderActionsRow} testID="order-actions">
        <Pressable
          onPress={() => duplicateThis(editingOrder, { unsaved: dirty })}
          disabled={saving || !!actionBusy}
          style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.orderActionBtn, { backgroundColor: colors.fill, opacity: saving || actionBusy === 'remove' ? 0.5 : hovered && !actionBusy ? 0.85 : 1 }, pressed && { transform: [{ scale: 0.97 }] }]}
          accessibilityRole="button"
          accessibilityState={{ busy: actionBusy === 'duplicate', disabled: saving || !!actionBusy }}
          testID="duplicate-order-btn"
        >
          <Copy size={17} color={colors.text} />
          <Text style={[styles.orderActionText, { color: colors.text }]}>{actionBusy === 'duplicate' ? 'Duplicando…' : 'Duplicar pedido'}</Text>
        </Pressable>
        <Pressable
          onPress={() => removeThis(editingOrder, { unsaved: dirty })}
          disabled={saving || !!actionBusy}
          style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.orderActionBtn, { backgroundColor: colors.errorBg, opacity: saving || actionBusy === 'duplicate' ? 0.5 : hovered && !actionBusy ? 0.85 : 1 }, pressed && { transform: [{ scale: 0.97 }] }]}
          accessibilityRole="button"
          accessibilityState={{ busy: actionBusy === 'remove', disabled: saving || !!actionBusy }}
          testID="delete-order-btn"
        >
          <Trash2 size={17} color={colors.error} />
          <Text style={[styles.orderActionText, { color: colors.error }]}>{actionBusy === 'remove' ? 'Eliminando…' : 'Eliminar pedido'}</Text>
        </Pressable>
      </View>
    </FormSection>
  ) : null;

  return (
    <View style={[styles.container, { backgroundColor: canvas(colors) }]}>
      <Stack.Screen options={{ title: editingOrder ? 'Editar pedido' : 'Nuevo pedido', headerShown: false }} />

      {/* Barra superior como la de una hoja de iOS: Cancelar · título. Guardar va abajo, con el total (en el móvil tumbado, aquí).
          Los documentos se leen desde un solo sitio: el botón grande de un pedido nuevo o, si no está, «Archivos del pedido». */}
      <View style={[styles.topBar, { paddingTop: insets.top, borderBottomColor: colors.divider }, glass(colors.headerBackground, 24)]}>
        <View style={[styles.topBarInner, compact && { height: 48 }, { maxWidth: PAGE_MAX, paddingHorizontal: pad - 8 }]}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.topBtn, hovered && { backgroundColor: colors.fill }]}
            accessibilityRole="button"
            testID="form-cancel"
          >
            <Text style={[styles.topBtnText, { color: colors.primary }]}>Cancelar</Text>
          </Pressable>
          <View style={[styles.topTitleWrap, width < 360 && { left: 92, right: 92 }, compact && { left: 130, right: 130 }]} pointerEvents="none">
            <Text style={[styles.topTitleText, { color: colors.text }]} numberOfLines={1} accessibilityRole="header">
              {editingOrder ? orderRefLabel(editingOrder) : 'Nuevo pedido'}
            </Text>
            {compact && (
              <Text style={[styles.topTotal, { color: showErrors && errorCount > 0 ? colors.error : colors.textSecondary }]} numberOfLines={1}>
                {showErrors && errorCount > 0 ? (errorCount === 1 ? 'Falta 1 dato obligatorio' : `Faltan ${errorCount} datos obligatorios`) : `Total ${formatCurrency(totals.grandTotal)}`}
              </Text>
            )}
          </View>
          {compact && submitButton}
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        keyboardVerticalOffset={100}
      >
        <View style={styles.splitRow}>
        {split && (
          <View style={[styles.splitPanel, { width: panelWidth + pad, paddingLeft: pad }]}>
            <FilesPanel entries={fileEntries} activeKey={panelKey} onSelect={setPanelKey} onHide={() => setPanelHidden(true)} width={panelWidth} />
          </View>
        )}
        <SectionFocus.Provider value={focusSection}>
        <ScrollView
          ref={formScroll}
          style={{ flex: 1 }}
          contentContainerStyle={[styles.scrollContent, { maxWidth: split ? 980 : PAGE_MAX, alignSelf: 'center' as const, width: '100%' as any, paddingHorizontal: pad }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {scan ? (
            <View style={[styles.extractingBanner, { backgroundColor: isDark ? colors.surface : colors.primaryDark }]} accessibilityLiveRegion="polite">
              <View style={styles.extractingContent}>
                <Animated.View style={[styles.extractingIconWrap, { opacity: pulseAnim }]}>
                  <ScanLine size={22} color="#FFFFFF" />
                </Animated.View>
                <View style={styles.extractingTextWrap}>
                  <Text style={styles.extractingTitle}>Leyendo documento…</Text>
                  <Text style={styles.extractingSubtitle} numberOfLines={1}>{scan.fileName}</Text>
                </View>
                <Pressable onPress={cancelExtraction} style={styles.extractingCancel} accessibilityRole="button" accessibilityLabel="Cancelar lectura">
                  <X size={18} color="rgba(255,255,255,0.8)" />
                </Pressable>
              </View>
              <View style={styles.extractingProgress}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.extractingProgressText} numberOfLines={2}>{scan.step}</Text>
              </View>
              {typeof scan.fraction === 'number' && (
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.round(Math.min(1, Math.max(0.03, scan.fraction)) * 100)}%` as any }]} />
                </View>
              )}
            </View>
          ) : null}
          {scanError && !scan && (
            <View style={[styles.scanErrorCard, { backgroundColor: colors.errorBg, borderColor: colors.errorBorder }]} accessibilityLiveRegion="assertive" testID="scan-error">
              <Text style={[styles.scanErrorText, { color: colors.text }]}>{scanError}</Text>
              <View style={styles.scanErrorActions}>
                {lastFileRef.current && (
                  <Pressable onPress={() => lastFileRef.current && startRead(lastFileRef.current)} style={[styles.scanErrorBtn, { backgroundColor: colors.surface }]} accessibilityRole="button">
                    <Text style={[styles.scanErrorBtnText, { color: colors.primary }]}>Reintentar</Text>
                  </Pressable>
                )}
                <Pressable onPress={handleScanAction} style={[styles.scanErrorBtn, { backgroundColor: colors.surface }]} accessibilityRole="button">
                  <Text style={[styles.scanErrorBtnText, { color: colors.primary }]}>Elegir otro archivo</Text>
                </Pressable>
                <Pressable onPress={() => setScanError(null)} style={styles.scanErrorBtn} accessibilityRole="button" accessibilityLabel="Cerrar aviso">
                  <Text style={[styles.scanErrorBtnText, { color: colors.textSecondary }]}>Cerrar</Text>
                </Pressable>
              </View>
            </View>
          )}

          {bigScanVisible && (
            <Pressable
              onPress={handleScanAction}
              style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.scanBtn, { backgroundColor: hovered || pressed ? colors.primarySoftAlt : colors.primarySoft }]}
              accessibilityRole="button"
              accessibilityLabel="Rellenar desde PDF o foto"
              testID="scan-document-big"
            >
              <View style={[styles.scanBtnIconWrap, { backgroundColor: colors.primaryFill }]}>
                <ScanLine size={20} color={colors.onPrimary} />
              </View>
              <View style={styles.scanBtnTextWrap}>
                <Text style={[styles.scanBtnTitle, { color: colors.text }]}>Rellenar desde PDF o foto</Text>
                <Text style={[styles.scanBtnSubtitle, { color: colors.textSecondary }]}>Sube la oferta, proforma o factura y se rellena solo. Se lee en tu dispositivo y el archivo se guarda con el pedido.</Text>
              </View>
              <ChevronRight size={18} color={colors.primary} />
            </Pressable>
          )}

          {lock.status === 'taken' && (
            <View style={[styles.restoreBanner, { backgroundColor: colors.primarySoft, borderColor: colors.primary + '55' }]} accessibilityLiveRegion="polite" testID="lock-lost-banner">
              <Lock size={20} color={colors.primary} />
              <Text style={[styles.restoreText, { color: colors.text }]}>
                <Text style={{ fontWeight: '700' }}>{lock.holder} ha abierto este pedido para editarlo.</Text> Mientras lo tenga abierto no podrás guardar. Tus cambios siguen aquí y no se pierden.
              </Text>
            </View>
          )}

          {(restoredFrom || restoreMissing) && (
            <View style={[styles.restoreBanner, { backgroundColor: colors.primarySoft, borderColor: colors.primary + '55' }]} accessibilityLiveRegion="polite" testID="restore-banner">
              <History size={20} color={colors.primary} />
              <Text style={[styles.restoreText, { color: colors.text }]}>
                {restoredFrom ? (
                  <>
                    <Text style={{ fontWeight: '700' }}>
                      Restaurando el pedido como estaba antes del cambio del {historyDate(restoredFrom.changed_at)}
                      {restoredFrom.changed_by_name ? ` (${restoredFrom.changed_by_name})` : ''}.
                    </Text>{' '}
                    Revisa los datos y pulsa «Guardar»: antes de confirmar verás todo lo que cambia. Si sales sin guardar, el pedido se queda como está.
                  </>
                ) : (
                  'No se ha encontrado esa versión del historial: el pedido se abre tal como está guardado.'
                )}
              </Text>
            </View>
          )}

          {!!copiadoDe && (
            <View style={[styles.restoreBanner, { backgroundColor: colors.primarySoft, borderColor: colors.primary + '55' }]} testID="same-client-banner">
              <Copy size={20} color={colors.primary} />
              <Text style={[styles.restoreText, { color: colors.text }]}>
                <Text style={{ fontWeight: '700' }}>Pedido nuevo con los datos del cliente de {copiadoDe}.</Text> Revisa la dirección de entrega y las condiciones, por si en este cambian.
              </Text>
            </View>
          )}

          <Text style={[styles.legend, { color: colors.textSecondary }]}>
            Los campos con <Text style={{ color: colors.error }}>*</Text> son obligatorios.
          </Text>

          {(() => {
            // ---------- Pedido: fabricante, año, ref. manual y estado
            const pedidoSection = (
              <FormSection anchor="pedido" title="Pedido" subtitle="Referencia, año y estado">
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Referencia de pedido <Text style={{ color: colors.error }}>*</Text>
                </Text>
                {manufacturers.length === 0 ? (
                  <Text style={[styles.help, { color: colors.textSecondary, marginBottom: 14 }]}>No hay referencias de pedido: créalas en «Referencias de pedido».</Text>
                ) : (
                  <Pressable
                    onPress={() => setMfSheetOpen(true)}
                    style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
                      styles.selectField,
                      { backgroundColor: colors.fill, borderColor: err('manufacturer') ? colors.error : 'transparent' },
                      hovered && { opacity: 0.85 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Referencia de pedido: ${manufacturers[selectedManufacturerIndex] ? manufacturers[selectedManufacturerIndex].name : 'sin elegir'}. Cambiar`}
                    testID="manufacturer-select"
                  >
                    <Text style={[styles.selectText, { color: manufacturers[selectedManufacturerIndex] ? colors.text : colors.textTertiary }]} numberOfLines={1}>
                      {manufacturers[selectedManufacturerIndex] ? `${manufacturers[selectedManufacturerIndex].name} (${manufacturers[selectedManufacturerIndex].code})` : 'Seleccionar referencia'}
                    </Text>
                    <ChevronDown size={18} color={colors.textSecondary} />
                  </Pressable>
                )}
                {!!err('manufacturer') && <Text style={[styles.errorText, { color: colors.error }]}>{err('manufacturer')}</Text>}

                <View style={[styles.fieldRow, { flexWrap: 'wrap', columnGap: 12, rowGap: 0 }]}>
                  <View style={styles.yearField}>
                    <NumberFormField label="Año" required value={formData.year} onChangeValue={(n) => setFormData(prev => ({ ...prev, year: n }))} integer half error={err('year')} />
                  </View>
                  <ManualRefField
                    code={refCode}
                    year={formData.year}
                    value={formData.custom_reference}
                    onChange={(v) => setFormData(prev => ({ ...prev, custom_reference: v }))}
                    suggestion={refSuggestion}
                    duplicateOf={refDuplicate}
                    style={styles.refField}
                  />
                </View>
                <Text style={[styles.help, { color: colors.textSecondary, marginTop: -6, marginBottom: 12 }]}>
                  {refCode ? `Vuestra referencia: ${refCode}- y el número. El año va aparte. Si la dejas vacía, se usa la automática (${refCode}-${formData.year}-…).` : 'Elige la referencia de pedido para numerar el pedido.'}
                </Text>

                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Estado</Text>
                <OrderStageBox stage={formStage} onToggleCancel={toggleCancel} />
              </FormSection>
            );

            // ---------- Cliente, en el mismo orden que la hoja de Excel del propietario
            const clienteSection = (
              <FormSection anchor="cliente" title="Cliente" subtitle="Escribe el nombre para reutilizar un cliente de pedidos anteriores">
                <View style={{ zIndex: 10 }}>
                  <FormField
                    label="Empresa"
                    value={formData.customer.nombre_empresa}
                    onChangeText={(v) => {
                      updateCustomer('nombre_empresa', v);
                      setAutofillNote(null);
                      setEmpresaFocused(true);
                    }}
                    onFocus={() => setEmpresaFocused(true)}
                    onBlur={() => setTimeout(() => setEmpresaFocused(false), 200)}
                    testID="customer-empresa"
                    autoComplete="organization"
                  />
                  {empresaFocused && customerSuggestions.length > 0 && (
                    <View style={[styles.suggestions, width < 768 && styles.suggestionsInline, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="menu">
                      <Text style={[styles.suggestTitle, { color: colors.textSecondary }]}>Clientes de pedidos anteriores</Text>
                      {customerSuggestions.map(o => (
                        <Pressable
                          key={o.id}
                          onPress={() => pickCustomer(o)}
                          style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.suggestion, { borderTopColor: colors.divider }, (hovered || pressed) && { backgroundColor: colors.fill }]}
                          accessibilityRole="menuitem"
                        >
                          <Text style={[styles.suggestName, { color: colors.text }]}>{o.customer.nombre_empresa}</Text>
                          <Text style={[styles.help, { color: colors.textSecondary }]} numberOfLines={1}>
                            {[o.customer.nif, o.customer.contacto, o.customer.provincia].filter(Boolean).join(' · ') || o.reference_number}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
                {!!autofillNote && <Text style={[styles.note, { color: colors.success, backgroundColor: colors.successBg }]}>{autofillNote}</Text>}
                <FieldGrid style={styles.fieldGrid}>
                  <FormField label="Contacto" value={formData.customer.contacto} onChangeText={(v) => updateCustomer('contacto', v)} grid autoComplete="name" />
                  <FormField label="Departamento" value={formData.customer.departamento} onChangeText={(v) => updateCustomer('departamento', v)} grid />
                  <FormField label="Nº pedido del cliente" value={formData.customer.numero_referencia_pedido} onChangeText={(v) => updateCustomer('numero_referencia_pedido', v)} grid />
                  <FormField label="Dirección de facturación" value={formData.customer.direccion_1} onChangeText={(v) => updateCustomer('direccion_1', v)} placeholder="Calle y número" autoComplete="street-address" grid />
                  <FormField label="Dirección (2)" value={formData.customer.direccion_2} onChangeText={(v) => updateCustomer('direccion_2', v)} placeholder="Piso, nave, población…" grid />
                  <FormField label="Código postal" value={formData.customer.codigo_postal} onChangeText={(v) => updateCustomer('codigo_postal', v)} keyboardType="number-pad" autoComplete="postal-code" grid />
                  <FormField label="Provincia" value={formData.customer.provincia} onChangeText={(v) => updateCustomer('provincia', v)} grid />
                  <FormField label="País" value={formData.customer.pais} onChangeText={(v) => updateCustomer('pais', v)} autoComplete="country" grid />
                  <FormField label="NIF / CIF" value={formData.customer.nif} onChangeText={(v) => updateCustomer('nif', v.toUpperCase())} autoCapitalize="characters" onFocus={() => setEscribiendo('nif')} onBlur={() => setEscribiendo(null)} hint={warnings.nif} testID="customer-nif" grid />
                  <FormField label="Teléfono" value={formData.customer.telefono_1} onChangeText={(v) => updateCustomer('telefono_1', v)} keyboardType="phone-pad" autoComplete="tel" grid />
                  <FormField label="Teléfono 2" value={formData.customer.telefono_2} onChangeText={(v) => updateCustomer('telefono_2', v)} keyboardType="phone-pad" grid />
                  <FormField label="Email" value={formData.customer.email} onChangeText={(v) => updateCustomer('email', v.trim())} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onFocus={() => setEscribiendo('email')} onBlur={() => setEscribiendo(null)} hint={warnings.email} testID="customer-email" grid />
                </FieldGrid>
                {/* Dirección de entrega: solo si es distinta de la de facturación */}
                <Pressable
                  onPress={toggleDelivery}
                  style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.checkRow, showDelivery && { marginBottom: 0 }, { borderColor: showDelivery ? colors.primary : colors.border, backgroundColor: hovered ? colors.fill : 'transparent' }]}
                  accessibilityRole="checkbox"
                  aria-checked={showDelivery}
                  testID="delivery-toggle"
                >
                  <View style={[styles.checkBox, showDelivery ? { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill } : { borderColor: colors.textTertiary }]}>
                    {showDelivery && <Check size={15} color={colors.onPrimary} strokeWidth={3} />}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.checkTitle, { color: colors.text }]}>Se entrega en otra dirección</Text>
                    <Text style={[styles.help, { color: colors.textSecondary }]}>
                      {showDelivery ? 'Si la quitas, se borran estos datos de entrega.' : 'Si no la marcas, se entrega en la dirección de facturación.'}
                    </Text>
                  </View>
                </Pressable>
                {showDelivery && (
                  <View style={[styles.deliveryBox, { borderColor: colors.border, backgroundColor: colors.background }]} testID="delivery-fields">
                    <View style={styles.deliveryHead}>
                      <Truck size={16} color={colors.textSecondary} />
                      <Text style={[styles.checkTitle, { color: colors.text }]}>Dirección de entrega</Text>
                    </View>
                    <FieldGrid style={styles.fieldGrid}>
                      <FormField label="Empresa o destinatario" value={formData.customer.entrega_nombre ?? ''} onChangeText={(v) => updateCustomer('entrega_nombre', v)} placeholder={formData.customer.nombre_empresa || 'Quién recibe'} grid testID="delivery-name" />
                      <FormField label="Persona que recibe" value={formData.customer.entrega_contacto ?? ''} onChangeText={(v) => updateCustomer('entrega_contacto', v)} grid />
                      <FormField label="Teléfono de entrega" value={formData.customer.entrega_telefono ?? ''} onChangeText={(v) => updateCustomer('entrega_telefono', v)} keyboardType="phone-pad" grid />
                      <FormField label="Dirección de entrega" value={formData.customer.entrega_direccion_1 ?? ''} onChangeText={(v) => updateCustomer('entrega_direccion_1', v)} placeholder="Calle y número" grid testID="delivery-address" />
                      <FormField label="Dirección de entrega (2)" value={formData.customer.entrega_direccion_2 ?? ''} onChangeText={(v) => updateCustomer('entrega_direccion_2', v)} placeholder="Piso, nave, población…" grid />
                      <FormField label="Código postal" value={formData.customer.entrega_codigo_postal ?? ''} onChangeText={(v) => updateCustomer('entrega_codigo_postal', v)} keyboardType="number-pad" grid />
                      <FormField label="Provincia" value={formData.customer.entrega_provincia ?? ''} onChangeText={(v) => updateCustomer('entrega_provincia', v)} grid />
                      <FormField label="País" value={formData.customer.entrega_pais ?? ''} onChangeText={(v) => updateCustomer('entrega_pais', v)} grid />
                    </FieldGrid>
                  </View>
                )}
              </FormSection>
            );

            // ---------- Productos: tabla editable en pantallas anchas, tarjetas en móvil
            const productosSection = (
              <FormSection
                anchor="productos"
                title="Productos"
                count={formData.items.length}
                subtitle="Pon el precio de venta unitario o el importe de la línea. Si rellenas los dos, se usa el importe de la línea."
                flush={productTable}
                action={
                  <View style={styles.actionsRow}>
                    {formData.items.length > 1 && (
                      <Pressable {...zona(6)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.addBtn, { backgroundColor: hovered ? colors.fill : colors.surface, borderWidth: 1, borderColor: colors.border }]} onPress={() => setItemsSheet(true)} accessibilityRole="button" accessibilityLabel="Cambiar el estado de todos los productos" testID="edit-items-status-all">
                        <Text style={[styles.addBtnText, { color: colors.text }]}>{tiny ? 'Todos' : 'Estado de todos'}</Text>
                        <ChevronDown size={14} color={colors.text} />
                      </Pressable>
                    )}
                      <Pressable {...zona(5)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.addBtn, { backgroundColor: hovered ? colors.primarySoftAlt : colors.primarySoft }]} onPress={addItem} accessibilityRole="button" accessibilityLabel="Añadir producto" testID="add-item-btn">
                        <Plus size={14} color={colors.primary} />
                        <Text style={[styles.addBtnText, { color: colors.primaryOnTint }]}>Añadir producto</Text>
                      </Pressable>
                  </View>
                }
              >
                {productTable ? (
                  <View>
                    <View style={[styles.tRow, styles.tHead, { borderBottomColor: colors.divider }]}>
                      <Text style={[styles.tTh, styles.tQty, { color: colors.textSecondary }]}>Cant.</Text>
                      <Text style={[styles.tTh, styles.tName, { color: colors.textSecondary }]}>Equipo y referencia</Text>
                      <Text style={[styles.tTh, styles.tMoney, { color: colors.textSecondary }]}>Precio venta ud.</Text>
                      <Text style={[styles.tTh, styles.tMoney, { color: colors.textSecondary }]}>Importe antes de dto.</Text>
                      <Text style={[styles.tTh, styles.tPct, { color: colors.textSecondary }]}>Dto. %</Text>
                      <Text style={[styles.tTh, styles.tPct, { color: colors.textSecondary }]}>IVA %</Text>
                      <Text style={[styles.tTh, styles.tMoney, { color: colors.textSecondary }]}>Coste ud.</Text>
                      <Text style={[styles.tTh, styles.tCalc, { color: colors.textSecondary }]}>Calculado</Text>
                      <View style={styles.tDel} />
                    </View>
                    {formData.items.map((item, index) => {
                      const calc = calculateItemTotals(item);
                      return (
                        <View key={index} style={index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }} testID={`item-row-${index}`}>
                        <View style={styles.tRow}>
                          <View style={styles.tQty}>
                            <NumberFormField bare onWarn={rowWarn(index)} align="center" label="Cantidad" required value={item.quantity} onChangeValue={(n) => updateItem(index, 'quantity', n)} integer emptyValue={1} error={err(`item_qty_${index}`)} />
                          </View>
                          <View style={styles.tName}>
                            <FormField bare label="Producto" required value={item.product_name} onChangeText={(v) => updateItem(index, 'product_name', v)} testID={`product-name-${index}`} error={err(`item_name_${index}`)} placeholder="Equipo, modelo y referencia" multiline={item.product_name.length > 50} />
                            {!!err(`item_name_${index}`) && <Text style={[styles.tErr, { color: colors.error }]}>{err(`item_name_${index}`)}</Text>}
                          </View>
                          <View style={styles.tMoney}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="Precio venta unit. (sin IVA)" value={item.tpv_unitario} onChangeValue={(n) => updateItem(index, 'tpv_unitario', n)} /></View>
                          <View style={styles.tMoney}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="Importe línea antes de dto." value={item.total_sin_iva} onChangeValue={(n) => updateItem(index, 'total_sin_iva', n)} /></View>
                          <View style={styles.tPct}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="Descuento %" value={item.descuento_porcentaje} onChangeValue={(n) => updateItem(index, 'descuento_porcentaje', Math.min(100, Math.max(0, n)))} /></View>
                          <View style={styles.tPct}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="IVA %" value={item.vat_percentage} onChangeValue={(n) => updateItem(index, 'vat_percentage', n)} /></View>
                          <View style={styles.tMoney}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="Coste unitario (fabricante)" value={item.costo_unitario} onChangeValue={(n) => updateItem(index, 'costo_unitario', n)} /></View>
                          <View style={styles.tCalc} accessibilityLabel={`Calculado: ${formatCurrency(calc.valor_sin_iva)} sin IVA, ${formatCurrency(calc.valor_con_iva)} con IVA`}>
                            <Text style={[styles.tCalcMain, { color: colors.text }]} numberOfLines={1}>{formatCurrency(calc.valor_sin_iva)}</Text>
                            <Text style={[styles.tCalcSub, { color: colors.textSecondary }]} numberOfLines={1}>con IVA {formatCurrency(calc.valor_con_iva)}</Text>
                            {item.costo_unitario > 0 && (
                              <Text style={[styles.tCalcSub, { color: calc.beneficio_bruto >= 0 ? colors.success : colors.error, fontWeight: '600' }]} numberOfLines={1}>
                                benef. {formatCurrency(calc.beneficio_bruto)}
                              </Text>
                            )}
                          </View>
                          <View style={styles.tDel}>
                            {formData.items.length > 1 && (
                              <Pressable onPress={() => removeItem(index)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.tDelBtn, hovered && { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar línea ${index + 1}`}>
                                <Trash2 size={16} color={colors.error} />
                              </Pressable>
                            )}
                          </View>
                        </View>
                        {rowWarnings(index).length > 0 && (
                          <View style={styles.tWarn} testID={`num-warn-${index}`} accessibilityLiveRegion="polite">
                            {rowWarnings(index).map(m => <Text key={m} style={[styles.tErr, { color: colors.error }]}>{m}</Text>)}
                          </View>
                        )}
                        <View style={styles.tSub}>
                          <ItemTrackingEditor wide item={item} index={index} onChange={(p) => updateItemTracking(index, p)} />
                        </View>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <>
                    {formData.items.map((item, index) => {
                      const calc = calculateItemTotals(item);
                      return (
                        <View key={index} style={[styles.itemCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
                          <View style={styles.itemHeader}>
                            <Text style={[styles.itemTitle, { color: colors.textSecondary }]}>Línea {index + 1}</Text>
                            {formData.items.length > 1 && (
                              <Pressable onPress={() => removeItem(index)} {...zona(7, 7)} style={[styles.deleteBtn, { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar línea ${index + 1}`}>
                                <Trash2 size={14} color={colors.error} />
                              </Pressable>
                            )}
                          </View>
                          <FormField label="Producto" required value={item.product_name} onChangeText={(v) => updateItem(index, 'product_name', v)} testID={`product-name-${index}`} error={err(`item_name_${index}`)} multiline={item.product_name.length > 60} />
                          <FieldGrid style={styles.fieldGrid}>
                            <NumberFormField label="Cantidad" required value={item.quantity} onChangeValue={(n) => updateItem(index, 'quantity', n)} integer emptyValue={1} grid error={err(`item_qty_${index}`)} />
                            <NumberFormField label="Precio venta unit. (sin IVA)" value={item.tpv_unitario} onChangeValue={(n) => updateItem(index, 'tpv_unitario', n)} grid />
                            <NumberFormField label="Importe línea antes de dto." value={item.total_sin_iva} onChangeValue={(n) => updateItem(index, 'total_sin_iva', n)} grid />
                            <NumberFormField label="Descuento %" value={item.descuento_porcentaje} onChangeValue={(n) => updateItem(index, 'descuento_porcentaje', Math.min(100, Math.max(0, n)))} grid />
                            <NumberFormField label="IVA %" value={item.vat_percentage} onChangeValue={(n) => updateItem(index, 'vat_percentage', n)} grid />
                            <NumberFormField label="Coste unitario (fabricante)" value={item.costo_unitario} onChangeValue={(n) => updateItem(index, 'costo_unitario', n)} grid />
                          </FieldGrid>
                          <View style={[styles.calcRow, { borderTopColor: colors.divider }]} accessibilityLabel={`Calculado: ${formatCurrency(calc.valor_sin_iva)} sin IVA`}>
                            <Text style={[styles.calcTag, { color: colors.textSecondary, backgroundColor: colors.fill }]}>Calculado</Text>
                            <Text style={[styles.calcText, { color: colors.textSecondary }]}>Neto sin IVA <Text style={{ color: colors.text, fontWeight: '600' }}>{formatCurrency(calc.valor_sin_iva)}</Text></Text>
                            <Text style={[styles.calcText, { color: colors.textSecondary }]}>Con IVA <Text style={{ color: colors.text, fontWeight: '600' }}>{formatCurrency(calc.valor_con_iva)}</Text></Text>
                            {item.costo_unitario > 0 && (
                              <Text style={[styles.calcText, { color: colors.textSecondary }]}>
                                Beneficio <Text style={{ color: calc.beneficio_bruto >= 0 ? colors.success : colors.error, fontWeight: '600' }}>{formatCurrency(calc.beneficio_bruto)}</Text>
                              </Text>
                            )}
                          </View>
                          <ItemTrackingEditor wide={cardWide} item={item} index={index} onChange={(p) => updateItemTracking(index, p)} />
                        </View>
                      );
                    })}
                  </>
                )}
              </FormSection>
            );

            // ---------- Resumen: total y guardar (en ordenador, fijo a la derecha mientras te desplazas)
            const resumenCard = (
              <View style={[styles.totalsCard, panel(colors, isDark)]}>
                <View style={styles.totalsHead}>
                  <Text style={[formFieldStyles.sectionTitle, { color: colors.text, flex: 1 }]} accessibilityRole="header">Resumen</Text>
                  <Text style={[styles.calcTag, { color: colors.textSecondary, backgroundColor: colors.fill }]}>Calculado</Text>
                </View>
                <View style={styles.totalRow}>
                  <Text style={[styles.totalsLabel, { color: colors.textSecondary }]}>Productos (sin IVA)</Text>
                  <Text style={[styles.totalsValue, { color: colors.text }]}>{formatCurrency(totals.totalExVat)}</Text>
                </View>
                <View style={styles.totalRow}>
                  <Text style={[styles.totalsLabel, { color: colors.textSecondary }]}>IVA de los productos</Text>
                  <Text style={[styles.totalsValue, { color: colors.text }]}>{formatCurrency(totals.totalVat)}</Text>
                </View>
                <View style={styles.totalRow}>
                  <Text style={[styles.totalsLabel, { color: colors.textSecondary }]}>Gastos de envío (con IVA)</Text>
                  <Text style={[styles.totalsValue, { color: colors.text }]}>{formatCurrency(totals.shippingTotal)}</Text>
                </View>
                <View style={styles.totalRow}>
                  <Text style={[styles.totalsLabel, { color: colors.textSecondary }]}>Envío extra</Text>
                  <Text style={[styles.totalsValue, { color: colors.text }]}>{formatCurrency(formData.shipping_cost)}</Text>
                </View>
                <View style={[styles.grandRow, { backgroundColor: colors.fill }]}>
                  <Text style={[styles.grandTotalLabel, { color: colors.text }]}>Total</Text>
                  <Text style={[styles.grandTotalValue, { color: colors.text }]}>{formatCurrency(totals.grandTotal)}</Text>
                </View>
                {wideForm && !compact && (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    {showErrors && errorCount > 0 && (
                      <Text style={[styles.saveBarError, { color: colors.error }]} accessibilityLiveRegion="assertive">
                        {errorCount === 1 ? 'Falta 1 dato obligatorio' : `Faltan ${errorCount} datos obligatorios`}: están marcados en rojo.
                      </Text>
                    )}
                    {submitButton}
                  </View>
                )}
              </View>
            );

            return wideForm ? (
              // Ordenador: cliente y productos a la izquierda; pedido, total y guardar a la derecha (fijos al desplazarse)
              <View style={styles.formCols}>
                <View style={styles.formMain}>
                  {filesSection}
                  {clienteSection}
                  {documentsSection}
                  {notesSection}
                  {productosSection}
                  <FormSection
                    anchor="envio"
                    title="Envío"
                    subtitle="«Gastos de envío» son líneas de portes con su IVA. «Envío extra» es un importe fijo que se suma tal cual al total, sin añadirle IVA."
                    action={
                      <Pressable {...zona(5)} style={[styles.addBtn, { backgroundColor: colors.primarySoft }]} onPress={addShippingItem} accessibilityRole="button" accessibilityLabel="Añadir gasto de envío">
                        <Plus size={14} color={colors.primary} />
                        <Text style={[styles.addBtnText, { color: colors.primaryOnTint }]}>Añadir gasto</Text>
                      </Pressable>
                    }
                  >
                    {formData.shipping_items.length === 0 && <Text style={[styles.emptyText, { color: colors.textTertiary }]}>Sin gastos de envío</Text>}
                    {formData.shipping_items.map((sh, index) => {
                      const st = calculateShippingTotals(sh);
                      return (
                        <View key={index} style={[styles.itemCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
                          <View style={styles.itemHeader}>
                            <Text style={[styles.itemTitle, { color: colors.textSecondary }]}>Gasto de envío {index + 1}</Text>
                            <Pressable onPress={() => removeShippingItem(index)} {...zona(7, 7)} style={[styles.deleteBtn, { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar gasto de envío ${index + 1}`}>
                              <Trash2 size={14} color={colors.error} />
                            </Pressable>
                          </View>
                          <FormField label="Descripción" value={sh.description} onChangeText={(v) => updateShippingItem(index, 'description', v)} placeholder="Ej.: Transporte urgente" />
                          <FieldGrid style={styles.fieldGrid}>
                            <NumberFormField label="Cantidad" value={sh.quantity} onChangeValue={(n) => updateShippingItem(index, 'quantity', n)} integer emptyValue={1} grid />
                            <NumberFormField label="Coste unit. (sin IVA)" value={sh.costo_unitario} onChangeValue={(n) => updateShippingItem(index, 'costo_unitario', n)} grid />
                            <NumberFormField label="IVA %" value={sh.vat_percentage} onChangeValue={(n) => updateShippingItem(index, 'vat_percentage', n)} grid />
                          </FieldGrid>
                          <View style={[styles.calcRow, { borderTopColor: colors.divider }]}>
                            <Text style={[styles.calcTag, { color: colors.textSecondary, backgroundColor: colors.fill }]}>Calculado</Text>
                            <Text style={[styles.calcText, { color: colors.textSecondary }]}>Con IVA <Text style={{ color: colors.text, fontWeight: '600' }}>{formatCurrency(st.valor_con_iva)}</Text></Text>
                          </View>
                        </View>
                      );
                    })}
                    <View style={[styles.fieldRow, { marginTop: 8 }]}>
                      <NumberFormField label="Envío extra (€, importe fijo)" value={formData.shipping_cost} onChangeValue={(n) => setFormData(prev => ({ ...prev, shipping_cost: n }))} half />
                      <View style={{ flex: 1 }} />
                    </View>
                  </FormSection>
                  <FormSection
                    anchor="seguimiento"
                    title="Seguimiento"
                    subtitle="Opcional · sirve para avisar de pedidos retrasados en el inicio"
                    collapsible
                    startOpen={followList.length > 0}
                    summary={followList.length ? followList.join(' · ') : undefined}
                  >
                    <View style={[styles.fieldRow, { flexWrap: 'wrap' }]}>
                      <DateField
                        label="Fecha prevista"
                        value={formData.expected_date}
                        onChange={d => setFormData(prev => ({ ...prev, expected_date: d }))}
                        tone={expectedLate ? 'danger' : 'normal'}
                        hint={expectedLate ? `Ya ha pasado (${formatISODate(formData.expected_date)}): aparecerá como retrasado.` : undefined}
                      />
                      <View style={{ flex: 1, minWidth: 150 }}>
                        <FormField label="Responsable" value={formData.owner} onChangeText={v => setFormData(prev => ({ ...prev, owner: v }))} placeholder="Quién lo lleva" autoCapitalize="words" />
                      </View>
                    </View>
                    {ownerOptions.length > 0 && (
                      <View style={[styles.chipWrap, { marginTop: -4 }]}>
                        {ownerOptions.slice(0, 6).map(n => (
                          <Pressable
                            key={n}
                            onPress={() => setFormData(prev => ({ ...prev, owner: prev.owner === n ? '' : n }))}
                            {...zona(4)}
                            style={[styles.chipSmall, { backgroundColor: formData.owner === n ? colors.primarySoftAlt : colors.fill }]}
                            accessibilityRole="button"
                            aria-selected={formData.owner === n}
                            accessibilityLabel={`Responsable: ${n}`}
                          >
                            <Text style={[styles.chipSmallText, { color: formData.owner === n ? colors.primaryOnTint : colors.textSecondary }]}>{n}</Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                    <FormField label="Siguiente acción" value={formData.next_action} onChangeText={v => setFormData(prev => ({ ...prev, next_action: v }))} placeholder="Ej.: confirmar fecha de envío con el fabricante" multiline={formData.next_action.length > 50} />
                  </FormSection>
                  {orderActions}
                </View>
                <View style={[styles.formSide, Platform.OS === 'web' && ({ position: 'sticky', top: 12 } as object)]}>
                  {pedidoSection}
                  {resumenCard}
                </View>
              </View>
            ) : (
              <>
                {pedidoSection}
                {filesSection}
                {clienteSection}
                {productosSection}
                <FormSection
                  anchor="envio"
                  title="Envío"
                  subtitle="«Gastos de envío» son líneas de portes con su IVA. «Envío extra» es un importe fijo que se suma tal cual al total, sin añadirle IVA."
                  action={
                    <Pressable {...zona(5)} style={[styles.addBtn, { backgroundColor: colors.primarySoft }]} onPress={addShippingItem} accessibilityRole="button" accessibilityLabel="Añadir gasto de envío">
                      <Plus size={14} color={colors.primary} />
                      <Text style={[styles.addBtnText, { color: colors.primaryOnTint }]}>Añadir gasto</Text>
                    </Pressable>
                  }
                >
                  {formData.shipping_items.length === 0 && <Text style={[styles.emptyText, { color: colors.textTertiary }]}>Sin gastos de envío</Text>}
                  {formData.shipping_items.map((sh, index) => {
                    const st = calculateShippingTotals(sh);
                    return (
                      <View key={index} style={[styles.itemCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
                        <View style={styles.itemHeader}>
                          <Text style={[styles.itemTitle, { color: colors.textSecondary }]}>Gasto de envío {index + 1}</Text>
                          <Pressable onPress={() => removeShippingItem(index)} {...zona(7, 7)} style={[styles.deleteBtn, { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar gasto de envío ${index + 1}`}>
                            <Trash2 size={14} color={colors.error} />
                          </Pressable>
                        </View>
                        <FormField label="Descripción" value={sh.description} onChangeText={(v) => updateShippingItem(index, 'description', v)} placeholder="Ej.: Transporte urgente" />
                        <FieldGrid style={styles.fieldGrid}>
                          <NumberFormField label="Cantidad" value={sh.quantity} onChangeValue={(n) => updateShippingItem(index, 'quantity', n)} integer emptyValue={1} grid />
                          <NumberFormField label="Coste unit. (sin IVA)" value={sh.costo_unitario} onChangeValue={(n) => updateShippingItem(index, 'costo_unitario', n)} grid />
                          <NumberFormField label="IVA %" value={sh.vat_percentage} onChangeValue={(n) => updateShippingItem(index, 'vat_percentage', n)} grid />
                        </FieldGrid>
                        <View style={[styles.calcRow, { borderTopColor: colors.divider }]}>
                          <Text style={[styles.calcTag, { color: colors.textSecondary, backgroundColor: colors.fill }]}>Calculado</Text>
                          <Text style={[styles.calcText, { color: colors.textSecondary }]}>Con IVA <Text style={{ color: colors.text, fontWeight: '600' }}>{formatCurrency(st.valor_con_iva)}</Text></Text>
                        </View>
                      </View>
                    );
                  })}
                  <View style={[styles.fieldRow, { marginTop: 8 }]}>
                    <NumberFormField label="Envío extra (€, importe fijo)" value={formData.shipping_cost} onChangeValue={(n) => setFormData(prev => ({ ...prev, shipping_cost: n }))} half />
                    <View style={{ flex: 1 }} />
                  </View>
                </FormSection>
                <FormSection
                  anchor="seguimiento"
                  title="Seguimiento"
                  subtitle="Opcional · sirve para avisar de pedidos retrasados en el inicio"
                  collapsible
                  startOpen={followList.length > 0}
                  summary={followList.length ? followList.join(' · ') : undefined}
                >
                  <View style={[styles.fieldRow, { flexWrap: 'wrap' }]}>
                    <DateField
                      label="Fecha prevista"
                      value={formData.expected_date}
                      onChange={d => setFormData(prev => ({ ...prev, expected_date: d }))}
                      tone={expectedLate ? 'danger' : 'normal'}
                      hint={expectedLate ? `Ya ha pasado (${formatISODate(formData.expected_date)}): aparecerá como retrasado.` : undefined}
                    />
                    <View style={{ flex: 1, minWidth: 150 }}>
                      <FormField label="Responsable" value={formData.owner} onChangeText={v => setFormData(prev => ({ ...prev, owner: v }))} placeholder="Quién lo lleva" autoCapitalize="words" />
                    </View>
                  </View>
                  {ownerOptions.length > 0 && (
                    <View style={[styles.chipWrap, { marginTop: -4 }]}>
                      {ownerOptions.slice(0, 6).map(n => (
                        <Pressable
                          key={n}
                          onPress={() => setFormData(prev => ({ ...prev, owner: prev.owner === n ? '' : n }))}
                          {...zona(4)}
                          style={[styles.chipSmall, { backgroundColor: formData.owner === n ? colors.primarySoftAlt : colors.fill }]}
                          accessibilityRole="button"
                          aria-selected={formData.owner === n}
                          accessibilityLabel={`Responsable: ${n}`}
                        >
                          <Text style={[styles.chipSmallText, { color: formData.owner === n ? colors.primaryOnTint : colors.textSecondary }]}>{n}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  <FormField label="Siguiente acción" value={formData.next_action} onChangeText={v => setFormData(prev => ({ ...prev, next_action: v }))} placeholder="Ej.: confirmar fecha de envío con el fabricante" multiline={formData.next_action.length > 50} />
                </FormSection>
                {documentsSection}
                {notesSection}
                {resumenCard}
                {orderActions}
              </>
            );
          })()}
        </ScrollView>
        </SectionFocus.Provider>
        </View>
        {!compact && !wideForm && (
        <View style={[styles.saveBar, { borderTopColor: colors.divider, paddingBottom: 10 + insets.bottom, paddingHorizontal: pad }, glass(colors.headerBackground, 24)]}>
          <View style={[styles.saveBarInner, { maxWidth: PAGE_MAX - pad * 2 }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              {showErrors && errorCount > 0 ? (
                <Text style={[styles.saveBarError, { color: colors.error }]} numberOfLines={2} accessibilityLiveRegion="assertive">
                  {errorCount === 1 ? 'Falta 1 dato obligatorio' : `Faltan ${errorCount} datos obligatorios`}: están marcados en rojo.
                </Text>
              ) : (
                <>
                  {height >= 500 && <Text style={[styles.saveBarLabel, { color: colors.textSecondary }]}>Total con IVA</Text>}
                  <Text style={[styles.saveBarTotal, { color: colors.text }, tiny && { fontSize: 16 }]} numberOfLines={1} adjustsFontSizeToFit>{formatCurrency(totals.grandTotal)}</Text>
                </>
              )}
            </View>
            {submitButton}
          </View>
        </View>
        )}
      </KeyboardAvoidingView>
      <FileViewerModal entry={fileEntries.find(e => e.key === viewKey) ?? null} onClose={() => setViewKey(null)} />
      <SelectSheet
        visible={itemsSheet}
        title={formData.items.length === 1 ? 'Estado del producto' : `Estado de los ${plural(formData.items.length, 'producto')}`}
        options={ITEM_STATUS_ORDER.map(v => ({ value: v, label: ITEM_STATUS_LABEL[v], hint: ITEM_STATUS_HINT[v] }))}
        selected={formData.items.length > 0 && formData.items.every(x => itemStatusOf(x) === itemStatusOf(formData.items[0]!)) ? itemStatusOf(formData.items[0]!) : undefined}
        onSelect={v => setAllItemsStatus(v as ItemStatus)}
        onClose={() => setItemsSheet(false)}
      />
      <ChangesReview visible={!!changes} changes={changes ?? []} saving={saving} onCancel={() => setChanges(null)} onConfirm={() => void persist()} />
      <SelectSheet
        visible={mfSheetOpen}
        title="Referencia de pedido"
        options={manufacturers.map(m => ({ value: m.id, label: `${m.name} (${m.code})` }))}
        selected={manufacturers[selectedManufacturerIndex]?.id}
        onSelect={id => {
          const i = manufacturers.findIndex(m => m.id === id);
          if (i !== -1) selectManufacturer(i);
        }}
        onClose={() => setMfSheetOpen(false)}
        searchable={manufacturers.length > 5}
        searchPlaceholder="Buscar por nombre o código"
      />
      {review && (
        <DocumentReview
          visible
          fileName={review.fileName}
          read={review.read}
          doc={review.doc}
          form={formData}
          state={review.state}
          onChange={st => setReview(r => (r ? { ...r, state: st } : r))}
          orders={orders}
          editingOrderId={editingOrder?.id}
          manufacturerName={manufacturers.find(m => m.id === formData.manufacturer_id)?.name}
          onCancel={() => setReview(null)}
          onApply={applyReviewToForm}
        />
      )}
    </View>
  );
}

interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'number-pad' | 'decimal-pad' | 'email-address' | 'phone-pad';
  multiline?: boolean;
  testID?: string;
  half?: boolean;
  third?: boolean;
  grid?: boolean;
  required?: boolean;
  error?: string;
  hint?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoComplete?: React.ComponentProps<typeof TextInput>['autoComplete'];
  /** Sin etiqueta visible (dentro de una tabla): la etiqueta sigue siendo el nombre accesible */
  bare?: boolean;
  /** Alineación del texto (los importes en tabla van a la derecha) */
  align?: 'left' | 'right' | 'center';
  /** Líneas a la vista en un campo de varias líneas (3 si no se dice) */
  lines?: number;
}

function FormField({ label, value, onChangeText, placeholder, keyboardType, multiline, testID, half, third, grid, required, error, hint, onFocus, onBlur, autoCapitalize, autoComplete, bare, align, lines }: FormFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.error : focused ? colors.primary : 'transparent';
  // dentro de una rejilla (FieldGrid): la etiqueta ocupa lo que la más alta de su fila
  const labelGrid = useContext(LabelAlign);
  const report = labelGrid?.report;
  const alignId = useId();
  const joins = !!labelGrid && !bare && !!(half || third || grid);
  const cell = useRef<LabelCell>({ y: -1, h: -1 });
  const send = () => {
    if (joins && cell.current.y >= 0 && cell.current.h >= 0) report?.(alignId, { ...cell.current });
  };
  useEffect(() => () => report?.(alignId, null), [report, alignId]);
  // en la web se mide también antes de pintar: onLayout llega un fotograma tarde y las casillas saltarían al aparecer
  const boxRef = useRef<View>(null);
  const labelRef = useRef<Text>(null);
  useLayoutEffect(() => {
    if (!joins || Platform.OS !== 'web') return;
    const box = boxRef.current as unknown as HTMLElement | null;
    const lab = labelRef.current as unknown as HTMLElement | null;
    if (!box || !lab || typeof box.offsetTop !== 'number' || typeof lab.offsetHeight !== 'number') return;
    cell.current = { y: box.offsetTop, h: lab.offsetHeight };
    send();
    // solo al aparecer o si cambia la etiqueta; lo demás llega por onLayout
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joins, label]);
  const labelMin = joins && labelGrid ? labelGrid.minFor(alignId) : 0;
  return (
    <View
      ref={boxRef}
      style={[formFieldStyles.container, half && formFieldStyles.halfContainer, third && formFieldStyles.thirdContainer, grid && formFieldStyles.gridContainer, bare && formFieldStyles.bareContainer]}
      onLayout={joins ? (e) => { cell.current.y = e.nativeEvent.layout.y; send(); } : undefined}
    >
      {!bare && (
        <View style={labelMin > 0 ? { minHeight: labelMin + LABEL_GAP, justifyContent: 'flex-end' } : undefined}>
          <Text
            ref={labelRef}
            style={[formFieldStyles.label, { color: error ? colors.error : colors.textSecondary }]}
            onLayout={joins ? (e) => { cell.current.h = e.nativeEvent.layout.height; send(); } : undefined}
          >
            {label}
            {required ? <Text style={{ color: colors.error }}> *</Text> : null}
          </Text>
        </View>
      )}
      <TextInput
        style={[formFieldStyles.input, { backgroundColor: colors.fill, borderColor, color: colors.text }, multiline && formFieldStyles.multiline, multiline && !!lines && { minHeight: lines * 22 + 22 }, bare && formFieldStyles.bareInput, align && { textAlign: align }]}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        keyboardType={keyboardType}
        inputMode={keyboardType === 'decimal-pad' ? 'decimal' : keyboardType === 'number-pad' || keyboardType === 'numeric' ? 'numeric' : keyboardType === 'email-address' ? 'email' : keyboardType === 'phone-pad' ? 'tel' : undefined}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        multiline={multiline}
        numberOfLines={multiline ? lines ?? 3 : 1}
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint={error || hint}
        aria-invalid={!!error}
        aria-required={required}
      />
      {!!error && !bare && <Text style={[formFieldStyles.message, { color: colors.error }]}>{error}</Text>}
      {!error && !!hint && <Text style={[formFieldStyles.message, { color: colors.warning }]}>{hint}</Text>}
    </View>
  );
}

/**
 * Sección agrupada del formulario. Con `collapsible`, en móvil se puede plegar (empieza plegada salvo `startOpen`)
 * y muestra `summary` mientras está cerrada; en tablet y ordenador siempre está abierta.
 */
function FormSection({ title, count, subtitle, action, children, collapsible, startOpen, summary, flush, anchor }: { anchor?: EditSection; title: string; count?: number; subtitle?: string; action?: React.ReactNode; children: React.ReactNode; collapsible?: boolean; startOpen?: boolean; summary?: string; flush?: boolean }) {
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const canCollapse = !!collapsible && width < 768;
  const [open, setOpen] = useState(!!startOpen);
  // Al editar, los datos llegan después del primer render: abrir si los hay (salvo que el usuario ya la haya tocado)
  const touched = useRef(false);
  useEffect(() => {
    if (startOpen && !touched.current) setOpen(true);
  }, [startOpen]);
  // Llegada desde «Editar» de la ficha: se abre, se desplaza hasta ella y se resalta un momento
  const focusKey = useContext(SectionFocus);
  const focus = !!anchor && focusKey === anchor;
  const wrapRef = useRef<View>(null);
  const [glow, setGlow] = useState(false);
  useEffect(() => {
    if (!focus) return;
    touched.current = true;
    setOpen(true);
    setGlow(true);
    const t1 = setTimeout(() => {
      const node = wrapRef.current as unknown as { scrollIntoView?: (o: object) => void } | null;
      node?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    }, 150);
    const t2 = setTimeout(() => setGlow(false), 2400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [focus]);
  const isOpen = !canCollapse || open;
  // Como los bloques de la ficha (rediseño): el título va dentro de la tarjeta, con su número en gris; la explicación,
  // debajo y a lo ancho; los botones de la sección, a la derecha del título (debajo si no caben)
  return (
    <View
      ref={wrapRef}
      style={[
        formFieldStyles.sectionCard,
        panel(colors, isDark),
        glow && (Platform.OS === 'web' ? ({ boxShadow: `0 0 0 3px ${colors.primary}`, transition: 'box-shadow 0.4s ease' } as object) : { borderWidth: 2, borderColor: colors.primary }),
      ]}
      testID={anchor ? `section-${anchor}` : undefined}
    >
      <View style={formFieldStyles.sectionHead}>
        <View style={formFieldStyles.sectionTitleRow}>
          <Text style={[formFieldStyles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
            {title}
            {count !== undefined && <Text style={[formFieldStyles.sectionCount, { color: colors.textSecondary }]}>{`\u2002${count}`}</Text>}
          </Text>
        </View>
        {isOpen && action}
      </View>
      {!!subtitle && isOpen && <Text style={[formFieldStyles.sectionSub, { color: colors.textSecondary }]}>{subtitle}</Text>}
      <View style={[formFieldStyles.sectionBody, flush && isOpen && formFieldStyles.sectionBodyFlush, !isOpen && { paddingTop: 0 }]} testID={glow ? 'section-focused' : undefined}>
        {canCollapse && (
          <Pressable
            onPress={() => { touched.current = true; setOpen(!open); }}
            style={({ pressed }) => [formFieldStyles.collapseRow, flush && isOpen && { paddingHorizontal: 18 }, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            aria-expanded={isOpen}
            accessibilityLabel={`${isOpen ? 'Plegar' : 'Desplegar'} ${title.toLowerCase()}`}
            testID={`section-toggle-${title}`}
          >
            <Text style={[formFieldStyles.collapseText, { color: isOpen ? colors.textSecondary : colors.text }]} numberOfLines={1}>
              {isOpen ? 'Plegar' : summary || 'Sin datos · toca para rellenar'}
            </Text>
            {isOpen ? <ChevronUp size={18} color={colors.textSecondary} /> : <ChevronDown size={18} color={colors.textSecondary} />}
          </Pressable>
        )}
        {isOpen && children}
      </View>
    </View>
  );
}

interface NumberFormFieldProps {
  label: string;
  value: number;
  onChangeValue: (n: number) => void;
  integer?: boolean;
  emptyValue?: number;
  half?: boolean;
  third?: boolean;
  grid?: boolean;
  required?: boolean;
  error?: string;
  bare?: boolean;
  align?: 'left' | 'right' | 'center';
  /** Dónde avisar si lo escrito no vale (en la tabla ancha, debajo de la línea); si no, debajo del campo */
  onWarn?: (msg: string | null, label: string) => void;
}

function formatForInput(n: number): string {
  return Number.isFinite(n) ? String(n).replace('.', ',') : '';
}

function NumberFormField({ label, value, onChangeValue, integer, emptyValue = 0, half, third, grid, required, error, bare, align, onWarn }: NumberFormFieldProps) {
  const [text, setText] = useState<string>(formatForInput(value));
  const [warn, setWarnState] = useState<string | null>(null);
  const setWarn = (m: string | null) => { setWarnState(m); onWarn?.(m, label); };
  useEffect(() => {
    // Si el número cambia desde fuera (otra línea, el lector de documentos…), el aviso ya no viene a cuento
    if (warn) setWarn(null);
    const r = readTypedNumber(text, integer);
    if (!r.valid || (r.value ?? emptyValue) !== value) setText(formatForInput(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // Lo que no vale («1,5» en Cantidad, «12,3,4» en un precio) no llega al pedido: al salir del campo se avisa
  // y se deja el último número bueno. Antes se quitaban comas y signos sin decir nada (1,5 → 15).
  const handleChange = (v: string) => {
    const allowed = v.replace(/[^0-9.,-]/g, '');
    setText(allowed);
    const r = readTypedNumber(allowed, integer);
    if (!r.valid) return;
    if (warn) setWarn(null);
    onChangeValue(r.value ?? emptyValue);
  };
  // Al salir del campo, si se escribió con puntos (miles o decimal inglés), se muestra tal y como se va a guardar:
  // «1.234» → «1234», «1.234,56» → «1234,56», «12.5» → «12,5». Lo escrito solo con coma se deja igual («120,50»).
  const handleBlur = () => {
    const r = readTypedNumber(text, integer);
    if (!r.valid) {
      const kept = formatForInput(value) || 'vacío';
      const campo = label.replace(/[.\s]+$/, '');
      setWarn(integer
        ? `«${text}» no vale en ${campo}: solo números enteros, sin decimales ni signo menos. Se queda ${kept}.`
        : `«${text}» no es un número válido en ${campo}. Usa la coma para los decimales (1234,56). Se queda ${kept}.`);
      setText(formatForInput(value));
      return;
    }
    if (!text.includes('.') && (text.match(/,/g) || []).length <= 1) return;
    const shown = r.value === null ? '' : formatForInput(r.value);
    if (shown !== text) setText(shown);
  };
  return (
    <FormField
      label={label}
      value={text}
      onChangeText={handleChange}
      keyboardType={integer ? 'number-pad' : 'decimal-pad'}
      half={half}
      third={third}
      grid={grid}
      required={required}
      error={warn ?? error}
      onBlur={handleBlur}
      placeholder={integer ? undefined : '0,00'}
      bare={bare}
      align={align}
    />
  );
}

const formFieldStyles = StyleSheet.create({
  bareContainer: { marginBottom: 0 },
  bareInput: { paddingVertical: 8, paddingHorizontal: 10, fontSize: 15 },
  collapseRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginBottom: 4 },
  collapseText: { flex: 1, minWidth: 0, fontSize: 16, letterSpacing: -0.2 },
  container: {
    marginBottom: 12,
  },
  gridContainer: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 140,
    marginBottom: 0,
  },
  message: { fontSize: 12, lineHeight: 16, marginTop: 4 },
  // tarjeta de sección, como los bloques de la ficha: radio 22, título 20/700 dentro y 18 px a los lados
  sectionCard: { borderRadius: 22, marginBottom: 16 },
  // zIndex: la zona de toque de sus botones baja unos píxeles sobre el contenido, que si no la taparía
  sectionHead: { zIndex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 10, minHeight: 44, paddingHorizontal: 18, paddingTop: 14 },
  sectionTitleRow: { flexGrow: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  sectionTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700' as const, letterSpacing: -0.44, flexShrink: 1 },
  sectionCount: { fontSize: 17, fontWeight: '600' as const, fontVariant: ['tabular-nums'] },
  sectionSub: { fontSize: 13, lineHeight: 18, marginTop: 4, paddingHorizontal: 18 },
  // 6 px y los 12 que deja debajo cada casilla: 18, como a los lados. Lo que no sea una casilla lleva sus propios 12
  sectionBody: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 6 },
  sectionBodyFlush: { paddingHorizontal: 0, paddingBottom: 0 },
  halfContainer: {
    flex: 1,
  },
  thirdContainer: {
    flex: 1,
  },
  label: { fontSize: 13, fontWeight: '500' as const, color: StaticColors.textSecondary, marginBottom: LABEL_GAP,
  },
  input: { backgroundColor: StaticColors.background, borderWidth: 1.5, borderColor: 'transparent', borderRadius: 10, minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, letterSpacing: -0.2, ...webInputReset,
    color: StaticColors.text,
  },
  multiline: {
    minHeight: 64,
    textAlignVertical: 'top' as const,
  },
});

const styles = StyleSheet.create({
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  missingTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  missingText: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 380 },
  container: {
    flex: 1,
    backgroundColor: StaticColors.background,
  },
  legend: { fontSize: 13, marginBottom: 12, paddingHorizontal: 4 },
  restoreBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 14 },
  restoreText: { flex: 1, minWidth: 0, fontSize: 14.5, lineHeight: 21 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chipSmall: { minHeight: 36, paddingHorizontal: 13, borderRadius: 999, justifyContent: 'center' },
  chipSmallText: { fontSize: 13, fontWeight: '500' as const },
  help: { fontSize: 12, lineHeight: 16 },
  errorText: { fontSize: 12, marginTop: -8, marginBottom: 12 },
  // En móvil la lista va en el flujo (empuja el formulario): flotando quedaba tapada por la barra de guardar
  suggestionsInline: { position: 'relative', top: 0, marginTop: -4, marginBottom: 12 },
  suggestions: { position: 'absolute', top: 72, left: 0, right: 0, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', zIndex: 20, ...(Platform.OS === 'web' ? ({ boxShadow: '0 8px 28px rgba(0,0,0,0.14)' } as object) : { elevation: 6 }) },
  suggestTitle: { fontSize: 12, fontWeight: '600' as const, textTransform: 'uppercase', letterSpacing: 0.3, paddingHorizontal: 12, paddingVertical: 8 },
  suggestion: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  suggestName: { fontSize: 15, fontWeight: '500' as const },
  note: { fontSize: 13, lineHeight: 18, padding: 10, borderRadius: 10, marginBottom: 12, overflow: 'hidden' },
  fieldGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  itemTitle: { fontSize: 13, fontWeight: '600' as const, textTransform: 'uppercase', letterSpacing: 0.3 },
  calcTag: { fontSize: 12, fontWeight: '600' as const, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden', textTransform: 'uppercase', letterSpacing: 0.3 },
  saveBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingHorizontal: 16 },
  saveBarInner: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%', alignSelf: 'center' },
  saveBarLabel: { fontSize: 12 },
  saveBarTotal: { fontSize: 20, fontWeight: '700' as const, fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  saveBarError: { fontSize: 14, fontWeight: '600' as const },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: StaticColors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 0,
    borderColor: StaticColors.primaryLight,
    borderStyle: 'solid',
    gap: 14,
  },
  scanBtnIconWrap: { width: 40, height: 40, borderRadius: 999,
    backgroundColor: StaticColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBtnTextWrap: {
    flex: 1,
  },
  scanBtnTitle: { fontSize: 16, fontWeight: '600' as const,
    color: StaticColors.text,
    marginBottom: 2,
  },
  scanBtnSubtitle: { fontSize: 13,
    color: StaticColors.textSecondary,
  },
  extractingBanner: {
    backgroundColor: StaticColors.primaryDark,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  extractingContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  extractingIconWrap: { width: 40, height: 40, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  extractingTextWrap: {
    flex: 1,
  },
  extractingTitle: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: StaticColors.white,
    marginBottom: 2,
  },
  extractingSubtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.55)',
  },
  extractingProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  extractingProgressText: {
    flex: 1,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '500' as const,
  },
  extractingCancel: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.15)',
    marginTop: 10,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  scanErrorCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 18,
    gap: 10,
  },
  scanErrorText: {
    fontSize: 14,
    lineHeight: 20,
  },
  scanErrorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  scanErrorBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanErrorBtnText: {
    fontSize: 14,
    fontWeight: '600' as const,
  },
  fieldLabel: { fontSize: 13, fontWeight: '500' as const, color: StaticColors.textSecondary, marginBottom: 8,
  },
  refField: { flexGrow: 1, flexBasis: 170, minWidth: 170, marginBottom: 12 },
  yearField: { flexBasis: 84, flexGrow: 1, minWidth: 84, maxWidth: 160, flexDirection: 'row' },
  fieldRow: {
    flexDirection: 'row',
    gap: 12,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999, backgroundColor: StaticColors.primarySoft, borderWidth: 0, borderColor: 'transparent',
  },
  addBtnText: { fontSize: 15,
    color: StaticColors.primary,
    fontWeight: '600' as const,
  },
  itemCard: {
    backgroundColor: StaticColors.background,
    borderRadius: 14,
    padding: 16,
    borderWidth: 0,
    borderColor: StaticColors.border,
    marginBottom: 12,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  deleteBtn: { padding: 8, borderRadius: 999,
    backgroundColor: StaticColors.errorBg,
  },
  calcRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: StaticColors.divider,
  },
  calcText: {
    fontSize: 13,
    fontWeight: '500' as const,
    color: StaticColors.textSecondary,
  },
  emptyText: {
    fontSize: 14,
    color: StaticColors.textTertiary,
    fontStyle: 'italic' as const,
    textAlign: 'center' as const,
    paddingVertical: 16,
  },
  totalsCard: {
    backgroundColor: StaticColors.surface,
    borderRadius: 22,
    padding: 18,
    paddingTop: 14,
    marginBottom: 16,
    borderWidth: 0,
    borderColor: StaticColors.borderLight,
    shadowColor: StaticColors.cardShadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 16,
    elevation: 2,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  totalsLabel: { fontSize: 15,
    color: StaticColors.textSecondary,
    fontWeight: '500' as const,
  },
  totalsValue: { fontSize: 16, fontWeight: '500' as const, fontVariant: ['tabular-nums'],
    color: StaticColors.text,
  },
  grandTotalLabel: {
    fontSize: 17,
    fontWeight: '700' as const,
    color: StaticColors.text,
  },
  grandTotalValue: { fontSize: 28, fontWeight: '700' as const, color: StaticColors.primary, letterSpacing: -0.8, fontVariant: ['tabular-nums'],
  },
  topBar: { zIndex: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  topBarInner: { width: '100%', alignSelf: 'center', height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  topBtn: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center', borderRadius: 10 },
  topBtnText: { fontSize: 17, letterSpacing: -0.3 },
  topTitleWrap: { position: 'absolute', left: 110, right: 110, alignItems: 'center' },
  topTitleText: { fontSize: 17, fontWeight: '600' as const, letterSpacing: -0.3, textAlign: 'center' },
  topTotal: { fontSize: 12.5, fontVariant: ['tabular-nums'], marginTop: -1 },
  submitBtnCompact: { minHeight: 36, paddingHorizontal: 16 },
  submitBtn: {
    flexDirection: 'row',
    gap: 8,
    borderRadius: 999,
    minHeight: 48,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: { color: StaticColors.white, fontSize: 17, fontWeight: '600' as const, letterSpacing: -0.2,
  },
  // «Duplicar pedido» y «Eliminar pedido»: uno al lado del otro; en pantallas estrechas, uno debajo del otro
  orderActionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  orderActionBtn: { flexGrow: 1, flexBasis: 200, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, paddingHorizontal: 18, borderRadius: 999, ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'opacity, transform', transitionDuration: '160ms' } as object) : {}) },
  orderActionText: { fontSize: 16, fontWeight: '600' as const, letterSpacing: -0.2 },
  selectField: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 10, borderWidth: 1.5, paddingHorizontal: 12, marginBottom: 14 },
  selectText: { flex: 1, minWidth: 0, fontSize: 16, letterSpacing: -0.2 },
  formCols: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  splitRow: { flex: 1, flexDirection: 'row' },
  splitPanel: { paddingTop: 16, paddingBottom: 16 },
  tSub: { paddingHorizontal: 12, paddingBottom: 12 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginTop: 4, marginBottom: 12, minHeight: 52 },
  checkBox: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkTitle: { fontSize: 15, fontWeight: '600' as const },
  deliveryBox: { borderWidth: 1, borderRadius: 14, padding: 12, marginTop: 10, marginBottom: 12, gap: 8 },
  deliveryHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  formMain: { flex: 1.9, minWidth: 0 },
  formSide: { flex: 1, minWidth: 320, maxWidth: 440 },
  totalsHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30, marginBottom: 6 },
  grandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginTop: 6 },
  tRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  tHead: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, alignItems: 'flex-end' },
  tTh: { fontSize: 12, fontWeight: '600' as const },
  tQty: { width: 64 },
  tName: { flex: 1, minWidth: 180 },
  tMoney: { width: 104, textAlign: 'right' },
  tPct: { width: 64, textAlign: 'right' },
  tCalc: { width: 132, alignItems: 'flex-end', paddingTop: 4 },
  tCalcMain: { fontSize: 15, fontWeight: '700' as const, fontVariant: ['tabular-nums'] },
  tCalcSub: { fontSize: 12, fontVariant: ['tabular-nums'] },
  tDel: { width: 44, alignItems: 'center' },
  tDelBtn: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tErr: { fontSize: 12, marginTop: 2 },
  tWarn: { paddingHorizontal: 12, marginTop: -4, marginBottom: 8 },
});
