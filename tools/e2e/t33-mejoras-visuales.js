// Mejoras visuales de la auditoría del 17/12/2026: resumen de estados en una fila en el móvil (el primer pedido se ve
// sin bajar), el cliente antes que la referencia en las tarjetas y en el Buscador, textos en dos líneas, grises del modo
// oscuro, botones de 44 px y letra mayor en la barra, sello «PDF», cifras de la ficha en 2 × 2 en tablet, selector de
// estado agrupado en el editor y gráficos que no se estiran con pocos periodos.
// PORT=8780 node e2e/t33-mejoras-visuales.js   (BASE=https://… para la web publicada; Supabase sigue simulado)
const fs = require('fs');
const path = require('path');
const { boot, base } = require('./e2e-lib');
const { seed, seedFicha } = require('./seed');

let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
const pdf = fs.readFileSync(path.join(__dirname, '..', 'samples', '01-factura-proveedor.pdf'));

async function start(w, h, context = {}) {
  const r = await boot({ login: false, viewport: { width: w, height: h }, context });
  seed(r.mock.db); seedFicha(r.mock.db, pdf);
  await r.doLogin(); await r.wait(1500);
  return r;
}
const box = async loc => (await loc.first().boundingBox()) || { x: 0, y: 0, width: 0, height: 0 };
/** Textos cortados con «…» dentro de un elemento */
const cut = (p, sel) => p.evaluate(s => Array.from(document.querySelectorAll(s + ' *')).filter(e => e.childElementCount === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim()), sel);

