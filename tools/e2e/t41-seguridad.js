// Seguridad (21/12/2026): código del móvil al entrar, activarlo y quitarlo, registro de administración, copia y
// «Eliminar todo» apuntados, sesión cerrada desde otro dispositivo, lo que llega a destiempo (cancelar a mitad, otra pestaña,
// otra cuenta, sin conexión) y ninguna conexión fuera de la web y de Supabase.
// node e2e/t41-seguridad.js   (PORT o BASE). SIZES=390x844,1440x900 para los tamaños del código, la activación y el registro;
// TANDA=1 solo esas, TANDA=2 solo las que se prueban una vez
const { chromium } = require('playwright');
const { createMock, routeRealtime, PASSWORD, CODIGO } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const SIZES = (process.env.SIZES || '320x568,390x844,844x390,768x1024,1440x900').split(',').map(s => s.split('x').map(Number));
const EMAIL = 'admin@ao-gestiones.test';
const ACTIVADO = { id: 'f1', factor_type: 'totp', friendly_name: 'Código del móvil', status: 'verified' };
let fails = 0; const salida = []; const fuera = new Set();

const abre = async (b, [w, h], tag, { rol = 'admin', factores = [], antes } = {}) => {
  const movil = w < 768 || h < 500;
  const check = (name, ok, extra = '') => { salida.push(`${ok ? 'OK  ' : 'FAIL'} [${tag} ${w}×${h}] ${name}${!ok && extra !== '' ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 300) : ''}`); if (!ok) fails++; };
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: movil, hasTouch: movil, reducedMotion: 'reduce', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  // Las ventanas del mismo navegador comparten el portapapeles: cada página apunta lo que copia, para no pisarse
  await ctx.addInitScript(() => { const c = navigator.clipboard; if (!c) return; const w = c.writeText.bind(c); c.writeText = x => { window.__copiado = x; return w(x); }; });
  const mock = createMock(); seed(mock.db); mock.db.profiles[0].role = rol; mock.factores = factores.map(f => ({ ...f }));
  if (antes) antes(mock);
  await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
  await ctx.route('wss://**', r => r.abort());
  const p = await ctx.newPage(); p.setDefaultTimeout(9000);
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  p.on('request', r => { const u = new URL(r.url()); if (u.protocol.startsWith('http') && u.origin !== new URL(base).origin && !u.hostname.endsWith('.supabase.co')) fuera.add(u.hostname); });
  const wt = ms => p.waitForTimeout(ms);
  const texto = () => p.evaluate(() => document.body.innerText);
  const ve = async (id, ms = 9000) => p.getByTestId(id).first().waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
  const seVa = async (id, ms = 9000) => p.getByTestId(id).first().waitFor({ state: 'hidden', timeout: ms }).then(() => true, () => false);
  const aviso = async () => { await p.getByTestId('web-alert').last().waitFor({ timeout: 9000 }).catch(() => {}); return (await p.getByTestId('web-alert').count()) ? p.getByTestId('web-alert').last().innerText() : ''; };
  const cierraAviso = async (nombre = 'OK') => { await p.getByTestId('web-alert').last().getByRole('button', { name: nombre }).click(); await wt(350); };
  const cabe = async () => p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1);
  const entra = async () => {
    await p.getByTestId('login-username').fill(EMAIL); await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click();
  };
  const dentro = () => p.getByRole('tab', { name: /Ajustes/ }).first().waitFor({ timeout: 12000 }).then(() => true, () => false);
  const ajustes = async () => { await p.goto(base + '/settings', { waitUntil: 'networkidle' }); await ve('app-version'); };
  const fin = async () => { check('sin errores en la página', errs.length === 0, errs.slice(0, 2).join(' | ')); await ctx.close(); };
  return { ctx, p, mock, db: mock.db, check, wt, texto, ve, seVa, aviso, cierraAviso, cabe, entra, dentro, ajustes, fin, movil };
};

