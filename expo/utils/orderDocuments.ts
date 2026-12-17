/**
 * Archivos de cada pedido (proforma, factura, albarán…) guardados en el almacenamiento privado
 * «order-documents» de Supabase. Solo los usuarios activos de la app pueden verlos y subirlos;
 * desde la app no se sobrescriben ni se borran (quitar un archivo del pedido solo lo desvincula).
 */
import { Platform } from 'react-native';
import { supabase, describeError } from '@/lib/supabase';
import { reducePdf } from '@/utils/reducePdf';
import type { OrderDocKind, OrderDocument } from '@/types';

export const DOCS_BUCKET = 'order-documents';
/** Igual que el límite del almacenamiento y del lector */
export const DOC_MAX_BYTES = 25 * 1024 * 1024;
/** Tipos que admite el almacenamiento */
export const DOC_ACCEPT = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

export const DOC_KIND_ORDER: OrderDocKind[] = ['proforma', 'oferta', 'pedido', 'factura', 'albaran', 'otro'];
export const DOC_KIND_LABEL: Record<OrderDocKind, string> = {
  proforma: 'Proforma',
  oferta: 'Oferta',
  pedido: 'Pedido del cliente',
  factura: 'Factura',
  albaran: 'Albarán / recibo',
  otro: 'Otro',
};
/** Un color por tipo, para distinguirlos de un vistazo */
export const DOC_KIND_TINT: Record<OrderDocKind, string> = {
  proforma: '#FF8718',
  oferta: '#7B5CC4',
  pedido: '#2F6FED',
  factura: '#22A447',
  albaran: '#0F8B8D',
  otro: '#8E8E93',
};

/** Archivo añadido en el editor que todavía no se ha subido (se sube al pulsar «Guardar») */
export interface PendingDocument {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: OrderDocKind;
  blob: Blob;
  /** páginas ya dibujadas por el lector (si el archivo se leyó), para no repetir el trabajo */
  previews?: string[];
  aspects?: number[];
  /** si ya se subió en un intento de guardar que falló después, no se vuelve a subir */
  uploaded?: OrderDocument;
  /** tamaño del archivo elegido, si se guarda reducido */
  original_size?: number;
}

/** Nombre de archivo seguro para la ruta del almacenamiento (sin acentos ni símbolos raros) */
export function safeFileName(name: string): string {
  const clean = (name || 'documento')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  const m = clean.match(/^(.*?)(\.[A-Za-z0-9]{1,5})?$/);
  const base = (m?.[1] || 'documento').slice(0, 80);
  return `${base}${(m?.[2] || '').toLowerCase()}`;
}

/** Tipo probable a partir del nombre del archivo o de lo que detectó el lector */
export function guessDocKind(name: string, detected?: string): OrderDocKind {
  switch (detected) {
    case 'proforma':
    case 'oferta':
    case 'factura':
    case 'albaran':
    case 'pedido':
      return detected;
    case 'confirmacion':
      return 'pedido';
  }
  const n = (name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/proforma|pro-forma/.test(n)) return 'proforma';
  if (/factura|invoice|fra[-_ ]?\d/.test(n)) return 'factura';
  if (/albaran|recibo|delivery|entrega/.test(n)) return 'albaran';
  if (/oferta|presupuesto|quote|cotizacion/.test(n)) return 'oferta';
  if (/pedido|order|\bpo\b/.test(n)) return 'pedido';
  return 'otro';
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
}

