import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ChevronDown, Download, Eye, FileText, Image as ImageIcon, PanelLeftClose, Paperclip, ScanLine, Share, Trash2, X, ZoomIn } from '@/components/icons';
import SelectSheet from '@/components/SelectSheet';
import { useTheme } from '@/contexts/ThemeContext';
import type { ThemeColors } from '@/constants/colors';
import { zona } from '@/constants/theme';
import type { OrderDocKind, OrderDocument } from '@/types';
import { renderPreviews } from '@/utils/docread/read';
import { formatDate } from '@/utils/calculations';
import { DOC_KIND_LABEL, DOC_KIND_ORDER, DOC_KIND_TINT, downloadOrderDocument, formatBytes, isPdfDoc, openOriginal, type PendingDocument } from '@/utils/orderDocuments';

/** Un archivo del pedido: guardado (en el almacenamiento) o añadido ahora y pendiente de guardar */
export interface FileEntry {
  key: string;
  saved?: OrderDocument;
  pending?: PendingDocument;
}

export const fileKey = (e: { saved?: OrderDocument; pending?: PendingDocument }) => (e.saved ? `s:${e.saved.id}` : `p:${e.pending!.id}`);
const nameOf = (e: FileEntry) => e.saved?.name ?? e.pending?.name ?? 'documento';
const kindOf = (e: FileEntry): OrderDocKind => e.saved?.kind ?? e.pending?.kind ?? 'otro';
const mimeOfEntry = (e: FileEntry) => e.saved?.mime ?? e.pending?.mime ?? '';

type Rendered = { previews: string[]; aspects: number[]; totalPages: number };
const renderCache = new Map<string, Promise<Rendered>>();

async function blobOf(e: FileEntry): Promise<Blob> {
  if (e.pending) return e.pending.blob;
  return downloadOrderDocument(e.saved!.path);
}

function loadRendered(e: FileEntry): Promise<Rendered> {
  if (e.pending?.previews?.length) {
    return Promise.resolve({ previews: e.pending.previews, aspects: e.pending.aspects ?? [], totalPages: e.pending.previews.length });
  }
  const key = e.saved ? `s:${e.saved.path}` : `p:${e.pending!.id}`;
  if (!renderCache.has(key)) {
    const p = (async () => renderPreviews(await blobOf(e)))();
    p.catch(() => renderCache.delete(key));
    renderCache.set(key, p);
  }
  return renderCache.get(key)!;
}

