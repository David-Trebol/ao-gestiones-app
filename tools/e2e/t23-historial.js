// Historial de cambios en la ficha (quién, cuándo y qué cambió) y «Restaurar»: abre el editor con el pedido como estaba
// antes de ese cambio, enseña el resumen antes de guardar y, si se sale sin guardar, no cambia nada.
// En ordenador (1440) y móvil (390). PORT=8780 node e2e/t23-historial.js   (BASE=https://… para la web publicada)
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
const one = s => s.replace(/\s*\n\s*/g, ' | ');

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'móvil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    const o1 = () => mock.db.orders.find(o => o.id === 'o1');
    // el historial de la ficha empieza plegado (17/12/2026): se despliega pulsando su cabecera
    const openHistory = async () => { const t = p.getByTestId('history-card-toggle'); await t.scrollIntoViewIfNeeded(); if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); await wt(1200); };
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2500);

    // 1. Un cambio guardado desde el editor: estado y contacto
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2200);
    await p.getByTestId('edit-order-btn').click(); await wt(2800);
    // el estado del pedido lo dicen sus productos: los dos pasan a «Procesando»
    for (const i of [0, 1]) await p.getByTestId(`edit-item-status-${i}-pending`).click();
    await wt(200);
    await p.getByLabel('Contacto', { exact: true }).first().fill('Pedro Ruiz'); await wt(200);
    await p.getByTestId('submit-order-btn').click(); await wt(1200);
    await p.getByTestId('changes-confirm').click(); await wt(3000);
    check(`[${tag}] cambio guardado`, o1().status === 'processing' && o1().customer.contacto === 'Pedro Ruiz');
    check(`[${tag}] queda una copia de cómo estaba antes`, mock.db.order_history.length === 1 && mock.db.order_history[0].snapshot.status === 'delivered');

    // 2. La ficha enseña quién, cuándo y qué cambió
    check(`[${tag}] al guardar vuelve a la ficha`, p.url().includes('/order-detail'), p.url());
    await openHistory();
    const e0 = await p.getByTestId('history-entry-0').innerText().catch(() => '');
    check(`[${tag}] historial: quién y cuándo`, /David/.test(e0) && /\d{2}\/\d{2}\/\d{4} · \d{2}:\d{2}/.test(e0), one(e0));
    check(`[${tag}] historial: qué cambió (antes → ahora)`, /Estado \| Entregado\s+→\s+Procesando/.test(one(e0)) && /Contacto \| María García\s+→\s+Pedro Ruiz/.test(one(e0)), one(e0));

    // 3. «Restaurar»: el editor se abre con los datos de antes, sin guardar nada todavía
    await p.getByTestId('history-restore-0').click(); await wt(3000);
    check(`[${tag}] «Restaurar» abre el editor con el aviso`, /\/order-form/.test(p.url()) && /restore=/.test(p.url()) && await p.getByTestId('restore-banner').isVisible(), p.url());
    check(`[${tag}] … con los datos de antes`, (await p.getByLabel('Contacto', { exact: true }).first().inputValue()) === 'María García');
    check(`[${tag}] … sin haber guardado nada`, o1().status === 'processing' && o1().customer.contacto === 'Pedro Ruiz' && mock.db.order_history.length === 1);

    // salir sin guardar: pregunta y no cambia nada
    await p.getByTestId('form-cancel').click(); await wt(800);
    check(`[${tag}] salir sin guardar pregunta antes`, await p.getByTestId('web-alert').isVisible().catch(() => false));
    await p.getByTestId('web-alert-btn-Salir sin guardar').click(); await wt(2200);
    check(`[${tag}] … y el pedido se queda como está`, o1().status === 'processing' && o1().customer.contacto === 'Pedro Ruiz' && mock.db.order_history.length === 1 && p.url().includes('/order-detail'), p.url());

    // 4. Restaurar y guardar: resumen antes → ahora y vuelve a como estaba
    await openHistory();
    await p.getByTestId('history-restore-0').click(); await wt(3000);
    await p.getByTestId('submit-order-btn').click(); await wt(1200);
    const rv = one(await p.getByTestId('changes-review').innerText());
    check(`[${tag}] el resumen enseña lo que vuelve atrás`, /Procesando[\s\S]*Entregado/.test(rv) && /Pedro Ruiz[\s\S]*María García/.test(rv), rv.slice(0, 300));
    await p.getByTestId('changes-confirm').click(); await wt(3000);
    check(`[${tag}] el pedido vuelve a como estaba`, o1().status === 'delivered' && o1().customer.contacto === 'María García');
    check(`[${tag}] la restauración también queda en el historial (se puede deshacer)`, mock.db.order_history.length === 2);
    await openHistory();
    check(`[${tag}] la ficha enseña los dos cambios`, (await p.getByTestId('history-entry-1').count()) === 1 && /Procesando\s+→\s+Entregado/.test(one(await p.getByTestId('history-entry-0').innerText())));
    check(`[${tag}] sin errores de la página`, errs.length === 0, errs.join(' / '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} fallos` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
