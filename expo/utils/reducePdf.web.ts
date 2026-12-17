import { getPdfJs, pdfOpenOptions } from '@/utils/docread/read';
import { pdfFromJpegs, type JpegPage } from '@/utils/pdfFromJpegs';

/** PDF con más páginas: se guarda tal cual (reducirlo tardaría demasiado en un móvil) */
const MAX_PAGES = 40;
/** Lado largo de cada página en píxeles: un A4 queda a unos 140 ppp, legible y ligero */
const LONG_SIDE_PX = 1600;
const JPEG_QUALITY = 0.7;

/**
 * Rehace un PDF pesado (escaneado o con fotos) con cada página como una imagen JPEG más ligera,
 * al mismo tamaño de página. Todo ocurre en el navegador (PDF.js), sin servicios externos.
 * El texto deja de poder seleccionarse. Devuelve null si el PDF no se puede abrir o es muy largo.
 */
export async function reducePdf(blob: Blob, onPage?: (page: number, total: number) => void): Promise<Blob | null> {
  const pdfjsLib = await getPdfJs();
  // En PDF.js 6 el documento ya no tiene destroy(): se cierra con su tarea de carga
  const task = pdfjsLib.getDocument(pdfOpenOptions(new Uint8Array(await blob.arrayBuffer())));
  const close = () => { task.destroy().catch(() => {}); };
  let pdf: any;
  try {
    pdf = await task.promise;
  } catch {
    close();
    return null;
  }
  try {
    if (pdf.numPages > MAX_PAGES) return null;
    const pages: JpegPage[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      onPage?.(n, pdf.numPages);
      const page = await pdf.getPage(n);
      const real = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, LONG_SIDE_PX / Math.max(real.width, real.height)) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const jpeg = await new Promise<Blob | null>(res => canvas.toBlob(b => res(b), 'image/jpeg', JPEG_QUALITY));
      const widthPx = canvas.width;
      const heightPx = canvas.height;
      // libera la memoria del lienzo antes de la siguiente página
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
      if (!jpeg) return null;
      pages.push({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), widthPx, heightPx, widthPt: real.width, heightPt: real.height });
    }
    const bytes = pdfFromJpegs(pages);
    return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  } catch {
    return null;
  } finally {
    close();
  }
}
