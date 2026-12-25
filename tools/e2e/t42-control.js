// Control del negocio (paso 6): vista «Hoy», «Pendiente» de Fabricantes, hoja de pedido en PDF, filtros del Buscador,
// «Nuevo pedido para este cliente» y avisos de NIF y email. Env: BASE o PORT, SIZES, OUT (fotos), DARK=1
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed, seedFicha } = require('./seed');
const fs = require('fs');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const OUT = process.env.OUT, dark = !!process.env.DARK;
const sizes = (process.env.SIZES || '320x568,390x844,844x390,768x1024,1024x768,1440x900,1920x1080').split(',').map(s => s.split('x').map(Number));
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra && !ok ? ' — ' + extra : ''}`); if (!ok) fails++; };
const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function datos(db) {
  seed(db); seedFicha(db);
  db.orders.forEach(o => { o.expected_date = null; o.next_action = ''; });
  const o1 = db.orders.find(o => o.id === 'o1');
  o1.status = 'processing'; o1.expected_date = dia(-12); o1.next_action = 'Llamar al transportista';
  o1.customer.condiciones_pago = '30 días fecha factura'; o1.customer.numero_factura = 'FA-99'; o1.notes = 'NOTA SOLO INTERNA';
  const otros = db.orders.filter(o => o.id !== 'o1');
  Object.assign(otros[0], { status: 'pending', expected_date: dia(0) });
  Object.assign(otros[1], { status: 'processing', expected_date: dia(3), next_action: 'Confirmar la salida del camión con el fabricante y avisar al cliente' });
  // un pedido más, de otro año, para los filtros del Buscador y para «Pendiente»
  const n = JSON.parse(JSON.stringify(o1));
  Object.assign(n, { id: 'x1', reference_number: n.reference_number.replace(/\d{4}/, '2025'), year: 2025, status: 'delivered', expected_date: null, next_action: '', created_at: '2025-03-04T10:00:00Z', documents: [], notes: '' });
  n.items = [{ ...n.items[0], product_name: 'Cuadro eléctrico', supplier_id: 's2', supplier_name: 'Ábaco', supplier_log: [{ id: 'z', type: 'ordered', date: '2025-03-05', created_at: '2025-03-05T09:00:00Z' }] }];
  db.orders.push(n);
  db.suppliers.push({ id: 's2', name: 'Ábaco Componentes', contact: '', phone: '', email: '', notes: '', created_at: '2026-01-01' });
  if (!db.years.some(y => y.year === 2025)) db.years.push({ year: 2025 });
}

(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  await Promise.all(sizes.map(async ([w, h]) => {
    const t = `[${w}×${h}]`, movil = w < 768 || h < 500;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: movil, hasTouch: movil, reducedMotion: 'reduce', acceptDownloads: true });
    if (dark) await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); datos(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(12000);
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const id = x => p.getByTestId(x);
    const shot = async n => { if (OUT) { await p.waitForTimeout(350); await p.screenshot({ path: `${OUT}/${n}-${w}${dark ? 'o' : ''}.png` }); } };
    const ir = async ruta => { await p.goto(base + ruta, { waitUntil: 'networkidle' }); };
    const ancho = async n => { const d = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(`${t} ${n}: nada se sale a lo ancho`, d <= 0, `${d} px`); };
    try {
      await ir('/');
      await id('login-username').fill('admin@ao-gestiones.test'); await id('login-password').fill(PASSWORD); await id('login-submit').click();
      await id('home-mode-hoy').waitFor();

      // ---- Hoy
      const sel = await p.evaluate(() => ['hoy', 'lista', 'carpetas'].map(k => { const e = document.querySelector(`[data-testid="home-mode-${k}"]`), x = [...e.querySelectorAll('*')].find(z => z.children.length === 0 && z.textContent); return { corta: x.scrollWidth > x.clientWidth + 1, h: e.getBoundingClientRect().height }; }));
      check(`${t} selector: los tres nombres enteros`, sel.every(x => !x.corta), JSON.stringify(sel));
      await shot('lista');
      await id('home-mode-hoy').click(); await id('hoy-bloque-retrasados').waitFor();
      for (const g of ['retrasados', 'hoy', 'proximos', 'pagos']) check(`${t} «Hoy» enseña ${g}`, await id(`hoy-bloque-${g}`).isVisible());
      const ret = await id('hoy-retraso-o1').innerText();
      check(`${t} retraso: días y próxima acción`, /12 días de retraso/.test(ret) && /Llamar al transportista/.test(ret), ret);
      check(`${t} pago pendiente con su nota`, /Vence el 21\/12/.test(await id('hoy-bloque-pagos').innerText()));
      await ancho('Hoy'); await shot('hoy');
      await id('hoy-retraso-o1').click(); await id('order-sheet-btn').first().waitFor();
      check(`${t} una fila abre su pedido`, /order-detail\?orderId=o1/.test(p.url()), p.url());

      // ---- Hoja en PDF
      await shot('ficha');
      await id('order-sheet-btn').first().click(); await id('file-viewer-download').waitFor();
      await p.waitForFunction(() => document.querySelector('[aria-modal="true"] img, [role="dialog"] img, canvas'), null, { timeout: 12000 }).catch(() => {});
      await p.waitForTimeout(500); await shot('pdf');
      const [d] = await Promise.all([p.waitForEvent('download'), id('file-viewer-download').click()]);
      const buf = fs.readFileSync(await d.path());
      const s = buf.toString('latin1');
      const txt = [...s.matchAll(/<([0-9a-f]+)> Tj/g)].map(m => new TextDecoder('windows-1252').decode(Buffer.from(m[1], 'hex'))).join('\n');
      const o1 = mock.db.orders.find(o => o.id === 'o1');
      check(`${t} hoja: PDF con nombre, cliente y logotipo`, s.startsWith('%PDF') && /^Pedido .*\.pdf$/.test(d.suggestedFilename()) && txt.includes(o1.custom_reference) && txt.includes(o1.customer.nombre_empresa) && /DCTDecode/.test(s), d.suggestedFilename());
      check(`${t} hoja: nada interno`, !/Siemens Distribución|4471|SOLO INTERNA|FA-99|transportista/.test(txt), txt);
      if (OUT) fs.writeFileSync(`${OUT}/hoja.pdf`, buf);
      await p.keyboard.press('Escape'); await id('file-viewer-download').waitFor({ state: 'detached' });

      // ---- Nuevo pedido para este cliente
      await id('new-order-same-client').first().scrollIntoViewIfNeeded(); await shot('cliente');
      await id('new-order-same-client').first().click(); await id('same-client-banner').waitFor();
      await shot('nuevo');
      const vals = await p.evaluate(() => [...document.querySelectorAll('input,textarea')].map(e => e.value));
      check(`${t} nuevo pedido: cliente, entrega y condiciones puestos`, [o1.customer.nombre_empresa, 'Obra Polígono Sur', '30 días fecha factura'].every(v => vals.includes(v)), JSON.stringify(vals));
      check(`${t} nuevo pedido: sin los números del otro`, !vals.includes('FA-99') && !vals.includes('NOTA SOLO INTERNA') && !(o1.customer.numero_referencia_pedido && vals.includes(o1.customer.numero_referencia_pedido)));
      await ancho('Nuevo pedido');

      // ---- Avisos de NIF y email
      const nif = id('customer-nif'), mail = id('customer-email');
      await nif.scrollIntoViewIfNeeded(); await nif.fill('B1234'); await p.waitForTimeout(150);
      check(`${t} NIF a medias: sin aviso mientras se escribe`, !/NIF.*(correct|parece|válid|revisa)/i.test(await p.evaluate(() => document.body.innerText)));
      await nif.fill('B12345678'); await mail.fill('compras@empresa'); await nif.focus(); await nif.blur(); await p.waitForTimeout(250);
      const av = await p.evaluate(() => document.body.innerText);
      check(`${t} aviso de NIF repetido con otro nombre`, /Este NIF ya está en .* con otro nombre: «/.test(av));
      check(`${t} aviso de email`, /email/i.test(av) && /(parece|revisa|correct|válid)/i.test(av));
      await nif.scrollIntoViewIfNeeded(); await shot('avisos'); await ancho('Avisos');

      // ---- Pendiente de Fabricantes
      await ir('/suppliers'); await id('suppliers-vista').waitFor();
      await shot('fabricantes');
      await id('suppliers-vista').getByText(/^Pendiente/).click(); await id('pendiente-fabricantes').waitFor();
      check(`${t} pendiente: sin recibir, por fabricante`, /Ábaco Componentes/.test(await id('pendiente-recibir').innerText()) && !/Siemens Distribución/.test(await id('pendiente-recibir').innerText()), await id('pendiente-recibir').innerText());
      check(`${t} pendiente: sin pagar`, /Siemens Distribución[\s\S]*Pendiente de pago/.test(await id('pendiente-pagar').innerText()), await id('pendiente-pagar').innerText());
      await ancho('Pendiente'); await shot('pendiente');
      await id('pendiente-recibir-fila').first().click(); await id('order-sheet-btn').first().waitFor();
      check(`${t} pendiente: la fila abre su pedido`, /orderId=x1/.test(p.url()), p.url());

      // ---- Filtros del Buscador
      await ir('/buscador'); const caja = p.locator('input').first(); await caja.fill('28001'); await p.waitForTimeout(700);
      if (!(await id('search-filters').isVisible().catch(() => false))) { await caja.fill(o1.customer.nombre_empresa.split(' ')[0]); await p.waitForTimeout(700); }
      await id('search-filter-year').waitFor(); await shot('buscador');
      await id('search-filter-year').click(); await p.waitForTimeout(400); await shot('buscadoranio');
      await p.getByText('2025', { exact: true }).last().click(); await p.waitForTimeout(400);
      const cuerpo = () => p.evaluate(() => document.body.innerText);
      check(`${t} buscador: filtrar por año`, /\b3 de 6/.test(await cuerpo()));
      await shot('buscadorfiltrado'); await ancho('Buscador');
      await id('search-filters-clear').click(); await p.waitForTimeout(300);
      check(`${t} buscador: quitar los filtros`, !/\d+ de \d+/.test(await cuerpo()));
      await id('search-filter-status').click(); await p.waitForTimeout(400); await p.getByText('Entregado', { exact: true }).last().click(); await p.waitForTimeout(400);
      check(`${t} buscador: filtrar por estado`, /\d+ de \d+/.test(await cuerpo()));
      await caja.fill(''); await p.waitForTimeout(400); await caja.fill('28001'); await p.waitForTimeout(700);
      check(`${t} buscador: al borrar la búsqueda se quitan`, !(await id('search-filters-clear').isVisible().catch(() => false)));
    } catch (e) {
      check(`${t} sin interrupciones`, false, e.message.split('\n').slice(0, 4).join(' '));
      if (OUT) await p.screenshot({ path: `${OUT}/FALLO-${w}.png` }).catch(() => {});
    }
    check(`${t} sin errores de página`, !errs.length, errs.join(' | '));
    await ctx.close();
  }));
  await b.close();
  console.log(fails ? `${fails} FALLOS` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
