// Cifras de Gráficos: solo lo entregado, mismas fórmulas que la ficha, coste y beneficio solo con coste apuntado
import { buildAnalytics, isInProgress, isInvoiced, margin, NO_SUPPLIER, orderFigures, toQuarters } from '../../expo/utils/analytics';
import { calculateItemTotals } from '../../expo/utils/calculations';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};
const r2 = (n: number) => Math.round(n * 100) / 100;

// Líneas como se guardan: con sus importes ya calculados (los que enseña la ficha)
const line = (product_name: string, quantity: number, total_sin_iva: number, costo_unitario: number, extra: Record<string, unknown> = {}) =>
  ({ ...calculateItemTotals({ product_name, quantity, total_sin_iva, costo_unitario, tpv_unitario: 0, descuento_porcentaje: 0, vat_percentage: 21 } as never), ...extra });
const order = (id: string, status: string, year: number, created_at: string, items: unknown[], extra: Record<string, unknown> = {}) =>
  ({ id, status, year, created_at, updated_at: created_at, reference_number: `ESP-${year}-${id}`, custom_reference: '', manufacturer_id: 'm1', manufacturer_name: 'Espa', manufacturer_code: 'ESP', customer: {}, items, shipping_items: [], shipping_cost: 0, total_ex_vat: 0, total_vat: 0, total_with_vat: 0, ...extra }) as never;

const orders = [
  // entregado, con coste en una línea y sin coste en otra, más un envío de 45 + IVA
  order('1', 'delivered', 2026, '2026-11-10T10:00:00Z', [
    line('Bomba 2CV', 2, 1000, 300, { supplier_id: 's1', supplier_name: 'Grundfos' }),
    line('Racor  1"', 10, 50, 0),
  ], { shipping_items: [{ description: 'Transporte', quantity: 1, costo_unitario: 45, total_sin_iva: 0, vat_percentage: 21, valor_sin_iva: 45, valor_con_iva: 54.45 }] }),
  // entregado en enero del año siguiente, otra referencia
  order('2', 'delivered', 2027, '2027-01-05T10:00:00Z', [line('bomba 2cv', 1, 600, 280, { supplier_id: 's1', supplier_name: 'Grundfos' })], { manufacturer_id: 'm2', manufacturer_name: 'Onspain', manufacturer_code: 'ONS', shipping_cost: 10 }),
  // en curso y cancelado: no cuentan como facturado
  order('3', 'shipped', 2026, '2026-12-01T10:00:00Z', [line('Motor', 1, 999, 500)]),
  order('4', 'cancelled', 2026, '2026-12-02T10:00:00Z', [line('Motor', 1, 999, 500)]),
];

const all = buildAnalytics(orders, 'all');
eq('facturado: solo los 2 entregados', all.invoiced.orders, 2);
eq('venta sin IVA = 1000 + 50 + 600', r2(all.invoiced.base), 1650);
eq('IVA 21 % de los productos', r2(all.invoiced.vat), 346.5);
eq('envíos: 45 + IVA y 10 de envío extra', r2(all.invoiced.shipping), 64.45);
eq('total con IVA = productos + IVA + envíos', r2(all.invoiced.total), 2060.95);
eq('coste solo de las líneas con coste: 2×300 + 1×280', r2(all.invoiced.cost), 880);
eq('beneficio solo de esas líneas: 1600 − 880', r2(all.invoiced.profit), 720);
eq('margen sobre la venta con coste: 720 / 1600', r2(margin(all.invoiced)! * 100), 45);
eq('venta sin coste apuntado (no cuenta como beneficio)', [all.invoiced.uncostedLines, r2(all.invoiced.uncostedBase)], [1, 50]);
eq('en curso aparte (enviado)', [all.inProgress.orders, r2(all.inProgress.base)], [1, 999]);
eq('cancelados aparte', all.cancelled, 1);

