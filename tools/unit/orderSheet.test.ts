// Hoja de pedido en PDF: estructura del archivo, lo que lleva, lo que NO debe llevar y varias páginas
import { calculateItemTotals, calculateShippingTotals } from '../../expo/utils/calculations';
import { buildOrderSheet, orderSheetName } from '../../expo/utils/orderSheet';
import { textWidth, wrapText } from '../../expo/utils/pdfText';
let fails = 0;
const ok = (name: string, v: boolean, extra = '') => { if (!v) fails++; console.log((v ? 'OK  ' : 'FAIL') + ' ' + name + (v ? '' : ' ' + extra)); };
const items = [
  calculateItemTotals({ product_name: 'Bomba centrífuga Ø50 «Ñandú»', quantity: 2, total_sin_iva: 1000, costo_unitario: 333.33, tpv_unitario: 0, descuento_porcentaje: 10, vat_percentage: 21, supplier_id: 's1', supplier_name: 'FABRICANTE SECRETO', supplier_log: [{ id: '1', type: 'ordered', date: '2026-01-01', note: 'NOTA FABRICANTE' }] } as never),
  calculateItemTotals({ product_name: 'Racor', quantity: 3, total_sin_iva: 0, costo_unitario: 0, tpv_unitario: 12.5, descuento_porcentaje: 0, vat_percentage: 21 }),
];
const ex = items.reduce((a, x) => a + x.valor_sin_iva, 0), vat = items.reduce((a, x) => a + x.valor_con_iva - x.valor_sin_iva, 0);
const order = {
  id: 'x', reference_number: 'ESP-2026-001', custom_reference: '', manufacturer_code: 'ESP', manufacturer_name: 'Espa', year: 2026, created_at: '2026-12-01T10:00:00Z', items,
  shipping_items: [calculateShippingTotals({ description: 'Transporte', quantity: 1, costo_unitario: 50, total_sin_iva: 0, vat_percentage: 21 })], shipping_cost: 0,
  total_ex_vat: ex, total_vat: vat, total_with_vat: ex + vat + 60.5, notes: 'NOTA INTERNA', owner: 'RESPONSABLE', next_action: 'ACCION INTERNA', expected_date: '2026-12-30',
  customer: { nombre_empresa: 'Cooperativa Agrícola Muñoz', contacto: 'Íñigo', direccion_1: 'C/ Mayor, 1', codigo_postal: '28001', provincia: 'Madrid', pais: 'España', nif: 'B12345674', email: 'a@b.es', condiciones_pago: '30 días', numero_factura: 'FACTURA-9', entrega_direccion_1: 'Polígono Sur' },
};
/** Lo escrito en el PDF, en orden (los textos van en hexadecimal con la tabla de Windows) */
const read = (b: Uint8Array) => {
  const s = Buffer.from(b).toString('latin1');
  return [...s.matchAll(/<([0-9a-f]+)> Tj/g)].map(m => new TextDecoder('windows-1252').decode(Buffer.from(m[1], 'hex')));
};
const pdf = buildOrderSheet(order as never);
const raw = Buffer.from(pdf).toString('latin1');
const txt = read(pdf).join('\n').replace(/\u00a0/g, ' ');
ok('empieza y acaba como un PDF', raw.startsWith('%PDF-1.4') && raw.endsWith('%%EOF\n'));
const start = Number(raw.match(/startxref\n(\d+)/)![1]);
const offs = [...raw.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map(m => Number(m[1]));
ok('cada posición de la tabla apunta a su objeto', raw.slice(start).startsWith('xref') && offs.every((p, i) => raw.slice(p).startsWith(`${i + 1} 0 obj`)));
ok('cada trozo mide lo que dice', [...raw.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)endstream/g)].every(m => m[2].length === Number(m[1])));
for (const t of ['ESP-2026-001', '01/12/2026', 'Cooperativa Agrícola Muñoz', 'Íñigo', 'NIF B12345674', 'Polígono Sur', 'Bomba centrífuga Ø50 «Ñandú»', '30 días', 'Página 1 de 1', 'Total con IVA'])
  ok(`lleva «${t}»`, txt.includes(t), txt.slice(0, 600));
