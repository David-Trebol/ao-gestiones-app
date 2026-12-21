// «Notas» del pedido (17/12/2026): se escriben en el editor, se ven en la ficha (debajo de «Pedido y documentos»)
// y en el historial (que empieza plegado), el Buscador las encuentra (la referencia de otro pedido saca los dos)
// y una copia del pedido las lleva también. En ordenador (1440) y móvil (390).
// PORT=8780 node e2e/t31-notas.js   (BASE=https://… para la web publicada; Supabase sigue simulado)
const { boot, base } = require('./e2e-lib');
const { seed } = require('./seed');

let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
const one = s => String(s).replace(/\s+/g, ' ').trim();

(async () => {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const tag = w >= 1024 ? 'ordenador' : 'móvil';
    const { b, p, log, wait, mock, doLogin } = await boot({ login: false, viewport: { width: w, height: h } });
    seed(mock.db);
    await doLogin();
    const o1 = () => mock.db.orders.find(o => o.id === 'o1');
    const n = sel => p.locator(sel).count();

    // 1. Ficha sin notas: el bloque está, vacío y con su explicación, en su sitio; el historial, plegado
    await p.goto(base() + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wait(2600);
    check(`[${tag}] la ficha tiene «Notas», vacías y con su explicación`, (await n('[data-testid="notes-card"]')) === 1 && /Sin notas/.test(await p.getByTestId('notes-empty').innerText().catch(() => '')));
    const ys = await p.evaluate(() => ['edit-block-documentos', 'notes-card', 'files-card', 'history-card'].map(id => { const e = document.querySelector(`[data-testid="${id}"]`); return e ? e.getBoundingClientRect().top : -1; }));
    check(`[${tag}] orden: pedido y documentos → notas → archivos (al lado en el ordenador) → historial`, ys.every(y => y >= 0) && ys[0] < ys[1] && (tag === 'ordenador' ? ys[1] <= ys[2] : ys[1] < ys[2]) && ys[2] < ys[3], ys.map(Math.round).join(' < '));
    check(`[${tag}] el historial empieza plegado`, (await p.getByTestId('history-card-toggle').getAttribute('aria-expanded')) === 'false' && (await n('[data-testid="history-entry-0"]')) === 0);

    // 2. «Editar» de Notas abre el editor en su apartado; se escriben y se guardan
    await p.getByTestId('edit-block-notas').click(); await wait(2800);
    check(`[${tag}] «Editar» lleva al apartado Notas del editor`, p.url().includes('section=notas') && (await n('[data-testid="notes-input"]')) === 1, p.url());
    const NOTA = 'Se sirve junto con el pedido TPG-2026-001.\nFactura en papel.';
    await p.getByTestId('notes-input').fill(NOTA); await wait(300);
    await p.getByTestId('submit-order-btn').first().click(); await wait(900);
    const rev = one(await p.getByTestId('changes-review').innerText().catch(() => ''));
    check(`[${tag}] el resumen antes de guardar enseña el cambio de notas`, /Notas/.test(rev) && /TPG-2026-001/.test(rev), rev.slice(0, 160));
    await p.getByTestId('changes-confirm').click(); await wait(3000);
    check(`[${tag}] se guardan en el pedido`, o1().notes === NOTA, JSON.stringify(o1().notes));
    check(`[${tag}] vuelve a la ficha y se ven, con su salto de línea`, p.url().includes('/order-detail') && (await p.getByTestId('notes-text').innerText().catch(() => '')).trim() === NOTA);

    // 3. El historial plegado dice cuántos cambios hay y el último; desplegado, que fueron las notas
    const head = one(await p.getByTestId('history-card').innerText());
    check(`[${tag}] cabecera del historial plegado: número y último cambio`, /Último:/.test(head) && /\b1\b/.test(head), head);
    await p.getByTestId('history-card-toggle').click(); await wait(1200);
    check(`[${tag}] al desplegarlo, el cambio de notas está en el historial`, /Notas/.test(await p.getByTestId('history-entry-0').innerText().catch(() => '')) && (await p.getByTestId('history-card-toggle').getAttribute('aria-expanded')) === 'true');
    await p.getByTestId('history-card-toggle').click(); await wait(600);
    check(`[${tag}] y se vuelve a plegar`, (await n('[data-testid="history-entry-0"]')) === 0);

    // 4. Buscador: la referencia de otro pedido saca los dos (el suyo primero) y explica que salió por las notas
    await p.goto(base() + '/buscador', { waitUntil: 'networkidle' }); await wait(1500);
    const search = async q => { await p.getByTestId('global-search').fill(q); await wait(700); };
    const found = () => p.locator('[data-testid^="search-order-"]').evaluateAll(es => es.map(e => e.getAttribute('data-testid')));
    await search('TPG-2026-001');
    const ids = await found();
    check(`[${tag}] «TPG-2026-001» encuentra ese pedido y el que lo nombra en sus notas`, ids[0] === 'search-order-o3' && ids.includes('search-order-o1') && ids.length === 2, ids.join(', '));
    check(`[${tag}] … y dice que salió por las notas`, /Notas/.test(await p.getByTestId('search-order-o1').innerText().catch(() => '')));
    await search('TPG-2026-1');
    check(`[${tag}] también sin los ceros («TPG-2026-1»)`, (await found()).includes('search-order-o1'));
    await search('factura papel');
    const byWords = await found();
    check(`[${tag}] y por palabras de las notas`, byWords.length === 1 && byWords[0] === 'search-order-o1', byWords.join(', '));

    // 5. Una copia del pedido lleva las mismas notas (decisión del propietario, 17/12/2026)
    await p.goto(base() + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wait(2400);
    const before = mock.db.orders.length;
    await p.getByTestId('edit-order-btn').click(); await wait(2500);
    await p.getByTestId('duplicate-order-btn').click(); await wait(900);
    await p.getByTestId('web-alert-btn-Duplicar').click(); await wait(2200);
    const copy = mock.db.orders.length === before + 1 ? mock.db.orders[mock.db.orders.length - 1] : null;
    check(`[${tag}] la copia del pedido lleva las mismas notas`, !!copy && copy.id !== 'o1' && copy.notes === NOTA && o1().notes === NOTA, copy ? JSON.stringify(copy.notes) : 'sin copia');

    check(`[${tag}] sin errores de la página`, log.length === 0, log.join(' / '));
    await b.close();
  }
  console.log(fails ? `\n${fails} fallos` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
