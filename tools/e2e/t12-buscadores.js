// Buscador único (pestaña «Buscador»): busca en todo y cada resultado lleva a su pestaña.
// PORT=8780 node e2e/t12-buscadores.js   (o BASE=https://… para la web publicada)
const { boot, base } = require('./e2e-lib');
const { seed, seedFicha } = require('./seed');
const results = [];
const check = (name, ok, extra = '') => results.push((ok ? 'OK  ' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : ''));
(async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const tag = viewport.width > 800 ? '[escritorio]' : '[móvil]';
    const { b, p, text, wait, mock, log } = await boot({ viewport });
    // PDF de muestra para el archivo del pedido o1 (sin él, la ficha pide un archivo que no existe)
    const pg = await b.newPage(); await pg.setContent('<html><body><h2>OFERTA Nº OF-123</h2></body></html>'); const pdfBuf = await pg.pdf({ format: 'A4' }); await pg.close();
    seed(mock.db); seedFicha(mock.db, pdfBuf);
    await p.reload({ waitUntil: 'networkidle' }); await wait(2500);
    const n = async sel => p.locator(sel).count();
    const path = () => new URL(p.url()).pathname;
    const go = async () => { await p.getByTestId('nav-Buscador').click(); await wait(700); };
    const search = async q => { await p.getByTestId('global-search').fill(q); await wait(600); };

    // 1. los buscadores antiguos ya no están
    const old = [];
    if (await n('[data-testid="home-search"]')) old.push('home-search');
    await p.getByTestId('home-mode-carpetas').click(); await wait(700);
    if (await n('[data-testid="search-years"]')) old.push('search-years');
    await p.getByTestId('year-folder-2026').click(); await wait(700);
    if (await n('[data-testid="search-year"]')) old.push('search-year');
    await p.locator('[data-testid="manufacturer-folder-ACM"]').click(); await wait(700);
    if (await n('[data-testid="search-manufacturer"]')) old.push('search-manufacturer');
    await p.goto(base() + '/manufacturers', { waitUntil: 'networkidle' }); await wait(1500);
    if (await n('[data-testid="search-manufacturers"]')) old.push('search-manufacturers');
    await p.goto(base() + '/suppliers', { waitUntil: 'networkidle' }); await wait(1500);
    if (await n('[data-testid="search-suppliers"]')) old.push('search-suppliers');
    check(`${tag} sin los buscadores antiguos`, old.length === 0, old.join(', '));

    // 2. la pestaña, la ayuda y los ejemplos
    await go();
    check(`${tag} pestaña Buscador abre /buscador`, path() === '/buscador', p.url());
    if (viewport.width > 800) {
      const focused = await p.evaluate(() => document.activeElement?.getAttribute('data-testid'));
      check(`${tag} el cursor ya está en el buscador`, focused === 'global-search', String(focused));
    }
    check(`${tag} ayuda y ejemplos con la búsqueda vacía`, (await n('[data-testid="search-intro"]')) === 1 && (await n('[data-testid^="search-example-"]')) >= 3);
    await p.getByTestId('search-example-0').click(); await wait(600);
    check(`${tag} un ejemplo rellena la búsqueda y da resultados`, (await p.getByTestId('global-search').inputValue()).length > 0 && (await n('[data-testid^="search-group-"]')) > 0);

    // 3. qué encuentra
    await search('lopez');
    check(`${tag} «lopez» (sin acento) encuentra el pedido de Instalaciones López`, (await n('[data-testid="search-order-o2"]')) === 1 && (await n('[data-testid="search-order-o1"]')) === 0);
    await search('28001');
    check(`${tag} por código postal`, (await n('[data-testid^="search-order-"]')) === 5 && (await text()).includes('CP y población'));
    await search('912345678');
    check(`${tag} por teléfono sin espacios`, (await n('[data-testid^="search-order-"]')) === 5);
    await search('compras@empresa');
    check(`${tag} por email`, (await n('[data-testid^="search-order-"]')) === 5);
    await search('motor electrico');
    check(`${tag} por producto`, (await n('[data-testid="search-product-0"]')) === 1 && (await n('[data-testid^="search-order-"]')) === 1 && (await n('[data-testid="search-order-o1"]')) === 1);
    await search('oferta-OF-123');
    check(`${tag} por nombre de archivo`, (await n('[data-testid="search-order-o1"]')) === 1);
    await search('zzqqxx');
    check(`${tag} sin resultados`, (await n('[data-testid="search-empty"]')) === 1);

    // 4. filtros por tipo y afinar con un cliente
    await search('instalaciones');
    await p.getByTestId('search-kind-clients').click(); await wait(400);
    check(`${tag} filtro «Clientes» deja solo clientes`, (await n('[data-testid="search-group-clients"]')) === 1 && (await n('[data-testid="search-group-orders"]')) === 0);
    await p.getByTestId('search-client-0').click(); await wait(600);
    check(`${tag} tocar un cliente busca sus pedidos`, (await p.getByTestId('global-search').inputValue()) === 'Instalaciones López' && (await n('[data-testid="search-order-o2"]')) === 1);

    // 5. a dónde lleva cada resultado
    await search('ACM-2026-001');
    check(`${tag} la referencia exacta sale la primera`, (await p.getByTestId('search-top').innerText()).includes('ACM-2026-001'));
    await p.getByTestId('search-top').click(); await wait(1500);
    check(`${tag} un pedido abre su ficha`, path() === '/order-detail' && p.url().includes('orderId=o1') && (await text()).includes('Construcciones García'), p.url());
    // (las pantallas de debajo siguen montadas, ocultas: se cuenta solo lo que se ve)
    const nv = sel => p.evaluate(x => [...document.querySelectorAll(x)].filter(e => e.getBoundingClientRect().width > 0).length, sel);
    const row = id => nv(`[data-testid="order-row-${id}"],[data-testid="order-card-${id}"]`);
    // Desde el 20/12/2026, lo abierto desde el Buscador vuelve al Buscador tal como estaba
    const backInSearch = async how => {
      check(`${tag} con ${how}, se vuelve al Buscador con lo buscado`, path() === '/buscador' && (await p.getByTestId('global-search').inputValue()) === 'ACM-2026-001', p.url());
    };
    check(`${tag} la ficha abierta desde el Buscador dice «‹ Buscador»`, (await p.getByTestId('detail-back').innerText()).trim() === 'Buscador');
    await p.getByTestId('detail-back').click(); await wait(1200);
    await backInSearch('«‹ Buscador» de la ficha');
    // otra vez, ahora con «atrás» del navegador
    await p.getByTestId('search-top').click(); await wait(1500);
    await p.goBack(); await wait(1200);
    await backInSearch('«atrás» del navegador');

    await go(); await search('acm 2025');
    await p.getByTestId('search-top').click(); await wait(1200);
    check(`${tag} «acm 2025» abre esa carpeta`, path() === '/pedidos/2025/ACM' && (await nv('[data-testid^="order-row-"],[data-testid^="order-card-"]')) === 1 && (await row('o4')) === 1, p.url());

    await go(); await search('2025');
    await p.getByTestId('search-top').click(); await wait(1200);
    check(`${tag} un año abre ese año`, path() === '/pedidos/2025' && (await nv('[data-testid="manufacturer-folder-ACM"]')) === 1 && (await nv('[data-testid="manufacturer-folder-EUR"]')) === 1 && (await nv('[data-testid="manufacturer-folder-TPG"]')) === 0, p.url());

    await go(); await search('TPG');
    await p.getByTestId('search-top').click(); await wait(1200);
    const look = id => p.evaluate(x => { const el = document.querySelector(`[data-testid="edit-manufacturer-${x}"]`); if (!el) return null; const cs = getComputedStyle(el); return cs.borderTopColor + '|' + cs.borderTopWidth + '|' + cs.backgroundColor; }, id);
    const [m2, m1] = [await look('m2'), await look('m1')];
    check(`${tag} una referencia abre Referencias y la resalta`, path() === '/manufacturers' && !!m2 && m2 !== m1, `${m2} vs ${m1}`);

    await go(); await search('siemens distribucion');
    check(`${tag} el fabricante exacto sale el primero`, (await p.getByTestId('search-top').innerText()).includes('Siemens Distribución'));
    await p.getByTestId('search-top').click(); await wait(1200);
    const card = await p.evaluate(() => { const el = document.querySelector('[data-testid="supplier-card-s1"]'); return el ? getComputedStyle(el).borderTopWidth : null; });
    check(`${tag} un fabricante abre Fabricantes, desplegado y resaltado`, path() === '/suppliers' && card === '2px' && (await text()).includes('Ocultar productos'), `${path()} · borde ${card}`);

    // 6. la dirección antigua /search lleva al Buscador
    await p.goto(base() + '/search?q=lopez', { waitUntil: 'networkidle' }); await wait(2000);
    check(`${tag} /search?q= lleva al Buscador con la búsqueda`, path() === '/buscador' && (await n('[data-testid="search-order-o2"]')) === 1, p.url());
    await p.getByTestId('global-search-clear').click(); await wait(400);
    check(`${tag} borrar vuelve a la ayuda`, (await p.getByTestId('global-search').inputValue()) === '' && (await n('[data-testid="search-intro"]')) === 1);

    if (log.length) check(`${tag} sin errores en consola`, false, log.join(' | '));
    await b.close();
  }
  console.log(results.join('\n'));
  if (results.some(r => r.startsWith('FAIL'))) process.exitCode = 1;
})();
