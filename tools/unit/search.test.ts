// Buscador único: todos los campos del pedido, sin acentos, referencias con o sin ceros, teléfonos sin espacios,
// clientes, productos, referencias de pedido, fabricantes, años y carpetas, y qué se abre directamente
import { buildSearchIndex, parseQuery, runSearch, searchExamples } from '../../expo/utils/search';
import { mock } from 'bun:test';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};

const customer = (x: Record<string, string> = {}) => ({
  nombre_empresa: '', contacto: '', departamento: '', numero_referencia_pedido: '', direccion_1: '', direccion_2: '', codigo_postal: '', provincia: '', pais: '',
  telefono_1: '', telefono_2: '', email: '', nif: '', oferta_proforma: '', condiciones_entrega: '', condiciones_pago: '', numero_factura: '', numero_recibo: '', ...x,
});
const item = (product_name: string, quantity: number, extra: Record<string, unknown> = {}) => ({ product_name, quantity, costo_unitario: 0, tpv_unitario: 0, total_sin_iva: 0, descuento_porcentaje: 0, pvp_neto_sin_iva: 0, valor_sin_iva: 0, beneficio_bruto: 0, valor_con_iva: 0, vat_percentage: 21, ...extra });
const order = (id: string, ref: string, m: string, year: number, created_at: string, c: Record<string, string>, items: unknown[], extra: Record<string, unknown> = {}) => ({
  id, reference_number: ref, custom_reference: '', manufacturer_id: m, manufacturer_name: m === 'm1' ? 'Espuña' : 'Onspain', manufacturer_code: m === 'm1' ? 'ESP' : 'ONS', year, status: 'pending',
  customer: customer(c), items, shipping_items: [], shipping_cost: 0, total_ex_vat: 0, total_vat: 0, total_with_vat: 2670.47, expected_date: null, owner: '', next_action: '', created_at, updated_at: created_at, ...extra,
});

const manufacturers = [
  { id: 'm1', name: 'Espuña', code: 'ESP', active_years: [2026], created_at: '' },
  { id: 'm2', name: 'Onspain', code: 'ONS', active_years: [2025, 2026], created_at: '' },
];
const suppliers = [
  { id: 's1', name: 'Siemens Distribución', contact: 'Luis Gómez', phone: '+34 600 111 222', email: 'pedidos@siemens.test', notes: null, created_at: '' },
  { id: 's2', name: 'Grundfos', contact: null, phone: null, email: null, notes: 'Bombas', created_at: '' },
];
const orders = [
  order('o1', 'ESP-2026-001', 'm1', 2026, '2026-02-10T10:00:00Z',
    { nombre_empresa: 'Industrias Peñíscola, S.L.', contacto: 'María García', codigo_postal: '12598 Peñíscola', provincia: 'Castellón', telefono_1: '+34 912 345 678', email: 'compras@peniscola.test', nif: 'B-12345678', numero_factura: 'FRA-2026-0042' },
    [item('Motor eléctrico 5HP', 2, { supplier_id: 's1', supplier_name: 'Siemens' }), item('PLC S7', 1)],
    { custom_reference: 'ESP-620', documents: [{ id: 'd1', name: 'proforma-peniscola.pdf', path: 'x', mime: 'application/pdf', size: 1, kind: 'proforma', uploaded_at: '' }] }),
  order('o2', 'ESP-2026-002', 'm1', 2026, '2026-03-01T10:00:00Z', { nombre_empresa: 'Industrias Peniscola SL', contacto: 'Pedro Ruiz', codigo_postal: '28001 Madrid', entrega_direccion_1: 'Polígono Sur, nave 4' }, [item('motor eléctrico 5hp', 3)]),
  order('o3', 'ONS-2025-007', 'm2', 2025, '2025-06-10T10:00:00Z', { nombre_empresa: 'Talleres Ruiz', contacto: 'Ana López', codigo_postal: '46001 Valencia' }, [item('Bomba 2CV', 1, { supplier_id: 's2', supplier_name: 'Grundfos' })], { status: 'delivered' }),
];
const idx = buildSearchIndex(orders as never, manufacturers as never, suppliers as never, [2025, 2026]);
const ids = (q: string) => runSearch(idx, q).orders.map(h => h.order.id);

eq('palabras: sin acentos ni mayúsculas', parseQuery('  Peñíscola  MADRID ').map(t => t.f), ['peniscola', 'madrid']);
eq('solo signos no cuentan', parseQuery('- · ,').length, 0);
eq('cliente sin acentos', ids('peniscola'), ['o2', 'o1']);
eq('varias palabras: tienen que salir todas', ids('peniscola madrid'), ['o2']);
eq('código postal', ids('12598'), ['o1']);
eq('población', ids('valencia'), ['o3']);
eq('provincia', ids('castellon'), ['o1']);
eq('teléfono seguido, sin espacios ni prefijo', ids('912345678'), ['o1']);
eq('teléfono a trozos', ids('912 345'), ['o1']);
eq('email', ids('compras@peniscola'), ['o1']);
eq('NIF sin guion', ids('b12345678'), ['o1']);
eq('referencia sin ceros', ids('esp-2026-1'), ['o1']);
eq('referencia seguida', ids('esp2026001'), ['o1']);
eq('referencia propia', ids('esp-620'), ['o1']);
eq('nº de factura', ids('fra-2026-42'), ['o1']);
eq('producto', ids('plc'), ['o1']);
eq('fabricante del producto', ids('siemens'), ['o1']);
eq('dirección de entrega', ids('poligono sur'), ['o2']);
eq('archivo del pedido', ids('proforma-peniscola'), ['o1']);
eq('estado', ids('entregado'), ['o3']);
eq('importe (con el mismo, primero el más reciente)', ids('2670,47'), ['o2', 'o1', 'o3']);
eq('año (todos los pedidos de ese año)', ids('2025'), ['o3']);
eq('referencia de pedido por nombre', ids('onspain'), ['o3']);
eq('nada', runSearch(idx, 'zzzz').total, 0);

