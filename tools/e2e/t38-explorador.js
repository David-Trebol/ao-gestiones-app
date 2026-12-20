// Pedidos como un explorador de archivos (20/12/2026): Pedidos › 2026 › ACM › pedido.
// Cada carpeta tiene su dirección; «atrás» (botón, navegador) sube un nivel; al recargar se sigue en el mismo sitio;
// la ruta de arriba lleva a cada nivel; lo abierto desde el Buscador vuelve al Buscador; se recuerda Lista o Carpetas.
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[390, 844, 'móvil'], [1440, 900, 'ordenador']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wait = ms => p.waitForTimeout(ms);
    const T = s => `[${tag}] ${s}`;
    // solo lo que se ve (las pantallas de debajo siguen montadas, ocultas)
    const vis = id => p.evaluate(x => [...document.querySelectorAll(`[data-testid="${x}"]`)].some(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[aria-hidden="true"]'); }), id);
    const txt = id => p.evaluate(x => { const e = [...document.querySelectorAll(`[data-testid="${x}"]`)].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && !e.closest('[aria-hidden="true"]'); }); return e ? e.innerText.trim() : null; }, id);
    const click = async id => { const loc = p.locator(`[data-testid="${id}"]`).filter({ visible: true }).first(); await loc.click(); };
    const row = id => vis(`order-card-${id}`).then(a => a || vis(`order-row-${id}`));
    const openRow = async id => { await click((await vis(`order-card-${id}`)) ? `order-card-${id}` : `order-row-${id}`); await wait(1100); };
    const url = () => { const u = new URL(p.url()); return decodeURIComponent(u.pathname + u.search); };
    const until = async (fn, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(150); } return false; };

    await p.goto(base + '/?r=' + Date.now(), { waitUntil: 'networkidle' }); await wait(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click();
    await p.getByTestId('home-mode-carpetas').waitFor(); await wait(800);

    // 1. Pedidos › 2026 › ACM › pedido, cada uno con su dirección
    await click('home-mode-carpetas'); await wait(600);
    await click('year-folder-2026'); await until(() => vis('manufacturer-folder-ACM'));
    check(T('el año tiene su dirección y su título'), url() === '/pedidos/2026' && (await txt('carpeta-titulo')) === '2026', url());
    check(T('en el año, «‹ Pedidos» y la ruta «Pedidos ›»'), (await txt('carpeta-volver')) === 'Pedidos' && (await txt('ruta-0')) === 'Pedidos' && !(await vis('ruta-1')));
    await click('manufacturer-folder-ACM'); await until(() => row('o1'));
    check(T('la referencia tiene su dirección y su título'), url() === '/pedidos/2026/ACM' && (await txt('carpeta-titulo')) === 'Acme Industries', url());
    check(T('en la referencia, «‹ 2026» y la ruta «Pedidos › 2026 ›»'), (await txt('carpeta-volver')) === '2026' && (await txt('ruta-0')) === 'Pedidos' && (await txt('ruta-1')) === '2026');
    check(T('la referencia muestra sus pedidos'), (await row('o1')) && (await row('o2')));
    await openRow('o1');
    check(T('el pedido: «‹ ACM» y la ruta «Pedidos › 2026 › ACM ›»'), url() === '/order-detail?orderId=o1' && (await txt('detail-back')) === 'ACM' && (await txt('ruta-2')) === 'ACM', `${url()} · ${await txt('detail-back')}`);

    // 2. «‹ ACM» y el navegador: atrás, adelante
    await click('detail-back'); await wait(900);
    check(T('«‹ ACM» vuelve a la referencia'), url() === '/pedidos/2026/ACM' && (await row('o1')), url());
    await p.goBack(); await wait(1000);
    check(T('«atrás» del navegador sube al año'), url() === '/pedidos/2026' && (await vis('manufacturer-folder-ACM')), url());
    await p.goForward(); await wait(1000);
    check(T('«adelante» vuelve a la referencia'), url() === '/pedidos/2026/ACM' && (await row('o1')), url());

    // 3. al recargar se sigue en el mismo sitio, y «volver» sigue subiendo
    await p.reload({ waitUntil: 'networkidle' }); await until(() => row('o1'), 6000);
    check(T('al recargar sigue en la referencia'), url() === '/pedidos/2026/ACM' && (await txt('carpeta-titulo')) === 'Acme Industries' && (await row('o1')), url());
    await click('carpeta-volver'); await wait(900);
    check(T('tras recargar, «‹ 2026» sube al año'), url() === '/pedidos/2026' && (await vis('manufacturer-folder-ACM')), url());
    await click('carpeta-volver'); await wait(900);
    check(T('«‹ Pedidos» sube a los años'), url() === '/' && (await vis('year-folder-2026')), url());
    await p.reload({ waitUntil: 'networkidle' }); await until(() => vis('year-folder-2026'), 6000);
    check(T('Pedidos recuerda «Por año y referencia» al recargar'), await vis('year-folder-2026'));

    // 4. la ruta lleva a cada nivel
    await click('year-folder-2026'); await until(() => vis('manufacturer-folder-ACM'));
    await click('manufacturer-folder-ACM'); await until(() => row('o1'));
    await openRow('o1');
    await click('ruta-1'); await wait(900);
    check(T('en el pedido, «2026» de la ruta lleva al año'), url() === '/pedidos/2026' && (await vis('manufacturer-folder-ACM')), url());
    await click('manufacturer-folder-ACM'); await until(() => row('o1'));
    await openRow('o1');
    await click('ruta-0'); await wait(900);
    check(T('en el pedido, «Pedidos» de la ruta lleva a los años'), url() === '/' && (await vis('year-folder-2026')), url());

    // 5. barra fija al bajar, con la ruta (pantalla baja para que haya desplazamiento)
    await click('year-folder-2026'); await until(() => vis('manufacturer-folder-ACM'));
    await click('manufacturer-folder-ACM'); await until(() => row('o1'));
    await p.setViewportSize({ width: w, height: 420 }); await wait(400);
    const barOpacity = () => p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="ruta-fija-barra"]')].find(x => x.getBoundingClientRect().width > 0); return e ? getComputedStyle(e).opacity : null; });
    check(T('arriba del todo, la barra fija no se ve'), (await barOpacity()) === '0');
    await p.evaluate(() => { const s = [...document.querySelectorAll('*')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50 && e.getBoundingClientRect().width > 200).sort((a, c) => c.scrollHeight - a.scrollHeight)[0]; if (s) s.scrollTop = 400; });
    await wait(700);
    check(T('al bajar aparece la barra fija con «Pedidos › 2026 › ACM»'), (await barOpacity()) === '1' && (await txt('ruta-fija-1')) === '2026' && (await txt('ruta-fija-actual')) === 'ACM', String(await barOpacity()));
    await click('ruta-fija-1'); await wait(900);
    check(T('«2026» de la barra fija lleva al año'), url() === '/pedidos/2026', url());
    await p.setViewportSize({ width: w, height: h }); await wait(400);

    // 6. «Pedidos» de la navegación con un pedido abierto: lo cierra y deja la carpeta; otra vez, al principio
    await click('manufacturer-folder-ACM'); await until(() => row('o1'));
    await openRow('o1');
    await click('nav-Pedidos'); await wait(1000);
    check(T('«Pedidos» con un pedido abierto deja su carpeta'), url() === '/pedidos/2026/ACM' && (await row('o1')) && !(await vis('detail-back')), url());
    await click('nav-Pedidos'); await wait(1000);
    check(T('«Pedidos» otra vez lleva al principio'), url() === '/' && (await vis('year-folder-2026')), url());

    // 7. desde el Buscador: «‹ Buscador» vuelve a él tal como estaba
    await click('nav-Buscador'); await wait(700);
    await p.getByTestId('global-search').fill('ACM-2026-001'); await wait(700);
    await click('search-top'); await wait(1300);
    check(T('un pedido del Buscador abre su ficha con «‹ Buscador»'), url().startsWith('/order-detail?orderId=o1') && url().includes('desde=buscador') && (await txt('detail-back')) === 'Buscador', `${url()} · ${await txt('detail-back')}`);
    check(T('… y con la ruta de su carpeta'), (await txt('ruta-2')) === 'ACM');
    await click('detail-back'); await wait(1100);
    check(T('«‹ Buscador» vuelve al Buscador con lo buscado'), url().startsWith('/buscador') && (await p.getByTestId('global-search').inputValue()) === 'ACM-2026-001', url());
    await click('search-top'); await wait(1300);
    await p.goBack(); await wait(1100);
    check(T('«atrás» del navegador también vuelve al Buscador'), url().startsWith('/buscador') && (await p.getByTestId('global-search').inputValue()) === 'ACM-2026-001', url());
    await p.getByTestId('global-search').fill('acm 2025'); await wait(700);
    await click('search-top'); await wait(1300);
    check(T('una carpeta del Buscador se abre en su dirección con «‹ Buscador»'), url() === '/pedidos/2025/ACM?desde=buscador' && (await txt('carpeta-volver')) === 'Buscador' && (await row('o4')), url());
    await click('carpeta-volver'); await wait(1100);
    check(T('… y vuelve al Buscador'), url().startsWith('/buscador') && (await p.getByTestId('global-search').inputValue()) === 'acm 2025', url());
    // pasando luego por otra pestaña, «‹ Buscador» lleva al Buscador (no a la otra pestaña)
    await click('search-top'); await wait(1300);
    await click('nav-Fabricantes'); await wait(900);
    await click('nav-Pedidos'); await wait(900);
    check(T('tras pasar por Fabricantes, la carpeta sigue con «‹ Buscador»'), url() === '/pedidos/2025/ACM?desde=buscador' && (await txt('carpeta-volver')) === 'Buscador', url());
    await click('carpeta-volver'); await wait(1100);
    check(T('… y lleva al Buscador, no a Fabricantes'), url().startsWith('/buscador') && (await p.getByTestId('global-search').inputValue()) === 'acm 2025', url());
    // con el Buscador recién abierto (sin pasar por Pedidos), el pedido tiene Pedidos debajo
    await p.goto(base + '/buscador', { waitUntil: 'networkidle' }); await until(() => vis('global-search'), 6000);
    await p.getByTestId('global-search').fill('ACM-2026-001'); await wait(700);
    await click('search-top'); await wait(1300);
    check(T('Buscador recién abierto: el pedido se abre con «‹ Buscador»'), url().startsWith('/order-detail?orderId=o1') && (await txt('detail-back')) === 'Buscador', url());
    await click('nav-Pedidos'); await wait(1000);
    check(T('… y «Pedidos» del menú lo cierra y lleva al principio'), url() === '/' && !(await vis('detail-back')), url());

    // 8. al recargar dentro de un pedido, «volver» lleva a su carpeta
    await click('nav-Pedidos'); await wait(900);
    await click('year-folder-2026'); await until(() => vis('manufacturer-folder-ACM'));
    await click('manufacturer-folder-ACM'); await until(() => row('o2'));
    await openRow('o2');
    await p.reload({ waitUntil: 'networkidle' }); await until(() => vis('detail-back'), 6000);
    check(T('tras recargar un pedido, «‹ ACM»'), (await txt('detail-back')) === 'ACM', String(await txt('detail-back')));
    await click('detail-back'); await wait(1000);
    check(T('… y lleva a su carpeta'), url() === '/pedidos/2026/ACM' && (await row('o2')), url());

    // 9. en «Resumen y lista», el pedido vuelve a la lista
    await click('nav-Pedidos'); await wait(900);
    if (url() !== '/') { await click('nav-Pedidos'); await wait(900); }
    await click('home-mode-lista'); await wait(900);
    await openRow('o1');
    check(T('desde la lista, el pedido dice «‹ Pedidos»'), (await txt('detail-back')) === 'Pedidos', String(await txt('detail-back')));
    await click('detail-back'); await wait(1000);
    check(T('… y vuelve a la lista'), url() === '/' && (await row('o1')) && !(await vis('year-folder-2026')), url());

    // 10. enlaces antiguos («/?year=2026&ref=m1») llevan a la carpeta nueva
    await p.goto(base + '/?year=2026&ref=m1&t=1', { waitUntil: 'networkidle' }); await until(() => row('o1'), 6000);
    check(T('un enlace antiguo abre la carpeta nueva'), url() === '/pedidos/2026/ACM' && (await row('o1')), url());

    // 11. carpetas que no existen: un año que no está, una referencia que no está en ese año
    const hay = t => p.evaluate(x => [...document.querySelectorAll('*')].some(e => e.children.length === 0 && (e.textContent || '').trim() === x && e.getBoundingClientRect().width > 0), t);
    await p.goto(base + '/pedidos/2031/ACM', { waitUntil: 'networkidle' }); await until(() => hay('Carpeta no encontrada'), 6000);
    check(T('un año que no existe: «Este año no existe» y «‹ Pedidos»'), (await hay('Este año no existe')) && (await txt('carpeta-volver')) === 'Pedidos' && !(await vis('carpeta-nuevo')));
    await p.goto(base + '/pedidos/2026/EUR', { waitUntil: 'networkidle' }); await until(() => hay('Carpeta no encontrada'), 6000);
    check(T('una referencia que no está en ese año: no se abre su carpeta'), (await hay('«EUR» no está en 2026')) && (await txt('carpeta-volver')) === '2026' && !(await vis('carpeta-nuevo')));
    await p.goto(base + '/pedidos/2031', { waitUntil: 'networkidle' }); await until(() => hay('Carpeta no encontrada'), 6000);
    check(T('la carpeta de un año que no existe'), await hay('Esta carpeta no existe'));
    check(T('sin errores de la página'), errs.length === 0, errs.join(' | ').slice(0, 300));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
