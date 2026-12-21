// Fabricantes (proveedores reales) y registro por producto: alta/edición en «Fabricantes», elegir fabricante
// en cada producto y registro pedido/recibido/pagado con fechas desde el editor; la ficha y la lista lo muestran.
// También: «Fabricantes» antiguo se llama ahora «Referencias de pedido».
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const OUT = process.env.OUT;
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[1440, 900, 'escritorio'], [1024, 768, 'portátil'], [390, 844, 'móvil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    const shot = async n => { if (OUT) await p.screenshot({ path: `${OUT}/fab-${w}-${n}.png` }); };
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2500);
    const body = () => p.evaluate(() => document.body.innerText);
    check(`[${tag}] menú con «Referencias» y «Fabricantes»`, /Referencias/.test(await body()) && /Fabricantes/.test(await body()));

    // Referencias de pedido (antes «Fabricantes»): mismos datos
    await p.goto(base + '/manufacturers', { waitUntil: 'networkidle' }); await wt(1500);
    // en el móvil el título es «Referencias», como su pestaña; desde 768 px, «Referencias de pedido»
    check(`[${tag}] «Referencias de pedido» conserva las que había`, (tag === 'móvil' ? /Referencias/ : /Referencias de pedido/).test(await body()) && (await body()).includes(mock.db.manufacturers[0].name));

    // Fabricantes: alta
    await p.goto(base + '/suppliers', { waitUntil: 'networkidle' }); await wt(1500);
    await p.getByTestId('create-supplier-btn').first().click(); await wt(500);
    await p.getByTestId('supplier-name-input').fill('Suministros Pepito');
    await p.getByTestId('supplier-contact-input').fill('Pepito');
    await p.getByTestId('supplier-phone-input').fill('600 111 222');
    await p.getByTestId('supplier-save-btn').click(); await wt(1200);
    check(`[${tag}] se añade un fabricante`, mock.db.suppliers.some(x => x.name === 'Suministros Pepito' && x.contact === 'Pepito'));
    // duplicado
    await p.getByTestId('create-supplier-btn').first().click(); await wt(400);
    await p.getByTestId('supplier-name-input').fill('suministros pepito');
    await p.getByTestId('supplier-save-btn').click(); await wt(800);
    check(`[${tag}] no deja repetir el nombre`, mock.db.suppliers.length === 1 && await p.getByTestId('web-alert').isVisible().catch(() => false));
    await p.getByTestId('web-alert-btn-OK').click().catch(() => p.getByTestId('web-alert').getByRole('button').first().click()); await wt(300);
    await p.getByText('Cancelar', { exact: true }).last().click(); await wt(400);
    const sup = mock.db.suppliers[0];
    // edición
    await p.getByTestId('supplier-menu-' + sup.id).click(); await wt(400);
    await p.getByText('Editar datos', { exact: true }).last().click(); await wt(400);
    await p.getByTestId('supplier-email-input').fill('pedidos@pepito.es');
    await p.getByTestId('supplier-save-btn').click(); await wt(1000);
    check(`[${tag}] se edita un fabricante`, mock.db.suppliers[0].email === 'pedidos@pepito.es');
    await shot('lista');

    // Editor del pedido (la ficha ya no cambia nada): elegir el fabricante del producto 0
    const o1 = () => mock.db.orders.find(o => o.id === 'o1');
    const total0 = o1().total_with_vat;
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2200);
    await p.getByTestId('edit-block-productos').first().click(); await wt(2800);
    await p.getByTestId('edit-item-supplier-0').click(); await wt(700);
    await p.getByText('Suministros Pepito', { exact: true }).last().click(); await wt(500);
    check(`[${tag}] en el editor se elige el fabricante del producto`, /Suministros Pepito/.test(await p.getByTestId('edit-item-supplier-0').innerText()));

    // Registro: pedido → recibido → pagado
    const add = async (type, date, note) => {
      await p.getByTestId('edit-item-log-add-0').click(); await wt(300);
      await p.getByTestId(`edit-item-log-type-0-${type}`).click(); await wt(150);
      await p.locator('[data-testid="edit-item-log-form-0"] input[type="date"]').fill(date);
      if (note) await p.getByTestId('edit-item-log-note-0').fill(note);
      await p.getByTestId('edit-item-log-save-0').click(); await wt(400);
    };
    const entries = () => p.locator('[data-testid^="edit-item-log-0-"]').count();
    const tr0 = () => p.getByTestId('edit-item-tracking-0').innerText();
    await add('ordered', '2026-11-03', 'Pedido nº 55');
    await add('received', '2026-11-06');
    await add('paid', '2026-11-08', 'Transferencia');
    check(`[${tag}] el registro tiene los tres apuntes con su fecha`, (await entries()) === 3 && /08\/11\/2026/.test(await tr0()) && /Pedido nº 55/.test(await tr0()), (await tr0()).replace(/\n/g, ' | ').slice(0, 300));
    // «Otro» sin nota no se apunta
    await p.getByTestId('edit-item-log-add-0').click(); await wt(300);
    await p.getByTestId('edit-item-log-type-0-other').click(); await p.getByTestId('edit-item-log-save-0').click(); await wt(400);
    check(`[${tag}] «Otro» pide una nota`, (await entries()) === 3 && /Escribe en la nota/.test(await tr0()));
    await p.getByTestId('edit-item-log-form-0').getByText('Cancelar', { exact: true }).click(); await wt(300);
    // quitar un apunte (el más reciente arriba: pagado)
    await p.getByTestId('edit-item-log-del-0-0').click(); await wt(400);
    check(`[${tag}] se puede quitar un apunte`, (await entries()) === 2 && /Recibido/.test(await p.getByTestId('edit-item-log-0-0').innerText()));
    await add('payment_pending', '2026-11-07');
    check(`[${tag}] se apunta «Pendiente de pago»`, /Pendiente de pago/.test(await p.getByTestId('edit-item-log-0-0').innerText()));
    await shot('registro');

    // Producto 1: fabricante nuevo desde el editor
    await p.getByTestId('edit-item-supplier-1').click(); await wt(600);
    await p.getByText('+ Nuevo fabricante…', { exact: true }).first().click(); await wt(400);
    await p.getByTestId('edit-item-newsupplier-input-1').fill('Importaciones Lola');
    await p.getByTestId('edit-item-newsupplier-save-1').click(); await wt(1500);
    check(`[${tag}] se crea un fabricante desde el producto`, mock.db.suppliers.some(x => x.name === 'Importaciones Lola') && /Importaciones Lola/.test(await p.getByTestId('edit-item-supplier-1').innerText()));
    check(`[${tag}] antes de guardar, el pedido no ha cambiado`, !o1().items[0].supplier_id && !(o1().items[0].supplier_log || []).length);

    // Guardar: resumen y confirmar
    await p.getByTestId('submit-order-btn').click(); await wt(1200);
    const rv = await p.getByTestId('changes-review').innerText();
    check(`[${tag}] el resumen enseña fabricantes y apuntes nuevos`, /Suministros Pepito/.test(rv) && /Importaciones Lola/.test(rv) && /Registro: apunte nuevo/.test(rv), rv.replace(/\n/g, ' | ').slice(0, 300));
    await p.getByTestId('changes-confirm').click(); await wt(2800);
    const log = o1().items[0].supplier_log || [];
    check(`[${tag}] se guardan fabricante y registro`, o1().items[0].supplier_id === sup.id && o1().items[0].supplier_name === 'Suministros Pepito' && o1().items[1].supplier_name === 'Importaciones Lola' && log.length === 3 && log.some(e => e.type === 'ordered' && e.date === '2026-11-03' && e.note === 'Pedido nº 55') && log.some(e => e.type === 'payment_pending' && e.date === '2026-11-07'), JSON.stringify(log.map(e => [e.type, e.date])));
    check(`[${tag}] no cambia importes`, o1().total_with_vat === total0);

    // La ficha lo enseña todo sin pulsar
    check(`[${tag}] al guardar vuelve a la ficha`, p.url().includes('/order-detail'), p.url());
    const supTxt = await p.getByTestId('item-supbox-0').first().innerText();
    check(`[${tag}] la ficha muestra recibido y el pago pendiente`, /Recibido\s*06\/11/.test(supTxt) && await p.getByTestId('item-paypend-0').first().isVisible(), supTxt.replace(/\n/g, ' '));
    const logTxt = await p.getByTestId('item-loglist-0').first().innerText();
    check(`[${tag}] la ficha enseña todo el registro, con notas y fechas`, /Pedido nº 55/.test(logTxt) && /Pendiente de pago/.test(logTxt) && /03\/11\/2026/.test(logTxt), logTxt.replace(/\n/g, ' | '));
    await shot('ficha');
    check(`[${tag}] la ficha muestra la referencia de pedido`, /Referencia de pedido/.test(await body()));

    // Lista: fabricantes reales del pedido
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(2500);
    const line = await p.getByTestId('order-suppliers-o1').first().innerText().catch(() => '');
    check(`[${tag}] la lista muestra los fabricantes del pedido`, /Suministros Pepito/.test(line) && /Importaciones Lola/.test(line), line);
    const panel = await p.getByTestId('incidents-panel').innerText();
    check(`[${tag}] el inicio muestra 1 incidencia por resolver`, /Incidencias por resolver/.test(panel) && /1 producto pendiente de pago/.test(panel), panel.replace(/\n/g, ' | '));
    check(`[${tag}] el pedido lleva la marca de pago pendiente`, await p.getByTestId('order-incidents-o1').first().isVisible());
    await p.getByTestId('filter-incidents').click(); await wt(1200);
    const rows = await p.locator('[data-testid^="order-row-"], [data-testid^="order-card-"]').count();
    check(`[${tag}] el filtro deja solo los pedidos con incidencias`, rows === 1 && /Incidencias por resolver/.test(await body()), String(rows));
    await shot('pedidos');
    await p.getByTestId('filter-incidents').click(); await wt(600);

    // Fabricantes: recuentos
    await p.goto(base + '/suppliers', { waitUntil: 'networkidle' }); await wt(1500);
    const card = await p.getByTestId('supplier-card-' + sup.id).innerText();
    check(`[${tag}] la tarjeta cuenta productos y lo que falta por pagar`, /1\s*Productos/.test(card) && /0\s*Por recibir/.test(card) && /1\s*Por pagar/.test(card), card.replace(/\n/g, ' | '));
    // copia del pedido: mantiene el fabricante, no el registro
    const hidden = await p.evaluate(() => [...document.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return e.innerText && e.children.length === 0 && Number(s.opacity) < 0.05; }).length);
    check(`[${tag}] tras animarse todo queda visible`, hidden === 0, String(hidden));
    check(`[${tag}] sin errores`, errs.length === 0, errs.join(' / '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nOK   todo bien');
  process.exit(fails ? 1 : 0);
})();
