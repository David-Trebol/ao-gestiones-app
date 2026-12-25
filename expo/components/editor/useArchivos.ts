import { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import type { OrderDocKind, OrderDocument } from '@/types';
import { generateId } from '@/utils/calculations';
import { DOC_ACCEPT, DOC_MAX_BYTES, guessDocKind, mimeOf, prepareForUpload, type PendingDocument } from '@/utils/orderDocuments';
import type { FileEntry } from './OrderFiles';
import type { SetFormData } from './valores';

/** Archivos del pedido en el editor: los ya guardados y los nuevos, que se suben al pulsar «Guardar» */
export function useArchivos(documents: OrderDocument[] | undefined, setFormData: SetFormData) {
  const [pendingDocs, setPendingDocs] = useState<PendingDocument[]>([]);
  /** El que se ve en la ventana del visor y el que se ve al lado del formulario (pantallas anchas) */
  const [viewKey, setViewKey] = useState<string | null>(null);
  const [panelKey, setPanelKey] = useState<string | null>(null);
  const [panelHidden, setPanelHidden] = useState(false);
  const [attaching, setAttaching] = useState(false);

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
      ...(documents ?? []).map(d => ({ key: `s:${d.id}`, saved: d })),
      ...pendingDocs.map(d => ({ key: `p:${d.id}`, pending: d })),
    ],
    [documents, pendingDocs],
  );

  const setFileKind = useCallback((key: string, kind: OrderDocKind) => {
    const id = key.slice(2);
    if (key.startsWith('s:')) setFormData(prev => ({ ...prev, documents: (prev.documents ?? []).map(d => (d.id === id ? { ...d, kind } : d)) }));
    else setPendingDocs(prev => prev.map(d => (d.id === id ? { ...d, kind } : d)));
  }, [setFormData]);

  const removeFile = useCallback((key: string) => {
    const id = key.slice(2);
    if (key.startsWith('s:')) setFormData(prev => ({ ...prev, documents: (prev.documents ?? []).filter(d => d.id !== id) }));
    else setPendingDocs(prev => prev.filter(d => d.id !== id));
    setViewKey(k => (k === key ? null : k));
  }, [setFormData]);

  return { pendingDocs, setPendingDocs, fileEntries, attaching, viewKey, setViewKey, panelKey, setPanelKey, panelHidden, setPanelHidden, addPendingDoc, makePending, handleAttach, setFileKind, removeFile };
}
