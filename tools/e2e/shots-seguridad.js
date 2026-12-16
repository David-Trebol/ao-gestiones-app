// Capturas de lo nuevo de seguridad en 7 tamaños: Ajustes (Datos), Papelera, «Eliminar todo» y la espera del bloqueo de edición.
// Comprueba además que nada se sale por la derecha. PORT=8780 node e2e/shots-seguridad.js   (DARK=1 en oscuro)
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const dark = !!process.env.DARK;
const SIZES = [[320, 640, 'xs'], [390, 844, 'movil'], [844, 390, 'horizontal'], [768, 1024, 'tablet'], [1024, 768, 'portatil'], [1440, 900, 'ordenador'], [1920, 1080, 'ancho']];
let fails = 0;

(async () => {
  const b = await chromium.launch();
  // ONLY=xs,movil para repetir solo algunos tamaños
  const only = (process.env.ONLY || '').split(',').filter(Boolean);
  for (const [w, h, tag] of SIZES.filter(([, , t]) => !only.length || only.includes(t))) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768, colorScheme: dark ? 'dark' : 'light' });
    if (dark) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db);
    // un pedido ya borrado para que la papelera tenga algo
    const gone = mock.db.orders.find(o => o.id === 'o3');
    mock.db.orders = mock.db.orders.filter(o => o.id !== 'o3');
    mock.db.order_history.push({ id: 1, order_id: 'o3', action: 'delete', snapshot: gone, changed_by: 'u1', changed_by_name: 'David', changed_at: '2026-12-16T09:41:00Z' });
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage();
    const wt = ms => p.waitForTimeout(ms);
    const sfx = `${tag}${dark ? '-oscuro' : ''}`;
    const overflow = async (name) => {
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) { fails++; console.log(`FAIL ${name} ${sfx}: se sale ${over}px por la derecha`); }
    };
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(800);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2200);

    await p.goto(base + '/settings', { waitUntil: 'networkidle' }); await wt(1800);
    await p.getByTestId('trash-btn').scrollIntoViewIfNeeded(); await wt(500);
    await p.screenshot({ path: `out/seg-ajustes-${sfx}.png` }); await overflow('ajustes');
    await p.getByTestId('delete-all-btn').scrollIntoViewIfNeeded(); await p.getByTestId('delete-all-btn').click(); await wt(700);
    await p.getByTestId('delete-confirm-input').fill('BORRAR TODO'); await wt(300);
    await p.screenshot({ path: `out/seg-borrar-${sfx}.png` }); await overflow('borrar todo');
    await p.getByTestId('delete-cancel-btn').click(); await wt(400);

    await p.goto(base + '/settings/papelera', { waitUntil: 'networkidle' }); await wt(1800);
    await p.screenshot({ path: `out/seg-papelera-${sfx}.png` }); await overflow('papelera');

    mock.lockHolder = { name: 'Laura Martínez', since: new Date().toISOString() };
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(1800);
    await p.getByTestId('edit-order-btn').click(); await wt(2000);
    await p.screenshot({ path: `out/seg-bloqueo-${sfx}.png` }); await overflow('bloqueo');
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} problemas` : 'OK sin desbordes');
  process.exit(fails ? 1 : 0);
})();
