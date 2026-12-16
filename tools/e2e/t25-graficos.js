// Gráficos (solo administradores): cifras de lo facturado (solo entregados), filtros de año, medida y periodo,
// barras por referencia, fabricante y producto, tablas, «Aún sin facturar», y el resumen económico de la ficha.
// También: un usuario normal no ve la pestaña, y la barra de pestañas con 5 entradas cabe en 320 y en 844×390.
// PORT=8780 node e2e/t25-graficos.js   (BASE=https://… para la web publicada)
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
const sp = s => String(s).replace(/[  ]/g, ' ').replace(/\s*\n\s*/g, ' | ');
const eurFmt = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur = n => sp(eurFmt.format(n));

// Líneas y pedidos como los guarda la app (importes ya calculados)
const item = (n, q, t, d, c, extra = {}) => { const v = t * (1 - d / 100); return { product_name: n, quantity: q, costo_unitario: c, tpv_unitario: 0, total_sin_iva: t, descuento_porcentaje: d, vat_percentage: 21, pvp_neto_sin_iva: +(v / q).toFixed(2), valor_sin_iva: +v.toFixed(2), beneficio_bruto: +(v - c * q).toFixed(2), valor_con_iva: +(v * 1.21).toFixed(2), ...extra }; };
const mk = (tpl, id, ref, m, year, created, items, shipping_cost = 0) => {
  const ex = items.reduce((s, i) => s + i.valor_sin_iva, 0); const vat = items.reduce((s, i) => s + i.valor_con_iva - i.valor_sin_iva, 0);
  return { ...JSON.parse(JSON.stringify(tpl)), id, reference_number: ref, custom_reference: '', manufacturer_id: m.id, manufacturer_name: m.name, manufacturer_code: m.code, year, status: 'delivered', items, shipping_items: [], shipping_cost, total_ex_vat: +ex.toFixed(2), total_vat: +vat.toFixed(2), total_with_vat: +(ex + vat + shipping_cost).toFixed(2), created_at: created, updated_at: created };
};
function datos(role = 'admin') {
  const mock = createMock(); seed(mock.db);
  mock.db.profiles[0].role = role;
  const [, T, E] = mock.db.manufacturers;
  mock.db.suppliers.push({ id: 's1', name: 'Siemens Distribución', contact: '', phone: '', email: '', notes: '', created_at: '2026-01-01' });
  const o1 = mock.db.orders.find(o => o.id === 'o1');
  Object.assign(o1.items[0], { supplier_id: 's1', supplier_name: 'Siemens Distribución' });
  // o4 (pendiente) sin coste apuntado
  Object.assign(mock.db.orders.find(o => o.id === 'o4').items[0], { costo_unitario: 0, beneficio_bruto: 540 });
  mock.db.orders.push(
    mk(o1, 'o6', 'TPG-2026-002', T, 2026, '2026-12-03T10:00:00Z', [item('Sensor inductivo M12', 5, 400, 0, 20, { supplier_id: 's1', supplier_name: 'Siemens Distribución' }), item('Racor rápido 8 mm', 20, 60, 0, 0)], 10),
    mk(o1, 'o7', 'EUR-2025-002', E, 2025, '2025-06-10T10:00:00Z', [item('motor eléctrico 5HP - trifásico 400V IE3', 1, 480, 0, 330)]),
  );
  return mock;
}

