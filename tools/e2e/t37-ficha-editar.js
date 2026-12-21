// Ficha y editor (20/12/2026): «Editar pedido» arriba en lugar del menú «…»; al bajar, barra fija con volver, referencia,
// cliente y «Editar» (entra deslizándose; con «reducir movimiento», sin deslizar); «Duplicar» y «Eliminar» al final del editor.
// node e2e/t37-ficha-editar.js  (PORT o BASE). Capturas en tools/out/t37-*.png
const path = require('path');
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed, seedFicha } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const OUT = path.join(__dirname, '..', 'out');
const results = [];
const check = (n, ok, x = '') => results.push((ok ? 'OK  ' : 'FAIL') + ' ' + n + (x ? ' — ' + x : ''));
const VPS = [[1920, 1080], [1440, 900], [1024, 768], [768, 1024], [844, 390], [390, 844], [320, 640]];
const FLOWS = ['1440×900', '390×844']; // duplicar y eliminar de verdad solo en estos dos tamaños
const DARK = !!process.env.DARK; // DARK=1: en modo oscuro (capturas acabadas en «-oscuro»)

// Lleva la pantalla con desplazamiento que contiene `anchor` a la posición `y` ('end' = abajo del todo)
const scrollTo = (p, anchor, y) => p.evaluate(([anchor, y]) => {
  let e = document.querySelector(`[data-testid="${anchor}"]`);
  while (e && !(e.scrollHeight > e.clientHeight + 5 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
  if (!e) return false;
  e.scrollTop = y === 'end' ? e.scrollHeight : y;
  return true;
}, [anchor, y]);

async function login(ctx, mock) {
  await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
  await ctx.route('wss://**', r => r.abort());
  const p = await ctx.newPage();
  await p.goto(base, { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
  await p.getByTestId('login-username').fill('admin@ao-gestiones.test'); await p.getByTestId('login-password').fill(PASSWORD);
  await p.getByTestId('login-submit').click(); await p.waitForTimeout(2500);
  return p;
}

(async () => {
  const b = await chromium.launch();
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null; // p. ej. ONLY=390x844,1440x900
  for (const [vw, vh] of VPS.filter(([a, c]) => !only || only.includes(`${a}x${c}`))) {
    const tag = `[${vw}×${vh}]`;
    const ctx = await b.newContext({ viewport: { width: vw, height: vh }, colorScheme: DARK ? 'dark' : 'light' });
    try {
    const mock = createMock(); seed(mock.db); seedFicha(mock.db);
    const p = await login(ctx, mock);
    if (DARK) await p.evaluate(() => localStorage.setItem('@ao_theme_mode', 'dark')); // se aplica al abrir la ficha
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const w = ms => p.waitForTimeout(ms);
    const has = id => mock.db.orders.some(o => o.id === id);
    // sin esperar: si no hay aviso, texto vacío al momento (innerText esperaría 30 s a que apareciera)
    const alertText = async () => ((await p.getByTestId('web-alert').count()) ? p.getByTestId('web-alert').innerText() : '');
    const shot = name => p.screenshot({ path: path.join(OUT, `t37-${vw}x${vh}-${name}${DARK ? '-oscuro' : ''}.png`) });
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await w(2200);

    // 1. Arriba: «Editar pedido» en lugar de los tres puntos, en la línea de «Pedidos»
    check(`${tag} sin menú «…»`, (await p.getByTestId('more-actions-btn').count()) === 0);
    const eb = await p.getByTestId('edit-order-btn').boundingBox();
    const hr = await p.getByTestId('hero-ref').boundingBox();
    const bk = await p.getByTestId('detail-back').boundingBox();
    check(`${tag} «Editar» arriba a la derecha, en la línea de «Pedidos» y encima de la referencia`,
      !!eb && !!hr && !!bk && eb.y + eb.height <= hr.y && Math.abs(eb.y + eb.height / 2 - (bk.y + bk.height / 2)) < 6 && eb.x >= bk.x + bk.width && eb.x + eb.width <= vw,
      JSON.stringify({ eb, bk }));
    await shot('1-ficha');

    // 2. Barra fija: oculta al abrir; al bajar aparece con la referencia, el cliente y «Editar»
    const bar = p.getByTestId('sticky-order-bar');
    const barState = () => bar.evaluate(e => ({ op: getComputedStyle(e).opacity, hidden: e.getAttribute('aria-hidden'), tr: getComputedStyle(e).transform }));
    let st = await barState();
    check(`${tag} barra fija oculta al abrir`, st.op === '0' && st.hidden === 'true', JSON.stringify(st));
    check(`${tag} … y preparada para entrar deslizándose desde arriba`, /-14\)$/.test(st.tr), st.tr);
    const conTeclado = () => p.evaluate(() => ['sticky-back', 'sticky-edit-btn'].map(id => { const e = document.querySelector(`[data-testid="${id}"]`); const antes = document.activeElement; e.focus({ preventScroll: true }); const si = document.activeElement === e && e.tabIndex === 0; e.blur(); antes?.focus?.({ preventScroll: true }); return si; }));
    let ti = await conTeclado();
    check(`${tag} … y mientras está oculta sus botones no reciben el foco del teclado`, ti.every(t => t === false), JSON.stringify(ti));
    const scrolled = await scrollTo(p, 'hero-card', 700); await w(800);
    st = await barState();
    check(`${tag} al bajar aparece la barra fija`, scrolled && st.op === '1' && st.hidden !== 'true', JSON.stringify(st));
    ti = await conTeclado();
    check(`${tag} … y entonces sí se llega a sus botones con el teclado`, ti.every(t => t === true), JSON.stringify(ti));
    const refTxt = await p.getByTestId('sticky-ref').innerText();
    const cliTxt = await p.getByTestId('sticky-client').innerText();
    check(`${tag} … con la referencia y el cliente`, refTxt === 'PO-O1 (2026)' && cliTxt === 'Construcciones García S.A.', `${refTxt} · ${cliTxt}`);
    const boxes = await p.evaluate(() => ['sticky-back', 'sticky-ref', 'sticky-client', 'sticky-edit-btn'].map(id => {
      const r = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
      return { id, x: r.x, y: r.y, w: r.width, h: r.height };
    }));
    const [sbk, srf, scl, sed] = boxes;
    check(`${tag} … todo dentro de la pantalla y sin pisarse`,
      boxes.every(r => r.x >= 0 && r.x + r.w <= vw + 0.5 && r.y >= 0 && r.y + r.h <= 140) && sbk.x + sbk.w <= srf.x + 0.5 && srf.x + srf.w <= sed.x + 0.5 && scl.x + scl.w <= sed.x + 0.5,
      JSON.stringify(boxes.map(r => [r.id, Math.round(r.x), Math.round(r.y), Math.round(r.w)])));
    check(`${tag} … la referencia se ve entera`, await p.getByTestId('sticky-ref').evaluate(e => e.scrollWidth <= e.clientWidth + 1));
    check(`${tag} … «Editar» de la barra mide 40 px o más`, sed.h >= 40, String(sed.h));
    await shot('2-barra-fija');
    await scrollTo(p, 'hero-card', 0); await w(800);
    st = await barState();
    check(`${tag} al volver arriba la barra se va`, st.op === '0' && st.hidden === 'true', JSON.stringify(st));

    // 3. «Editar» de la barra abre el editor
    await scrollTo(p, 'hero-card', 700); await w(800);
    await p.getByTestId('sticky-edit-btn').click(); await w(2600);
    check(`${tag} «Editar» de la barra fija abre el editor`, /\/order-form/.test(p.url()) && /editOrderId=o1/.test(p.url()), p.url());

    // 4. Editor: «Duplicar» y «Eliminar» al final, a la vista y sin nada encima (también abajo del todo)
    const freeCheck = () => p.evaluate(() => ['duplicate-order-btn', 'delete-order-btn'].map(id => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) return { id, ok: false };
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { id, ok: !!top && el.contains(top), x: r.x, y: r.y, w: r.width, h: r.height };
    }));
    await p.getByTestId('delete-order-btn').evaluate(e => e.scrollIntoView({ block: 'center' })); await w(700);
    let free = await freeCheck();
    check(`${tag} editor: «Duplicar» y «Eliminar» a la vista, sin nada encima`, free.every(f => f.ok), JSON.stringify(free.map(f => [f.id, f.ok])));
    check(`${tag} … dentro de la pantalla, sin pisarse y de 44 px o más`,
      free.every(f => f.x >= 0 && f.x + f.w <= vw + 0.5 && f.h >= 44) && (free[0].x + free[0].w <= free[1].x + 0.5 || free[0].y + free[0].h <= free[1].y + 0.5),
      JSON.stringify(free.map(f => [f.id, Math.round(f.x), Math.round(f.y), Math.round(f.w), Math.round(f.h)])));
    await shot('3-editor-acciones');
    await scrollTo(p, 'order-actions', 'end'); await w(700);
    free = await freeCheck();
    check(`${tag} … abajo del todo no quedan debajo de la barra de «Guardar»`, free.every(f => f.ok && f.y + f.h <= vh), JSON.stringify(free.map(f => [f.id, f.ok, Math.round(f.y + f.h)])));

    if (FLOWS.includes(`${vw}×${vh}`)) {
      // 5. Duplicar desde el editor: mismo aviso que antes; «Seguir aquí» se queda en el editor
      const n0 = mock.db.orders.length;
      await p.getByTestId('duplicate-order-btn').click(); await w(800);
      const dupTxt = await alertText();
      check(`${tag} duplicar avisa de la copia (sin cambios pendientes, sin nota de cambios)`, /Se creará una copia de PO-O1 \(2026\)/.test(dupTxt) && !/no pasan a la copia/.test(dupTxt), dupTxt.slice(0, 160));
      // el servidor tarda 1,5 s en crear la copia: mientras tanto el botón no se puede volver a pulsar
      await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/rest/v1/orders**', async route => {
        if (route.request().method() === 'POST') await new Promise(r => setTimeout(r, 1500));
        await route.fallback();
      });
      await p.getByTestId('web-alert-btn-Duplicar').click(); await w(300);
      const dupBusy = await p.getByTestId('duplicate-order-btn').evaluate(e => ({ dis: e.getAttribute('aria-disabled'), txt: e.innerText }));
      check(`${tag} … mientras duplica dice «Duplicando…» y no se puede volver a pulsar`, dupBusy.dis === 'true' && /Duplicando…/.test(dupBusy.txt), JSON.stringify(dupBusy));
      await p.getByTestId('duplicate-order-btn').click({ force: true }).catch(() => {}); await w(300);
      check(`${tag} … un segundo toque no abre otro aviso`, !(await alertText()), await alertText());
      await w(2400);
      await ctx.unroute('https://ixsosbtieclihoizmszq.supabase.co/rest/v1/orders**');
      check(`${tag} … crea la copia`, mock.db.orders.length === n0 + 1 && /Pedido duplicado/.test(await alertText()), `${mock.db.orders.length} pedidos`);
      await p.getByTestId('web-alert-btn-Seguir aquí').click(); await w(800);
      check(`${tag} … «Seguir aquí» se queda en el editor`, /\/order-form/.test(p.url()) && /editOrderId=o1/.test(p.url()), p.url());
      check(`${tag} … y el botón vuelve a «Duplicar pedido»`, /Duplicar pedido/.test(await p.getByTestId('duplicate-order-btn').innerText()));

      // 5b. Si otra persona ha abierto el pedido para editarlo (bloqueo), no se elimina: igual que «Guardar»
      mock.lockHolder = { name: 'Laura', since: new Date().toISOString() };
      await p.getByTestId('delete-order-btn').click(); await w(800);
      await p.getByTestId('web-alert-btn-Eliminar').click(); await w(1500);
      const lockTxt = await alertText();
      check(`${tag} con el pedido bloqueado por otra persona, «Eliminar» no lo borra y dice quién lo edita`,
        has('o1') && /Ahora no se puede eliminar/.test(lockTxt) && /Laura está editando este pedido/.test(lockTxt) && /\/order-form/.test(p.url()), lockTxt.slice(0, 160));
      await p.getByTestId('web-alert-btn-OK').click(); await w(500);
      mock.lockHolder = null; // Laura termina

      // 6. Eliminar con un cambio sin guardar: lo avisa, borra, vuelve a Pedidos sin preguntar y deja «Deshacer»
      await p.getByTestId('notes-input').fill('Cambio sin guardar'); await w(300);
      await p.getByTestId('delete-order-btn').click(); await w(800);
      const delTxt = await alertText();
      check(`${tag} eliminar explica la papelera y que los cambios sin guardar se pierden`, /papelera/i.test(delTxt) && /se pierden/.test(delTxt), delTxt.slice(0, 200));
      await p.getByTestId('web-alert-btn-Eliminar').click(); await w(2200);
      const pth = new URL(p.url()).pathname;
      check(`${tag} … borra el pedido y vuelve a Pedidos sin preguntar «¿Salir sin guardar?»`, !has('o1') && pth === '/' && !/Salir sin guardar/.test(await alertText()), `${pth} · ${await alertText()}`);
      const toast = p.getByTestId('undo-toast');
      check(`${tag} … con «Deshacer»`, (await toast.count()) === 1 && /Deshacer/.test(await toast.innerText()));
      await p.getByTestId('toast-action').click({ timeout: 4000 }); await w(2500);
      check(`${tag} … «Deshacer» lo recupera`, has('o1'));
    }
    check(`${tag} sin errores de página`, errs.length === 0, errs.join(' | '));
    } catch (e) {
      check(`${tag} la prueba llega al final`, false, e.message.split('\n')[0]);
      await ctx.pages()[0]?.screenshot({ path: path.join(OUT, `t37-${vw}x${vh}-fallo.png`) }).catch(() => {});
    }
    await ctx.close();
  }

  // 7. Pedido nuevo: sin «Duplicar» ni «Eliminar»
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const mock = createMock(); seed(mock.db);
    const p = await login(ctx, mock);
    await p.goto(base + '/order-form', { waitUntil: 'networkidle' }); await p.waitForTimeout(2200);
    check('[nuevo] el pedido nuevo no tiene «Duplicar» ni «Eliminar»', (await p.getByTestId('duplicate-order-btn').count()) === 0 && (await p.getByTestId('delete-order-btn').count()) === 0 && (await p.getByTestId('submit-order-btn').count()) > 0);
    await ctx.close();
  }

  // 8. «Reducir movimiento»: la barra aparece sin deslizarse
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const mock = createMock(); seed(mock.db); seedFicha(mock.db);
    const p = await login(ctx, mock);
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await p.waitForTimeout(2200);
    const tr0 = await p.getByTestId('sticky-order-bar').evaluate(e => getComputedStyle(e).transform);
    await scrollTo(p, 'hero-card', 700); await p.waitForTimeout(800);
    const st = await p.getByTestId('sticky-order-bar').evaluate(e => ({ op: getComputedStyle(e).opacity, tr: getComputedStyle(e).transform }));
    check('[reducir movimiento] la barra aparece sin deslizarse', tr0 === 'none' && st.tr === 'none' && st.op === '1', `${tr0} → ${JSON.stringify(st)}`);
    await ctx.close();
  }

  await b.close();
  console.log(results.join('\n'));
  const fails = results.filter(r => r.startsWith('FAIL')).length;
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