/** El código al entrar: se pide, no se lee nada antes, equivocarse, recargar, acertar */
const entrada = async (b, talla) => {
  const { p, mock, check, wt, texto, ve, cabe, entra, dentro, fin, movil } = await abre(b, talla, 'entrada', { factores: [ACTIVADO] });
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await ve('login-username');
  check('la entrada no pregunta nada al servidor', !mock.calls.some(c => /functions\/v1|rest\/v1/.test(c)), mock.calls);
  await entra();
  check('tras la contraseña pide el código', await ve('login-code'), await texto());
  const antes = mock.calls.filter(c => /rest\/v1/.test(c));
  check('antes del código no se lee ningún dato', antes.length === 0, antes);
  check('dice qué hacer y qué pasa si se pierde el teléfono', /app de códigos/.test(await texto()) && /perdido el teléfono/.test(await texto()));
  check('cabe a lo ancho', await cabe());
  if (!movil) check('se puede escribir directamente', await p.getByTestId('login-code').evaluate(e => e === document.activeElement));
  const casilla = await p.getByTestId('login-code').evaluate(e => ({ modo: e.inputMode, auto: e.autocomplete, alto: e.getBoundingClientRect().height }));
  check('teclado de números y código automático del teléfono', casilla.modo === 'numeric' && casilla.auto === 'one-time-code' && casilla.alto >= 44, casilla);
  await p.getByTestId('login-code').fill('123'); await p.getByTestId('login-code-submit').click(); await wt(200);
  check('con menos cifras avisa y no lo manda', /tiene 6 cifras/.test(await texto()) && mock.intentosCodigo.length === 0);
  await p.getByTestId('login-code').fill('111111'); await p.getByText(/no es correcto/).waitFor().catch(() => {});
  check('código equivocado: aviso en español, casilla vacía y un solo intento', /El código no es correcto o ya ha caducado/.test(await texto()) && (await p.getByTestId('login-code').inputValue()) === '' && mock.intentosCodigo.length === 1, [await texto(), mock.intentosCodigo]);
  await p.reload({ waitUntil: 'networkidle' });
  check('al recargar (volver de la app de códigos) sigue pidiendo el código, no la contraseña', (await ve('login-code')) && (await p.getByTestId('login-password').count()) === 0);
  await p.getByTestId('login-code').fill('246 810');
  check('código bueno (pegado con espacio): entra solo', await dentro(), await texto());
  await wt(600);
  check('y se ven los pedidos', /ACM|TPG|EUR|2026/.test(await texto()) && mock.calls.some(c => /rest\/v1\/orders/.test(c)));
  await p.reload({ waitUntil: 'networkidle' });
  check('al recargar ya no lo pide', (await dentro()) && (await p.getByTestId('login-code').count()) === 0);
  await fin();
};

