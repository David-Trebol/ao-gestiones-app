// Cuentas y Ajustes: contraseña errónea, recuperar contraseña, cuenta desactivada, crear usuario (con sus avisos),
// tema claro/oscuro guardado al recargar y enlace de correo limpio en la ficha. PORT=8780 node e2e/t27-cuentas.js
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`OK ${name}`);
  else { fails++; console.log(`FAIL ${name} ${extra}`); }
};
const EMAIL = 'admin@ao-gestiones.test';

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'movil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    await ctx.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
    const mock = createMock(); seed(mock.db);
    const recover = []; const admin = [];
    const cors = { 'access-control-allow-origin': '*' };
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', async route => {
      const req = route.request(); const url = req.url();
      if (req.method() !== 'OPTIONS' && url.includes('/auth/v1/recover')) {
        recover.push(JSON.parse(req.postData() || '{}'));
        return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '{}' });
      }
      if (req.method() !== 'OPTIONS' && url.includes('/functions/v1/admin-users')) {
        const body = JSON.parse(req.postData() || '{}'); admin.push(body);
        if (body.action === 'create') mock.db.profiles.push({ id: `u${admin.length + 1}`, email: body.email, display_name: body.display_name, role: body.role, active: true, created_at: new Date().toISOString() });
        return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '{"ok":true}' });
      }
      return mock.handler(route);
    });
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    const body = () => p.evaluate(() => document.body.innerText);
    const alertText = async () => ((await p.getByTestId('web-alert').count()) ? p.getByTestId('web-alert').last().innerText() : '');
    const closeAlert = async () => { if (await p.getByTestId('web-alert').count()) { await p.getByTestId('web-alert').getByRole('button').first().click(); await wt(500); } };

    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(800);
    // 1. Contraseña errónea
    await p.getByTestId('login-username').fill(EMAIL);
    await p.getByTestId('login-password').fill('NoEsLaClave1');
    await p.getByTestId('login-submit').click(); await wt(1500);
    check(`[${tag}] contraseña errónea: «Email o contraseña incorrectos»`, /Email o contraseña incorrectos/.test(await body()));
    check(`[${tag}] … y no entra`, (await p.getByTestId('login-username').count()) > 0);

    // 2. Recuperar contraseña: sin email pide escribirlo; con email avisa del correo enviado
    await p.getByTestId('login-username').fill('');
    await p.getByTestId('login-forgot').click(); await wt(800);
    check(`[${tag}] recuperar sin email: pide escribirlo`, /Escribe tu email arriba/.test(await body()));
    await p.getByTestId('login-username').fill(EMAIL);
    await p.getByTestId('login-forgot').click(); await wt(1500);
    check(`[${tag}] recuperar con email: «Te hemos enviado un email…»`, /Te hemos enviado un email a admin@ao-gestiones\.test/.test(await body()));
    check(`[${tag}] … y pide el correo para esa dirección`, recover.length === 1 && recover[0].email === EMAIL, JSON.stringify(recover));

    // 3. Cuenta desactivada: no entra y lo explica
    mock.db.profiles[0].active = false;
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2000);
    check(`[${tag}] cuenta desactivada: no entra y lo explica`, /Esta cuenta está desactivada/.test(await body()) && (await p.getByTestId('login-username').count()) > 0);
    check(`[${tag}] … con su aviso propio en la pantalla de entrada`, (await p.getByTestId('inactive-account-notice').count()) > 0);
    mock.db.profiles[0].active = true;
    await p.getByTestId('login-username').fill(EMAIL);
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2500);
    check(`[${tag}] cuenta activa: entra`, (await p.getByTestId('login-username').count()) === 0);

    // 4. Ajustes › Usuarios: avisos del formulario y alta de un usuario
    await p.goto(base + '/settings', { waitUntil: 'networkidle' }); await wt(1800);
    await p.getByTestId('add-user-btn').click(); await wt(800);
    await p.getByTestId('user-form-username').fill('persona-sin-arroba');
    await p.getByTestId('user-form-displayname').fill('Laura Prueba');
    await p.getByTestId('user-form-password').fill('Clave2026x');
    await p.getByText('Crear usuario', { exact: true }).last().click(); await wt(800);
    check(`[${tag}] usuario con email mal escrito: «Email no válido»`, /Email no válido/.test(await alertText()), (await alertText()).slice(0, 80));
    await closeAlert();
    await p.getByTestId('user-form-username').fill('laura@ao-gestiones.test');
    await p.getByTestId('user-form-password').fill('123');
    await p.getByText('Crear usuario', { exact: true }).last().click(); await wt(800);
    check(`[${tag}] contraseña corta: «Contraseña demasiado corta»`, /Contraseña demasiado corta/.test(await alertText()), (await alertText()).slice(0, 80));
    await closeAlert();
    check(`[${tag}] … y no se ha pedido crear nada`, admin.length === 0, JSON.stringify(admin));
    await p.getByTestId('user-form-password').fill('Clave2026x');
    await p.getByText('Crear usuario', { exact: true }).last().click(); await wt(2500);
    const created = admin.find(a => a.action === 'create');
    check(`[${tag}] crear usuario: se pide al servidor con sus datos`, !!created && created.email === 'laura@ao-gestiones.test' && created.display_name === 'Laura Prueba' && created.role === 'user', JSON.stringify(admin));
    check(`[${tag}] … y aparece en la lista`, /laura@ao-gestiones\.test/.test(await body()));
    if (await p.getByTestId('web-alert').count()) await closeAlert();

    // 5. Tema oscuro: se aplica y se mantiene al recargar
    const textLum = () => p.getByTestId('theme-light').evaluate(() => {
      const el = [...document.querySelectorAll('div')].find(d => d.childElementCount === 0 && d.textContent.trim() === 'laura@ao-gestiones.test · Usuario') || document.body;
      const m = getComputedStyle(el).color.match(/\d+/g).map(Number); return (m[0] + m[1] + m[2]) / 3;
    });
    const before = await textLum();
    await p.getByTestId('theme-dark').click(); await wt(1200);
    const dark = await textLum();
    check(`[${tag}] modo oscuro: el texto pasa a claro`, before < 128 && dark > 128, `${before.toFixed(0)} → ${dark.toFixed(0)}`);
    await p.reload({ waitUntil: 'networkidle' }); await wt(2200);
    check(`[${tag}] … y se mantiene al recargar`, (await p.getByTestId('theme-dark').getAttribute('aria-selected')) === 'true');
    await p.getByTestId('theme-light').click(); await wt(1000);
    check(`[${tag}] vuelve a claro`, (await p.getByTestId('theme-light').getAttribute('aria-selected')) === 'true');

    // 6. Ficha: el enlace de correo lleva solo la dirección
    mock.db.orders.find(o => o.id === 'o1').customer.email = ' compras@garcia.test?cc=otro@x.test';
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2000);
    await p.getByText('compras@garcia.test', { exact: false }).locator('visible=true').first().click(); await wt(600);
    const opened = await p.evaluate(() => window.__opened);
    check(`[${tag}] correo de la ficha: abre «mailto:» solo con la dirección`, opened.length > 0 && opened[opened.length - 1].startsWith('mailto:compras@garcia.test') && !opened[opened.length - 1].includes('cc='), JSON.stringify(opened));

    check(`[${tag}] sin errores en la página`, errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FALLOS` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
