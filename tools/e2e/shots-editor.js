// Capturas del editor del pedido con archivo adjunto, dirección de entrega y un producto con seguimiento
// (OUT, DARK=1, NOFILE=1 sin archivo, SIZES="320x700,390x844,844x390,768x1024,1024x768,1440x900,1920x1080")
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || 'http://localhost:8780';
const OUT = process.env.OUT || path.join(__dirname, '../out');
const sizes = (process.env.SIZES || '320x700,390x844,844x390,768x1024,1024x768,1440x900,1920x1080').split(',').map(s => s.split('x').map(Number));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const pdf = path.join(OUT, 'proforma-prueba.pdf');
  if (!fs.existsSync(pdf)) { const pg = await b.newPage(); await pg.setContent('<h2 style="font-family:Arial;padding:40px">PROFORMA Nº PF-777</h2>'); await pg.pdf({ path: pdf, format: 'A4' }); await pg.close(); }
  for (const [w, h] of sizes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: process.env.DARK ? 'dark' : 'light', isMobile: w < 768, hasTouch: w < 768 });
    if (process.env.DARK) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db);
    mock.db.suppliers.push({ id: 's1', name: 'Siemens Distribución', contact: 'Luis', phone: '', email: '', notes: '', created_at: '2026-01-01' });
    const o1 = mock.db.orders.find(o => o.id === 'o1');
    o1.items[0] = { ...o1.items[0], item_status: 'shipped', supplier_id: 's1', supplier_name: 'Siemens Distribución', supplier_log: [{ id: 'e1', type: 'ordered', date: '2026-11-20', note: 'Pedido nº 4521', created_at: '2026-11-20T10:00:00Z' }] };
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2500);
    await p.goto(base + '/order-form?editOrderId=o1', { waitUntil: 'networkidle' }); await wt(2000);
    await p.getByTestId('delivery-toggle').click(); await wt(200);
    await p.getByTestId('delivery-name').fill('Almacén Norte');
    if (!process.env.NOFILE) {
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByTestId('files-attach').click()]);
      await fc.setFiles(pdf); await wt(2500);
    }
    const tag = `${process.env.DARK ? 'dark-' : ''}${process.env.NOFILE ? 'sin-archivo-' : ''}${w}x${h}`;
    const shot = n => p.screenshot({ path: path.join(OUT, `editor-${tag}-${n}.png`) });
    const scrollTo = async id => { await p.getByTestId(id).first().scrollIntoViewIfNeeded(); await wt(500); };
    await p.evaluate(() => { const s = [...document.querySelectorAll('*')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2); s.forEach(e => { e.scrollTop = 0; }); });
    await wt(500); await shot('1-arriba');
    await scrollTo('delivery-fields'); await shot('2-entrega');
    await scrollTo('edit-item-tracking-0'); await shot('3-producto');
    await p.getByTestId('submit-order-btn').first().click(); await wt(900); await shot('4-resumen');
    // Desbordes horizontales
    const over = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    console.log(`${tag}: ${over ? 'SCROLL HORIZONTAL' : 'ok'}${errs.length ? ' · errores: ' + errs.join(' | ') : ''}`);
    await ctx.close();
  }
  await b.close();
})();
