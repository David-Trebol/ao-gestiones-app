// Estado del pedido calculado con sus productos («cada producto manda y el pedido lo resume», 17/12/2026)
import {
  effectiveItemStatus, isFullyDelivered, isOrderOpen, lowestStageIndex, orderStage, orderStatusLabel, stageCountText, stageFromItems, statusToSave, withEffectiveItemStatus,
} from '../../expo/utils/orderStatus';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};
type S = 'none' | 'pending' | 'shipped' | 'delivered';
const items = (...st: (S | '-')[]) => st.map(s => (s === '-' ? {} : { item_status: s }));
const order = (status: string, ...st: (S | '-')[]) => ({ status, items: items(...st) }) as never;

// Lo que pidió el propietario
eq('4 de 4 enviados → Enviado', orderStatusLabel(order('pending', 'shipped', 'shipped', 'shipped', 'shipped')), 'Enviado');
eq('3 de 4 enviados → Enviado parcialmente', orderStatusLabel(order('pending', 'shipped', 'shipped', 'shipped', 'pending')), 'Enviado parcialmente');
eq('3 de 4 entregados → Entregado parcialmente', orderStatusLabel(order('pending', 'delivered', 'delivered', 'delivered', 'shipped')), 'Entregado parcialmente');
eq('2 de 2 entregados → Entregado', orderStatusLabel(order('pending', 'delivered', 'delivered')), 'Entregado');
eq('1 pedido al fabricante de 3 → Procesando parcialmente', orderStatusLabel(order('pending', 'pending', '-', '-')), 'Procesando parcialmente');
eq('todos procesando → Procesando', orderStatusLabel(order('pending', 'pending', 'pending')), 'Procesando');
eq('uno solo, entregado → Entregado', orderStatusLabel(order('pending', 'delivered')), 'Entregado');

// La etapa es la más avanzada a la que ha llegado algún producto
eq('1 entregado, 1 enviado, 2 pendientes → Entregado parcialmente, 1 de 4', orderStage(order('pending', 'delivered', 'shipped', '-', '-')), { status: 'delivered', partial: true, done: 1, total: 4 });
eq('texto: 3 de 4 enviados', stageCountText(orderStage(order('pending', 'shipped', 'shipped', 'shipped', '-'))), '3 de 4 enviados');
eq('texto: 1 de 2 entregados', stageCountText(orderStage(order('pending', 'delivered', 'pending'))), '1 de 2 entregados');
eq('texto: 2 entregados', stageCountText(orderStage(order('pending', 'delivered', 'delivered'))), '2 entregados');
eq('texto: 2 de 3 en proceso', stageCountText(orderStage(order('pending', 'pending', 'pending', '-'))), '2 de 3 en proceso');

// Cancelado manda sobre todo
eq('cancelado con productos entregados → Cancelado', orderStatusLabel(order('cancelled', 'delivered', 'delivered')), 'Cancelado');
eq('cancelado: sin texto de recuento', stageCountText(orderStage(order('cancelled', 'delivered'))), '');

// Pedidos de antes: sin estado en ningún producto, siguen el del pedido
eq('antes: Entregado con 2 productos sin estado → Entregado', orderStage(order('delivered', '-', '-')), { status: 'delivered', partial: false, done: 2, total: 2 });
eq('antes: sus productos se ven entregados', effectiveItemStatus(order('delivered', '-', '-'), {}), 'delivered');
eq('antes: Procesando → producto Procesando', effectiveItemStatus(order('processing', '-'), {}), 'pending');
eq('con estado en alguno, el que no tiene es Pendiente', effectiveItemStatus(order('delivered', 'shipped', '-'), {}), 'none');
eq('al abrir el editor, los productos toman el del pedido', withEffectiveItemStatus('shipped', items('-', '-')), items('shipped', 'shipped'));
eq('al abrir el editor, Pendiente se queda sin estado', withEffectiveItemStatus('pending', items('-')), items('-'));
eq('al abrir el editor, con estados propios no cambia nada', withEffectiveItemStatus('delivered', items('shipped', '-')), items('shipped', '-'));

// Lo que se guarda
eq('guardar: lo que dicen los productos', statusToSave('delivered', items('shipped', 'pending')), 'shipped');
eq('guardar: todos sin estado → Pendiente', statusToSave('shipped', items('-', '-')), 'pending');
eq('guardar: cancelado se queda', statusToSave('cancelled', items('delivered')), 'cancelled');
eq('guardar: sin productos, el que había', statusToSave('processing', []), 'processing');
eq('sin productos: null', stageFromItems([]), null);

// Facturado y abiertos
eq('entregado del todo: facturado y cerrado', [isFullyDelivered(order('delivered', 'delivered', 'delivered')), isOrderOpen(order('delivered', 'delivered', 'delivered'))], [true, false]);
eq('entregado parcialmente: ni facturado ni cerrado', [isFullyDelivered(order('delivered', 'delivered', 'shipped')), isOrderOpen(order('delivered', 'delivered', 'shipped'))], [false, true]);
eq('antes: Entregado sin estados → facturado', isFullyDelivered(order('delivered', '-')), true);
eq('cancelado: ni facturado ni abierto', [isFullyDelivered(order('cancelled', 'delivered')), isOrderOpen(order('cancelled', 'delivered'))], [false, false]);

// Hasta dónde han llegado TODOS los productos (pasos de la ficha: 0 Pendiente … 3 Entregado)
eq('todos: uno entregado y otro sin empezar → 0 (Pendiente)', lowestStageIndex(order('pending', 'delivered', '-')), 0);
eq('todos: 3 entregados y 1 enviado → 2 (Enviado)', lowestStageIndex(order('pending', 'delivered', 'delivered', 'delivered', 'shipped')), 2);
eq('todos: pedido de antes «Entregado» sin estados → 3', lowestStageIndex(order('delivered', '-', '-')), 3);
eq('todos: sin productos → -1', lowestStageIndex({ status: 'shipped', items: [] }), -1);

console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
process.exit(fails ? 1 : 0);