/** Páginas dibujadas de un archivo (se cargan una vez y se recuerdan) */
function useRendered(e: FileEntry | null) {
  const [state, setState] = useState<{ key: string; data?: Rendered; error?: string } | null>(null);
  const key = e ? e.key + (e.saved?.path ?? '') : '';
  useEffect(() => {
    if (!e) return;
    let alive = true;
    setState(prev => (prev?.key === key ? prev : { key }));
    loadRendered(e).then(
      data => alive && setState({ key, data }),
      err => alive && setState({ key, error: (err as Error)?.message || 'No se pudo abrir el archivo.' }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state : { key };
}

/** ¿Puede este equipo enviar archivos con su menú de compartir (WhatsApp, correo, imprimir…)? */
function puedeCompartir(e: FileEntry | null): boolean {
  if (Platform.OS !== 'web' || !e?.pending || typeof navigator === 'undefined' || !navigator.canShare) return false;
  return navigator.canShare({ files: [new File([e.pending.blob], nameOf(e), { type: mimeOfEntry(e) })] });
}
async function compartir(e: FileEntry) {
  try {
    await navigator.share({ files: [new File([e.pending!.blob], nameOf(e), { type: mimeOfEntry(e) })], title: nameOf(e) });
  } catch {
    // se ha cerrado el menú sin elegir nada
  }
}

async function download(e: FileEntry) {
  try {
    await openOriginal(await blobOf(e), nameOf(e));
  } catch {
    // el aviso lo da el visor si no se puede abrir
  }
}

// ------------------------------------------------------------------ lista de archivos (dentro del editor)

interface ListProps {
  entries: FileEntry[];
  onKind: (key: string, kind: OrderDocKind) => void;
  onRemove: (key: string) => void;
  /** Ver un archivo: en el panel lateral (si está) o a pantalla completa */
  onView: (key: string) => void;
  onAttach: () => void;
  /** Leer un documento y rellenar con él el pedido (no se da si ya hay otro botón para eso a la vista) */
  onRead?: () => void;
  busy?: boolean;
}

export function FilesList({ entries, onKind, onRemove, onView, onAttach, onRead, busy }: ListProps) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [kindSheet, setKindSheet] = useState<string | null>(null);
  const current = entries.find(e => e.key === kindSheet);

  return (
    // 12 px debajo, como los campos de las otras tarjetas del editor: así acaban todas a la misma distancia del borde
    <View style={{ gap: 12, paddingBottom: 12 }}>
      {entries.length === 0 ? (
        <Text style={s.muted}>Todavía no hay archivos. Guarda aquí la oferta, la proforma, la factura o el albarán: se verán siempre junto al pedido.</Text>
      ) : (
        <View style={s.grid}>
          {entries.map(e => (
            <FileCard
              key={e.key}
              entry={e}
              onKind={() => setKindSheet(e.key)}
              onRemove={() => onRemove(e.key)}
              onView={() => onView(e.key)}
            />
          ))}
        </View>
      )}
      <View style={s.actions}>
        {!!onRead && (
          <Pressable onPress={onRead} disabled={busy} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.actionBtn, { backgroundColor: hovered ? colors.primarySoftAlt : colors.primarySoft, opacity: busy ? 0.5 : 1 }]} accessibilityRole="button" testID="files-read">
            <ScanLine size={17} color={colors.primary} />
            <Text style={[s.actionText, { color: colors.primaryOnTint }]}>Leer documento y rellenar</Text>
          </Pressable>
        )}
        <Pressable onPress={onAttach} disabled={busy} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.actionBtn, { backgroundColor: hovered ? colors.fill : colors.surface, borderWidth: 1, borderColor: colors.border, opacity: busy ? 0.5 : 1 }]} accessibilityRole="button" testID="files-attach">
          <Paperclip size={17} color={colors.text} />
          <Text style={[s.actionText, { color: colors.text }]}>Adjuntar archivo</Text>
        </Pressable>
      </View>
      <SelectSheet
        visible={!!current}
        title={current ? `¿Qué es «${nameOf(current)}»?` : 'Tipo de documento'}
        options={DOC_KIND_ORDER.map(k => ({ value: k, label: DOC_KIND_LABEL[k] }))}
        selected={current ? kindOf(current) : undefined}
        onSelect={k => current && onKind(current.key, k as OrderDocKind)}
        onClose={() => setKindSheet(null)}
      />
    </View>
  );
}

/** Archivos del pedido en la ficha: solo para ver y descargar (no se pueden quitar ni cambiar desde ahí) */
export function FilesGrid({ entries, onView }: { entries: FileEntry[]; onView: (key: string) => void }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={s.grid}>
      {entries.map(e => (
        <FileCard key={e.key} entry={e} onView={() => onView(e.key)} />
      ))}
    </View>
  );
}

