import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter, Stack } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Eye } from '@/components/icons';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL } from '@/components/AppNav';
import DocumentReview from '@/components/DocumentReview';
import { PAGE_MAX, usePageLayout } from '@/components/Page';
import AccionesPedido from '@/components/editor/AccionesPedido';
import { AvisoMismoCliente, AvisoOtroEditando, AvisoRestaurar } from '@/components/editor/AvisosEditor';
import BloqueCliente from '@/components/editor/BloqueCliente';
import { BloqueDocumentos, BloqueNotas } from '@/components/editor/BloqueDocumentos';
import BloqueEnvio from '@/components/editor/BloqueEnvio';
import BloquePedido from '@/components/editor/BloquePedido';
import BloqueProductos from '@/components/editor/BloqueProductos';
import BloqueSeguimiento from '@/components/editor/BloqueSeguimiento';
import ChangesReview from '@/components/editor/ChangesReview';
import EditLockScreen from '@/components/editor/EditLockScreen';
import { BotonLeerDocumento, LecturaEnCurso, LecturaFallida } from '@/components/editor/LecturaDocumento';
import { FilesList, FilesPanel, FileViewerModal } from '@/components/editor/OrderFiles';
import PedidoNoEncontrado from '@/components/editor/PedidoNoEncontrado';
import ResumenTotal from '@/components/editor/ResumenTotal';
import { FormSection, SectionFocus } from '@/components/editor/campos';
import { comunes } from '@/components/editor/estilos';
import { useArchivos } from '@/components/editor/useArchivos';
import { useLectura } from '@/components/editor/useLectura';
import { useLineas } from '@/components/editor/useLineas';
import { emptyCustomer, emptyItem, erroresDelPedido, totalesDelPedido, yearFromParam } from '@/components/editor/valores';
import { LightColors as StaticColors } from '@/constants/colors';
import { reducedMotion } from '@/constants/motion';
import { canvas, glass, zona } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { OrderConflictError, useData } from '@/contexts/DataContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useOrderActions } from '@/hooks/useOrderActions';
import { useOrderEditLock, type EditLock } from '@/hooks/useOrderEditLock';
import { historyDate, useOrderHistory } from '@/hooks/useOrderHistory';
import { DELIVERY_KEYS, type Customer, type OrderDocument, type OrderFormData, type OrderHistoryEntry, type OrderStatus } from '@/types';
import { formatCurrency, generateId } from '@/utils/calculations';
import { DOC_READ_SUPPORTED } from '@/utils/docread/read';
import { applyReview } from '@/utils/docread/review';
import { guessDocKind, uploadOrderDocument } from '@/utils/orderDocuments';
import { diffOrder, formFingerprint, type ChangeLine } from '@/utils/orderDiff';
import { customerForNewOrder, orderToFormData, type EditSection } from '@/utils/orderForm';
import { statusToSave } from '@/utils/orderStatus';
import { normalizeManualRef, orderRefLabel } from '@/utils/references';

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
  if (exists === false) return <PedidoNoEncontrado />;
  if (!ready || exists === null) return <EditLockScreen lock={lock} onRetry={() => void recheck()} />;
  return <OrderEditor lock={lock} recheckLock={recheck} />;
}