(async () => {
  const b = await chromium.launch();
  const open = async (w, h, role = 'admin') => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    const mock = datos(role);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await p.waitForTimeout(2500);
    return { ctx, p, errs, mock };
  };
  const txt = (p, id) => p.getByTestId(id).first().innerText().then(sp).catch(() => '');

  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'móvil']]) {
    const { ctx, p, errs } = await open(w, h);
    const wt = ms => p.waitForTimeout(ms);
    const T = `[${tag}]`;

    await p.getByTestId('nav-Gráficos').click(); await wt(1800);
    check(`${T} la pestaña Gráficos abre la sección`, p.url().includes('/graficos') && (await p.getByText('Lo facturado (pedidos entregados)').count()) > 0, p.url());

    // Cifras: 3 entregados (o1, o6, o7). Venta sin IVA 2162 + 460 + 480; IVA 454,02 + 96,6 + 100,8; envíos 54,45 + 10
    check(`${T} facturado con IVA = 3817,87 €`, (await txt(p, 'kpi-facturado-value')) === eur(3817.87), await txt(p, 'kpi-facturado-value'));
    check(`${T} … 3 pedidos entregados y ticket medio`, (await txt(p, 'kpi-facturado')).includes(`3 pedidos entregados · ticket medio ${eur(1272.62)}`), await txt(p, 'kpi-facturado'));
    check(`${T} venta sin IVA 3102 € e IVA 651,42 €`, (await txt(p, 'kpi-base-value')) === eur(3102) && (await txt(p, 'kpi-base')).includes(eur(651.42)), await txt(p, 'kpi-base'));
    check(`${T} envíos 64,45 €`, (await txt(p, 'kpi-envios-value')) === eur(64.45));
    check(`${T} coste 1960 € (solo productos con coste)`, (await txt(p, 'kpi-coste-value')) === eur(1960), await txt(p, 'kpi-coste'));
    check(`${T} beneficio 1082 € y margen 35,6 %`, (await txt(p, 'kpi-beneficio-value')) === eur(1082) && (await txt(p, 'kpi-beneficio')).includes('Margen 35,6 %'), await txt(p, 'kpi-beneficio'));
    check(`${T} aviso del producto sin coste`, (await txt(p, 'charts-cost-notice')).includes(`1 producto entregado no tiene apuntado su coste (${eur(60)} de venta sin IVA): no cuenta ni en el coste`), await txt(p, 'charts-cost-notice'));

    // Evolución: por defecto el último mes con datos (diciembre 2026: o6)
    check(`${T} evolución: último mes con datos`, (await txt(p, 'chart-readout')).includes(eur(566.6)) && (await txt(p, 'chart-readout')).includes('diciembre 2026'), await txt(p, 'chart-readout'));
    await p.getByTestId('evolution-bar-2026-02').click(); await wt(400);
    check(`${T} tocar una barra enseña sus cifras`, (await txt(p, 'chart-readout')).includes('febrero 2026') && (await txt(p, 'chart-readout')).includes(eur(2670.47)), await txt(p, 'chart-readout'));
    await p.getByTestId('charts-grain-quarter').click(); await wt(400);
    check(`${T} por trimestres`, (await p.getByTestId('evolution-bar-2026-T4').count()) === 1 && (await txt(p, 'chart-readout')).includes('4.º trimestre de 2026'), await txt(p, 'chart-readout'));
    await p.getByTestId('charts-grain-year').click(); await wt(400);
    check(`${T} por años: 2026 = 2670,47 + 566,60`, (await txt(p, 'chart-readout')).includes(eur(3237.07)), await txt(p, 'chart-readout'));
    await p.getByTestId('evolution-bar-2025').click(); await wt(300);
    check(`${T} … y 2025`, (await txt(p, 'chart-readout')).includes(eur(580.8)));

    // Por referencia, fabricante y producto
    const rows = async pre => { const out = []; for (let i = 0; i < 6; i++) { const t = await txt(p, `${pre}-row-${i}`); if (!t) break; out.push(t); } return out; };
    let r = await rows('refs');
    check(`${T} referencias por facturado: Acme, EuroSupply, TechParts`, r.length === 3 && r[0].includes('Acme Industries') && r[0].includes(eur(2670.47)) && r[1].includes('EuroSupply') && r[1].includes(eur(580.8)) && r[2].includes('TechParts') && r[2].includes(eur(566.6)), r.join(' // '));
    r = await rows('suppliers');
    check(`${T} fabricantes: sin asignar 2165,90 y Siemens 1587,52`, r.length === 2 && r[0].includes('Sin fabricante asignado') && r[0].includes(eur(2165.9)) && r[1].includes('Siemens Distribución') && r[1].includes(eur(1587.52)), r.join(' // '));
    r = await rows('products');
    check(`${T} productos: el motor junta las dos formas de escribirlo (3 uds.)`, r[0].includes('Motor eléctrico 5HP - Trifásico 400V IE3') && r[0].includes(eur(1684.32)) && r[0].includes('3 uds.') && r.length === 4, r.join(' // '));
    await p.getByTestId('charts-measure-profit').click(); await wt(500);
    r = await rows('refs');
    check(`${T} medida Beneficio reordena: Acme 632, TechParts 300, EuroSupply 150`, r[0].includes('Acme') && r[0].includes(eur(632)) && r[1].includes('TechParts') && r[1].includes(eur(300)) && r[2].includes('EuroSupply') && r[2].includes(eur(150)), r.join(' // '));
    await p.getByTestId('charts-measure-total').click(); await wt(400);
    await p.getByTestId('table-toggle-refs').click(); await wt(400);
    const tbl = await txt(p, 'table-refs');
    check(`${T} tabla por referencia con fila de total`, tbl.includes('Total') && tbl.includes(eur(3817.87)) && /margen/i.test(tbl), tbl.slice(0, 160));

    // Aún sin facturar: o2 (procesando), o3 (enviado), o4 (pendiente, sin coste) · cancelado o5
    const ip = await txt(p, 'charts-in-progress');
    check(`${T} aún sin facturar: 3 pedidos, 2292,54 € y beneficio previsto 544,66 €`, ip.includes('3 pedidos en curso') && ip.includes(eur(2292.54)) && ip.includes(`beneficio previsto ${eur(544.66)}`) && ip.includes('1 pedido cancelado: no cuenta.'), ip);

    // Filtro de año
    await p.getByTestId('charts-year-2025').click(); await wt(600);
    check(`${T} año 2025: solo o7 (580,80 €)`, (await txt(p, 'kpi-facturado-value')) === eur(580.8), await txt(p, 'kpi-facturado-value'));
    check(`${T} … sin la opción «Años»`, (await p.getByTestId('charts-grain-year').count()) === 0);
    check(`${T} … y en curso solo o4, sin beneficio previsto (no tiene coste)`, (await txt(p, 'charts-in-progress')).includes('1 pedido en curso') && !(await txt(p, 'charts-in-progress')).includes('beneficio previsto'), await txt(p, 'charts-in-progress'));
    await p.getByTestId('charts-year-all').click(); await wt(600);
    await p.screenshot({ path: `out/t25-graficos-${tag === 'móvil' ? 'movil' : tag}.png`, fullPage: true });

    // Resumen económico de la ficha
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2000);
    let fin = await txt(p, 'finance-card');
    check(`${T} ficha: lo que paga el cliente y lo que nos cuesta`, /lo que paga el cliente/i.test(fin) && /lo que nos cuesta y lo que ganamos/i.test(fin), fin.slice(0, 200));
    check(`${T} ficha: coste − 1530 €, beneficio 632 €, margen 29,2 %`, fin.includes(`− ${eur(1530)}`) && fin.includes(eur(632)) && fin.includes('29,2 %'), fin);
    await p.goto(base + '/order-detail?orderId=o6', { waitUntil: 'networkidle' }); await wt(2000);
    fin = await txt(p, 'finance-card');
    check(`${T} ficha con un producto sin coste: no cuenta en el beneficio`, fin.includes(eur(400)) && fin.includes(eur(300)) && fin.includes('75,0 %') && (await txt(p, 'finance-partial-cost')).includes(`1 producto no tiene apuntado su coste (${eur(60)} de venta sin IVA): no cuenta en el beneficio.`), fin);
    await p.goto(base + '/order-detail?orderId=o4', { waitUntil: 'networkidle' }); await wt(2000);
    check(`${T} ficha sin costes: lo explica`, (await txt(p, 'finance-no-cost')).includes('Ningún producto tiene apuntado su coste'));
    if (tag === 'móvil') { await p.getByTestId('finance-card').scrollIntoViewIfNeeded(); await wt(400); await p.screenshot({ path: 'out/t25-ficha-resumen-movil.png' }); }

    check(`${T} sin errores en la página`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }

  // Usuario normal: ni pestaña ni datos
  {
    const { ctx, p } = await open(1440, 900, 'user');
    check('[usuario] no ve la pestaña Gráficos', (await p.getByTestId('nav-Gráficos').count()) === 0);
    await p.goto(base + '/graficos', { waitUntil: 'networkidle' }); await p.waitForTimeout(1800);
    check('[usuario] si entra por la dirección, ve «Solo para administradores» y ninguna cifra', (await p.getByTestId('charts-no-access').count()) === 1 && (await p.getByTestId('kpi-facturado').count()) === 0);
    await ctx.close();
  }

  // Barra de pestañas con 6 entradas (administradores, con «Gráficos» y «Buscador»): en el móvil, con nombres desde
  // 375 px y solo iconos en 320 y 360; en horizontal, la barra lateral entera, sin nada fuera de la pantalla
  // (usuarios normales: 5 pestañas, sin «Gráficos», con nombres también en 320)
  const LABELS = ['Pedidos', 'Referencias', 'Fabricantes', 'Gráficos', 'Ajustes', 'Buscador'];
  for (const [w, h, tag, icons, role] of [[320, 640, '320', true], [360, 740, '360', true], [375, 667, '375', false], [390, 844, '390', false], [844, 390, '844×390', false], [812, 375, '812×375', null], [768, 1024, '768', false], [1024, 768, '1024', false], [1440, 900, '1440', false], [320, 640, '320 usuario', false, 'user'], [844, 390, '844×390 usuario', false, 'user']]) {
    const { ctx, p } = await open(w, h, role || 'admin');
    const labels = role ? LABELS.filter(l => l !== 'Gráficos') : LABELS;
    const res = await p.evaluate(labels => labels.map(l => {
      const el = document.querySelector(`[data-testid="nav-${l}"]`);
      if (!el) return { l, err: 'no está' };
      const r = el.getBoundingClientRect();
      const texts = [...el.querySelectorAll('div')].filter(d => d.childElementCount === 0 && d.textContent === l);
      const cut = texts.some(t => t.scrollWidth > t.clientWidth + 1);
      const out = r.bottom > window.innerHeight + 1 || r.right > window.innerWidth + 1 || r.top < -1;
      return { l, err: cut ? 'cortado' : out ? 'fuera de la pantalla' : '', label: texts.length > 0, h: Math.round(r.height) };
    }), labels);
    const errs = res.filter(x => x.err).map(x => `${x.l}: ${x.err}`);
    check(`[${tag}] las ${labels.length} pestañas caben${icons === null ? '' : icons ? ' (solo iconos)' : ' y se leen enteras'}`, errs.length === 0, errs.join(', '));
    if (icons !== null) check(`[${tag}] ${icons ? 'solo iconos' : 'con nombres'}`, res.every(x => x.label === !icons), res.map(x => `${x.l}:${x.label ? 'texto' : 'icono'}`).join(' '));
    const small = res.filter(x => x.h && x.h < 40);
    check(`[${tag}] pestañas de 40 px o más de alto`, small.length === 0, small.map(x => `${x.l} ${x.h}px`).join(', '));
    await ctx.close();
  }

  await b.close();
  console.log(fails ? `${fails} FALLOS` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
