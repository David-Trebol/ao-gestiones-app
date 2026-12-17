// Tanda 1 de mejoras (17/12/2026): «Deshacer» al eliminar un pedido, atajo Ctrl + K (Cmd + K) al Buscador,
// versión visible en Ajustes, errores del servidor siempre en español y «volver» a la lista como estaba
// (filtros, carpeta y posición). PORT=8780 node e2e/t30-tanda1.js   (EXPECT_SHA=<código> para exigir la versión publicada)
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seedBig } = require('./seedbig');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`OK ${name}`);
  else { fails++; console.log(`FAIL ${name} ${extra}`); }
};
const EMAIL = 'admin@ao-gestiones.test';
const cors = { 'access-control-allow-origin': '*' };
const scrollTop = () => [...document.querySelectorAll('*')]
  .filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50 && e.getBoundingClientRect().width > 200 && getComputedStyle(e).display !== 'none')
  .sort((a, b) => b.scrollHeight - a.scrollHeight)
  .map(e => Math.round(e.scrollTop))[0];

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'móvil']]) {
    const desktop = w >= 768;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: !desktop, hasTouch: !desktop });
    const mock = createMock(); seedBig(mock.db);
    let adminReply = null; // respuesta forzada de la función de usuarios
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', async route => {
      const req = route.request();
      if (adminReply && req.method() !== 'OPTIONS' && req.url().includes('/functions/v1/admin-users')) {
        if (adminReply === 'abort') return route.abort();
        return route.fulfill({ status: adminReply.status, contentType: 'application/json', headers: cors, body: JSON.stringify(adminReply.body) });
      }
      return mock.handler(route);
    });
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    const alertText = async () => ((await p.getByTestId('web-alert').count()) ? p.getByTestId('web-alert').last().innerText() : '');
    const closeAlert = async () => { if (await p.getByTestId('web-alert').count()) { await p.getByTestId('web-alert').getByRole('button').first().click(); await wt(500); } };
    const rows = '[data-testid^="order-row-"],[data-testid^="order-card-"]';
    const path = () => new URL(p.url()).pathname;

    await p.goto(base + '/?r=' + Date.now(), { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill(EMAIL);
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(3500);

    // ───────── 1. «Deshacer» al eliminar un pedido
    const openFirst = async () => { await p.locator(rows).first().click(); await wt(1500); };
    const deleteOpened = async () => {
      await p.getByTestId('more-actions-btn').click(); await wt(500);
      await p.getByText('Eliminar pedido…', { exact: true }).last().click(); await wt(700);
      await p.getByTestId('web-alert-btn-Eliminar').click(); await wt(1500);
    };
    await openFirst();
    const id1 = new URL(p.url()).searchParams.get('orderId');
    const before = JSON.parse(JSON.stringify(mock.db.orders.find(o => o.id === id1)));
    await deleteOpened();
    check(`[${tag}] eliminar: vuelve a la lista`, path() === '/' && (await p.locator(rows).count()) > 0, p.url());
    check(`[${tag}] … el pedido ya no está en la base`, !mock.db.orders.some(o => o.id === id1));
    const toast = p.getByTestId('undo-toast');
    check(`[${tag}] … sale el aviso «eliminado» con «Deshacer»`, (await toast.count()) === 1 && /eliminado/.test(await toast.innerText()) && /Deshacer/.test(await toast.innerText()), await toast.innerText().catch(() => ''));
    const tb = await toast.boundingBox();
    const action = await p.getByTestId('toast-action').boundingBox();
    check(`[${tag}] … cabe en la pantalla y el botón mide 44 px o más`, !!tb && tb.x >= 0 && tb.y >= 0 && tb.x + tb.width <= w && tb.y + tb.height <= h && !!action && action.height >= 44 && action.width >= 44, JSON.stringify({ tb, action }));
    if (desktop) {
      const navR = await p.getByTestId('nav-Pedidos').boundingBox();
      check(`[${tag}] … no tapa la barra lateral`, !!tb && !!navR && tb.x >= navR.x + navR.width, JSON.stringify({ tb, navR }));
    } else {
      const navR = await p.getByTestId('nav-Pedidos').boundingBox();
      check(`[${tag}] … queda por encima de la barra inferior`, !!tb && !!navR && tb.y + tb.height <= navR.y, JSON.stringify({ tb, navR }));
    }
    await p.getByTestId('toast-action').click(); await wt(1800);
    const back = mock.db.orders.find(o => o.id === id1);
    check(`[${tag}] «Deshacer»: el pedido vuelve con su misma referencia, cliente, productos y archivos`,
      !!back && back.reference_number === before.reference_number && back.customer.nombre_empresa === before.customer.nombre_empresa && back.items.length === before.items.length && JSON.stringify(back.documents ?? []) === JSON.stringify(before.documents ?? []),
      JSON.stringify(back && { ref: back.reference_number }));
    const done = p.getByTestId('undo-done-toast');
    check(`[${tag}] … y el aviso dice «recuperado» con «Abrir»`, (await done.count()) === 1 && /recuperado/.test(await done.innerText()) && /Abrir/.test(await done.innerText()), await done.innerText().catch(() => ''));
    check(`[${tag}] … y está otra vez en la lista`, (await p.locator(`[data-testid="order-row-${id1}"],[data-testid="order-card-${id1}"]`).count()) > 0);
    await p.getByTestId('toast-action').click(); await wt(1500);
    check(`[${tag}] «Abrir» lleva a su ficha`, path() === '/order-detail' && p.url().includes(encodeURIComponent(id1)), p.url());

    // Si no se deshace, el pedido sigue en la Papelera y el aviso se va solo (con el ratón encima no se cierra)
    if (desktop) {
      await p.getByTestId('detail-back').click(); await wt(1200);
      await openFirst();
      const id2 = new URL(p.url()).searchParams.get('orderId');
      await deleteOpened();
      await wt(6000);
      await p.getByTestId('undo-toast').hover(); // ~7,5 s: aún sin cerrarse; con el ratón encima, sigue
      await wt(5500); // pasados los 10 s de aviso
      check(`[${tag}] con el ratón encima, el aviso no se cierra`, (await p.getByTestId('undo-toast').count()) === 1);
      await p.mouse.move(700, 120);
      await wt(4800);
      check(`[${tag}] al quitar el ratón, se cierra solo`, (await p.getByTestId('undo-toast').count()) === 0);
      check(`[${tag}] … y el pedido sigue eliminado (se recupera desde la Papelera)`, !mock.db.orders.some(o => o.id === id2));

      // Si alguien lo recuperó antes, «Deshacer» avisa y manda a la Papelera
      await openFirst();
      const id3 = new URL(p.url()).searchParams.get('orderId');
      const copy = JSON.parse(JSON.stringify(mock.db.orders.find(o => o.id === id3)));
      await deleteOpened();
      mock.db.orders.push(copy); // como si otra persona lo hubiera recuperado
      await p.getByTestId('toast-action').click(); await wt(1800);
      const al = await alertText();
      check(`[${tag}] «Deshacer» de un pedido ya recuperado: avisa y manda a la Papelera`, /No se pudo deshacer/.test(al) && /Papelera/.test(al), al.slice(0, 160));
      await closeAlert();
      check(`[${tag}] … sin duplicar el pedido`, mock.db.orders.filter(o => o.id === id3).length === 1);
    }

    // ───────── 2. Atajo Ctrl + K (Cmd + K)
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(2000);
    if (desktop) {
      await p.keyboard.press('Control+k'); await wt(1000);
      check(`[${tag}] Ctrl + K desde Pedidos abre el Buscador`, path() === '/buscador', p.url());
      check(`[${tag}] … con el cursor en el campo`, await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'global-search'));
      await p.keyboard.type('Cliente 3'); await wt(500);
      await p.goto(base + '/settings', { waitUntil: 'networkidle' }); await wt(1500);
      await p.keyboard.press('Meta+k'); await wt(1000);
      check(`[${tag}] Cmd + K desde Ajustes abre el Buscador`, path() === '/buscador', p.url());
      await p.keyboard.press('Control+k'); await wt(500);
      check(`[${tag}] Ctrl + K dentro del Buscador deja el cursor en el campo`, await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'global-search'));
      await p.getByTestId('global-search').fill('algo'); await p.getByTestId('global-search').blur(); await wt(300);
      await p.keyboard.press('Control+k'); await wt(500);
      const sel = await p.evaluate(() => { const e = document.activeElement; return e && e.tagName === 'INPUT' ? [e.selectionStart, e.selectionEnd, e.value.length] : null; });
      check(`[${tag}] … y lo escrito queda seleccionado para escribir encima`, !!sel && sel[0] === 0 && sel[1] === sel[2] && sel[2] === 4, JSON.stringify(sel));
      await p.getByTestId('global-search').fill(''); await wt(300);
      check(`[${tag}] el Buscador explica el atajo`, /Atajo: pulsa (Ctrl \+ K|⌘ K)/.test(await p.getByTestId('search-shortcut-hint').innerText()));
      // con un aviso abierto no se cambia de pantalla por debajo
      await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2000);
      await p.getByTestId('more-actions-btn').click(); await wt(500);
      await p.getByText('Eliminar pedido…', { exact: true }).last().click(); await wt(700);
      await p.keyboard.press('Control+k'); await wt(700);
      check(`[${tag}] con un aviso abierto, Ctrl + K no cambia de pantalla`, path() === '/order-detail' && (await p.getByTestId('web-alert').count()) === 1, p.url());
      await p.keyboard.press('Escape'); await wt(500);
    } else {
      await p.goto(base + '/buscador', { waitUntil: 'networkidle' }); await wt(1500);
      check(`[${tag}] en el móvil el Buscador no enseña el atajo`, (await p.getByTestId('search-shortcut-hint').count()) === 0);
    }

    // ───────── 3. Versión en Ajustes
    await p.goto(base + '/settings', { waitUntil: 'networkidle' }); await wt(1800);
    const ver = await p.getByTestId('app-version').innerText().catch(() => '');
    check(`[${tag}] Ajustes enseña la versión`, /^Versión (del \d\d\/\d\d\/\d{4} a las \d\d:\d\d( · [0-9a-f]{7})?|de desarrollo)/.test(ver), ver);
    if (process.env.EXPECT_SHA) check(`[${tag}] … y es la publicada (${process.env.EXPECT_SHA.slice(0, 7)})`, ver.endsWith(process.env.EXPECT_SHA.slice(0, 7)), ver);
    const vb = await p.getByTestId('app-version').boundingBox();
    check(`[${tag}] … cabe en la pantalla`, !!vb && vb.x >= 0 && vb.x + vb.width <= w + 1, JSON.stringify(vb));

    // ───────── 4. Errores del servidor en español al crear un usuario
    await p.getByTestId('add-user-btn').click(); await wt(800);
    await p.getByTestId('user-form-username').fill('laura@ao-gestiones.test');
    await p.getByTestId('user-form-displayname').fill('Laura Prueba');
    await p.getByTestId('user-form-password').fill('Clave2026x');
    const tryCreate = async reply => {
      adminReply = reply;
      await p.getByText('Crear usuario', { exact: true }).last().click(); await wt(1500);
      const t = await alertText(); await closeAlert(); return t;
    };
    let t = await tryCreate({ status: 500, body: { error: 'Database error creating new user' } });
    check(`[${tag}] error de base de datos: aviso en español`, /El servidor tiene un problema ahora mismo/.test(t) && !/Database error/i.test(t), t.slice(0, 160));
    t = await tryCreate({ status: 400, body: { error: 'Password is known to be weak and easily guessable, please choose a different one.' } });
    check(`[${tag}] contraseña filtrada: aviso en español`, /Esa contraseña es demasiado común/.test(t) && !/weak|guessable/i.test(t), t.slice(0, 160));
    t = await tryCreate({ status: 400, body: { error: 'Ya existe un usuario con ese email' } });
    check(`[${tag}] un aviso que ya está en español se deja tal cual`, /Ya existe un usuario con ese email/.test(t), t.slice(0, 160));
    t = await tryCreate('abort');
    check(`[${tag}] sin conexión: aviso en español`, /Sin conexión con el servidor/.test(t) && !/Edge Function|Failed/i.test(t), t.slice(0, 160));
    t = await tryCreate({ status: 502, body: '<html>Bad Gateway</html>' });
    check(`[${tag}] respuesta rara del servidor: nada en inglés`, !/Edge Function|non-2xx|Bad Gateway|<html/i.test(t) && /[áéíóúñ]/.test(t), t.slice(0, 160));
    adminReply = null;

    // ───────── 5. «Volver» a la lista como estaba (filtro, posición y carpeta)
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(2500);
    await p.getByTestId('counter-pending').first().click(); await wt(600);
    await p.evaluate(() => { const s = [...document.querySelectorAll('*')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50 && e.getBoundingClientRect().width > 200 && getComputedStyle(e).display !== 'none').sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; if (s) s.scrollTop = 1200; });
    await wt(500);
    const pick = async () => {
      const i = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="order-row-"],[data-testid^="order-card-"]')].findIndex(e => { const r = e.getBoundingClientRect(); return r.top > 150 && r.bottom < innerHeight - 100 && r.width > 0; }));
      await p.locator(rows).nth(i).click(); await wt(1500);
    };
    const topBefore = await p.evaluate(scrollTop);
    await pick();
    await p.getByTestId('detail-back').click(); await wt(1500);
    const topAfter = await p.evaluate(scrollTop);
    const filterOn = await p.evaluate(() => { const e = document.querySelector('[data-testid="counter-pending"]'); return e && (e.getAttribute('aria-selected') || e.getAttribute('aria-pressed') || e.getAttribute('aria-checked')) === 'true'; });
    check(`[${tag}] volver desde la ficha: misma posición de la lista (${topBefore} → ${topAfter})`, topBefore > 500 && Math.abs(topAfter - topBefore) <= 2);
    check(`[${tag}] … y el filtro «Pendiente» sigue puesto`, !!filterOn);
    await pick(); await p.goBack(); await wt(1500);
    check(`[${tag}] «atrás» del navegador: también queda como estaba`, Math.abs((await p.evaluate(scrollTop)) - topBefore) <= 2);
    await p.getByTestId('clear-filters').click().catch(() => {}); await wt(400);
    await p.getByTestId('home-mode-carpetas').click(); await wt(800);
    await p.getByTestId('year-folder-2026').click(); await wt(700);
    await p.locator('[data-testid^="manufacturer-folder-"]').first().click(); await wt(900);
    await p.evaluate(() => { const s = [...document.querySelectorAll('*')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50 && e.getBoundingClientRect().width > 200 && getComputedStyle(e).display !== 'none').sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; if (s) s.scrollTop = 900; });
    await wt(500);
    const fBefore = await p.evaluate(scrollTop); const nBefore = await p.locator(rows).count();
    await pick(); await p.getByTestId('detail-back').click(); await wt(1500);
    check(`[${tag}] carpetas: vuelve al mismo año, referencia y posición`, (await p.getByTestId('crumb-year').count()) > 0 && Math.abs((await p.evaluate(scrollTop)) - fBefore) <= 2 && (await p.locator(rows).count()) === nBefore, `${fBefore} · ${nBefore}`);

    check(`[${tag}] sin errores de la página`, errs.length === 0, errs.join(' | ').slice(0, 300));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} fallos` : '\nOK   todo bien');
  process.exit(fails ? 1 : 0);
})();
