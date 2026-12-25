import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import type { Manufacturer, Order, OrderFormData } from '@/types';
import { DocReadError, readDocument, releaseReader, type ReadInput } from '@/utils/docread/read';
import { buildReview, type ReviewState } from '@/utils/docread/review';
import type { ParsedDoc, ReadResult } from '@/utils/docread/types';

export type Lectura = { step: string; fraction?: number; fileName: string };

/** Lectura de un PDF o una foto en el propio navegador: progreso, fallo y pantalla de revisión (no toca el formulario) */
export function useLectura({ orders, manufacturers, formRef }: { orders: Order[]; manufacturers: Manufacturer[]; formRef: RefObject<OrderFormData> }) {
  const [scan, setScan] = useState<Lectura | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [review, setReview] = useState<{ read: ReadResult; doc: ParsedDoc; state: ReviewState; fileName: string } | null>(null);
  const scanSignalRef = useRef<{ aborted: boolean }>({ aborted: false });
  const lastFileRef = useRef<ReadInput | null>(null);

  // Liberar el lector (memoria del OCR) al salir del formulario
  useEffect(() => () => {
    scanSignalRef.current.aborted = true;
    void releaseReader();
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
  }, [orders, manufacturers, formRef]);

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

  /** Vuelve a leer el último archivo elegido */
  const retry = useCallback(() => {
    if (lastFileRef.current) void startRead(lastFileRef.current);
  }, [startRead]);

  return { scan, scanError, setScanError, review, setReview, lastFileRef, handleScanAction, cancelExtraction, retry };
}