/** Tarjeta de un archivo. Sin `onKind` ni `onRemove` es solo para ver (ficha del pedido). */
function FileCard({ entry, onKind, onRemove, onView }: { entry: FileEntry; onKind?: () => void; onRemove?: () => void; onView: () => void }) {
  const { colors, isDark } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const r = useRendered(entry);
  const kind = kindOf(entry);
  const tint = DOC_KIND_TINT[kind];
  const pdf = isPdfDoc({ mime: mimeOfEntry(entry), name: nameOf(entry) });
  const size = entry.saved?.size ?? entry.pending?.size ?? 0;
  const original = entry.saved?.original_size ?? entry.pending?.original_size;
  const sizeText = original ? `${formatBytes(size)} (reducido de ${formatBytes(original)})` : formatBytes(size);
  const meta = entry.pending
    ? ['Nuevo · se guarda al pulsar «Guardar»', sizeText]
    : [sizeText, entry.saved?.uploaded_at ? formatDate(entry.saved.uploaded_at) : '', entry.saved?.uploaded_by ?? ''];
  const thumb = r.data?.previews[0];
  return (
    <View style={[s.card, { borderColor: entry.pending ? colors.primary + '66' : colors.border, backgroundColor: colors.surface }]} testID={`file-card-${entry.key}`}>
      <Pressable onPress={onView} style={[s.thumb, { backgroundColor: isDark ? '#000' : '#E5E5EA' }]} accessibilityRole="imagebutton" accessibilityLabel={`Ver ${nameOf(entry)}`}>
        {thumb ? (
          <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : r.error ? (
          pdf ? <FileText size={22} color={colors.textTertiary} /> : <ImageIcon size={22} color={colors.textTertiary} />
        ) : (
          <ActivityIndicator size="small" color={colors.textSecondary} />
        )}
        {pdf && (
          <View style={s.pdfBadge} pointerEvents="none" testID={`file-pdf-badge-${entry.key}`}>
            <Text style={s.pdfBadgeText}>PDF</Text>
          </View>
        )}
      </Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        {onKind ? (
          <Pressable onPress={onKind} {...zona(6)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.kind, { backgroundColor: hovered ? colors.surfaceAlt : colors.fill }]} accessibilityRole="button" accessibilityLabel={`Tipo: ${DOC_KIND_LABEL[kind]}. Cambiar`} testID={`file-kind-${entry.key}`}>
            <View style={[s.tabDot, { backgroundColor: tint }]} />
            <Text style={[s.kindText, { color: colors.text }]} numberOfLines={1}>{DOC_KIND_LABEL[kind]}</Text>
            <ChevronDown size={13} color={colors.text} />
          </Pressable>
        ) : (
          <View style={[s.kind, { backgroundColor: colors.fill }]} testID={`file-kind-${entry.key}`}>
            <View style={[s.tabDot, { backgroundColor: tint }]} />
            <Text style={[s.kindText, { color: colors.text }]} numberOfLines={1}>{DOC_KIND_LABEL[kind]}</Text>
          </View>
        )}
        <Text style={s.name} numberOfLines={2} selectable>{nameOf(entry)}</Text>
        <Text style={s.meta} numberOfLines={2}>{meta.filter(Boolean).join(' · ')}</Text>
        <View style={s.cardBtns}>
          <Pressable onPress={onView} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.cardBtn, hovered && { backgroundColor: colors.fill }]} accessibilityRole="button" testID={`file-view-${entry.key}`}>
            <Eye size={15} color={colors.primary} />
            <Text style={[s.cardBtnText, { color: colors.primary }]}>Ver</Text>
          </Pressable>
          {Platform.OS === 'web' && (
            <Pressable onPress={() => void download(entry)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.cardBtn, hovered && { backgroundColor: colors.fill }]} accessibilityRole="button" accessibilityLabel={`Descargar ${nameOf(entry)}`}>
              <Download size={15} color={colors.primary} />
              <Text style={[s.cardBtnText, { color: colors.primary }]}>Descargar</Text>
            </Pressable>
          )}
          {!!onRemove && (
            <Pressable onPress={onRemove} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.cardBtn, hovered && { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar ${nameOf(entry)} del pedido`} testID={`file-remove-${entry.key}`}>
              <Trash2 size={15} color={colors.error} />
              <Text style={[s.cardBtnText, { color: colors.error }]}>Quitar</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ páginas de un archivo

function Pages({ entry, width, onZoom }: { entry: FileEntry; width: number; onZoom?: (page: number) => void }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const r = useRendered(entry);
  if (r.error) {
    return (
      <View style={s.pagesMsg}>
        <Text style={[s.muted, { textAlign: 'center' }]}>{r.error}</Text>
        {Platform.OS === 'web' && (
          <Pressable onPress={() => void download(entry)} style={[s.cardBtn, { alignSelf: 'center' }]} accessibilityRole="button">
            <Download size={15} color={colors.primary} />
            <Text style={[s.cardBtnText, { color: colors.primary }]}>Descargar el archivo</Text>
          </Pressable>
        )}
      </View>
    );
  }
  if (!r.data) {
    return (
      <View style={s.pagesMsg}>
        <ActivityIndicator color={colors.textSecondary} />
        <Text style={s.muted}>Abriendo el documento…</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 12, alignItems: 'center' }}>
      {r.data.previews.map((src, i) => (
        <Pressable key={i} onPress={onZoom ? () => onZoom(i) : undefined} disabled={!onZoom} accessibilityRole={onZoom ? 'imagebutton' : 'image'} accessibilityLabel={`Página ${i + 1} de ${nameOf(entry)}`} testID={`doc-page-${i}`}>
          <Image source={{ uri: src }} style={{ width, aspectRatio: r.data!.aspects[i] || 0.707, backgroundColor: '#fff', borderRadius: 6 }} resizeMode="contain" />
          {onZoom && (
            <View style={s.zoomTag}>
              <ZoomIn size={13} color="#fff" />
              <Text style={s.zoomText}>{i + 1}</Text>
            </View>
          )}
        </Pressable>
      ))}
      {r.data.totalPages > r.data.previews.length && (
        <Text style={s.muted}>{`Se muestran ${r.data.previews.length} de ${r.data.totalPages} páginas. Descarga el archivo para verlo entero.`}</Text>
      )}
    </View>
  );
}

// ------------------------------------------------------------------ visor a pantalla completa

/** `titulo`: lo que se lee encima del nombre (si no, el tipo de archivo). `enviar`: botón para compartirlo, si el equipo puede. */
export function FileViewerModal({ entry, onClose, titulo, enviar }: { entry: FileEntry | null; onClose: () => void; titulo?: string; enviar?: boolean }) {
  const { width } = useWindowDimensions();
  const conTexto = width >= 600;
  const compartible = useMemo(() => !!enviar && puedeCompartir(entry), [enviar, entry]);
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Modal visible={!!entry} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.modalBg}>
        {entry && (
          <>
            <View style={s.modalHead}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.modalKind}>{titulo ?? DOC_KIND_LABEL[kindOf(entry)]}</Text>
                <Text style={s.modalName} numberOfLines={1}>{nameOf(entry)}</Text>
              </View>
              {compartible && (
                <Pressable onPress={() => void compartir(entry)} style={[s.modalBtn, conTexto && s.modalBtnText]} accessibilityRole="button" accessibilityLabel="Enviar el archivo" testID="file-viewer-share">
                  <Share size={19} color="#fff" />
                  {conTexto && <Text style={s.modalBtnLabel}>Enviar</Text>}
                </Pressable>
              )}
              {Platform.OS === 'web' && (
                <Pressable onPress={() => void download(entry)} style={[s.modalBtn, conTexto && s.modalBtnText]} accessibilityRole="button" accessibilityLabel="Descargar el archivo" testID="file-viewer-download">
                  <Download size={19} color="#fff" />
                  {conTexto && <Text style={s.modalBtnLabel}>Descargar</Text>}
                </Pressable>
              )}
              <Pressable onPress={onClose} style={s.modalBtn} accessibilityRole="button" accessibilityLabel="Cerrar" testID="file-viewer-close">
                <X size={20} color="#fff" />
              </Pressable>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
              <Pages entry={entry} width={Math.min(width - 32, 1000)} />
            </ScrollView>
          </>
        )}
      </View>
    </Modal>
  );
}

// ------------------------------------------------------------------ panel lateral (ordenador): el documento a la vista mientras se edita

interface PanelProps {
  entries: FileEntry[];
  activeKey: string | null;
  onSelect: (key: string) => void;
  onHide: () => void;
  width: number;
}

export function FilesPanel({ entries, activeKey, onSelect, onHide, width }: PanelProps) {
  const { colors, isDark } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const active = entries.find(e => e.key === activeKey) ?? entries[0];
  const [zoom, setZoom] = useState(false);
  if (!active) return null;
  return (
    <View style={[s.panel, { width, flex: 1, backgroundColor: colors.surface, borderColor: colors.border }]} testID="files-panel">
      <View style={s.panelHead}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
          {entries.map(e => {
            const on = e.key === active.key;
            const tint = DOC_KIND_TINT[kindOf(e)];
            return (
              <Pressable key={e.key} onPress={() => onSelect(e.key)} {...zona(5)} style={[s.tab, on ? { backgroundColor: colors.fill, borderColor: 'transparent' } : { borderColor: colors.divider }]} accessibilityRole="tab" aria-selected={on} testID={`files-tab-${e.key}`}>
                <View style={[s.tabDot, { backgroundColor: tint }]} />
                <Text style={[s.tabText, { color: colors.text }, on && { fontWeight: '700' }]} numberOfLines={1}>{DOC_KIND_LABEL[kindOf(e)]}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Pressable onPress={onHide} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.panelBtn, hovered && { backgroundColor: colors.fill }]} accessibilityRole="button" accessibilityLabel="Ocultar el documento" testID="files-panel-hide">
          <PanelLeftClose size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
      <Text style={s.panelName} numberOfLines={1}>{nameOf(active)}{active.pending ? ' · sin guardar' : ''}</Text>
      <ScrollView style={[s.panelPages, { backgroundColor: isDark ? '#000' : '#E5E5EA' }]} contentContainerStyle={{ padding: 12 }}>
        <Pages entry={active} width={width - 24 - 2} onZoom={() => setZoom(true)} />
      </ScrollView>
      <FileViewerModal entry={zoom ? active : null} onClose={() => setZoom(false)} />
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    muted: { fontSize: 13.5, color: c.textSecondary, lineHeight: 19 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    card: { flexGrow: 1, flexBasis: 300, minWidth: 0, maxWidth: '100%', flexDirection: 'row', gap: 12, padding: 10, borderRadius: 14, borderWidth: 1 },
    thumb: { width: 64, height: 86, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border },
    // tipo de documento: gris con un punto de su color, como los estados
    kind: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 11, minHeight: 32 },
    kindText: { fontSize: 13, fontWeight: '600' },
    name: { fontSize: 14.5, fontWeight: '600', color: c.text },
    meta: { fontSize: 12.5, color: c.textSecondary },
    cardBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, marginLeft: -8 },
    // 44 px de alto: fáciles de pulsar con el dedo
    cardBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 10, borderRadius: 10 },
    // Sello «PDF» sobre la miniatura: una primera página casi en blanco también se reconoce como PDF
    pdfBadge: { position: 'absolute', left: 4, bottom: 4, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, backgroundColor: '#C42B1C' },
    pdfBadgeText: { fontSize: 12, lineHeight: 15, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.2 },
    cardBtnText: { fontSize: 13.5, fontWeight: '700' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 12 },
    actionText: { fontSize: 15, fontWeight: '700' },
    pagesMsg: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 40, paddingHorizontal: 16 },
    zoomTag: { position: 'absolute', right: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
    zoomText: { color: '#fff', fontSize: 12, fontWeight: '700' },
    modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
    modalHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
    modalKind: { color: 'rgba(255,255,255,0.7)', fontSize: 12.5, fontWeight: '700' },
    modalName: { color: '#fff', fontSize: 16, fontWeight: '700' },
    modalBtnText: { width: 'auto', flexDirection: 'row', gap: 7, paddingHorizontal: 16 },
    modalBtnLabel: { color: '#fff', fontSize: 15, fontWeight: '600' },
    modalBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
    panel: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
    panelHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 6 },
    panelBtn: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    panelName: { fontSize: 13, color: c.textSecondary, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8 },
    panelPages: { flex: 1 },
    tab: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1, maxWidth: 200 },
    tabDot: { width: 8, height: 8, borderRadius: 4 },
    tabText: { fontSize: 13, fontWeight: '600' },
  });
}