/** Activarlo y quitarlo desde Ajustes */
const activar = async (b, talla) => {
  const { p, mock, db, check, wt, texto, ve, seVa, aviso, cierraAviso, cabe, entra, dentro, ajustes, fin, movil } = await abre(b, talla, 'activar', { factores: [{ ...ACTIVADO, id: 'viejo', status: 'unverified' }] });
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra();
  check('con un intento a medias de antes se entra sin código', await dentro());
  await ajustes();
  const fila = () => p.getByTestId('codigo-btn').innerText();
  check('en Cuenta, sin activar', /Código del móvil/.test(await fila()) && /Sin activar/.test(await fila()), await fila());
  await p.getByTestId('codigo-btn').click();
  check('la ventana enseña la clave', (await ve('codigo-clave')) && /^JBSW Y3DP/.test(await p.getByTestId('codigo-clave').innerText()));
  check('se quitó el intento a medias', mock.factores.length === 1 && mock.factores[0].id !== 'viejo', mock.factores);
  if (movil) {
    const href = await p.getByTestId('codigo-enlace').evaluate(e => e.getAttribute('href') || e.closest('a')?.getAttribute('href'));
    check('en el teléfono, un enlace que abre la app de códigos', /^otpauth:\/\/totp\/AO%20Gestiones/.test(href || '') && (await p.getByTestId('codigo-qr').count()) === 0, href);
  } else {
    const qr = await p.getByTestId('codigo-qr').evaluate(e => { const i = e.tagName === 'IMG' ? e : e.querySelector('img'); return { ancho: i.naturalWidth, src: i.src.slice(0, 40) }; });
    check('en pantalla grande, el dibujo para la cámara (cargado)', qr.ancho === 200, qr);
  }
  const boton = await p.getByTestId('codigo-activar').boundingBox();
  check('«Activar» a la vista y todo cabe a lo ancho', !!boton && boton.y + boton.height <= talla[1] && (await cabe()), boton);
  await p.getByTestId('codigo-copiar').click(); await wt(200);
  check('la clave se copia', /Copiada/.test(await p.getByTestId('codigo-copiar').innerText()) && (await p.evaluate(() => window.__copiado)) === 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP');
  await p.getByTestId('codigo-casilla').fill('12'); await p.getByTestId('codigo-activar').click(); await wt(200);
  check('con menos cifras avisa y no lo manda', /6 cifras/.test(await p.getByTestId('codigo-error').innerText()) && mock.intentosCodigo.length === 0);
  await p.getByTestId('codigo-casilla').fill('111111'); await p.getByTestId('codigo-error').getByText(/no es correcto/).waitFor().catch(() => {});
  const cajas = await p.evaluate(() => { const c = id => { const r = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect(); return [r.top, r.bottom]; }; return { error: c('codigo-error'), casilla: c('codigo-casilla'), boton: c('codigo-activar') }; });
  check('el aviso queda a la vista, entre la casilla y los botones', cajas.error[0] >= 0 && cajas.error[1] <= cajas.boton[0] && cajas.casilla[0] < cajas.error[0], cajas);
  check('código equivocado: lo dice y deja repetir', /no es correcto/.test(await p.getByTestId('codigo-error').innerText().catch(() => '')) && (await p.getByTestId('codigo-casilla').inputValue()) === '');
  await p.getByRole('button', { name: 'Cancelar' }).click(); await seVa('codigo-clave'); await wt(400);
  check('cancelar no deja nada a medias', mock.factores.length === 0 && /Sin activar/.test(await fila()), mock.factores);
  await p.getByTestId('codigo-btn').click(); await ve('codigo-clave');
  await p.getByTestId('codigo-casilla').fill(CODIGO);
  const dice = await aviso();
  check('código bueno: activado, y enseña la clave para guardarla', /Código del móvil activado/.test(dice) && /Guarda esta clave/.test(dice) && /JBSW Y3DP/.test(dice), dice);
  await p.evaluate(() => { window.__copiado = ''; });
  await cierraAviso('Copiar clave'); await p.getByText('Clave copiada').waitFor().catch(() => {});
  check('«Copiar clave» la copia y lo dice', /Clave copiada/.test(await aviso()) && (await p.evaluate(() => window.__copiado)) === 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP');
  await cierraAviso();
  check('la fila dice que está activado y sigue dentro', /Activado/.test(await fila()), await fila());
  check('queda apuntado', db.admin_log.map(l => l.action).join() === 'mfa_on', db.admin_log);
  await p.reload({ waitUntil: 'networkidle' }); await ve('codigo-btn');
  check('al recargar sigue dentro, sin pedir el código', /Activado/.test(await fila()));
  await p.getByTestId('codigo-btn').click();
  check('para quitarlo, pregunta antes', /¿Quitar el código/.test(await aviso()) && mock.factores.length === 1);
  await cierraAviso('Cancelar');
  check('cancelar lo deja puesto', mock.factores.length === 1);
  await p.getByTestId('codigo-btn').click(); await aviso(); await cierraAviso('Quitar'); await p.getByText('Código del móvil quitado').waitFor().catch(() => {});
  check('se quita y se dice', /Código del móvil quitado/.test(await aviso()) && mock.factores.length === 0);
  await cierraAviso();
  check('la fila vuelve a «Sin activar» y sigue dentro', /Sin activar/.test(await fila()), await fila());
  check('apuntadas las dos cosas', db.admin_log.map(l => l.action).join() === 'mfa_on,mfa_off', db.admin_log.map(l => l.action));
  await fin();
};

const apuntes = db => {
  const t0 = Date.parse('2026-12-01T09:00:00Z');
  const pon = (action, detail = {}, actor_name = 'David') => db.admin_log.push({ id: db.admin_log.length + 1, at: new Date(t0 + db.admin_log.length * 3600_000).toISOString(), actor: 'u1', actor_name, action, detail });
  for (let i = 0; i < 48; i++) pon('backup');
  pon('user_create', { name: 'Laura Fernández de la Vega y Ortiz de Zárate', role: 'user' });
  pon('user_role', { name: 'Laura', from: 'user', to: 'admin' });
  pon('user_active', { name: 'Nico', active: false }, 'Marta');
  pon('user_password', { name: 'Laura' }); pon('user_email', { name: 'Laura' }); pon('user_name', { name: 'Laura', to: 'Laura F.' });
  pon('user_delete', { name: 'Nico', role: 'user' }); pon('mfa_on'); pon('delete_all', { orders: 14, manufacturers: 6, years: 4 });
  pon('permission_check', { ok: false, probadas: 281, fallos: ['Un usuario normal puede hacerse administrador', 'La tabla «pedidos_nuevos» no tiene protección por filas'] }, 'Revisión automática');
  pon('permission_check', { ok: true, probadas: 281, fallos: [] }, 'Revisión automática');
  db.admin_log.at(-1).at = new Date().toISOString();
};

/** Registro de administración */
const registro = async (b, talla) => {
  const { p, mock, check, wt, texto, ve, cabe, entra, dentro, ajustes, fin } = await abre(b, talla, 'registro', { antes: m => apuntes(m.db) });
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await dentro(); await ajustes();
  await p.getByTestId('registro-btn').click();
  check('se abre desde Ajustes', (await ve('registro-lista')) && new URL(p.url()).pathname === '/settings/registro');
  const t = await texto();
  check('arriba, la última revisión de permisos', /Todo en orden: 281 comprobaciones/.test(t), t);
  check('las revisiones que salen bien no van en la lista; la que falló, sí', !(await p.getByTestId('registro-59').count()) && /Revisión de permisos: 2 fallos/.test(t) && /hacerse administrador/.test(t));
  check('cada cosa en palabras, con quién y cuándo', ['Todos los datos eliminados', '14 pedidos, 6 referencias de pedido y 4 años', 'Usuario eliminado: Nico', 'Cuenta desactivada: Nico', 'De Usuario a Administrador', 'Marta · 0'].every(x => t.includes(x)), t);
  check('lo último, primero', (await p.locator('[data-testid^="registro-"][data-testid$="8"], [data-testid^="registro-"][data-testid$="7"]').first().getAttribute('data-testid')) === 'registro-58');
  check('cabe a lo ancho', await cabe());
  const n1 = await p.locator('[data-testid^="registro-"]').evaluateAll(e => e.filter(x => /^registro-\d+$/.test(x.dataset.testid)).length);
  await p.getByTestId('registro-mas').click(); await p.getByTestId('registro-1').waitFor({ state: 'attached' });
  const n2 = await p.locator('[data-testid^="registro-"]').evaluateAll(e => e.filter(x => /^registro-\d+$/.test(x.dataset.testid)).length);
  check('de 50 en 50, con «Ver más»', n1 === 50 && n2 === 58 && (await p.getByTestId('registro-mas').count()) === 0, [n1, n2]);
  await p.getByTestId('registro-volver').click(); await wt(500);
  check('«‹ Ajustes» vuelve', new URL(p.url()).pathname === '/settings');
  check('solo se lee, no se escribe', !mock.calls.some(c => /^(POST|PATCH|DELETE) \/rest\/v1\/admin_log/.test(c)));
  await fin();
};

/** Lo demás, una vez */
const otraCuenta = async (b, talla) => {
  const { p, mock, check, wt, ve, entra, fin } = await abre(b, talla, 'otra cuenta', { factores: [ACTIVADO] });
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await ve('login-code');
  await p.getByTestId('login-code-cancel').click();
  check('vuelve a pedir email y contraseña, con la contraseña vacía', (await ve('login-password')) && (await p.getByTestId('login-password').inputValue()) === '');
  check('cierra solo esta sesión, no las de otros dispositivos', mock.calls.some(c => /auth\/v1\/logout\?scope=local/.test(c)) && !mock.calls.some(c => /scope=global/.test(c)), mock.calls.filter(c => /logout/.test(c)));
  await wt(200); await p.reload({ waitUntil: 'networkidle' });
  check('y al recargar no queda rastro', await ve('login-password'));
  // se lo han quitado mientras escribía el código (teléfono perdido)
  await entra(); await ve('login-code'); mock.factores = [];
  await p.getByTestId('login-code').fill(CODIGO);
  check('si se lo han quitado mientras tanto, entra', await p.getByRole('tab', { name: /Ajustes/ }).first().waitFor({ timeout: 12000 }).then(() => true, () => false));
  await fin();
};

const recuperar = async (b, talla) => {
  const { p, mock, check, wt, texto, ve, aviso, dentro, fin } = await abre(b, talla, 'contraseña olvidada', { factores: [ACTIVADO] });
  const B64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: mock.db.profiles[0].id, aal: 'aal1', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
  await p.goto(`${base}/#access_token=${token}&expires_in=3600&refresh_token=r-aal1&token_type=bearer&type=recovery`, { waitUntil: 'networkidle' });
  check('desde el correo, primero el código', (await ve('login-code')) && (await p.getByTestId('reset-password').count()) === 0, await texto());
  await p.getByTestId('login-code').fill(CODIGO);
  check('y después, la contraseña nueva', await ve('reset-password'), await texto());
  await p.getByTestId('reset-password').fill(PASSWORD); await p.getByTestId('reset-password-confirm').fill(PASSWORD); await p.getByTestId('reset-save').click();
  check('se guarda y entra', await dentro(), await texto());
  check('se cambió de verdad en el servidor', mock.calls.some(c => /^PUT \/auth\/v1\/user/.test(c)));
  void wt; void aviso;
  await fin();
};

/** El mismo enlace en un móvil lento: el aviso de la librería llega antes de que la app escuche, y no se puede perder (25/12/2026) */
const recuperarLento = async (b, talla) => {
  const { ctx, p, mock, check, texto, ve, fin } = await abre(b, talla, 'contraseña olvidada, móvil lento');
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const B64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: mock.db.profiles[0].id, aal: 'aal1', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
  await p.goto(`${base}/#access_token=${token}&expires_in=3600&refresh_token=r-aal1&token_type=bearer&type=recovery`, { waitUntil: 'networkidle' });
  check('pide la contraseña nueva en vez de entrar', await ve('reset-password'), (await texto()).slice(0, 120));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await p.getByTestId('reset-password').fill(PASSWORD); await p.getByTestId('reset-password-confirm').fill(PASSWORD); await p.getByTestId('reset-save').click();
  check('al guardarla entra y no la vuelve a pedir', (await p.getByRole('tab', { name: /Ajustes/ }).first().waitFor({ timeout: 12000 }).then(() => true, () => false)) && (await p.getByTestId('reset-password').count()) === 0);
  await p.reload({ waitUntil: 'networkidle' });
  check('y al recargar tampoco', (await p.getByRole('tab', { name: /Ajustes/ }).first().waitFor({ timeout: 12000 }).then(() => true, () => false)) && (await p.getByTestId('reset-password').count()) === 0);
  await fin();
};

const copiaYBorrado = async (b, talla) => {
  const fs = require('fs');
  const { p, mock, db, check, wt, aviso, cierraAviso, entra, dentro, ajustes, fin } = await abre(b, talla, 'copia y borrado', { antes: m => m.db.suppliers.push({ id: 's1', name: 'Siemens Distribución', contact: '', phone: '', email: '', notes: '', created_at: '2026-01-02' }) });
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await dentro(); await ajustes();
  const [d1] = await Promise.all([p.waitForEvent('download'), p.getByTestId('backup-btn').click()]);
  const j = JSON.parse(fs.readFileSync(await d1.path(), 'utf8'));
  check('la copia lleva todas las tablas y el registro', ['orders', 'manufacturers', 'suppliers', 'years', 'order_history', 'profiles', 'admin_log'].every(t => Array.isArray(j.tablas[t])) && j.totales.orders === db.orders.length, j.totales);
  check('y no lleva correos de usuarios', !JSON.stringify(j.tablas.profiles).includes('@') && !JSON.stringify(j.tablas.admin_log).includes('@'));
  const a1 = await aviso(); await cierraAviso();
  check('queda apuntada', /Copia de seguridad descargada/.test(a1) && !/apuntar/.test(a1) && db.admin_log.map(l => l.action).join() === 'backup', [a1, db.admin_log]);
  mock.fallaRegistro = true;
  const [d2] = await Promise.all([p.waitForEvent('download'), p.getByTestId('backup-btn').click()]);
  const a2 = await aviso(); await cierraAviso(); mock.fallaRegistro = false;
  check('si no se puede apuntar, se descarga igual y lo dice', !!d2 && /No se ha podido apuntar/.test(a2), a2);
  const n = db.orders.length;
  await p.getByTestId('delete-all-btn').click(); await p.getByTestId('delete-confirm-input').fill('BORRAR TODO');
  const [d3] = await Promise.all([p.waitForEvent('download'), p.getByTestId('delete-confirm-btn').click()]);
  const a3 = await aviso(); await cierraAviso();
  check('«Eliminar todo»: copia antes y todo borrado', !!d3 && /Datos eliminados/.test(a3) && !db.orders.length && !db.manufacturers.length && !db.years.length, a3);
  check('de una sola vez (sin borrados sueltos)', mock.rpcCalls.filter(r => r === 'delete_all_data').length === 1 && !mock.calls.some(c => /^DELETE \/rest/.test(c)), mock.calls.filter(c => /^DELETE/.test(c)));
  check('los fabricantes se quedan y los pedidos van a la Papelera', db.suppliers.length === 1 && db.order_history.filter(x => x.action === 'delete').length >= n);
  check('apuntado con cuántos', JSON.stringify(db.admin_log.at(-1)?.detail) === JSON.stringify({ orders: n, manufacturers: 3, years: db.admin_log.at(-1)?.detail.years }) && db.admin_log.at(-1).action === 'delete_all', db.admin_log.at(-1));
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(800);
  check('sin pedidos, la app sigue dentro (no se confunde con una sesión cerrada)', await dentro());
  await fin();
};

const otroDispositivo = async (b, talla) => {
  const { p, mock, check, wt, texto, ve, entra, dentro, fin } = await abre(b, talla, 'otro dispositivo');
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await dentro(); await wt(500);
  // el código se activa en otro sitio y esta sesión sigue viva: el servidor deja de enseñar datos
  mock.factores = [{ ...ACTIVADO }];
  await p.reload({ waitUntil: 'networkidle' });
  check('código activado en otro dispositivo: lo pide, no enseña una lista vacía', await ve('login-code'), await texto());
  await p.getByTestId('login-code').fill(CODIGO); check('y con él sigue', await dentro());
  // y ahora el servidor ha cerrado esta sesión
  mock.sesionMuerta = true;
  await p.reload({ waitUntil: 'networkidle' });
  check('sesión cerrada desde otro sitio: vuelve a la entrada', await ve('login-password'), await texto());
  check('sin decir que la cuenta está desactivada', !/desactivada/.test(await texto()), await texto());
  await fin();
};

const usuarioNormal = async (b, talla) => {
  const { p, mock, check, wt, texto, ve, entra, dentro, ajustes, fin } = await abre(b, talla, 'usuario normal', { rol: 'user', antes: m => apuntes(m.db) });
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await dentro(); await ajustes();
  const n = async id => p.getByTestId(id).count();
  check('en Ajustes no ve el código, ni el registro, ni la copia, ni «Eliminar todo»', !(await n('codigo-btn')) && !(await n('registro-btn')) && !(await n('backup-btn')) && !(await n('delete-all-btn')));
  await p.goto(base + '/settings/registro', { waitUntil: 'networkidle' }); await wt(500);
  check('por la dirección: «Solo para administradores», sin pedirlo al servidor', (await ve('registro-sin-permiso')) && /Solo para administradores/.test(await texto()) && !mock.calls.some(c => /admin_log/.test(c)));
  // Inter, para Windows y Android: sale de la propia web
  const letra = await p.evaluate(async () => { const c = await document.fonts.load('600 16px Inter', 'Pedido Ω ñ €'); return { caras: c.length, estado: c.every(x => x.status === 'loaded'), de: performance.getEntriesByType('resource').filter(r => /woff2/.test(r.name)).map(r => new URL(r.name)).map(u => u.origin === location.origin ? u.pathname : u.href) }; });
  check('la letra Inter se carga desde la propia web', letra.caras >= 2 && letra.estado && letra.de.length >= 2 && letra.de.every(x => x.startsWith('/fonts/inter-')), letra);
  await fin();
};

// ---------- Lo que llega a destiempo ----------
const espera = ms => new Promise(f => setTimeout(f, ms));
/** Lo que coincide con `que` tarda `ms` en contestar (se puede cambiar después con lento.ms) */
const lento = async (ctx, mock, que, ms) => { const l = { ms }; await ctx.route(que, async r => { if (l.ms) await espera(l.ms); return mock.handler(r); }); return l; };
const apagado = loc => loc.evaluate(e => e.disabled === true || e.getAttribute('aria-disabled') === 'true');

const codigoAMedias = async (b, talla) => {
  const { ctx, p, mock, check, wt, texto, ve, entra, dentro, fin } = await abre(b, talla, 'código a medias', { factores: [ACTIVADO] });
  const rt = await routeRealtime(ctx);
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await ve('login-code');
  mock.sesionMuerta = true;
  await p.getByTestId('login-code').fill(CODIGO);
  check('sesión cerrada en otro sitio mientras se escribe: vuelve a pedir la contraseña y dice por qué', (await ve('login-password')) && /sesión ha caducado/.test(await texto()), await texto());
  mock.sesionMuerta = false;
  await lento(ctx, mock, /\/factors\/[^/]+\/verify/, 900);
  await entra(); await ve('login-code');
  const cierres = () => mock.calls.filter(c => /logout/.test(c)).length; const n = cierres();
  await p.getByTestId('login-code').fill(CODIGO); await wt(150);
  const cancelar = p.getByTestId('login-code-cancel');
  check('mientras se comprueba, «Entrar con otra cuenta» está apagado', await apagado(cancelar));
  await cancelar.evaluate(e => e.click());
  check('y pulsarlo no cierra nada: entra', (await dentro()) && cierres() === n, await texto());
  await wt(800);
  check('el tiempo real se conecta con la sesión que lleva el código', rt.joined.length > 0 && rt.nivel === 'aal2', [rt.joined.length, rt.nivel]);
  await fin();
};

const borrarACuentagotas = async (b, talla) => {
  const { ctx, p, mock, db, check, wt, seVa, aviso, cierraAviso, entra, dentro, ajustes, fin } = await abre(b, talla, 'borrar a medias');
  const tabla = await lento(ctx, mock, /\/rest\/v1\/suppliers/, 0); const borrado = await lento(ctx, mock, /rpc\/delete_all_data/, 0);
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await dentro(); await ajustes();
  const n = db.orders.length; const bajadas = []; p.on('download', d => bajadas.push(d));
  const pide = async () => { await p.getByTestId('delete-all-btn').click(); await p.getByTestId('delete-confirm-input').fill('BORRAR TODO'); await p.getByTestId('delete-confirm-btn').click(); };
  const intacto = () => db.orders.length === n && !mock.rpcCalls.includes('delete_all_data');
  tabla.ms = 1200;
  await pide(); await p.getByText('Copiando…').waitFor();
  await p.getByTestId('delete-cancel-btn').click();
  check('cancelar con la copia a medias cierra la ventana', await seVa('delete-confirm-input'));
  const a1 = await aviso();
  check('y no borra nada', /No se ha borrado nada/.test(a1) && /cancelado a tiempo/.test(a1) && intacto() && bajadas.length === 1, [a1, bajadas.length, mock.rpcCalls]);
  await cierraAviso();
  const cambiaDueno = id => p.evaluate(x => { const k = Object.keys(localStorage).find(y => /auth-token/.test(y)); const s = JSON.parse(localStorage[k]); const antes = s.user.id; s.user.id = x; localStorage[k] = JSON.stringify(s); return antes; }, id);
  await pide(); await p.getByText('Copiando…').waitFor();
  const mio = await cambiaDueno('22222222-2222-2222-2222-222222222222');
  const a2 = await aviso();
  check('si a mitad entra otra cuenta en otra pestaña, ni copia ni borrado', /No se ha borrado nada/.test(a2) && /La sesión ha cambiado/.test(a2) && intacto() && bajadas.length === 1, [a2, bajadas.length]);
  await cierraAviso(); await cambiaDueno(mio); tabla.ms = 0; borrado.ms = 1000;
  await p.getByTestId('delete-confirm-btn').click(); await p.getByText('Eliminando…').waitFor();
  check('cuando ya se está borrando, «Cancelar» está apagado', await apagado(p.getByTestId('delete-cancel-btn')));
  await p.keyboard.press('Escape'); await wt(200);
  check('y Escape no cierra la ventana', (await p.getByTestId('delete-confirm-input').count()) === 1);
  const a3 = await aviso();
  check('y entonces sí se borra', /Datos eliminados/.test(a3) && !db.orders.length && bajadas.length === 2, a3);
  await fin();
};

const otraPestana = async (b, talla) => {
  const { ctx, p, mock, db, check, wt, texto, ve, aviso, cierraAviso, entra, dentro, ajustes, fin } = await abre(b, talla, 'otra pestaña');
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await dentro(); await ajustes();
  const q = await ctx.newPage(); q.setDefaultTimeout(9000);
  const abreOtra = async () => { await q.goto(base + '/settings', { waitUntil: 'networkidle' }); await q.getByTestId('app-version').waitFor(); };
  const cierraDesdeOtra = async () => { await q.getByTestId('logout-btn').click(); await q.getByTestId('web-alert').getByRole('button', { name: 'Salir' }).click(); };
  await abreOtra();
  await p.getByTestId('codigo-btn').click(); await ve('codigo-clave');
  await q.getByTestId('codigo-btn').click(); await q.getByTestId('codigo-clave').waitFor();
  await p.getByTestId('codigo-casilla').fill(CODIGO); await ve('codigo-error');
  check('activarlo a la vez en dos pestañas: la primera dice que su clave ya no vale', /Esta clave ya no vale/.test(await p.getByTestId('codigo-error').innerText()), await p.getByTestId('codigo-error').innerText());
  await p.getByRole('button', { name: 'Cancelar' }).click(); await wt(300);
  check('y cerrarla no estropea la de la segunda', mock.factores.length === 1, mock.factores);
  await q.getByRole('button', { name: 'Cancelar' }).click(); await wt(300);
  // el aviso final, con la clave, no se queda en pantalla si se cierra la sesión
  await p.getByTestId('codigo-btn').click(); await ve('codigo-clave'); await p.getByTestId('codigo-casilla').fill(CODIGO);
  check('activado: el aviso enseña la clave', /JBSW Y3DP/.test(await aviso()));
  await cierraDesdeOtra();
  check('al cerrar la sesión en otra pestaña se quita el aviso con la clave', (await ve('login-password')) && !(await p.getByTestId('web-alert').count()) && !/JBSW/.test(await texto()), await texto());
  // ni aparece después si la sesión se cierra mientras se termina de activar
  mock.factores = []; const apunta = await lento(ctx, mock, /rpc\/log_admin_action/, 1500);
  await entra(); await dentro(); await ajustes(); await abreOtra();
  await p.getByTestId('codigo-btn').click(); await ve('codigo-clave'); await p.getByTestId('codigo-casilla').fill(CODIGO); await wt(500);
  await cierraDesdeOtra(); await ve('login-password'); await wt(1800);
  check('si se cierra mientras se activa, la clave no sale en la pantalla de entrada', !(await p.getByTestId('web-alert').count()) && !/JBSW/.test(await texto()) && mock.factores[0]?.status === 'verified', [await texto(), mock.factores]);
  // quitado ya en otro dispositivo
  apunta.ms = 0; await entra(); await ve('login-code'); await p.getByTestId('login-code').fill(CODIGO); await dentro(); await ajustes();
  mock.factores = [];
  await p.getByTestId('codigo-btn').click(); await aviso(); await cierraAviso('Quitar'); await p.getByText('Código del móvil quitado').waitFor().catch(() => {});
  check('quitarlo cuando ya se había quitado en otro sitio no da error', /Código del móvil quitado/.test(await aviso()), await aviso());
  await cierraAviso();
  check('y la fila se pone al día', /Sin activar/.test(await p.getByTestId('codigo-btn').innerText()));
  // activado en otro dispositivo sin que aquí se sepa
  mock.factores = [{ ...ACTIVADO }];
  await p.getByTestId('codigo-btn').click();
  check('activarlo cuando ya se activó en otro sitio: pide el código', await ve('login-code'), await texto());
  void db;
  await fin();
};

const registroConFallos = async (b, talla) => {
  const { ctx, p, mock, check, texto, ve, entra, dentro, ajustes, fin } = await abre(b, talla, 'registro con fallos', { antes: m => apuntes(m.db) });
  let falla = /action=eq\.permission_check/;
  await ctx.route(/\/rest\/v1\/admin_log/, r => (falla && falla.test(decodeURIComponent(r.request().url())) ? r.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'XX000', message: 'internal error' }) }) : mock.handler(r)));
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await dentro(); await ajustes();
  await p.getByTestId('registro-btn').click(); await ve('registro-lista'); await p.getByText(/No se ha podido leer la última revisión/).waitFor().catch(() => {});
  check('si no se puede leer la última revisión, lo dice (no la esconde)', /No se ha podido leer la última revisión/.test(await texto()) && !/Todo en orden/.test(await texto()), await texto());
  falla = /id=lt\./;
  await p.getByTestId('registro-mas').click();
  check('si «Ver más» falla, lo dice y no se pierde lo que ya se veía', (await ve('registro-error-mas')) && (await p.getByTestId('registro-58').count()) === 1, await texto());
  falla = null; await p.getByTestId('registro-mas').click(); await p.getByTestId('registro-1').waitFor({ state: 'attached' }).catch(() => {});
  check('y al repetirlo sale', (await p.getByTestId('registro-1').count()) === 1 && (await p.getByTestId('registro-error-mas').count()) === 0);
  await fin();
};

