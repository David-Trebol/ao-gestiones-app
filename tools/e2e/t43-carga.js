// Carga de la app (paso 7): cada pantalla se descarga aparte, el resto baja solo después, y si falta un trozo
// (sin conexión o versión nueva publicada) sale un aviso con salida. Env: BASE o PORT, SIZES, OUT (fotos), DARK=1
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed, seedFicha } = require('./seed');
const fs = require('fs');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const OUT = process.env.OUT, dark = !!process.env.DARK;
const sizes = (process.env.SIZES || '320x568,390x844,844x390,768x1024,1024x768,1440x900,1920x1080').split(',').map(s => s.split('x').map(Number));
const TROZOS = ['order-detail', 'order-form', 'buscador', 'suppliers', 'manufacturers', 'graficos', 'settings', 'papelera', 'registro'];
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra && !ok ? ' — ' + extra : ''}`); if (!ok) fails++; };

(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  await Promise.all(sizes.map(async ([w, h]) => {
    const t = `[${w}×${h}]`, movil = w < 768 || h < 500;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: movil, hasTouch: movil, reducedMotion: 'reduce' });
    if (dark) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db); seedFicha(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    // cómo contesta el servidor a los trozos de pantalla: 'bien', 'cortado' (sin conexión), 'no está' (404) o 'lento'
    let modo = 'bien'; const pedidos = [];
    await ctx.route(new RegExp(`/_expo/static/js/web/(${TROZOS.join('|')})-[0-9a-f]+\\.js`), async r => {
      if (modo === 'cortado') return r.abort();
      if (modo === 'no está') return r.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' });
      if (modo === 'lento') await new Promise(z => setTimeout(z, 1200));
      return r.continue();
    });
    const p = await ctx.newPage(); p.setDefaultTimeout(12000);
    // cuenta solo lo que ha llegado entero y bien (un 404 no es una pantalla descargada)
    p.on('requestfinished', async q => {
      const n = q.url().match(/web\/([a-z-]+)-[0-9a-f]+\.js/)?.[1], z = await q.response().catch(() => null);
      if (TROZOS.includes(n) && z?.status() === 200 && /javascript/.test(z.headers()['content-type'] ?? '')) pedidos.push(n);
    });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const id = x => p.getByTestId(x);
    const shot = async n => { if (OUT) { await p.waitForTimeout(350); await p.screenshot({ path: `${OUT}/${n}-${w}${dark ? 'o' : ''}.png` }); } };
    try {
      await p.goto(base + '/', { waitUntil: 'networkidle' });
      await id('login-username').fill('admin@ao-gestiones.test'); await id('login-password').fill(PASSWORD);
      await p.waitForTimeout(1800);
      check(`${t} antes de entrar no se baja ninguna pantalla`, pedidos.length === 0, pedidos.join(','));
      await id('login-submit').click(); await id('home-mode-lista').waitFor();
      check(`${t} Pedidos sale sin esperar a las demás`, pedidos.length === 0, pedidos.join(','));
      for (let i = 0; i < 60 && pedidos.length < TROZOS.length; i++) await p.waitForTimeout(100);
      check(`${t} después bajan solas todas, una vez cada una`, TROZOS.every(x => pedidos.filter(y => y === x).length === 1), pedidos.join(','));

      // Ya están todas: aunque el servidor deje de tenerlas (versión nueva), se abren
      modo = 'no está';
      await id('home-mode-lista').click();
      await p.locator('[data-testid^="order-row-"], [data-testid^="order-card-"]').first().click();
      await id('order-sheet-btn').first().waitFor();
      check(`${t} con todo bajado, la ficha abre aunque ya no esté en el servidor`, await p.getByTestId('pantalla-fallo').count() === 0);

      // y las demás pestañas, igual
      const mal = [];
      for (const n of ['Referencias', 'Fabricantes', 'Gráficos', 'Ajustes', 'Buscador']) {
        await p.getByTestId(`nav-${n}`).first().click(); await p.waitForTimeout(250);
        if (await id('pantalla-fallo').count() || await id('pantalla-cargando').count()) mal.push(n);
      }
      check(`${t} también se abren las otras pestañas`, mal.length === 0, mal.join(','));

      // Enlace directo sin que el trozo llegue: aviso con «Reintentar» y «Recargar»
      for (const m of ['cortado', 'no está']) {
        modo = m; await p.goto(base + '/buscador', { waitUntil: 'networkidle' });
        await id('pantalla-fallo').waitFor();
        const c = await p.evaluate(() => {
          const v = [...document.querySelectorAll('[data-testid="pantalla-reintentar"],[data-testid="pantalla-recargar"]')].map(e => { const r = e.getBoundingClientRect(); const q = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { h: r.height, a: r.left >= 0 && r.right <= innerWidth, libre: e.contains(q) }; });
          return { v, d: document.documentElement.scrollWidth - innerWidth };
        });
        check(`${t} ${m}: aviso con los dos botones a mano`, c.v.length === 2 && c.v.every(x => x.h >= 44 && x.a && x.libre) && c.d <= 0, JSON.stringify(c));
      }
      await shot('fallo');
      modo = 'bien'; await id('pantalla-reintentar').click(); await id('pantalla-fallo').waitFor({ state: 'detached' });
      await id('pantalla-cargando').waitFor({ state: 'detached' });
      check(`${t} «Reintentar» abre la pantalla`, /buscador/.test(p.url()) && await p.locator('input').count() > 0);

      // Conexión lenta: se avisa de que está cargando y luego sale el pedido
      modo = 'lento'; await p.goto(base + '/order-detail?orderId=o1');
      await p.locator('[data-testid="pantalla-cargando"] [role="progressbar"]').waitFor();
      check(`${t} conexión lenta: se ve que está cargando`, true); await shot('cargando');
      await id('order-sheet-btn').first().waitFor();
      check(`${t} conexión lenta: la ficha llega`, true);
      check(`${t} sin errores`, errs.length === 0, errs.join(' | '));
    } catch (e) { check(`${t} recorrido completo`, false, e.message.split('\n').slice(0, 4).join(' ')); if (OUT) await p.screenshot({ path: `${OUT}/ERROR-${w}.png` }); }
    await ctx.close();
  }));
  await b.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK'); process.exit(fails ? 1 : 0);
})();
