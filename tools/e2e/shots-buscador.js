// Capturas del Buscador en 7 tamaños y comprobación de que nada se sale por la derecha.
// PORT=8780 node e2e/shots-buscador.js   (DARK=1 en oscuro · ONLY=xs,movil para algunos tamaños)
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed, seedFicha } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const dark = !!process.env.DARK;
const SIZES = [[320, 640, 'xs'], [390, 844, 'movil'], [844, 390, 'horizontal'], [768, 1024, 'tablet'], [1024, 768, 'portatil'], [1440, 900, 'ordenador'], [1920, 1080, 'ancho']];
const only = (process.env.ONLY || '').split(',').filter(Boolean);
let fails = 0;

(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage(); await pg.setContent('<html><body><h2>OFERTA Nº OF-123</h2></body></html>'); const pdfBuf = await pg.pdf({ format: 'A4' }); await pg.close();
  for (const [w, h, tag] of SIZES.filter(([, , t]) => !only.length || only.includes(t))) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768, colorScheme: dark ? 'dark' : 'light' });
    if (dark) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db); seedFicha(mock.db, pdfBuf);
    mock.db.suppliers.push({ id: 's2', name: 'Grundfos España', contact: 'Ana Torres', phone: '+34 600 111 222', email: 'pedidos@grundfos.es', notes: '', created_at: '2026-01-01' });
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    const sfx = `${tag}${dark ? '-oscuro' : ''}`;
    const overflow = async name => {
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) { fails++; console.log(`FAIL ${name} ${sfx}: se sale ${over}px por la derecha`); }
    };
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(800);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2200);

    await p.getByTestId('nav-Buscador').click(); await wt(1200);
    await p.screenshot({ path: `out/busc-vacio-${sfx}.png` }); await overflow('buscador vacío');
    for (const [q, name] of [['garcia', 'resultados'], ['28001', 'cp'], ['ACM-2026-001', 'pedido'], ['siemens', 'fabricante']]) {
      await p.getByTestId('global-search').fill(q); await wt(700);
      await p.evaluate(() => document.activeElement && document.activeElement.blur()); await wt(200);
      await p.screenshot({ path: `out/busc-${name}-${sfx}.png` }); await overflow(`buscador ${name}`);
    }
    await p.getByTestId('global-search').fill('TPG'); await wt(600);
    await p.getByTestId('search-top').click(); await wt(1300);
    await p.screenshot({ path: `out/busc-referencia-${sfx}.png` }); await overflow('referencia resaltada');
    if (errs.length) { fails++; console.log(`FAIL errores ${sfx}: ${errs.join(' | ')}`); }
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} problemas` : 'OK sin desbordes');
  process.exit(fails ? 1 : 0);
})();
