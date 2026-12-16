// Estado de cada producto (sin empezar / pendiente / enviado / entregado): se cambia en el editor (también «Estado de todos»),
// se guarda sin tocar importes y la ficha lo enseña con su color; propuestas de estado del pedido; la copia empieza sin estados;
// la lista lo muestra. Además: barra de progreso y animaciones.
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
    const bg = await p.evaluate(() => [0, 1].map(i => getComputedStyle(document.querySelector(`[data-testid="item-row-${i}"]`)).backgroundColor));
    check(`[${tag}] fila azul cielo (enviado) y amarilla (pendiente)`, /rgba\(14, 165, 233|rgba\(56, 189, 248/.test(bg[0]) && /rgba\(255, 204, 0/.test(bg[1]), bg.join(' | '));
    check(`[${tag}] la chapa muestra el estado`, (await p.getByTestId('item-status-0').first().innerText()).includes('Enviado'));
    const pillH = await p.getByTestId('order-status').evaluate(e => e.getBoundingClientRect().height);
    check(`[${tag}] estado del pedido arriba con tamaño ajustado`, pillH >= 46 && pillH <= 52, String(pillH));
    await edit();
    await p.getByTestId('edit-item-status-1-delivered').click(); await wt(200);
    await save();
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2500); await p.mouse.move(2, 2); await wt(500);
    const bgD = await p.evaluate(() => getComputedStyle(document.querySelector('[data-testid="item-row-1"]')).backgroundColor);
    check(`[${tag}] «Entregado» se guarda y tiene su color (verde)`, o1().items[1].item_status === 'delivered' && /rgba\(52, 199, 89|rgba\(48, 209, 88/.test(bgD), bgD);
    await edit();
    await p.getByTestId('edit-item-status-1-none').click(); await wt(200);
    await save();
    check(`[${tag}] «Sin empezar» quita el estado`, o1().items[1].item_status === undefined, String(o1().items[1].item_status));
    // «Estado de todos» en el editor (o1 tiene 2 productos)
    await edit();
    await p.getByTestId('edit-items-status-all').click(); await wt(600);
    check(`[${tag}] «Estado de todos» abre las 4 opciones`, (await Promise.all(['Sin empezar', 'Pendiente', 'Enviado', 'Entregado'].map(l => p.getByText(l, { exact: true }).last().isVisible()))).every(Boolean));
    await p.getByText('Enviado', { exact: true }).last().click(); await wt(500);
    await save();
    check(`[${tag}] «Estado de todos» marca todos los productos`, o1().items.every(x => x.item_status === 'shipped'), JSON.stringify(o1().items.map(x => x.item_status)));
    // Propuesta de estado del pedido: la ficha avisa y lleva al editor; allí se marca y se guarda
    const target = mock.db.orders.find(o => (o.status === 'pending' || o.status === 'processing') && o.items.length > 0);
    const tgt = () => mock.db.orders.find(o => o.id === target.id);
    await edit(target.id);
    for (let i = 0; i < target.items.length; i++) await p.getByTestId(`edit-item-status-${i}-shipped`).click();
    check(`[${tag}] el editor propone «Enviado» si todos han salido`, await p.getByTestId('edit-suggest-shipped').isVisible());
    await save();
    await p.goto(base + '/order-detail?orderId=' + target.id, { waitUntil: 'networkidle' }); await wt(2500);
    check(`[${tag}] la ficha avisa de que todos han salido sin cambiar el estado`, await p.getByTestId('suggest-shipped').isVisible() && tgt().status === target.status);
    await p.getByTestId('suggest-shipped').click(); await wt(2800);
    check(`[${tag}] el aviso lleva al editor, a «Pedido»`, /section=pedido/.test(p.url()) && await p.getByTestId('edit-suggest-shipped').isVisible(), p.url());
    await p.getByTestId('edit-suggest-shipped').click(); await wt(300);
    await save();
    check(`[${tag}] la propuesta cambia el estado del pedido al guardar`, tgt().status === 'shipped', tgt().status);
    await edit(target.id);
    for (let i = 0; i < target.items.length; i++) await p.getByTestId(`edit-item-status-${i}-delivered`).click();
    check(`[${tag}] con todo entregado propone «Entregado»`, await p.getByTestId('edit-suggest-delivered').isVisible());
    await p.getByTestId('edit-suggest-delivered').click(); await wt(300);
    await save();
    check(`[${tag}] … y se guarda`, tgt().status === 'delivered', tgt().status);
    // En la ficha, los pasos ya no cambian el estado
    await p.goto(base + '/order-detail?orderId=' + target.id, { waitUntil: 'networkidle' }); await wt(2200);
    // (en el centro de la pantalla: en móvil, abajo está la barra de pestañas)
    await p.getByTestId('step-pending').evaluate(e => e.scrollIntoView({ block: 'center' })); await wt(400);
    await p.getByTestId('step-pending').click({ force: true }); await wt(800);
    check(`[${tag}] pulsar un paso de la ficha no cambia el estado`, tgt().status === 'delivered');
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
