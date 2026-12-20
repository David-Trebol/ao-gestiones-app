// Orden de los pedidos dentro de una referencia: la referencia propia más alta arriba
import { sortByReferenceDesc } from '../../expo/utils/references';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};
const o = (id: string, auto: string, custom: string | null, created: string, code = 'ESP') =>
  ({ id, reference_number: auto, custom_reference: custom, manufacturer_code: code, created_at: created }) as any;
const ids = (l: any[]) => l.map(x => x.id);

// Como la carpeta ESP 2026: números propios con y sin «ESP-», uno repetido y tres pedidos sin número propio
const lista = [
  o('a1', 'ESP-2026-001', null, '2026-11-13T11:50:00Z'),
  o('a2', 'ESP-2026-002', 'ESP-605', '2026-11-17T14:02:00Z'),
  o('a3', 'ESP-2026-003', null, '2026-11-17T15:10:00Z'),
  o('a4', 'ESP-2026-004', '628', '2026-11-24T16:39:00Z'),
  o('a5', 'ESP-2026-005', '', '2026-11-25T15:13:00Z'),
  o('a6', 'ESP-2026-006', 'ESP-628', '2026-11-26T08:47:00Z'),
  o('a7', 'ESP-2026-007', 'ESP-633', '2026-12-11T16:49:00Z'),
  o('a8', 'ESP-2026-008', 'esp 634', '2026-12-17T11:59:00Z'),
];
eq('la más alta arriba; sin número propio, detrás', ids(sortByReferenceDesc(lista)), ['a8', 'a7', 'a6', 'a4', 'a2', 'a5', 'a3', 'a1']);
eq('no cambia la lista original', ids(lista)[0], 'a1');
eq('da igual el orden de entrada', ids(sortByReferenceDesc([...lista].reverse())), ['a8', 'a7', 'a6', 'a4', 'a2', 'a5', 'a3', 'a1']);

// Texto libre (sin número del código) cuenta como «sin número propio»; manda la automática
const libre = [
  o('b1', 'ACM-2026-001', 'PO-B1', '2026-01-10T10:00:00Z', 'ACM'),
  o('b2', 'ACM-2026-003', 'PO-B2', '2026-01-09T10:00:00Z', 'ACM'),
  o('b3', 'ACM-2026-002', 'ACM-12', '2026-01-08T10:00:00Z', 'ACM'),
];
eq('texto libre: por la automática, el número propio delante', ids(sortByReferenceDesc(libre)), ['b3', 'b2', 'b1']);
eq('lista vacía', sortByReferenceDesc([]), []);

console.log(fails ? `\n${fails} FALLOS` : '\nTodo bien');
if (fails) process.exit(1);
