// Sincronización por partes: al cambiar un pedido se trae solo ese y se encaja en la lista
import { chunk, compareOrders, latestUpdate, mapLimit, mergeOrders } from '../../expo/utils/ordersSync';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};
const o = (id: string, created: string, updated = created, extra: Record<string, unknown> = {}) => ({ id, created_at: created, updated_at: updated, ...extra }) as any;
const ids = (l: any[]) => l.map(x => x.id);

const a = o('a', '2026-01-01T10:00:00+00:00');
const b = o('b', '2026-02-01T10:00:00+00:00');
const c = o('c', '2026-03-01T10:00:00+00:00');
const prev = [a, b, c];

const b2 = o('b', b.created_at, '2026-12-17T09:00:00+00:00', { status: 'shipped' });
const m1 = mergeOrders(prev, [b2], ['b']);
eq('cambio: mismo orden', ids(m1), ['a', 'b', 'c']);
eq('cambio: trae el pedido nuevo', m1[1].status, 'shipped');
eq('cambio: los demás conservan el mismo objeto', m1[0] === a && m1[2] === c, true);

const n = o('n', '2026-02-15T10:00:00+00:00');
eq('alta: entra en su sitio por fecha', ids(mergeOrders(prev, [n], ['n'])), ['a', 'b', 'n', 'c']);
eq('borrado avisado: se quita', ids(mergeOrders(prev, [], [], ['b'])), ['a', 'c']);
eq('pedido pedido pero ya no existe: se quita', ids(mergeOrders(prev, [], ['c'])), ['a', 'b']);
eq('sin cambios: misma lista (no repinta)', mergeOrders(prev, [o('a', a.created_at)], []) === prev, true);
eq('id desconocido borrado: misma lista', mergeOrders(prev, [], [], ['zz']) === prev, true);
const t1 = o('t1', '2026-02-01T10:00:00+00:00');
eq('misma fecha: ordena por id', ids(mergeOrders(prev, [t1], ['t1'])), ['a', 'b', 'c', 't1'].sort((x, y) => compareOrders(prev.concat([t1]).find(q => q.id === x), prev.concat([t1]).find(q => q.id === y))));
eq('fecha con Z y con +00:00 se comparan igual', compareOrders(o('x', '2026-01-01T10:00:00Z'), o('y', '2026-01-01T10:00:00+00:00')) < 0, true);

eq('última modificación', new Date(latestUpdate([a, b2, c])!).toISOString(), '2026-12-17T09:00:00.000Z');
eq('última modificación de lista vacía', latestUpdate([]), null);
eq('trozos de 2', chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);

(async () => {
  let running = 0, maxRunning = 0;
  const res = await mapLimit([5, 1, 4, 2, 3], 2, async x => {
    running++; maxRunning = Math.max(maxRunning, running);
    await new Promise(r => setTimeout(r, x * 5));
    running--;
    return x * 10;
  });
  eq('en paralelo: resultados en orden', res, [50, 10, 40, 20, 30]);
  eq('en paralelo: nunca más de 2 a la vez', maxRunning, 2);
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
