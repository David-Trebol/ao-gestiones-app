// Capturas de Gráficos y del resumen económico de la ficha en 7 tamaños, y comprobación de que nada se sale por
// la derecha. PORT=8780 node e2e/shots-graficos.js   (DARK=1 en oscuro · ONLY=xs,movil para algunos tamaños)
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const dark = !!process.env.DARK;
const SIZES = [[320, 640, 'xs'], [390, 844, 'movil'], [844, 390, 'horizontal'], [768, 1024, 'tablet'], [1024, 768, 'portatil'], [1440, 900, 'ordenador'], [1920, 1080, 'ancho']];
const only = (process.env.ONLY || '').split(',').filter(Boolean);
let fails = 0;

const item = (n, q, t, d, c, extra = {}) => { const v = t * (1 - d / 100); return { product_name: n, quantity: q, costo_unitario: c, tpv_unitario: 0, total_sin_iva: t, descuento_porcentaje: d, vat_percentage: 21, pvp_neto_sin_iva: +(v / q).toFixed(2), valor_sin_iva: +v.toFixed(2), beneficio_bruto: +(v - c * q).toFixed(2), valor_con_iva: +(v * 1.21).toFixed(2), ...extra }; };

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of SIZES.filter(([, , t]) => !only.length || only.includes(t))) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768, colorScheme: dark ? 'dark' : 'light' });
    if (dark) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db);
    // Un año de pedidos entregados con varias referencias y fabricantes, para que las barras tengan algo que enseñar
    const [A, T, E] = mock.db.manufacturers;
    mock.db.suppliers.push({ id: 's1', name: 'Siemens Distribución', contact: '', phone: '', email: '', notes: '', created_at: '2026-01-01' }, { id: 's2', name: 'Grundfos España', contact: '', phone: '', email: '', notes: '', created_at: '2026-01-01' });
    const tpl = mock.db.orders.find(o => o.id === 'o1');
    const prods = [['Motor eléctrico 5HP', 320, 's1'], ['Bomba centrífuga CM5', 410, 's2'], ['Variador 3kW', 290, 's1'], ['Sensor inductivo M12', 18, null], ['Cuadro eléctrico', 640, 's2']];
    for (let i = 0; i < 14; i++) {
      const m = [A, T, E][i % 3];
      const [name, cost, sup] = prods[i % prods.length];
      const q = 1 + (i % 4);
      const it = item(name, q, (cost * 1.4 + i * 35) * q, i % 5 === 0 ? 5 : 0, i % 6 === 5 ? 0 : cost, sup ? { supplier_id: sup, supplier_name: sup === 's1' ? 'Siemens Distribución' : 'Grundfos España' } : {});
      const ex = it.valor_sin_iva, vat = it.valor_con_iva - it.valor_sin_iva;
      const month = String(1 + ((i * 7) % 12)).padStart(2, '0');
      const year = i < 4 ? 2025 : 2026;
      mock.db.orders.push({ ...JSON.parse(JSON.stringify(tpl)), id: `g${i}`, reference_number: `${m.code}-${year}-1${String(i).padStart(2, '0')}`, custom_reference: '', manufacturer_id: m.id, manufacturer_name: m.name, manufacturer_code: m.code, year, status: 'delivered', items: [it], shipping_items: [], shipping_cost: i % 4 === 0 ? 25 : 0, total_ex_vat: +ex.toFixed(2), total_vat: +vat.toFixed(2), total_with_vat: +(ex + vat + (i % 4 === 0 ? 25 : 0)).toFixed(2), created_at: `${year}-${month}-12T10:00:00Z`, updated_at: `${year}-${month}-12T10:00:00Z` });
    }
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

    await p.goto(base + '/graficos', { waitUntil: 'networkidle' }); await wt(2000);
    await p.screenshot({ path: `out/graf-arriba-${sfx}.png` }); await overflow('gráficos arriba');
    await p.getByTestId('chart-refs').scrollIntoViewIfNeeded(); await wt(500);
    await p.screenshot({ path: `out/graf-medio-${sfx}.png` }); await overflow('gráficos medio');
    await p.getByTestId('table-toggle-refs').click(); await wt(400);
    await p.getByTestId('table-refs').scrollIntoViewIfNeeded(); await wt(400);
    await p.screenshot({ path: `out/graf-tabla-${sfx}.png` }); await overflow('gráficos tabla');
    await p.getByTestId('charts-help').scrollIntoViewIfNeeded(); await wt(400);
    await p.screenshot({ path: `out/graf-abajo-${sfx}.png` }); await overflow('gráficos abajo');

    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2000);
    await p.getByTestId('finance-card').scrollIntoViewIfNeeded(); await wt(500);
    await p.screenshot({ path: `out/graf-ficha-${sfx}.png` }); await overflow('ficha resumen');
    if (errs.length) { fails++; console.log(`FAIL errores ${sfx}: ${errs.join(' | ')}`); }
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} problemas` : 'OK sin desbordes');
  process.exit(fails ? 1 : 0);
})();
