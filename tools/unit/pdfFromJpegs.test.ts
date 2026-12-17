// PDF hecho a mano con fotos JPEG: estructura correcta y PDF.js lo abre con sus páginas y tamaños
import { readFileSync } from 'fs';
import { join } from 'path';
import { pdfFromJpegs } from '../../expo/utils/pdfFromJpegs';
const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};

// Tamaño en píxeles de un JPEG (marcador SOF)
const jpegSize = (b: Uint8Array) => {
  let i = 2;
  while (i < b.length) {
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (m >= 0xc0 && m <= 0xc3) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
    i += 2 + len;
  }
  throw new Error('sin SOF');
};

(async () => {
  const jpeg = new Uint8Array(readFileSync(join(__dirname, '../samples/05-factura-girada-90.jpg')));
  const { w, h } = jpegSize(jpeg);
  const pdf = pdfFromJpegs([
    { jpeg, widthPx: w, heightPx: h, widthPt: 595.28, heightPt: 841.89 },
    { jpeg, widthPx: w, heightPx: h, widthPt: 841.89, heightPt: 595.28 },
  ]);
  const text = Buffer.from(pdf).toString('latin1');
  eq('empieza como PDF 1.4', text.startsWith('%PDF-1.4\n'), true);
  eq('termina con %%EOF', text.endsWith('%%EOF\n'), true);
  const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
  eq('startxref apunta a la tabla', text.slice(xref, xref + 4), 'xref');
  const entries = text.slice(xref).split('\n').slice(3, 3 + 8);
  const okOffsets = entries.every((e, k) => text.slice(Number(e.slice(0, 10)), Number(e.slice(0, 10)) + 10).startsWith(`${k + 1} 0 obj`));
  eq('cada objeto está donde dice la tabla', okOffsets, true);
  eq('cada línea de la tabla mide 20 bytes', text.slice(xref).split('\n').slice(2, 11).every(l => l.length === 19), true);
  eq('pesa poco más que las dos fotos', pdf.length - 2 * jpeg.length < 2000, true);

  const doc = await pdfjsLib.getDocument({ data: pdf, isEvalSupported: false }).promise;
  eq('PDF.js lo abre con 2 páginas', doc.numPages, 2);
  const p1 = await doc.getPage(1), p2 = await doc.getPage(2);
  const v1 = p1.getViewport({ scale: 1 }), v2 = p2.getViewport({ scale: 1 });
  eq('página 1 en A4 vertical', [Math.round(v1.width), Math.round(v1.height)], [595, 842]);
  eq('página 2 en A4 apaisado', [Math.round(v2.width), Math.round(v2.height)], [842, 595]);
  const ops = await p1.getOperatorList();
  eq('la página dibuja la imagen', ops.fnArray.includes(pdfjsLib.OPS.paintImageXObject), true);
  let threw = false;
  try { pdfFromJpegs([]); } catch { threw = true; }
  eq('sin páginas: error claro', threw, true);
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