eq('por referencia: ESP y ONS, la mayor primero', all.byReference.map(g => `${g.code}:${r2(g.base)}`), ['ESP:1050', 'ONS:600']);
eq('por fabricante: Grundfos y sin fabricante', all.bySupplier.map(g => `${g.name}:${r2(g.base)}:${g.orders}`), ['Grundfos:1600:2', `${NO_SUPPLIER}:50:1`]);
eq('por producto: junta «Bomba 2CV» y «bomba 2cv» (empate: la forma del pedido más reciente)', all.byProduct.map(g => `${g.name}:${g.units}`), ['bomba 2cv:3', 'Racor 1":10']);
eq('por mes: de noviembre a enero, con diciembre vacío', all.byMonth.map(b => `${b.short}:${r2(b.base)}`), ['nov:1050', 'dic:0', 'ene:600']);
eq('por año del pedido', all.byYear.map(b => `${b.label}:${r2(b.base)}`), ['2026:1050', '2027:600']);

const y2026 = buildAnalytics(orders, 2026);
eq('filtro por año: solo 2026', [y2026.invoiced.orders, r2(y2026.invoiced.base)], [1, 1050]);
eq('… pero «por año» enseña siempre todos', y2026.byYear.length, 2);
eq('nombre actual de la referencia si se renombró', buildAnalytics(orders, 'all', new Map([['m1', { name: 'Espa Nueva', code: 'ESP' }]])).byReference[0].name, 'Espa Nueva');
eq('nombre actual del fabricante si se renombró', buildAnalytics(orders, 'all', undefined, new Map([['s1', 'Grundfos Ibérica']])).bySupplier[0].name, 'Grundfos Ibérica');
eq('sin pedidos: todo a cero y sin meses', [buildAnalytics([], 'all').invoiced.total, buildAnalytics([], 'all').byMonth.length, margin(buildAnalytics([], 'all').invoiced)], [0, 0, null]);

eq('trimestres: nov y dic en T4, enero en T1 del año siguiente', toQuarters(all.byMonth).map(b => `${b.short}:${r2(b.base)}`), ['T4 26:1050', 'T1 27:600']);

// Importes guardados primero (los de la ficha); si faltan, se calculan con la misma fórmula
const stored = order('9', 'delivered', 2026, '2026-11-01T10:00:00Z', [{ ...line('Pieza', 1, 100, 50), valor_sin_iva: 99.99, valor_con_iva: 120.99, beneficio_bruto: 49.99 }]);
eq('usa los importes guardados de la línea', [r2(orderFigures(stored).base), r2(orderFigures(stored).total), r2(orderFigures(stored).profit)], [99.99, 120.99, 49.99]);
const legacy = order('10', 'delivered', 2026, '2026-11-01T10:00:00Z', [{ product_name: 'Antigua', quantity: 2, total_sin_iva: 0, tpv_unitario: 50, descuento_porcentaje: 10, costo_unitario: 30, vat_percentage: 21 }], { shipping_items: [{ description: 'Envío', quantity: 1, costo_unitario: 10, total_sin_iva: 0, vat_percentage: 21 }] });
eq('sin importes guardados: los calcula (2 × 50 − 10 % = 90; envío 10 + IVA)', [r2(orderFigures(legacy).base), r2(orderFigures(legacy).profit), r2(orderFigures(legacy).shipping)], [90, 30, 12.1]);

// Facturado = entregado del todo (17/12/2026): lo dicen sus productos; «Entregado parcialmente» sigue en curso
const it = (s?: string) => ({ product_name: 'P', quantity: 1, ...(s ? { item_status: s } : {}) });
eq('facturado: pedido de antes, entregado y sin estado en sus productos', isInvoiced({ status: 'delivered', items: [it(), it()] } as never), true);
eq('facturado: 2 de 2 entregados', isInvoiced({ status: 'delivered', items: [it('delivered'), it('delivered')] } as never), true);
eq('no facturado: 3 de 4 entregados (sigue en curso)', [isInvoiced({ status: 'delivered', items: [it('delivered'), it('delivered'), it('delivered'), it('shipped')] } as never), isInProgress({ status: 'delivered', items: [it('delivered'), it('delivered'), it('delivered'), it('shipped')] } as never)], [false, true]);
eq('no facturado: guardado «Entregado» pero su producto solo enviado', isInvoiced({ status: 'delivered', items: [it('shipped')] } as never), false);
eq('cancelado: ni facturado ni en curso', [isInvoiced({ status: 'cancelled', items: [it('delivered')] } as never), isInProgress({ status: 'cancelled', items: [it('delivered')] } as never)], [false, false]);

process.exit(fails ? 1 : 0);