const r1 = runSearch(idx, 'esp-2026-001');
eq('referencia exacta: va directa al pedido', [r1.top?.kind, r1.top?.kind === 'order' ? r1.top.hit.order.id : null], ['order', 'o1']);
eq('explica dónde salió (campo que no se ve en la fila)', runSearch(idx, '12598').orders[0].snippets.map(s => [s.label, s.value, s.ranges]), [['CP y población', '12598 Peñíscola', [[0, 5]]]]);
eq('resalta aunque lleve acentos', runSearch(idx, 'peniscola 12598').orders[0].snippets.map(s => s.ranges), [[[0, 5]]]);
eq('si ya se ve en la fila, no lo repite debajo', runSearch(idx, 'maria').orders[0].snippets.length, 0);

const cl = runSearch(idx, 'peniscola').clients;
eq('clientes: junta las dos formas de escribir la empresa', [cl.length, cl[0].orders, cl[0].name], [1, 2, 'Industrias Peniscola SL']);
eq('cliente por su NIF', runSearch(idx, 'B12345678').clients.map(c => c.orders), [2]);
const pr = runSearch(idx, 'motor electrico').products;
eq('productos: junta mayúsculas y acentos, con pedidos y unidades', [pr.length, pr[0].orders, pr[0].units, pr[0].suppliers], [1, 2, 5, ['Siemens Distribución']]);
eq('referencia de pedido por código', runSearch(idx, 'ons').references.map(r => [r.manufacturer.id, r.orders, r.years]), [['m2', 1, [2026, 2025]]]);
const sup = runSearch(idx, 'siemens');
eq('fabricante con sus productos y pedidos', sup.suppliers.map(x => [x.supplier.id, x.products, x.orders]), [['s1', 1, 1]]);
eq('fabricante por su teléfono', runSearch(idx, '600111222').suppliers.map(x => x.supplier.id), ['s1']);
eq('fabricante por nota', runSearch(idx, 'bombas').suppliers.map(x => x.supplier.id), ['s2']);
eq('nombre exacto de fabricante: va directo', [runSearch(idx, 'grundfos').top?.kind], ['supplier']);
const y = runSearch(idx, '2026');
eq('año: lo lleva a ese año', [y.years.map(v => [v.year, v.orders, v.references]), y.top?.kind], [[[2026, 2, 1]], 'year']);
const f = runSearch(idx, 'esp 2026');
eq('año + referencia: carpeta', [f.folders.map(v => [v.year, v.manufacturer.code, v.orders]), f.top?.kind], [[[2026, 'ESP', 2]], 'folder']);
eq('año + nombre de referencia: carpeta', runSearch(idx, '2026 espuna').folders.map(v => v.manufacturer.code), ['ESP']);
eq('referencia asignada a un año sin pedidos: carpeta vacía', runSearch(idx, 'ons 2026').folders.map(v => [v.manufacturer.code, v.orders]), [['ONS', 0]]);
eq('ejemplos reales para empezar', searchExamples(orders as never, suppliers as never), ['ESP-2026-002', 'Industrias Peniscola SL', '28001', 'motor eléctrico 5hp', 'Siemens Distribución', '2026']);
eq('sin pedidos: sin ejemplos', searchExamples([], []), []);

// El filtro de texto no usa las incidencias, cuyo módulo carga iconos de React Native incompatibles con Bun.
mock.module('../../expo/constants/supplierLog', () => ({ orderIncidents: () => [] }));
const { DEFAULT_FILTERS, filterOrders } = await import('../../expo/utils/orderFilters');
const pedidos = [
  order('A', 'ONS-2026-003', 'm2', 2026, '2026-03-01T10:00:00Z', {}, [], { notes: 'Se sirve junto con el pedido ESP-2026-0012' }),
  order('B', 'ESP-2026-0012', 'm1', 2026, '2026-02-10T10:00:00Z', { nombre_empresa: 'Talleres Norte' }, []),
];
const idxNotas = buildSearchIndex(pedidos as never, manufacturers as never, [], [2026]);
const resultados = runSearch(idxNotas, 'ESP-2026-0012').orders;
eq('la referencia exacta va antes que la mención en notas', resultados.map(h => h.order.id), ['B', 'A']);
eq('referencia sin ceros en notas', runSearch(idxNotas, 'ESP-2026-12').orders.some(h => h.order.id === 'A'), true);
eq('explica la coincidencia en notas', resultados.find(h => h.order.id === 'A')?.snippets.map(s => s.label), ['Notas']);
eq('pedido antiguo sin campo notes', runSearch(idxNotas, 'norte').orders.map(h => h.order.id), ['B']);
eq('inicio: filtra por una palabra de las notas', filterOrders(pedidos as never, { ...DEFAULT_FILTERS, query: 'sirve' }).map(o => o.id), ['A']);

process.exit(fails ? 1 : 0);
