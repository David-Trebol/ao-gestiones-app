// Estado de cada producto (pendiente / procesando / enviado / entregado): se cambia en el editor (también «Estado de todos»),
// se guarda sin tocar importes y la ficha lo enseña con su color; el estado del pedido lo dicen sus productos («Enviado»,
// «Entregado parcialmente»…) y solo se cancela a mano; la copia empieza sin estados; la lista lo muestra. Además: barra de progreso y animaciones.
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[1440, 900, 'escritorio'], [390, 844, 'móvil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    const wt = ms => p.waitForTimeout(ms);
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2500);
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2500);
    const o1 = () => mock.db.orders.find(o => o.id === 'o1');
    const total0 = o1().total_with_vat, items0 = JSON.stringify(o1().items.map(({ item_status, ...x }) => x));
    check(`[${tag}] hay barra de progreso con los 4 pasos`, await p.getByTestId('progress-card').isVisible() && (await p.locator('[data-testid^="step-"]').count()) === 4);
    // El estado de cada producto se cambia en el editor y se guarda tras el resumen
    const save = async () => {
      await p.getByTestId('submit-order-btn').click(); await wt(1200);
      await p.getByTestId('changes-confirm').click(); await wt(2600);
    };
    const edit = async (id = 'o1') => {
      await p.goto(base + '/order-form?editOrderId=' + id + '&section=productos', { waitUntil: 'networkidle' }); await wt(2800);
    };
    await edit();
    await p.getByTestId('edit-item-status-0-shipped').click(); await p.getByTestId('edit-item-status-1-pending').click(); await wt(200);
    await save();
    check(`[${tag}] se guarda el estado de cada producto`, o1().items[0].item_status === 'shipped' && o1().items[1].item_status === 'pending', JSON.stringify(o1().items.map(x => x.item_status)));
    check(`[${tag}] no cambia importes ni el resto del producto`, o1().total_with_vat === total0 && JSON.stringify(o1().items.map(({ item_status, ...x }) => x)) === items0);
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2500);
    await p.mouse.move(2, 2); await wt(600);
    // Rediseño del 19/12/2026: la fila ya no se tiñe (colores neutros, como la maqueta); el color del estado va en la chapa de cada producto
    const bg = await p.evaluate(() => [0, 1].map(i => getComputedStyle(document.querySelector(`[data-testid="item-status-${i}"]`)).borderTopColor));
    check(`[${tag}] chapa azul cielo (enviado) y amarilla (pendiente)`, /rgba\(14, 165, 233|rgba\(56, 189, 248/.test(bg[0]) && /rgba\(230, 180, 0|rgba\(255, 204, 0/.test(bg[1]), bg.join(' | '));
    check(`[${tag}] la chapa muestra el estado`, (await p.getByTestId('item-status-0').first().innerText()).includes('Enviado'));
    const pillH = await p.getByTestId('order-status').evaluate(e => e.getBoundingClientRect().height);
    // Rediseño del 19/12/2026: la misma píldora de estado que en la lista (28 px en móvil y tableta, 34 px en ordenador)
    check(`[${tag}] estado del pedido arriba con tamaño ajustado`, pillH >= 26 && pillH <= 40, String(pillH));
    await edit();
    await p.getByTestId('edit-item-status-1-delivered').click(); await wt(200);
    await save();
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2500); await p.mouse.move(2, 2); await wt(500);
    const bgD = await p.evaluate(() => getComputedStyle(document.querySelector('[data-testid="item-status-1"]')).borderTopColor);
    check(`[${tag}] «Entregado» se guarda y tiene su color (verde)`, o1().items[1].item_status === 'delivered' && /rgba\(52, 199, 89|rgba\(48, 209, 88/.test(bgD), bgD);
    await edit();
    await p.getByTestId('edit-item-status-1-none').click(); await wt(200);
    await save();
    check(`[${tag}] «Pendiente» quita el estado`, o1().items[1].item_status === undefined, String(o1().items[1].item_status));
    // «Estado de todos» en el editor (o1 tiene 2 productos)
    await edit();
    await p.getByTestId('edit-items-status-all').click(); await wt(600);
    check(`[${tag}] «Estado de todos» abre las 4 opciones`, (await Promise.all(['Pendiente', 'Procesando', 'Enviado', 'Entregado'].map(l => p.getByText(l, { exact: true }).last().isVisible()))).every(Boolean));
    await p.getByText('Enviado', { exact: true }).last().click(); await wt(500);
    await save();
    check(`[${tag}] «Estado de todos» marca todos los productos`, o1().items.every(x => x.item_status === 'shipped'), JSON.stringify(o1().items.map(x => x.item_status)));
    // El estado del pedido lo dicen sus productos: se calcula al marcarlos y se guarda solo
    const stageText = async () => (await p.getByTestId('order-stage-label').innerText()).trim();
    const target = mock.db.orders.find(o => (o.status === 'pending' || o.status === 'processing') && o.items.length > 0);
    const tgt = () => mock.db.orders.find(o => o.id === target.id);
    await edit(target.id);
    check(`[${tag}] el editor enseña el estado calculado, sin selector`, await p.getByTestId('order-stage-box').isVisible() && (await p.locator('[data-testid^="status-option-"]').count()) === 0);
    for (let i = 0; i < target.items.length; i++) await p.getByTestId(`edit-item-status-${i}-shipped`).click();
    await wt(200);
    check(`[${tag}] todos enviados → «Enviado»`, (await stageText()) === 'Enviado', await stageText());
    await save();
    check(`[${tag}] … y se guarda solo`, tgt().status === 'shipped', tgt().status);
    await p.goto(base + '/order-detail?orderId=' + target.id, { waitUntil: 'networkidle' }); await wt(2500);
    check(`[${tag}] la ficha dice «Enviado» y ya no hay aviso`, (await p.getByTestId('order-status').innerText()).includes('Enviado') && (await p.locator('[data-testid^="suggest-"]').count()) === 0);
    // parcialmente: uno de dos entregado
    const two = mock.db.orders.find(o => o.status !== 'cancelled' && o.items.length >= 2 && o.id !== 'o1');
    const tw = () => mock.db.orders.find(o => o.id === two.id);
    await edit(two.id);
    await p.getByTestId('edit-item-status-0-delivered').click(); await p.getByTestId('edit-item-status-1-shipped').click(); await wt(200);
    check(`[${tag}] 1 de 2 entregados → «Entregado parcialmente»`, (await stageText()) === 'Entregado parcialmente', await stageText());
    check(`[${tag}] … con el recuento`, (await p.getByTestId('order-stage-box').innerText()).includes('1 de 2 entregados'));
    await save();
    check(`[${tag}] se guarda la etapa (Entregado) sin «parcialmente»`, tw().status === 'delivered', tw().status);
    await p.goto(base + '/order-detail?orderId=' + two.id, { waitUntil: 'networkidle' }); await wt(2500);
    check(`[${tag}] la ficha dice «Entregado parcialmente»`, (await p.getByTestId('order-status').innerText()).includes('Entregado parcialmente'));
    check(`[${tag}] el paso «Entregado» va a medias`, /parcialmente/.test(await p.getByTestId('step-delivered').getAttribute('aria-label') || '') && await p.getByTestId('stage-partial').isVisible());
    check(`[${tag}] la cifra «Productos» dice 1 de 2 entregados`, /1 de 2[\s\S]*entregado/.test(await p.getByTestId('kpi-Productos').innerText()), await p.getByTestId('kpi-Productos').innerText());
    // cancelar y quitar la cancelación
    await edit(two.id);
    await p.getByTestId('order-cancel-toggle').click(); await wt(200);
    check(`[${tag}] «Cancelar pedido» lo pone en Cancelado`, (await stageText()) === 'Cancelado');
    await save();
    check(`[${tag}] … y se guarda Cancelado`, tw().status === 'cancelled', tw().status);
    await edit(two.id);
    await p.getByTestId('order-cancel-toggle').click(); await wt(200);
    check(`[${tag}] al quitar la cancelación vuelve lo que dicen sus productos`, (await stageText()) === 'Entregado parcialmente', await stageText());
    await p.getByTestId('edit-item-status-1-delivered').click(); await wt(200);
    check(`[${tag}] 2 de 2 entregados → «Entregado»`, (await stageText()) === 'Entregado', await stageText());
    await save();
    check(`[${tag}] … y se guarda Entregado`, tw().status === 'delivered', tw().status);
    // En la ficha, los pasos ya no cambian el estado
    await p.goto(base + '/order-detail?orderId=' + target.id, { waitUntil: 'networkidle' }); await wt(2200);
    // (en el centro de la pantalla: en móvil, abajo está la barra de pestañas)
    await p.getByTestId('step-pending').evaluate(e => e.scrollIntoView({ block: 'center' })); await wt(400);
    await p.getByTestId('step-pending').click({ force: true }); await wt(800);
    check(`[${tag}] pulsar un paso de la ficha no cambia el estado`, tgt().status === 'shipped', tgt().status);
    // copia sin estados (Duplicar está en el menú «…»)
    const n0 = mock.db.orders.length;
    await p.getByTestId('more-actions-btn').click(); await wt(600);
    await p.getByText('Duplicar pedido…', { exact: true }).last().click(); await wt(700);
    await p.getByTestId('web-alert-btn-Duplicar').click(); await wt(2500);
    await p.getByTestId('web-alert-btn-Seguir aquí').click().catch(() => {}); await wt(500);
    const copy = mock.db.orders.length === n0 + 1 ? mock.db.orders[mock.db.orders.length - 1] : null;
    check(`[${tag}] la copia empieza sin estados de producto`, !!copy && copy.items.every(x => !x.item_status));
    // lista: puntos de color
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(2500);
    check(`[${tag}] la lista muestra cuántos están enviados`, /1 enviado|enviados/.test(await p.evaluate(() => document.body.innerText)));
    // animaciones terminan: nada se queda invisible
    const hidden = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="order-"]')].filter(e => getComputedStyle(e).opacity !== '1').length);
    check(`[${tag}] tras animarse todo queda visible`, hidden === 0);
    check(`[${tag}] sin errores`, errs.length === 0, errs.join(' / '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} fallos` : '\nOK   todo bien');
})();
