// «Cada producto manda y el pedido lo resume» (17/12/2026): el estado del pedido sale de sus productos.
// Todos enviados → «Enviado»; parte → «Enviado parcialmente»; 3 de 4 entregados → «Entregado parcialmente»;
// pedidos de antes (sin estado en ningún producto) se ven igual que siempre; Cancelado se pone a mano.
// Comprueba la lista (insignias, contadores y filtro), el Buscador y la ficha, en ordenador y móvil, claro y oscuro.
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };

/**
 * Pedidos de prueba: o3 con un producto enviado y otro sin empezar, y guardado como «Pendiente» (como algunos pedidos
 * reales de antes); o4 con 4 productos, 3 entregados; o2 sin productos («Procesando»).
 */
function prepare(db) {
  const o3 = db.orders.find(o => o.id === 'o3');
  o3.status = 'pending';
  o3.items = o3.items.map((x, i) => (i === 0 ? { ...x, item_status: 'shipped' } : { ...x }));
  db.orders.find(o => o.id === 'o2').items = [];
  const o4 = db.orders.find(o => o.id === 'o4');
  const it = o4.items[0];
  o4.items = ['delivered', 'delivered', 'delivered', 'shipped'].map((s, i) => ({ ...it, product_name: `${it.product_name || 'Producto'} ${i + 1}`, item_status: s }));
}

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag, dark] of [[1440, 900, 'escritorio', false], [390, 844, 'móvil', false], [390, 844, 'móvil oscuro', true]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    const mock = createMock(); seed(mock.db); prepare(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    if (dark) { await p.evaluate(() => localStorage.setItem('@ao_theme_mode', 'dark')); await p.reload({ waitUntil: 'networkidle' }); await wt(1000); }
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2800);

    // 1. Lista: insignias con «parcialmente»
    const rowSel = id => (w >= 1024 ? `order-row-${id}` : `order-card-${id}`);
    const rowText = async id => (await p.getByTestId(rowSel(id)).first().innerText()).replace(/\s+/g, ' ');
    check(`[${tag}] lista: 1 de 2 enviados → «Enviado parcialmente»`, (await rowText('o3')).includes('Enviado parcialmente'), await rowText('o3'));
    check(`[${tag}] lista: 3 de 4 entregados → «Entregado parcialmente»`, (await rowText('o4')).includes('Entregado parcialmente'), await rowText('o4'));
    check(`[${tag}] lista: pedido de antes sin cambios («Entregado»)`, /Entregado(?! parcialmente)/.test(await rowText('o1')), await rowText('o1'));
    check(`[${tag}] lista: la insignia parcial va con borde discontinuo`, (await p.getByTestId('status-badge-shipped-parcial').first().evaluate(e => getComputedStyle(e).borderStyle)) === 'dashed');
    check(`[${tag}] lista: los puntos dicen cuántos («1 enviado · 1 pendiente»)`, /1 enviado · 1 pendiente/.test(await rowText('o3')), await rowText('o3'));

    // 2. Contadores: lo parcial cuenta en su etapa (o4 en Entregado junto a o1; o3 en Enviado)
    const counter = async st => Number(((await p.getByTestId(`counter-${st}`).first().getAttribute('aria-label')) || '').match(/: (\d+) pedido/)?.[1] ?? -1);
    check(`[${tag}] contadores: Entregado 2, Enviado 1, Pendiente 0`, (await counter('delivered')) === 2 && (await counter('shipped')) === 1 && (await counter('pending')) === 0,
      `${await counter('delivered')} / ${await counter('shipped')} / ${await counter('pending')}`);
    await p.getByTestId('counter-delivered').first().click(); await wt(900);
    const shown = await p.locator(`[data-testid^="${w >= 1024 ? 'order-row-' : 'order-card-'}"]`).evaluateAll(els => els.map(e => e.getAttribute('data-testid')));
    check(`[${tag}] filtro «Entregado»: incluye el entregado parcialmente`, shown.some(x => x.endsWith('o4')) && shown.some(x => x.endsWith('o1')) && !shown.some(x => x.endsWith('o3')), shown.join(', '));
    await p.getByTestId('counter-delivered').first().click(); await wt(600);

    // 3. Ficha: 3 de 4 entregados
    await p.goto(base + '/order-detail?orderId=o4', { waitUntil: 'networkidle' }); await wt(2600);
    check(`[${tag}] ficha: estado «Entregado parcialmente»`, (await p.getByTestId('order-status').innerText()).includes('Entregado parcialmente'));
    check(`[${tag}] ficha: «3 de 4 entregados» bajo los pasos`, (await p.getByTestId('stage-partial').innerText()).includes('3 de 4 entregados'));
    const kpi = (await p.getByTestId('kpi-Productos').innerText()).replace(/\s+/g, ' ');
    check(`[${tag}] ficha: cifra «Productos» 3 de 4 entregados`, /3 de 4 entregados/.test(kpi), kpi);
    const dots = await p.evaluate(() => ['delivered', 'shipped'].map(s => { const e = document.querySelector(`[data-testid="step-${s}"] > div`); return e ? getComputedStyle(e).backgroundColor : ''; }));
    check(`[${tag}] ficha: el punto de «Entregado» va hueco y el de «Enviado» lleno`, dots[0] !== dots[1] && !!dots[0] && !!dots[1], dots.join(' | '));
    // un enviado y otro sin empezar: «Procesando» no sale como hecho, porque uno ni se ha pedido
    await p.goto(base + '/order-detail?orderId=o3', { waitUntil: 'networkidle' }); await wt(2400);
    const lab = async s => (await p.getByTestId(`step-${s}`).getAttribute('aria-label')) || '';
    check(`[${tag}] ficha: con uno sin empezar, «Procesando» va hueco (algunos productos) y «Pendiente» sin marca de hecho`, /algunos productos/.test(await lab('processing')) && /estado actual, parcialmente/.test(await lab('shipped')) && /todos han llegado/.test(await lab('pending')),
      `${await lab('pending')} | ${await lab('processing')} | ${await lab('shipped')}`);
    // pedido de antes: igual que siempre
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2400);
    const st1 = await p.getByTestId('order-status').innerText();
    check(`[${tag}] ficha de antes: «Entregado» sin parcialmente`, st1.includes('Entregado') && !st1.includes('parcialmente') && (await p.getByTestId('stage-partial').count()) === 0, st1);
    check(`[${tag}] ficha de antes: sus productos salen como entregados`, (await p.getByTestId('item-status-0').first().innerText()).includes('Entregado'));

    // 4. Buscador: la insignia también dice «parcialmente»
    await p.goto(base + '/buscador?q=TPG', { waitUntil: 'networkidle' }); await wt(2400);
    check(`[${tag}] Buscador: «Enviado parcialmente»`, (await p.locator('[data-testid="status-badge-shipped-parcial"]').count()) > 0);

    // 5. Editor: cancelar y quitar la cancelación no deja cambios de más; sin productos, vuelve el estado de antes
    const stageText = async () => (await p.getByTestId('order-stage-label').innerText()).trim();
    for (const [id, want] of [['o3', 'Enviado parcialmente'], ['o2', 'Procesando']]) {
      await p.goto(base + '/order-detail?orderId=' + id, { waitUntil: 'networkidle' }); await wt(2200);
      await p.getByTestId('edit-order-btn').click(); await wt(2800);
      await p.getByTestId('order-cancel-toggle').click(); await wt(250);
      const mid = await stageText();
      await p.getByTestId('order-cancel-toggle').click(); await wt(250);
      check(`[${tag}] editor ${id}: cancelar y quitarlo vuelve a «${want}»`, mid === 'Cancelado' && (await stageText()) === want, `${mid} → ${await stageText()}`);
      await p.getByTestId('form-cancel').click(); await wt(1500);
      const asked = await p.getByTestId('web-alert').isVisible().catch(() => false);
      check(`[${tag}] editor ${id}: … sin cambios que guardar (sale sin preguntar)`, !asked && p.url().includes('/order-detail'), p.url());
      if (asked) { await p.getByTestId('web-alert-btn-Salir sin guardar').click().catch(() => {}); await wt(1500); }
    }

    // 6. Nada se sale de la pantalla
    const over = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(`[${tag}] sin desbordes horizontales`, !over);
    check(`[${tag}] sin errores`, errs.length === 0, errs.join(' / '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} fallos` : '\nOK   todo bien');
})();
