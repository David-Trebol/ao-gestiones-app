// Capturas de la ficha del pedido (OUT, DARK=1, SIZES="1440x900,390x844")
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed, seedFicha } = require('./seed');
const base = process.env.BASE || 'http://localhost:8780';
const OUT = process.env.OUT || __dirname + '/../out';
const sizes = (process.env.SIZES || '1440x900,390x844').split(',').map(s => s.split('x').map(Number));
(async () => {
  const b = await chromium.launch();
  // PDF de muestra para el archivo guardado del pedido
  let pdfBuf = null;
  { const pg = await b.newPage(); await pg.setContent('<html><body style="font-family:Arial;padding:40px"><h2>OFERTA Nº OF-123</h2><p>Construcciones García S.A.</p></body></html>'); pdfBuf = await pg.pdf({ format: 'A4' }); await pg.close(); }
  for (const [w, h] of sizes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: process.env.DARK ? 'dark' : 'light', isMobile: w < 768, hasTouch: w < 768 });
    if (process.env.DARK) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db);
    if (!process.env.BASIC) seedFicha(mock.db, pdfBuf);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await p.waitForTimeout(2500);
    await p.goto(base + '/order-detail?orderId=' + (process.env.ID || 'o1'), { waitUntil: 'networkidle' }); await p.waitForTimeout(2200);
    if (process.env.ACT) {
      // estados de producto: se cambian en el editor y se guardan (la ficha es de solo lectura)
      await p.goto(base + '/order-form?editOrderId=' + (process.env.ID || 'o1') + '&section=productos', { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
      await p.getByTestId('edit-item-status-0-delivered').click(); await p.getByTestId('edit-item-status-1-pending').click();
      await p.getByTestId('submit-order-btn').click(); await p.waitForTimeout(1200);
      await p.getByTestId('changes-confirm').click(); await p.waitForTimeout(2500);
      await p.evaluate(() => { const s = [...document.querySelectorAll('*')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2).pop(); if (s) s.scrollTop = 0; });
      await p.waitForTimeout(600);
    }
    const tag = `${process.env.DARK ? 'dark-' : ''}${w}`;
    await p.screenshot({ path: `${OUT}/ficha-${tag}.png` });
    const sc = await p.evaluate(() => { const s = [...document.querySelectorAll('*')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2 && !e.closest('[aria-hidden="true"]')).pop(); return s ? s.scrollHeight / s.clientHeight : 1; });
    for (let i = 1; i < Math.min(Math.ceil(sc), 5); i++) {
      await p.evaluate(i => { const s = [...document.querySelectorAll('*')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2 && !e.closest('[aria-hidden="true"]')).pop(); s.scrollTop = i * s.clientHeight * 0.85; }, i);
      await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/ficha-${tag}-${i}.png` });
    }
    if (errs.length) console.log(tag, 'errores', errs);
    await ctx.close();
  }
  await b.close();
})();