for (const t of ['500,00 €', '10 %', '900,00 €', '12,50 €', '37,50 €', '937,50 €', '196,88 €', '60,50 €']) ok(`importe ${t}`, txt.includes(t), txt);
const total = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(order.total_with_vat).replace(/\u00a0/g, ' ');
ok('el total es el guardado', txt.includes(total), total);
for (const t of ['333,33', '666,66', 'SECRETO', 'NOTA', 'RESPONSABLE', 'ACCION', 'FACTURA-9', '30/12/2026', 'Beneficio', 'Coste', 'Margen']) ok(`no lleva «${t}»`, !txt.includes(t) && !raw.includes(t));

const many = { ...order, items: Array.from({ length: 70 }, (_, i) => ({ ...items[1], product_name: `Pieza ${i + 1} ` + 'con un nombre bastante largo para que ocupe dos líneas '.repeat(i % 3) })) };
const m = buildOrderSheet(many as never);
const mt = read(m).join('\n');
const n = (Buffer.from(m).toString('latin1').match(/\/Type \/Page /g) ?? []).length;
ok('70 productos: varias páginas numeradas y sin perder ninguno', n > 2 && mt.includes(`Página ${n} de ${n}`) && Array.from({ length: 70 }, (_, i) => mt.includes(`Pieza ${i + 1} `) || mt.includes(`Pieza ${i + 1}\n`)).every(Boolean), String(n));
ok('ningún texto se sale por abajo', [...Buffer.from(m).toString('latin1').matchAll(/ Tf [\d.-]+ ([\d.-]+) Td/g)].every(x => Number(x[1]) >= 28));
const huge = read(buildOrderSheet({ ...order, items: [{ ...items[1], product_name: 'palabra '.repeat(1500) }] } as never)).join(' ');
ok('un nombre larguísimo no se corta', (huge.match(/palabra/g) ?? []).length === 1500);
const pegado = buildOrderSheet({ ...order, customer: Object.fromEntries(Object.keys({ ...order.customer, oferta_proforma: '', direccion_2: '', entrega_nombre: '' }).map(k => [k, 'texto pegado '.repeat(300)])) } as never);
ok('textos larguísimos en todos los datos: nada se sale de la página', [...Buffer.from(pegado).toString('latin1').matchAll(/ Tf ([\d.-]+) ([\d.-]+) Td/g)].every(x => Number(x[2]) >= 28 && Number(x[1]) >= 40));
ok('pedido vacío: no falla', read(buildOrderSheet({ ...order, items: [], shipping_items: [], customer: {}, total_ex_vat: 0, total_vat: 0, total_with_vat: 0 } as never)).join().includes('Sin productos'));
ok('letras de fuera: se escriben sin su acento o con «?»', read(buildOrderSheet({ ...order, customer: { nombre_empresa: 'Łódź Şirket 漢 5″' } } as never)).join('\n').includes('Lódz Sirket ? 5"'), read(buildOrderSheet({ ...order, customer: { nombre_empresa: 'Łódź Şirket 漢 5″' } } as never)).slice(0, 12).join('|'));
ok('ancho del texto', Math.abs(textWidth('Hola €', 10) - (722 + 556 + 222 + 556 + 278 + 556) / 100) < 0.01);
ok('partir líneas: ninguna pasa del ancho', wrapText('Una frase larga con Supercalifragilisticoespialidoso dentro', 60, 10).every(l => textWidth(l, 10) <= 60));
ok('nombre del archivo sin símbolos raros', orderSheetName({ ...order, reference_number: 'A/B:1' } as never) === 'Pedido A-B-1.pdf', orderSheetName({ ...order, reference_number: 'A/B:1' } as never));
if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, m);
if (fails) process.exit(1);
