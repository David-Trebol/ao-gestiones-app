// Arreglos de la auditoría (16/12/2026): ficha y editor por enlace directo, página inexistente, aviso de papelera,
// Escape en los avisos, añadir y duplicar año, aviso encima de un modal, color del botón principal y
// sesión que no se cierra si falla la conexión al leer la cuenta. PORT=8780 node e2e/t26-auditoria.js
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`OK ${name}`);
  else { fails++; console.log(`FAIL ${name} ${extra}`); }
};

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'movil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    const mock = createMock(); seed(mock.db);
    let failProfiles = false;
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', route => {
      if (failProfiles && route.request().url().includes('/rest/v1/profiles')) {
        return route.abort('internetdisconnected');
      }
      return mock.handler(route);
    });
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    const alertText = async () => ((await p.getByTestId('web-alert').count()) ? p.getByTestId('web-alert').last().innerText() : '');

    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(800);
    const btn = await p.getByTestId('login-submit').evaluate(el => {
      const leaf = [...el.querySelectorAll('*')].find(n => n.childElementCount === 0 && n.textContent.trim().length > 0);
      const lum = rgb => { const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const [a, b] = [lum(getComputedStyle(leaf || el).color), lum(getComputedStyle(el).backgroundColor)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    });
    check(`[${tag}] el texto del botón «Entrar» se lee bien (contraste de 4,5 o más)`, btn >= 4.5, btn.toFixed(2));
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2200);

    // 1. Ficha por enlace directo: mientras cargan los datos no dice «no encontrado»
    await p.goto(base + '/order-detail?orderId=o1');
    let sawMissing = false;
    for (let i = 0; i < 20; i++) { if (await p.getByText('Pedido no encontrado').count()) sawMissing = true; await wt(150); }
    check(`[${tag}] ficha por enlace: no dice «no encontrado» mientras carga`, !sawMissing);
    check(`[${tag}] … y muestra el pedido`, (await p.getByTestId('edit-order-btn').count()) > 0);
    await p.goto(base + '/order-detail?orderId=no-existe', { waitUntil: 'networkidle' }); await wt(2000);
    check(`[${tag}] ficha de un pedido que no existe: lo dice y explica la papelera`,
      (await p.getByText('Pedido no encontrado').count()) > 0 && (await p.getByText(/Papelera de pedidos/).count()) > 0);

    // 2. Editor por enlace a un pedido que no existe: no abre un pedido nuevo vacío
    await p.goto(base + '/order-form?editOrderId=no-existe', { waitUntil: 'networkidle' }); await wt(2500);
    check(`[${tag}] editor de un pedido que no existe: «Pedido no encontrado»`, (await p.getByTestId('order-form-missing').count()) > 0);
    await p.goto(base + '/order-form?editOrderId=o1', { waitUntil: 'networkidle' }); await wt(2500);
    check(`[${tag}] editor de un pedido que existe: se abre`, (await p.getByTestId('order-form-missing').count()) === 0 && (await p.getByTestId('submit-order-btn').count()) > 0);
    await p.goto(base + '/order-form?year=abc', { waitUntil: 'networkidle' }); await wt(2000);
    check(`[${tag}] pedido nuevo con ?year=abc: se abre sin errores`, (await p.getByTestId('submit-order-btn').count()) > 0);

    // 3. Dirección que no existe
    await p.goto(base + '/esta-pagina-no-existe', { waitUntil: 'networkidle' }); await wt(1800);
    check(`[${tag}] dirección inexistente: página en español`,
      (await p.getByText('Esta página no existe').count()) > 0 && (await p.getByText("This screen doesn't exist.").count()) === 0);
    await p.getByTestId('not-found-home').click(); await wt(1800);
    check(`[${tag}] … «Ir a Pedidos» lleva a Pedidos`, new URL(p.url()).pathname === '/', p.url());

    // 4. Eliminar explica que va a la papelera; Escape cierra el aviso sin borrar
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2000);
    await p.getByTestId('edit-order-btn').click(); await wt(2500);
    await p.getByTestId('delete-order-btn').click(); await wt(800);
    const del = await alertText();
    check(`[${tag}] eliminar explica que va a la papelera`, /papelera/i.test(del) && !/permanente/i.test(del), del.slice(0, 140));
    await p.keyboard.press('Escape'); await wt(700);
    check(`[${tag}] Escape cierra el aviso sin borrar`, (await p.getByTestId('web-alert').count()) === 0 && mock.db.orders.some(o => o.id === 'o1'));

    // 5. Añadir año: rechaza «2025abc», Enter añade
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1800);
    await p.getByTestId('home-mode-carpetas').click(); await wt(800);
    await p.getByText('Añadir año', { exact: true }).first().click(); await wt(800);
    await p.getByTestId('year-input').fill('20x5'); await p.getByTestId('year-input').press('Enter'); await wt(700);
    check(`[${tag}] añadir año: rechaza un año mal escrito`, /Año no válido/.test(await alertText()));
    await p.getByTestId('web-alert').getByRole('button').first().click(); await wt(500);
    await p.getByTestId('year-input').fill('2030'); await p.getByTestId('year-input').press('Enter'); await wt(1500);
    check(`[${tag}] añadir año: Enter lo añade`, mock.db.years.some(y => y.year === 2030), JSON.stringify(mock.db.years.map(y => y.year)));

    // 6. Duplicar un año cuyo siguiente ya tiene pedidos: avisa antes de copiar
    const before = mock.db.orders.length;
    await p.locator('[aria-label="Duplicar 2025"]').first().click(); await wt(700);
    await p.getByTestId('web-alert-btn-Año + pedidos').click(); await wt(800);
    check(`[${tag}] duplicar año: avisa si el siguiente ya tiene pedidos`, /2026 ya tiene pedidos/.test(await alertText()), (await alertText()).slice(0, 120));
    await p.getByTestId('web-alert-btn-Cancelar').click(); await wt(600);
    check(`[${tag}] … y al cancelar no copia nada`, mock.db.orders.length === before, `${before} → ${mock.db.orders.length}`);

    // 7. Un aviso dentro de una ventana (nuevo usuario sin datos) se ve encima y se cierra con Escape
    await p.goto(base + '/settings', { waitUntil: 'networkidle' }); await wt(1800);
    await p.getByTestId('add-user-btn').click(); await wt(800);
    await p.getByText('Crear usuario', { exact: true }).last().click(); await wt(800);
    const onTop = await p.evaluate(() => {
      const a = [...document.querySelectorAll('[data-testid="web-alert"]')].pop();
      if (!a) return false;
      const r = a.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!el && a.contains(el);
    });
    check(`[${tag}] aviso de «Falta un dato» visible encima de la ventana`, onTop && /Falta un dato/.test(await alertText()));
    await p.keyboard.press('Escape'); await wt(600);
    check(`[${tag}] … Escape lo cierra`, (await p.getByTestId('web-alert').count()) === 0);
    await p.keyboard.press('Escape'); await wt(600);

    // 8. Sin conexión al leer la cuenta: la sesión sigue abierta y se puede reintentar
    failProfiles = true;
    await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await p.getByTestId('profile-error').waitFor({ timeout: 45000 }).catch(() => {});
    check(`[${tag}] fallo al leer la cuenta: pantalla «No se pudo comprobar tu cuenta»`, (await p.getByTestId('profile-error').count()) > 0);
    check(`[${tag}] … y no se cierra la sesión`, (await p.getByTestId('login-username').count()) === 0);
    failProfiles = false;
    await p.getByTestId('profile-retry').click(); await wt(3000);
    check(`[${tag}] … «Reintentar» entra en la app`, (await p.getByTestId('profile-error').count()) === 0 && (await p.getByTestId('nav-Pedidos').count()) > 0);

    const realErrs = errs.filter(e => !/503|Service Unavailable/.test(e));
    check(`[${tag}] sin errores en la página`, realErrs.length === 0, realErrs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // 9. Guardar un pedido que otra persona borró mientras se editaba, y doble clic en «Guardar»
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const mock = createMock();
    seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    const p = await ctx.newPage();
    const wt = ms => p.waitForTimeout(ms);
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/', { waitUntil: 'networkidle' });
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2200);
    const id = mock.db.orders[0].id;
    const before = mock.db.orders.length;
    await p.goto(base + '/order-form?editOrderId=' + id, { waitUntil: 'networkidle' }); await wt(2000);
    mock.db.orders = mock.db.orders.filter(o => o.id !== id); // otra persona lo borra
    await p.getByLabel('Empresa', { exact: true }).first().fill('Escrito Tras El Borrado S.L.');
    await p.getByTestId('submit-order-btn').first().click(); await wt(800);
    if (await p.getByTestId('changes-confirm').count()) await p.getByTestId('changes-confirm').first().click();
    await wt(2500);
    const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
    check('[guardar] pedido borrado por otra persona mientras se editaba: avisa «No se pudo guardar»', /No se pudo guardar/.test(t), t.slice(0, 200));
    check('[guardar] … y no crea un pedido nuevo con lo escrito', mock.db.orders.length === before - 1 && !mock.db.orders.some(o => o.customer?.nombre_empresa === 'Escrito Tras El Borrado S.L.'), mock.db.orders.length);
    await p.keyboard.press('Escape'); await wt(400);

    await p.goto(base + '/order-form', { waitUntil: 'networkidle' }); await wt(1800);
    const f = (ph, v) => p.getByLabel(ph, { exact: true }).first().fill(v);
    await f('Empresa', 'Doble Clic S.L.'); await f('NIF / CIF', 'B12345678'); await f('Email', 'cliente@prueba.es');
    await p.getByTestId('manufacturer-select').click(); await wt(500); await p.getByText('Acme Industries (ACM)').last().click(); await wt(400);
    const yr = p.getByLabel('Año', { exact: true }).first(); await yr.fill(''); await yr.pressSequentially(String(new Date().getFullYear()));
    await f('Producto', 'Motor 5HP');
    await p.getByTestId('submit-order-btn').first().dblclick();
    await wt(3500);
    const nuevos = mock.db.orders.filter(o => o.customer?.nombre_empresa === 'Doble Clic S.L.').length;
    check('[guardar] doble clic en «Guardar» un pedido nuevo: se guarda una sola vez', nuevos === 1, `${nuevos} pedidos`);
    check('[guardar] sin errores en la página', errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  await b.close();
  console.log(fails ? `${fails} FALLOS` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