/** La última vez que se usó la app fue ayer: entrar no puede acabar en «8 horas sin usarla» */
const alDiaSiguiente = async (b, talla) => {
  const AYER = () => { if (!sessionStorage.getItem('ya')) { sessionStorage.setItem('ya', '1'); localStorage.setItem('@ao_last_activity', String(Date.now() - 15 * 3600_000)); } };
  const x = await abre(b, talla, 'al día siguiente'); await x.ctx.addInitScript(AYER);
  await lento(x.ctx, x.mock, /profiles\?select=active/, 900);
  await x.p.goto(base + '/', { waitUntil: 'networkidle' }); await x.entra(); await x.dentro(); await x.wt(1500);
  x.check('entra y se queda dentro, aunque la conexión vaya lenta', (await x.dentro()) && !/8 horas/.test(await x.texto()), await x.texto());
  await x.fin();
  const y = await abre(b, talla, 'al día siguiente, por el correo'); await y.ctx.addInitScript(AYER);
  const B64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: y.mock.db.profiles[0].id, aal: 'aal1', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
  await y.p.goto(`${base}/#access_token=${token}&expires_in=3600&refresh_token=r-aal1&token_type=bearer&type=recovery`, { waitUntil: 'networkidle' });
  await y.ve('reset-password'); await y.p.getByTestId('reset-password').fill(PASSWORD); await y.p.getByTestId('reset-password-confirm').fill(PASSWORD); await y.p.getByTestId('reset-save').click();
  await y.dentro(); await y.wt(1000);
  y.check('con la contraseña nueva entra y se queda dentro', (await y.dentro()) && !/8 horas/.test(await y.texto()), await y.texto());
  await y.fin();
};

