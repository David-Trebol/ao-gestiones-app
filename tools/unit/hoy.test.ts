// Vista «Hoy» y «Pendiente» de Fabricantes: qué pedido va en cada grupo y en qué orden
// Los iconos traen react-native, que aquí no se puede cargar: se cambian por un objeto vacío
Bun.plugin({ name: 'sin-iconos', setup: b => { b.onLoad({ filter: /components\/icons\.tsx?$/ }, () => ({ loader: 'js', contents: 'export const CircleDollarSign=0,Hourglass=0,PackageCheck=0,ShoppingCart=0,StickyNote=0;' })); } });
const { cuandoTexto, queTocaHoy } = await import('../../expo/utils/hoy');
const { supplierPending } = await import('../../expo/utils/supplierPending');
export {};
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (ok ? '' : ' -> ' + JSON.stringify(got) + ' (esperado ' + JSON.stringify(exp) + ')'));
};
const NOW = new Date(2026, 11, 25, 23, 30).getTime(); // casi medianoche: cuenta el día de aquí, no el de Londres
const it = (name: string, log: [string, string, string?][] = [], extra = {}) => ({ product_name: name, quantity: 1, supplier_id: 's1', supplier_name: 'Pepito', supplier_log: log.map(([type, date, note], i) => ({ id: String(i), type, date, note })), ...extra });
const o = (id: string, extra: Record<string, unknown> = {}) => ({ id, status: 'processing', created_at: '2026-01-0' + id, items: [], customer: {}, ...extra });
const ids = (l: { order: { id: string } }[]) => l.map(x => x.order.id).join('');

const t = queTocaHoy([
  o('1', { expected_date: '2026-12-24' }),
  o('2', { expected_date: '2026-11-25', next_action: 'Llamar' }),
  o('3', { expected_date: '2026-12-25' }),
  o('4', { expected_date: '2027-01-01' }),
  o('5', { expected_date: '2027-01-02' }), // a 8 días y sin acción: no sale
  o('6', { expected_date: '2027-02-01', next_action: 'Pedir plano' }),
  o('7', { next_action: 'Enviar oferta' }),
  o('8', { expected_date: '2026-12-01', status: 'delivered' }), // entregado: ya no va tarde
  o('9', { expected_date: '2026-12-01', next_action: 'x', status: 'cancelled' }),
] as never, NOW);
eq('con retraso, el que más primero', ids(t.retrasados), '21');
eq('días de retraso', t.retrasados.map(x => x.dias), [-30, -1]);
eq('para hoy', ids(t.hoy), '3');
eq('próximos 7 días, incluido el séptimo', ids(t.proximos), '4');
eq('acciones: con fecha antes que sin fecha, sin repetir los de arriba', ids(t.acciones), '67');
eq('total', t.total, 6);
eq('nada pendiente', queTocaHoy([o('1')] as never, NOW).total, 0);
eq('textos', [-30, -1, 0, 1, 5].map(cuandoTexto), ['30 días de retraso', '1 día de retraso', 'Es hoy', 'Mañana', 'En 5 días']);

const pagos = queTocaHoy([
  o('1', { status: 'delivered', items: [it('A', [['payment_pending', '2026-12-10', 'Vence el 30']]), it('B', [['payment_pending', '2026-11-01'], ['paid', '2026-11-05']])] }),
  o('2', { items: [it('C', [['payment_pending', '2026-11-20']])] }),
] as never, NOW).pagos;
eq('pagos pendientes: también de pedidos entregados, sin los ya pagados y el más antiguo primero', pagos.map(p => [p.item.product_name, p.desde, p.nota]), [['C', '2026-11-20', ''], ['A', '2026-12-10', 'Vence el 30']]);

const p = supplierPending([
  o('1', { items: [it('pedido', [['ordered', '2026-12-01']]), it('recibido', [['ordered', '2026-10-01'], ['received', '2026-10-09']]), it('todo', [['received', '2026-10-09'], ['paid', '2026-10-10']])] }),
  o('2', { items: [it('nada'), it('antiguo', [['ordered', '2026-09-01']]), it('debe', [['received', '2026-11-01'], ['payment_pending', '2026-11-02']], { supplier_id: 's2', supplier_name: 'Ábaco viejo' })] }),
  o('3', { status: 'cancelled', items: [it('cancelado')] }),
  o('4', { items: [{ product_name: 'sin fabricante', quantity: 1 }] }),
] as never, new Map([['s2', 'Ábaco']]));
eq('fabricantes por nombre (el actual)', p.suppliers.map(g => g.name), ['Ábaco', 'Pepito']);
eq('sin recibir: el pedido hace más tiempo primero, sin pedir al final', p.suppliers[1].receive.map(l => l.item.product_name), ['antiguo', 'pedido', 'nada']);
eq('sin pagar: lo recibido primero', p.suppliers[1].pay.map(l => l.item.product_name), ['recibido', 'antiguo', 'pedido', 'nada']);
eq('cuentas', [p.receive, p.pay, p.products], [3, 5, 5]);
eq('pagado antes de un «Pendiente de pago» vuelve a contar', supplierPending([o('1', { items: [it('x', [['received', '2026-01-01'], ['paid', '2026-01-02'], ['payment_pending', '2026-02-01']])] })] as never, new Map()).pay, 1);
if (fails) process.exit(1);
