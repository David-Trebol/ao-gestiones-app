// Prueba de volumen: miles de pedidos en el Supabase simulado.
// Mide lo que tarda en salir la lista, la memoria, lo que pesa la descarga y lo que tarda cada pantalla.
// «Bloqueo» = milisegundos en los que la página no responde (suma de tareas largas por encima de 50 ms).
// Uso: PORT=8780 node e2e/perf-volumen.js   ·   N=1000,5000 PERFILES=movil node e2e/perf-volumen.js
//      FOCO=1 también mide la recarga al volver a la pestaña (espera 31 s por perfil).
const { chromium } = require('playwright');
const { createMock, PASSWORD, routeRealtime } = require('./mock');
const { seedVolume } = require('./seedbig');

const base = process.env.BASE || 'http://localhost:' + (process.env.PORT || '8780');
const NS = (process.env.N || '1000,5000,10000').split(',').map(Number);
const PERFILES = (process.env.PERFILES || 'ordenador,movil').split(',');
const FOCO = process.env.FOCO === '1';
const SUPA = 'https://ixsosbtieclihoizmszq.supabase.co/**';

const cards = '[data-testid^="order-card-"], [data-testid^="order-row-"]';

(async () => {
  const b = await chromium.launch();
  const filas = [];
  for (const n of NS) {
    for (const perfil of PERFILES) {
      const movil = perfil === 'movil';
      const ctx = await b.newContext(movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
      const mock = createMock();
      seedVolume(mock.db, n);
      const jsonMedio = Math.round(JSON.stringify(mock.db.orders).length / mock.db.orders.length);
      await ctx.route(SUPA, mock.handler);
      const rt = await routeRealtime(ctx);
      await ctx.addInitScript(() => {
        window.__lt = [];
        try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch {}
      });
      const p = await ctx.newPage();
      const cdp = await ctx.newCDPSession(p);
      if (movil) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      let bytes = 0, peticiones = 0;
      const pendientes = [];
      // El cuerpo de cada respuesta se lee aparte: antes de sumar hay que esperar a que se hayan leído todos
      p.on('response', r => { if (/\/rest\/v1\/orders\?/.test(r.url()) && r.request().method() === 'GET') { peticiones++; pendientes.push(r.body().then(b => { bytes += b.length; }, () => {})); } });
      const asentar = async () => { await p.waitForTimeout(300); while (pendientes.length) await Promise.all(pendientes.splice(0)); };
      const errores = [];
      p.on('pageerror', e => errores.push(e.message));
      const medir = async fn => {
        const desde = await p.evaluate(() => performance.now());
        const t = Date.now();
        await fn();
        const ms = Date.now() - t;
        await p.waitForTimeout(400);
        const bloqueo = await p.evaluate(s => window.__lt.filter(([st]) => st >= s).reduce((a, [, d]) => a + Math.max(0, d - 50), 0), desde);
        return { ms, bloqueo: Math.round(bloqueo) };
      };
      const r = { n, perfil, jsonMedio };
      try {
        await p.goto(base + '/?r=' + Date.now(), { waitUntil: 'networkidle' });
        await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
        await p.getByTestId('login-password').fill(PASSWORD);
        r.carga = await medir(async () => {
          await p.getByTestId('login-submit').click();
          await p.locator(cards).first().waitFor({ timeout: 240000 });
        });
        await asentar();
        r.descargaMB = +(bytes / 1048576).toFixed(1);
        r.peticiones = peticiones;
        // Otro usuario cambia un pedido: ¿cuánto descarga esta app para enterarse?
        await p.waitForTimeout(1500);
        await asentar();
        bytes = 0; peticiones = 0;
        const v0 = mock.db.orders.find(o => o.id === 'v0');
        v0.customer = { ...v0.customer, nombre_empresa: 'Cambio en tiempo real S.L.' };
        v0.updated_at = new Date().toISOString();
        r.cambio = await medir(async () => {
          r.avisos = rt.change('orders', 'UPDATE', { id: 'v0' });
          await p.waitForTimeout(800);
          await p.waitForLoadState('networkidle');
        });
        await asentar();
        r.cambioKB = Math.round(bytes / 1024);
        await cdp.send('HeapProfiler.collectGarbage');
        r.memoriaMB = +((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576).toFixed(0);
        r.nodos = await p.evaluate(() => document.getElementsByTagName('*').length);
        const antes = await p.locator(cards).count();
        r.mas = await medir(async () => {
          await p.getByText(/^Mostrar más/).first().click();
          await p.waitForFunction(([sel, a]) => document.querySelectorAll(sel).length > a, [cards, antes], { timeout: 120000 });
        });
        r.ficha = await medir(async () => {
          await p.locator(cards).first().click();
          await p.getByTestId('ref-value').first().waitFor({ timeout: 120000 });
        });
        await p.getByTestId('nav-Pedidos').first().click();
        await p.locator(cards).first().waitFor({ timeout: 120000 });
        r.carpeta = await medir(async () => {
          await p.getByTestId('home-mode-carpetas').first().click();
          await p.getByTestId(`year-folder-${new Date().getFullYear()}`).first().click();
          await p.getByTestId('manufacturer-folder-ACM').first().click();
          await p.locator(cards).first().waitFor({ timeout: 120000 });
        });
        r.carpetaTarjetas = await p.locator(cards).count();
        await p.getByTestId('home-mode-lista').first().click().catch(() => {});
        r.graficos = await medir(async () => {
          await p.getByTestId('nav-Gráficos').first().click();
          await p.getByTestId('charts-year').first().waitFor({ timeout: 120000 });
        });
        r.buscador = await medir(async () => {
          await p.getByTestId('nav-Buscador').first().click();
          await p.getByTestId('global-search').first().fill('García');
          await p.locator('[data-testid^="search-order-"]').first().waitFor({ timeout: 120000 });
        });
        if (FOCO) {
          await p.getByTestId('nav-Pedidos').first().click();
          // Se cambia de pestaña 31 s y se vuelve
          const visibilidad = estado => p.evaluate(e => {
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => e });
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => e === 'hidden' });
            document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
          }, estado);
          await visibilidad('hidden');
          await p.waitForTimeout(31000);
          await asentar();
          bytes = 0; peticiones = 0;
          r.foco = await medir(async () => {
            await visibilidad('visible');
            await p.waitForTimeout(500);
            await p.waitForLoadState('networkidle');
          });
          await asentar();
          r.focoMB = +(bytes / 1048576).toFixed(2);
          r.focoPeticiones = peticiones;
        }
      } catch (e) {
        r.fallo = e.message.split('\n')[0];
      }
      r.errores = errores.length;
      filas.push(r);
      const f = x => (x ? `${x.ms} ms (bloqueo ${x.bloqueo})` : '—');
      console.log(`\n== ${n} pedidos · ${perfil}${movil ? ' (CPU ×4)' : ''} · ${jsonMedio} bytes/pedido`);
      console.log(`  lista visible:     ${f(r.carga)} · descarga ${r.descargaMB} MB en ${r.peticiones} peticiones · memoria ${r.memoriaMB} MB · ${r.nodos} nodos`);
      console.log(`  cambio de otro:    ${f(r.cambio)} · descarga ${r.cambioKB} KB${r.avisos ? '' : ' (sin tiempo real)'}`);
      console.log(`  mostrar 50 más:    ${f(r.mas)}`);
      console.log(`  abrir ficha:       ${f(r.ficha)}`);
      console.log(`  carpeta grande:    ${f(r.carpeta)} · ${r.carpetaTarjetas} tarjetas`);
      console.log(`  gráficos:          ${f(r.graficos)}`);
      console.log(`  buscar «García»:   ${f(r.buscador)}`);
      if (FOCO) console.log(`  volver a pestaña:  ${f(r.foco)} · descarga ${r.focoMB} MB en ${r.focoPeticiones} peticiones`);
      if (r.fallo) console.log('  FALLO:', r.fallo);
      if (r.errores) console.log('  errores de página:', errores.slice(0, 3).join(' | '));
      await ctx.close();
    }
  }
  if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, JSON.stringify(filas, null, 1));
  await b.close();
  console.log(filas.some(x => x.fallo || x.errores) ? '\nHAY FALLOS' : '\nTODO OK');
})();
