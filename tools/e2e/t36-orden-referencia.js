// Orden dentro de una referencia (20/12/2026): la referencia propia más alta arriba; sin número propio, detrás.
// node e2e/t36-orden-referencia.js  (PORT)
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const results = [];
const check = (n, ok, x = '') => results.push((ok ? 'OK  ' : 'FAIL') + ' ' + n + (x ? ' — ' + x : ''));
(async () => {
  const b = await chromium.launch();
  for (const vp of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    const tag = `[${vp.width}]`;
    const ctx = await b.newContext({ viewport: vp });
    const mock = createMock(); seed(mock.db);
    const byId = id => mock.db.orders.find(o => o.id === id);
    const clone = (id, ref, created) => ({ ...JSON.parse(JSON.stringify(byId('o1'))), id, reference_number: ref, created_at: created });
    mock.db.orders.push(clone('o6', 'ACM-2026-003', '2026-04-10T10:00:00Z'), clone('o7', 'ACM-2026-004', '2026-05-10T10:00:00Z'));
    // o2 se creó antes que o1 pero tiene la referencia más alta; o6 es el más nuevo pero no tiene número propio
    Object.assign(byId('o1'), { custom_reference: 'ACM-633', created_at: '2026-03-10T10:00:00Z' });
    Object.assign(byId('o2'), { custom_reference: '634', created_at: '2026-02-10T10:00:00Z' });
    Object.assign(byId('o6'), { custom_reference: '' });
    Object.assign(byId('o7'), { custom_reference: 'ACM-628' });
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const w = ms => p.waitForTimeout(ms);
    await p.goto(process.env.BASE || `http://localhost:${process.env.PORT || 8780}`, { waitUntil: 'networkidle' }); await w(1200);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test'); await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await w(2500);
    await p.getByTestId('home-mode-carpetas').click(); await w(1000);
    await p.getByTestId('year-folder-2026').click(); await w(1000);
    await p.getByTestId('manufacturer-folder-ACM').click(); await w(1200);
    const ids = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="order-row-"],[data-testid^="order-card-"]')]
      .map(e => e.getAttribute('data-testid')).filter(t => /^order-(row|card)-o\d+$/.test(t)).map(t => t.replace(/^order-(row|card)-/, '')));
    check(`${tag} carpeta ACM 2026: 634, 633, 628 y detrás el que no tiene número propio`, JSON.stringify(ids) === JSON.stringify(['o2', 'o1', 'o7', 'o6']), ids.join(', '));
    check(`${tag} sin errores de página`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(results.join('\n'));
  const fails = results.filter(r => r.startsWith('FAIL')).length;
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
