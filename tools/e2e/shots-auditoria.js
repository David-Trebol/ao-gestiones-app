// Auditoría visual: todas las pantallas en 7 tamaños (DARK=1 en oscuro), con aviso si algo se sale por la derecha
// o hay errores en la consola. Deja las capturas en out/auditoria/. PORT=8780 node e2e/shots-auditoria.js
const fs = require('fs');
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed, seedFicha } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const dark = !!process.env.DARK;
const SIZES = [[320, 640, 'xs'], [390, 844, 'movil'], [844, 390, 'horizontal'], [768, 1024, 'tablet'], [1024, 768, 'portatil'], [1440, 900, 'ordenador'], [1920, 1080, 'ancho']];
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const OUT = 'out/auditoria';
fs.mkdirSync(OUT, { recursive: true });
// [nombre, dirección, ¿bajar hasta el final?]
const PAGES = [
  ['02-pedidos', '/', false],
  ['03-carpeta', '/?year=2026&ref=m1&t=1', false],
  ['04-ficha', '/order-detail?orderId=o1', false],
  ['05-ficha-final', '/order-detail?orderId=o1', true],
  ['06-editor', '/order-form?editOrderId=o1', false],
  ['07-nuevo', '/order-form', false],
  ['08-referencias', '/manufacturers', false],
  ['09-fabricantes', '/suppliers', false],
  ['10-graficos', '/graficos', false],
  ['11-ajustes', '/settings', false],
  ['12-ajustes-final', '/settings', true],
  ['13-papelera', '/settings/papelera', false],
  ['14-buscador', '/buscador?q=garcia', false],
  ['15-no-existe', '/esta-pagina-no-existe', false],
];
let fails = 0;

(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage(); await pg.setContent('<html><body><h2>OFERTA Nº OF-123</h2></body></html>'); const pdfBuf = await pg.pdf({ format: 'A4' }); await pg.close();
  for (const [w, h, tag] of SIZES.filter(([, , t]) => !only.length || only.includes(t))) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768, colorScheme: dark ? 'dark' : 'light' });
    if (dark) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db); seedFicha(mock.db, pdfBuf);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text())) errs.push(m.text()); });
    const wt = ms => p.waitForTimeout(ms);
    const sfx = `${tag}${dark ? '-oscuro' : ''}`;
    const check = async name => {
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) { fails++; console.log(`FAIL ${name} ${sfx}: se sale ${over}px por la derecha`); }
    };
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(900);
    await p.screenshot({ path: `${OUT}/01-login-${sfx}.png` }); await check('login');
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2200);
    for (const [name, url, bottom] of PAGES) {
      await p.goto(base + url, { waitUntil: 'networkidle' }); await wt(1800);
      if (bottom) { await p.mouse.move(w / 2, h / 2); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 2500); await wt(120); } await wt(600); }
      await p.screenshot({ path: `${OUT}/${name}-${sfx}.png` }); await check(name);
    }
    if (errs.length) { fails++; console.log(`FAIL errores ${sfx}: ${[...new Set(errs)].slice(0, 5).join(' | ')}`); }
    else console.log(`OK ${sfx}: ${PAGES.length + 1} pantallas`);
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FALLOS` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