const listaVaciaSinConexion = async (b, talla) => {
  const { ctx, p, check, texto, entra, dentro, fin } = await abre(b, talla, 'lista vacía', { antes: m => { m.db.orders = []; } });
  let corte = true; await ctx.route(/\/auth\/v1\/user$/, r => (corte ? r.abort() : r.fallback()));
  await p.goto(base + '/', { waitUntil: 'networkidle' }); await entra(); await p.getByText('No se pudieron cargar los datos').first().waitFor({ timeout: 15000 }).catch(() => {});
  check('sin pedidos y sin poder comprobar la sesión: lo dice, no enseña una lista vacía', /No se pudieron cargar los datos/.test(await texto()), await texto());
  corte = false; await p.getByRole('button', { name: /Reintentar/ }).first().click(); await p.getByText('No se pudieron cargar los datos').first().waitFor({ state: 'hidden' }).catch(() => {});
  check('al reintentar con conexión, la lista vacía normal', (await dentro()) && !/No se pudieron cargar/.test(await texto()), await texto());
  await fin();
};

(async () => {
  const b = await chromium.launch();
  const tareas = [];
  for (const s of SIZES) for (const f of [entrada, activar, registro]) tareas.push(() => f(b, s));
  if (process.env.TANDA === '2') tareas.length = 0;
  if (process.env.TANDA !== '1') for (const f of [otraCuenta, recuperar, recuperarLento, copiaYBorrado, otroDispositivo, usuarioNormal, codigoAMedias, borrarACuentagotas, otraPestana, registroConFallos, alDiaSiguiente, listaVaciaSinConexion]) tareas.push(() => f(b, [1280, 800]));
  const cola = tareas.map((t, i) => [i, t]);
  await Promise.all(Array.from({ length: 6 }, async () => { for (let x; (x = cola.shift());) await x[1]().catch(e => { fails++; salida.push(`FAIL [tarea ${x[0]}] se paró: ${String(e.message).slice(0, 400)}`); }); }));
  await b.close();
  const okFuera = fuera.size === 0; if (!okFuera) fails++;
  salida.push(`${okFuera ? 'OK  ' : 'FAIL'} ninguna conexión fuera de la web y de Supabase${okFuera ? '' : ' — ' + [...fuera].join(', ')}`);
  console.log((process.env.SOLO_FALLOS ? salida.filter(l => l.startsWith('FAIL')) : salida).join('\n'));
  console.log(fails ? `${fails} FALLOS de ${salida.length}` : `TODO OK (${salida.length})`);
  process.exit(fails ? 1 : 0);
})();
