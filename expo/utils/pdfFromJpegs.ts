/** Una página hecha con una sola imagen JPEG */
export interface JpegPage {
  jpeg: Uint8Array;
  /** tamaño de la imagen en píxeles */
  widthPx: number;
  heightPx: number;
  /** tamaño de la página en puntos (1/72 de pulgada), el mismo que tenía el original */
  widthPt: number;
  heightPt: number;
}

/**
 * Crea un PDF sencillo (versión 1.4) con una imagen JPEG por página, al tamaño real de la página.
 * Sin librerías externas: cada página son tres objetos (la página, la orden «dibuja la imagen a
 * toda la página» y la imagen), más el catálogo, la lista de páginas y la tabla de posiciones.
 */
export function pdfFromJpegs(pages: JpegPage[]): Uint8Array {
  if (!pages.length) throw new Error('Un PDF necesita al menos una página');
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (b: Uint8Array | string) => {
    const u = typeof b === 'string' ? enc.encode(b) : b;
    parts.push(u);
    pos += u.length;
  };
  const num = (n: number) => String(Math.round(n * 100) / 100);
  const open = (k: number) => {
    offsets[k] = pos;
    push(`${k} 0 obj\n`);
  };
  const pageObj = (i: number) => 3 + i * 3;

  // Cabecera; la segunda línea (bytes altos) indica a los programas que el archivo lleva datos binarios
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  open(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  open(2);
  push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);
  pages.forEach((p, i) => {
    const po = pageObj(i);
    const w = num(p.widthPt);
    const h = num(p.heightPt);
    open(po);
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${po + 2} 0 R >> >> /Contents ${po + 1} 0 R >>\nendobj\n`);
    const draw = `q\n${w} 0 0 ${h} 0 0 cm\n/Im0 Do\nQ\n`;
    open(po + 1);
    push(`<< /Length ${enc.encode(draw).length} >>\nstream\n${draw}endstream\nendobj\n`);
    open(po + 2);
    push(`<< /Type /XObject /Subtype /Image /Width ${Math.round(p.widthPx)} /Height ${Math.round(p.heightPx)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
    push(p.jpeg);
    push('\nendstream\nendobj\n');
  });
  const size = 3 + pages.length * 3;
  const xref = pos;
  let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let k = 1; k < size; k++) table += `${String(offsets[k]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(pos);
  let at = 0;
  for (const b of parts) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}
