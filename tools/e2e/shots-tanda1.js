// Capturas del aviso «Deshacer» (y del «recuperado») en 7 tamaños, con comprobación de que cabe, no tapa la
// navegación y no corta el texto (DARK=1 en oscuro, ONLY=xs,movil solo esos). Deja las capturas en out/tanda1/.
// PORT=8780 node e2e/shots-tanda1.js   (BASE=https://… para la web publicada)
const fs = require('fs');
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const dark = !!process.env.DARK;
const SIZES = [[320, 640, 'xs'], [390, 844, 'movil'], [844, 390, 'horizontal'], [768, 1024, 'tablet'], [1024, 768, 'portatil'], [1440, 900, 'ordenador'], [1920, 1080, 'ancho']];
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const OUT = 'out/tanda1';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`OK ${name}`);
  else { fails++; console.log(`FAIL ${name} ${extra}`); }
};

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of SIZES.filter(([, , t]) => !only.length || only.includes(t))) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768, colorScheme: dark ? 'dark' : 'light' });
    if (dark) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    await p.goto(base + '/?r=' + Date.now(), { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(3000);
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(1800);
    await p.getByTestId('more-actions-btn').click(); await wt(500);
    await p.getByText('Eliminar pedido…', { exact: true }).last().click(); await wt(700);
    await p.getByTestId('web-alert-btn-Eliminar').click(); await wt(1400);
    await p.screenshot({ path: `${OUT}/${tag}-1-eliminado${dark ? '-oscuro' : ''}.png` });
    const t = p.getByTestId('undo-toast');
    const box = await t.boundingBox();
    const side = w >= 768;
    const nav = await p.getByTestId('nav-Pedidos').boundingBox();
    check(`[${tag}] el aviso cabe en la pantalla`, !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= h, JSON.stringify(box));
    check(`[${tag}] … no tapa la navegación`, !!box && !!nav && (side ? box.x >= nav.x + nav.width : box.y + box.height <= nav.y), JSON.stringify({ box, nav }));
    const msg = await p.getByTestId('toast-message').evaluate(e => ({ cut: e.scrollWidth > e.clientWidth + 1, h: Math.round(e.getBoundingClientRect().height), lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)) }));
    check(`[${tag}] … el texto no se corta y ocupa como mucho 2 líneas`, !msg.cut && msg.lines <= 2, JSON.stringify(msg));
    const act = await p.getByTestId('toast-action').boundingBox();
    check(`[${tag}] … el botón mide 44 px o más`, !!act && act.height >= 44 && act.width >= 44, JSON.stringify(act));
    // contraste del botón (naranja de la marca) sobre el fondo del aviso
    const contrast = await p.evaluate(() => {
      const lum = c => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const bg = lum(getComputedStyle(document.querySelector('[data-testid="undo-toast"]')).backgroundColor);
      const btn = [...document.querySelectorAll('[data-testid="toast-action"] *')].find(e => e.children.length === 0);
      const msgEl = document.querySelector('[data-testid="toast-message"]');
      const f = lum(getComputedStyle(btn).color), m = lum(getComputedStyle(msgEl).color);
      const r = (a, b2) => (Math.max(a, b2) + 0.05) / (Math.min(a, b2) + 0.05);
      return { boton: +r(f, bg).toFixed(2), texto: +r(m, bg).toFixed(2) };
    });
    check(`[${tag}] … contraste del botón y del texto ≥ 4,5:1`, contrast.boton >= 4.5 && contrast.texto >= 4.5, JSON.stringify(contrast));
    await p.getByTestId('toast-action').click(); await wt(1500);
    await p.screenshot({ path: `${OUT}/${tag}-2-recuperado${dark ? '-oscuro' : ''}.png` });
    const box2 = await p.getByTestId('undo-done-toast').boundingBox();
    check(`[${tag}] «recuperado» cabe y tiene su botón «Abrir»`, !!box2 && box2.x >= 0 && box2.x + box2.width <= w && box2.y + box2.height <= h && /Abrir/.test(await p.getByTestId('undo-done-toast').innerText()), JSON.stringify(box2));
    check(`[${tag}] sin errores de la página`, errs.length === 0, errs.join(' | ').slice(0, 200));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} fallos` : '\nOK   todo bien');
  process.exit(fails ? 1 : 0);
})();
