/**
 * Crea un PDF sencillo con texto, líneas y, si se da, una imagen JPEG. Sin librerías externas.
 * Usa las letras que todo lector de PDF trae (Helvetica normal y negrita), así que no hay que incluir ninguna.
 * Medidas en puntos (1/72 de pulgada); aquí `y` se cuenta desde arriba de la página.
 */
export type Align = 'left' | 'right';
export interface TextStyle {
  size?: number;
  bold?: boolean;
  /** Color #RRGGBB */
  color?: string;
  align?: Align;
}
export interface PdfImage {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
}

/** Anchos (milésimas del tamaño de letra) de los caracteres 32–126 */
const W_REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const W_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

/** Caracteres de más que admite la letra: su código y su ancho en normal y en negrita */
const EXTRA: Record<string, [number, number, number]> = {
  '€': [0x80, 556, 556], '‚': [0x82, 222, 278], '„': [0x84, 333, 500], '…': [0x85, 1000, 1000], 'Œ': [0x8c, 1000, 1000],
  '‘': [0x91, 222, 278], '’': [0x92, 222, 278], '“': [0x93, 333, 500], '”': [0x94, 333, 500], '•': [0x95, 350, 350],
  '–': [0x96, 556, 556], '—': [0x97, 1000, 1000], '™': [0x99, 1000, 1000], 'œ': [0x9c, 944, 944],
  '¡': [0xa1, 333, 333], '£': [0xa3, 556, 556], '©': [0xa9, 737, 737], 'ª': [0xaa, 370, 370], '«': [0xab, 556, 556], '®': [0xae, 737, 737],
  '°': [0xb0, 400, 400], '±': [0xb1, 584, 584], '²': [0xb2, 333, 333], '³': [0xb3, 333, 333], 'µ': [0xb5, 556, 611], '·': [0xb7, 278, 278],
  'º': [0xba, 365, 365], '»': [0xbb, 556, 556], '¼': [0xbc, 834, 834], '½': [0xbd, 834, 834], '¾': [0xbe, 834, 834], '¿': [0xbf, 611, 611],
  'Æ': [0xc6, 1000, 1000], '×': [0xd7, 584, 584], 'Ø': [0xd8, 778, 778], 'ß': [0xdf, 611, 611], 'æ': [0xe6, 889, 889], '÷': [0xf7, 584, 584], 'ø': [0xf8, 611, 611],
};
/** Símbolos de medidas y otros que la letra no tiene, por lo más parecido */
const SWAP: Record<string, string> = { '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ', '\u2002': ' ', '\t': ' ', '−': '-', '‐': '-', '‑': '-', '″': '"', '′': "'", 'Ω': 'Ohm', 'μ': 'µ', '≤': '<=', '≥': '>=', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ı': 'i' };

interface Glyph { code: number; w: [number, number] }
const cache = new Map<string, Glyph[]>();
const ascii = (code: number): Glyph => ({ code, w: [W_REGULAR[code - 32], W_BOLD[code - 32]] });

function glyphs(ch: string): Glyph[] {
  const known = cache.get(ch);
  if (known) return known;
  let out: Glyph[];
  const code = ch.codePointAt(0)!;
  const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (code >= 32 && code <= 126) out = [ascii(code)];
  else if (EXTRA[ch]) out = [{ code: EXTRA[ch][0], w: [EXTRA[ch][1], EXTRA[ch][2]] }];
  else if (SWAP[ch] !== undefined) out = [...SWAP[ch]].flatMap(glyphs);
  // letras con acento del español y de los países de alrededor: miden como su letra (la «í», como la «I»)
  else if (code >= 0xc0 && code <= 0xff && base.length === 1 && base !== ch) out = [{ code, w: base === 'i' ? [278, 278] : ascii(base.charCodeAt(0)).w }];
  // de otros alfabetos latinos, sin su acento; lo que no exista, «?»
  else if (base && base !== ch) out = [...base].flatMap(glyphs);
  else if (code < 32) out = [];
  else out = [ascii(63)];
  cache.set(ch, out);
  return out;
}
const glyphsOf = (t: string) => [...t.normalize('NFC')].flatMap(glyphs);

/** Ancho de un texto en puntos */
export function textWidth(t: string, size: number, bold = false): number {
  return (glyphsOf(t).reduce((n, g) => n + g.w[bold ? 1 : 0], 0) * size) / 1000;
}

/** Parte un texto en líneas que caben en `width` (respeta los saltos escritos; una palabra más larga que la línea se corta) */
export function wrapText(t: string, width: number, size: number, bold = false): string[] {
  const out: string[] = [];
  for (const par of t.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    for (let word of par.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (textWidth(joined, size, bold) <= width) {
        line = joined;
        continue;
      }
      if (line) out.push(line);
      while (textWidth(word, size, bold) > width) {
        const chars = [...word];
        let k = 1;
        while (k < chars.length && textWidth(chars.slice(0, k + 1).join(''), size, bold) <= width) k++;
        if (k >= chars.length) break;
        out.push(chars.slice(0, k).join(''));
        word = chars.slice(k).join('');
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

const num = (n: number) => String(Math.round(n * 100) / 100);
const rgb = (hex: string) => [1, 3, 5].map(i => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');

export class PdfDoc {
  readonly width = 595.28;
  readonly height = 841.89;
  private pages: string[][] = [];
  private image: PdfImage | null = null;

  addPage(): void {
    this.pages.push([]);
  }
  get pageCount(): number {
    return this.pages.length;
  }
  private op(s: string, page = this.pages.length - 1): void {
    this.pages[page].push(s);
  }

  /** Escribe una línea; `y` es la base de las letras. Con `align: 'right'`, `x` es donde acaba. `page`: en otra página */
  text(t: string, x: number, y: number, { size = 10, bold = false, color = '#1D1D1F', align = 'left' }: TextStyle = {}, page?: number): void {
    const hex = glyphsOf(t).map(g => g.code.toString(16).padStart(2, '0')).join('');
    if (!hex) return;
    const left = align === 'right' ? x - textWidth(t, size, bold) : x;
    this.op(`BT ${rgb(color)} rg /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${num(left)} ${num(this.height - y)} Td <${hex}> Tj ET`, page);
  }
  line(x1: number, y: number, x2: number, color = '#D2D2D7', width = 0.6): void {
    this.op(`${rgb(color)} RG ${num(width)} w ${num(x1)} ${num(this.height - y)} m ${num(x2)} ${num(this.height - y)} l S`);
  }
  rect(x: number, y: number, w: number, h: number, color: string): void {
    this.op(`${rgb(color)} rg ${num(x)} ${num(this.height - y - h)} ${num(w)} ${num(h)} re f`);
  }
  /** Una sola imagen por documento (el logotipo) */
  drawImage(img: PdfImage, x: number, y: number, w: number, h: number): void {
    this.image = img;
    this.op(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(this.height - y - h)} cm /Im0 Do Q`);
  }

  build(title: string): Uint8Array {
    const enc = new TextEncoder();
    const parts: Uint8Array[] = [];
    const offsets: number[] = [];
    let pos = 0;
    const push = (b: Uint8Array | string) => {
      const u = typeof b === 'string' ? enc.encode(b) : b;
      parts.push(u);
      pos += u.length;
    };
    const obj = (k: number, ...body: (Uint8Array | string)[]) => {
      offsets[k] = pos;
      push(`${k} 0 obj\n`);
      body.forEach(push);
      push('\nendobj\n');
    };
    // 1 catálogo · 2 páginas · 3 y 4 letras · 5 datos del documento · 6 imagen · desde 7, dos objetos por página
    const pageObj = (i: number) => 7 + i * 2;
    const titleHex = [...title].flatMap(c => [...Array(c.length).keys()].map(i => c.charCodeAt(i))).map(c => c.toString(16).padStart(4, '0')).join('');

    // la segunda línea (bytes altos) indica a los programas que el archivo lleva datos binarios
    push('%PDF-1.4\n');
    push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    obj(1, '<< /Type /Catalog /Pages 2 0 R /Lang (es-ES) /ViewerPreferences << /DisplayDocTitle true >> >>');
    obj(2, `<< /Type /Pages /Kids [${this.pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${this.pages.length} >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    obj(5, `<< /Title <feff${titleHex}> /Producer (AO Gestiones) >>`);
    if (this.image) {
      const { jpeg, widthPx, heightPx } = this.image;
      obj(6, `<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream');
    } else obj(6, 'null');
    this.pages.forEach((ops, i) => {
      const stream = `${ops.join('\n')}\n`;
      obj(pageObj(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${this.image ? ' /XObject << /Im0 6 0 R >>' : ''} >> /Contents ${pageObj(i) + 1} 0 R >>`);
      obj(pageObj(i) + 1, `<< /Length ${enc.encode(stream).length} >>\nstream\n${stream}endstream`);
    });
    const size = 7 + this.pages.length * 2;
    const xref = pos;
    let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let k = 1; k < size; k++) table += `${String(offsets[k]).padStart(10, '0')} 00000 n \n`;
    push(table);
    push(`trailer\n<< /Size ${size} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    const out = new Uint8Array(pos);
    let at = 0;
    for (const b of parts) {
      out.set(b, at);
      at += b.length;
    }
    return out;
  }
}