export function isPdfDoc(d: { mime?: string; name?: string }): boolean {
  return (d.mime || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(d.name || '');
}

/** Tipo MIME fiable (algunos navegadores no lo dan al elegir el archivo) */
export function mimeOf(blob: Blob, name: string, given?: string): string {
  const t = (given || blob.type || '').toLowerCase();
  if (t) return t === 'image/jpg' ? 'image/jpeg' : t;
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  return ext === 'pdf' ? 'application/pdf'
    : ext === 'png' ? 'image/png'
    : ext === 'webp' ? 'image/webp'
    : ext === 'gif' ? 'image/gif'
    : ext === 'heic' ? 'image/heic'
    : ext === 'heif' ? 'image/heif'
    : 'image/jpeg';
}

/** A partir de este tamaño se intenta guardar el archivo reducido */
export const REDUCE_FROM_BYTES = 600 * 1024;
/** Fotos: lado largo máximo y calidad JPEG (un A4 fotografiado sigue leyéndose bien) */
const PHOTO_MAX_SIDE = 1800;
const PHOTO_QUALITY = 0.72;

export interface PreparedFile {
  blob: Blob;
  name: string;
  mime: string;
  /** tamaño original, solo si se ha guardado reducido */
  originalSize?: number;
}

/**
 * Para que quepan miles de archivos, se guardan reducidos (decisión del propietario, 17/12/2026):
 * - Fotos de más de 600 KB o de más de 1.800 px: JPEG de 1.800 px de lado largo y calidad 0,72.
 * - PDF de más de 600 KB (escaneados o con fotos): cada página pasa a ser una imagen JPEG de
 *   1.600 px; solo se usa si ahorra al menos un 40 %. Los PDF ligeros (la mayoría de facturas
 *   digitales) se guardan tal cual y conservan su texto.
 * Todo se hace en el navegador. Si algo falla o no ahorra, se guarda el original.
 */
export async function prepareForUpload(blob: Blob, name: string, mime: string): Promise<PreparedFile> {
  if (Platform.OS !== 'web') return { blob, name, mime };
  if (mime === 'application/pdf') {
    if (blob.size <= REDUCE_FROM_BYTES) return { blob, name, mime };
    const reduced = await reducePdf(blob).catch(() => null);
    if (reduced && reduced.size <= blob.size * 0.6) return { blob: reduced, name, mime, originalSize: blob.size };
    return { blob, name, mime };
  }
  if (!mime.startsWith('image/') || mime === 'image/gif') return { blob, name, mime };
  try {
    const url = URL.createObjectURL(blob);
    // Si el navegador no sabe abrirla (p. ej. HEIC en Chrome), se sube tal cual
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('imagen'));
      el.src = url;
    }).finally(() => URL.revokeObjectURL(url));
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    if (blob.size <= REDUCE_FROM_BYTES && long <= PHOTO_MAX_SIDE && mime !== 'image/heic' && mime !== 'image/heif') return { blob, name, mime };
    const scale = Math.min(1, PHOTO_MAX_SIDE / long);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    if (!ctx) return { blob, name, mime };
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>(res => c.toBlob(b => res(b), 'image/jpeg', PHOTO_QUALITY));
    c.width = 0;
    c.height = 0;
    if (!out || out.size >= blob.size) return { blob, name, mime };
    return { blob: out, name: name.replace(/\.[A-Za-z0-9]{1,5}$/, '') + '.jpg', mime: 'image/jpeg', originalSize: blob.size };
  } catch {
    return { blob, name, mime };
  }
}

/** Sube un archivo del pedido y devuelve cómo queda apuntado en el pedido */
export async function uploadOrderDocument(orderId: string, doc: PendingDocument, uploadedBy?: string): Promise<OrderDocument> {
  if (doc.uploaded) return doc.uploaded;
  const path = `${orderId}/${doc.id}-${safeFileName(doc.name)}`;
  const { error } = await supabase.storage.from(DOCS_BUCKET).upload(path, doc.blob, { contentType: doc.mime || 'application/octet-stream', upsert: false });
  if (error) throw new Error(`No se pudo subir «${doc.name}»: ${describeError(error)}`);
  return {
    id: doc.id,
    name: doc.name,
    path,
    mime: doc.mime,
    size: doc.size,
    kind: doc.kind,
    uploaded_at: new Date().toISOString(),
    ...(uploadedBy ? { uploaded_by: uploadedBy } : {}),
    ...(doc.original_size ? { original_size: doc.original_size } : {}),
  };
}

const blobCache = new Map<string, Promise<Blob>>();

/** Olvida los archivos ya abiertos (al cerrar sesión) */
export function clearDocumentCache(): void {
  blobCache.clear();
}

/** Descarga un archivo guardado (se recuerda en memoria mientras la página esté abierta; nunca en el disco) */
export function downloadOrderDocument(path: string): Promise<Blob> {
  if (!blobCache.has(path)) {
    const p = (async () => {
      const { data, error } = await supabase.storage.from(DOCS_BUCKET).download(path);
      if (error || !data) throw new Error(`No se pudo abrir el archivo: ${describeError(error)}`);
      return data;
    })();
    p.catch(() => blobCache.delete(path));
    blobCache.set(path, p);
  }
  return blobCache.get(path)!;
}

/** Abre o descarga el archivo original en una pestaña nueva (solo web) */
export async function openOriginal(blob: Blob, name: string): Promise<void> {
  if (Platform.OS !== 'web') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name || 'documento';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