(async () => {
  // 1. Pedidos en el móvil: los 5 estados en una fila y el primer pedido a la vista
  {
    const { b, p, wait } = await start(390, 844);
    const strip = p.getByTestId('status-strip');
    const sb = await box(strip);
    check('[390] los 5 estados van en una sola fila', (await strip.count()) === 1 && sb.height > 0 && sb.height <= 90, `alto ${Math.round(sb.height)}`);
    check('[390] ningún estado ni importe sale cortado', (await cut(p, '[data-testid="status-strip"]')).length === 0, (await cut(p, '[data-testid="status-strip"]')).join(', '));
    const card = await box(p.locator('[data-testid^="order-card-"]'));
    const nav = await box(p.getByTestId('nav-Pedidos'));
    check('[390] el primer pedido se ve sin bajar (cliente, referencia y estado por encima de la barra)', card.y > 0 && card.y + 90 < nav.y, `pedido ${Math.round(card.y)} · barra ${Math.round(nav.y)}`);
    await p.getByTestId('counter-pending').click(); await wait(500);
    const filtered = await p.locator('[data-testid^="order-card-"]').count();
    await p.getByTestId('counter-pending').click(); await wait(500);
    const all = await p.locator('[data-testid^="order-card-"]').count();
    check('[390] pulsar un estado sigue filtrando la lista, y pulsarlo otra vez la deja entera', filtered === 1 && all === 5, `${filtered} y ${all}`);
    const lbl = await p.evaluate(() => { const t = document.querySelector('[data-testid="nav-Referencias"] div[dir="auto"]'); return t ? { fs: getComputedStyle(t).fontSize, cut: t.scrollWidth > t.clientWidth + 1 } : null; });
    check('[390] la barra de abajo lleva letra de 11 px y «Referencias» se lee entera', !!lbl && lbl.fs === '11px' && !lbl.cut, JSON.stringify(lbl));
    // tarjeta: el cliente antes que la referencia, más grande
    const client = await box(p.getByTestId('order-card-o1').getByText('Construcciones García S.A.', { exact: true }));
    const ref = await box(p.getByTestId('order-ref-o1'));
    const sizes = await p.evaluate(() => {
      const c = Array.from(document.querySelectorAll('[data-testid="order-card-o1"] div[dir="auto"]')).find(e => e.textContent === 'Construcciones García S.A.');
      const r = document.querySelector('[data-testid="order-ref-o1"]');
      return [parseFloat(getComputedStyle(c).fontSize), parseFloat(getComputedStyle(r).fontSize)];
    });
    check('[390] en la tarjeta, el cliente va encima de la referencia y en letra mayor', client.y < ref.y && sizes[0] > sizes[1], `cliente ${Math.round(client.y)} (${sizes[0]} px) · referencia ${Math.round(ref.y)} (${sizes[1]} px)`);
    await b.close();
  }

  // 2. Móvil de 320: cuadrícula de 3 + 2 (en una fila no caben los nombres)
  {
    const { b, p } = await start(320, 640);
    const n = await p.getByTestId('status-strip').count();
    const tops = await Promise.all(['pending', 'processing', 'shipped', 'delivered', 'cancelled'].map(async s => Math.round((await box(p.getByTestId(`counter-${s}`))).y)));
    check('[320] los estados van en dos filas (3 + 2), sin cortes', n === 0 && tops[0] === tops[2] && tops[3] === tops[4] && tops[3] > tops[0], tops.join(', '));
    await b.close();
  }

  // 3. Buscador: el cliente primero; datos del cliente en dos líneas
  {
    const { b, p, wait } = await start(390, 844);
    await p.goto(base() + '/buscador?q=garcia', { waitUntil: 'networkidle' }); await wait(1500);
    const row = p.getByTestId('search-order-o1');
    const c = await box(row.getByText('Construcciones', { exact: false }));
    const r = await box(row.getByText('ACM-2026-001', { exact: false }));
    check('[390] Buscador: el cliente va encima de la referencia', c.height > 0 && r.height > 0 && c.y < r.y, `cliente ${Math.round(c.y)} · referencia ${Math.round(r.y)}`);
    await b.close();
  }

  // 4. Editor: selector de estado agrupado (una fila en 390, 3 + 2 en 320), con nombres enteros
  for (const [w, h] of [[390, 844], [320, 640]]) {
    const { b, p, wait } = await start(w, h);
    await p.goto(base() + '/order-form?editOrderId=o1', { waitUntil: 'networkidle' }); await wait(2200);
    const ids = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
    const bx = await Promise.all(ids.map(s => box(p.getByTestId(`status-option-${s}`))));
    const tops = bx.map(x => Math.round(x.y));
    const widths = bx.map(x => Math.round(x.width));
    const one = tops.every(t => t === tops[0]) && widths.every(x => Math.abs(x - widths[0]) <= 1);
    const two = tops[0] === tops[2] && tops[3] === tops[4] && tops[3] > tops[0] && Math.abs(widths[0] - widths[2]) <= 1 && Math.abs(widths[3] - widths[4]) <= 1;
    check(`[${w}] editor: estados ${w >= 360 ? 'en una fila, del mismo ancho' : 'en 3 + 2, cada fila del mismo ancho'}`, w >= 360 ? one : two, `${tops.join('/')} · ${widths.join('/')}`);
    check(`[${w}] editor: ningún nombre de estado sale cortado`, (await cut(p, '[data-testid="status-selector"]')).length === 0, (await cut(p, '[data-testid="status-selector"]')).join(', '));
    const checked = async s => p.getByTestId(`status-option-${s}`).getAttribute('aria-checked');
    const before = await checked('delivered');
    await p.getByRole('radio', { name: 'Procesando' }).click(); await wait(300);
    check(`[${w}] editor: elegir «Procesando» lo marca y desmarca «Entregado»`, before === 'true' && (await checked('processing')) === 'true' && (await checked('delivered')) === 'false');
    await b.close();
  }

  // 5. Ficha en tablet: cifras en 2 × 2; archivo PDF con su sello y botones de 44 px
  {
    const { b, p, wait } = await start(768, 1024);
    await p.goto(base() + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wait(2200);
    const k = await Promise.all(['Base sin IVA', 'Beneficio', 'Productos', 'Referencia de pedido'].map(l => box(p.getByTestId(`kpi-${l}`))));
    const t = k.map(x => Math.round(x.y));
    check('[768] ficha: las 4 cifras en 2 × 2 (antes, 3 y la cuarta sola)', t[0] === t[1] && t[2] === t[3] && t[2] > t[0] && Math.abs(k[0].width - k[3].width) <= 2, t.join('/'));
    await p.mouse.move(384, 600); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 2500); await wait(120); } await wait(800);
    const badge = p.locator('[data-testid^="file-pdf-badge-"]');
    check('[768] ficha: la miniatura del PDF lleva el sello «PDF»', (await badge.count()) === 1 && (await badge.first().innerText()).trim() === 'PDF');
    const ver = await box(p.locator('[data-testid^="file-view-"]'));
    check('[768] ficha: «Ver» mide al menos 44 px de alto', ver.height >= 44, `${Math.round(ver.height)} px`);
    await b.close();
  }

  // 6. Gráficos en ordenador con un solo mes: la barra no queda suelta en un gráfico enorme
  {
    const { b, p, wait } = await start(1440, 900);
    await p.goto(base() + '/graficos', { waitUntil: 'networkidle' }); await wait(2200);
    const bars = p.locator('[data-testid*="-bar-"]');
    const n = await bars.count();
    const w0 = n ? Math.round((await bars.first().boundingBox()).width) : 0;
    check('[1440] gráficos: cada periodo ocupa como mucho 120 px', n > 0 && w0 > 0 && w0 <= 120, `${n} periodo(s), ${w0} px`);
    await b.close();
  }

  // 7. Modo oscuro: grises secundarios un tono más claros
  {
    const { b, p, wait } = await start(390, 844, { colorScheme: 'dark' });
    await p.evaluate(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    await p.reload({ waitUntil: 'networkidle' }); await wait(1800);
    const col = await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="status-strip"] div[dir="auto"]')).map(x => getComputedStyle(x).color));
    check('[oscuro] los textos secundarios usan el gris nuevo (#B3C5CE)', col.includes('rgb(179, 197, 206)'), [...new Set(col)].join(' | '));
    await b.close();
  }

  console.log(fails ? `${fails} FALLOS` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