function OrderEditor({ lock, recheckLock }: { lock: EditLock; recheckLock: () => Promise<EditLock> }) {
  const { colors } = useTheme();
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
  const formRef = useRef(formData);
  formRef.current = formData;
  const refCode = useMemo(() => manufacturers.find(m => m.id === formData.manufacturer_id)?.code ?? '', [manufacturers, formData.manufacturer_id]);
  const editingId = editingOrder?.id;

  const lineas = useLineas(setFormData);
  const { pendingDocs, setPendingDocs, fileEntries, attaching, viewKey, setViewKey, panelKey, setPanelKey, panelHidden, setPanelHidden, addPendingDoc, makePending, handleAttach, setFileKind, removeFile } = useArchivos(formData.documents, setFormData);
  const { scan, scanError, setScanError, review, setReview, lastFileRef, handleScanAction, cancelExtraction, retry } = useLectura({ orders, manufacturers, formRef });

  // Resumen de cambios antes de guardar (solo al editar un pedido que ya existe)
  const [changes, setChanges] = useState<ChangeLine[] | null>(null);
  // Dirección de entrega distinta de la de facturación
  const [showDelivery, setShowDelivery] = useState(false);
  // Lo que un bloque tiene abierto va aquí: al girar una tableta los bloques cambian de sitio y empezarían de cero
  const [mfSheetOpen, setMfSheetOpen] = useState(false);
  const [itemsSheet, setItemsSheet] = useState(false);
  const [autofillNote, setAutofillNote] = useState<string | null>(null);
  // Para saber si hay cambios sin guardar: así estaba el formulario al abrirlo
  const initialPrintRef = useRef<string | null>(null);
  const leavingRef = useRef(false);
  const newOrderIdRef = useRef(generateId());
  // Cómo estaba guardado el pedido al abrirlo: si alguien guarda después, se avisa antes de escribir encima
  const baseUpdatedAtRef = useRef<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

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

  const updateCustomer = useCallback((field: keyof Customer, value: string) => {
    setFormData(prev => ({
      ...prev,
      customer: { ...prev.customer, [field]: value },
    }));
  }, []);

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

  // El progreso y los fallos de la lectura salen arriba del todo: se sube hasta ellos, porque el botón puede estar más abajo
  const formScroll = useRef<ScrollView>(null);
  const leyendo = !!scan;
  useEffect(() => {
    if (leyendo || scanError) formScroll.current?.scrollTo({ y: 0, animated: !reducedMotion() });
  }, [leyendo, scanError]);

  const applyReviewToForm = useCallback(() => {
    if (!review) return;
    const { form, summary } = applyReview(formRef.current, review.state);
    setFormData(form);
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
  }, [review, setReview, lastFileRef, makePending, addPendingDoc]);

  const totals = useMemo(() => totalesDelPedido(formData), [formData]);
  // Errores junto a cada campo (se muestran después del primer intento de guardar)
  const [showErrors, setShowErrors] = useState(false);
  const errors = useMemo(() => erroresDelPedido(formData), [formData]);
  const errorCount = Object.keys(errors).length;
  const err = (k: string) => (showErrors ? errors[k] : undefined);

  const { currentUser } = useAuth();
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
  }, [saving, editOrderId, editingOrder, pendingDocs, formData, refCode, updateOrder, addOrder, router, currentUser, recheckLock, copiadoDe, setPendingDocs]);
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

  const archivos = (
    <FormSection
      anchor="archivos"
      title="Archivos del pedido"
      count={fileEntries.length || undefined}
      subtitle="Oferta, proforma, factura o albarán. Se guardan con el pedido al pulsar «Guardar»."
      action={
        canSplit && panelHidden && fileEntries.length > 0 ? (
          <Pressable {...zona(5)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [comunes.addBtn, { backgroundColor: hovered ? colors.primarySoftAlt : colors.primarySoft }]} onPress={() => setPanelHidden(false)} accessibilityRole="button" testID="files-panel-show">
            <Eye size={14} color={colors.primary} />
            <Text style={[comunes.addBtnText, { color: colors.primaryOnTint }]}>Ver al lado</Text>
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

  // Los bloques son los mismos en móvil y en ordenador; solo cambia el orden (abajo)
  const pedido = <BloquePedido formData={formData} setFormData={setFormData} editingId={editingId} onToggleCancel={toggleCancel} err={err} mfSheetOpen={mfSheetOpen} setMfSheetOpen={setMfSheetOpen} />;
  const cliente = <BloqueCliente formData={formData} setFormData={setFormData} updateCustomer={updateCustomer} editingId={editingId} showDelivery={showDelivery} setShowDelivery={setShowDelivery} autofillNote={autofillNote} setAutofillNote={setAutofillNote} />;
  const productos = <BloqueProductos items={formData.items} lineas={lineas} productTable={productTable} cardWide={cardWide} tiny={tiny} err={err} itemsSheet={itemsSheet} setItemsSheet={setItemsSheet} />;
  const envio = <BloqueEnvio formData={formData} setFormData={setFormData} lineas={lineas} />;
  const seguimiento = <BloqueSeguimiento formData={formData} setFormData={setFormData} />;
  const documentos = <BloqueDocumentos customer={formData.customer} updateCustomer={updateCustomer} />;
  const notas = <BloqueNotas notes={formData.notes} onChange={v => setFormData(prev => ({ ...prev, notes: v }))} />;
  const acciones = editingOrder ? (
    <AccionesPedido
      saving={saving}
      busy={actionBusy}
      onDuplicate={() => duplicateThis(editingOrder, { unsaved: dirty })}
      onRemove={() => removeThis(editingOrder, { unsaved: dirty })}
    />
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
          {scan && <LecturaEnCurso scan={scan} onCancel={cancelExtraction} />}
          {scanError && !scan && (
            <LecturaFallida mensaje={scanError} onRetry={lastFileRef.current ? retry : undefined} onPick={() => void handleScanAction()} onClose={() => setScanError(null)} />
          )}
          {bigScanVisible && <BotonLeerDocumento onPress={() => void handleScanAction()} />}

          {lock.status === 'taken' && <AvisoOtroEditando quien={lock.holder} />}
          {(restoredFrom || restoreMissing) && <AvisoRestaurar version={restoredFrom} />}
          {!!copiadoDe && <AvisoMismoCliente referencia={copiadoDe} />}

          <Text style={[styles.legend, { color: colors.textSecondary }]}>
            Los campos con <Text style={{ color: colors.error }}>*</Text> son obligatorios.
          </Text>

          {wideForm ? (
            // Ordenador: cliente y productos a la izquierda; pedido, total y guardar a la derecha (fijos al desplazarse)
            <View style={styles.formCols}>
              <View style={styles.formMain}>
                {archivos}
                {cliente}
                {documentos}
                {notas}
                {productos}
                {envio}
                {seguimiento}
                {acciones}
              </View>
              <View style={[styles.formSide, Platform.OS === 'web' && ({ position: 'sticky', top: 12 } as object)]}>
                {pedido}
                <ResumenTotal totals={totals} shippingCost={formData.shipping_cost}>
                  {!compact && (
                    <View style={{ gap: 8, marginTop: 4 }}>
                      {showErrors && errorCount > 0 && (
                        <Text style={[styles.saveBarError, { color: colors.error }]} accessibilityLiveRegion="assertive">
                          {errorCount === 1 ? 'Falta 1 dato obligatorio' : `Faltan ${errorCount} datos obligatorios`}: están marcados en rojo.
                        </Text>
                      )}
                      {submitButton}
                    </View>
                  )}
                </ResumenTotal>
              </View>
            </View>
          ) : (
            <>
              {pedido}
              {archivos}
              {cliente}
              {productos}
              {envio}
              {seguimiento}
              {documentos}
              {notas}
              <ResumenTotal totals={totals} shippingCost={formData.shipping_cost} />
              {acciones}
            </>
          )}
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
      <ChangesReview visible={!!changes} changes={changes ?? []} saving={saving} onCancel={() => setChanges(null)} onConfirm={() => void persist()} />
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: StaticColors.background,
  },
  legend: { fontSize: 13, marginBottom: 12, paddingHorizontal: 4 },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  splitRow: { flex: 1, flexDirection: 'row' },
  splitPanel: { paddingTop: 16, paddingBottom: 16 },
  formCols: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  formMain: { flex: 1.9, minWidth: 0 },
  formSide: { flex: 1, minWidth: 320, maxWidth: 440 },
  saveBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingHorizontal: 16 },
  saveBarInner: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%', alignSelf: 'center' },
  saveBarLabel: { fontSize: 12 },
  saveBarTotal: { fontSize: 20, fontWeight: '700' as const, fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  saveBarError: { fontSize: 14, fontWeight: '600' as const },
  topBar: { zIndex: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  topBarInner: { width: '100%', alignSelf: 'center', height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  topBtn: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center', borderRadius: 10 },
  topBtnText: { fontSize: 17, letterSpacing: -0.3 },
  topTitleWrap: { position: 'absolute', left: 110, right: 110, alignItems: 'center' },
  topTitleText: { fontSize: 17, fontWeight: '600' as const, letterSpacing: -0.3, textAlign: 'center' },
  topTotal: { fontSize: 12.5, fontVariant: ['tabular-nums'], marginTop: -1 },
  submitBtn: {
    flexDirection: 'row',
    gap: 8,
    borderRadius: 999,
    minHeight: 48,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnCompact: { minHeight: 36, paddingHorizontal: 16 },
  submitBtnText: { color: StaticColors.white, fontSize: 17, fontWeight: '600' as const, letterSpacing: -0.2,
  },
});
