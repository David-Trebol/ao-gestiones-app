// Seguridad y datos: bloqueo de edición (una persona a la vez), aviso si otra persona guardó antes,
// importes con punto de miles, papelera de pedidos, copia de seguridad y cierre de sesión tras 8 horas sin uso.
// En ordenador (1440) y móvil (390). PORT=8780 node e2e/t24-seguridad.js   (BASE=https://… para la web publicada)
const fs = require('fs');
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
const one = s => String(s).replace(/\s*\n\s*/g, ' | ');

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'móvil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768, acceptDownloads: true });
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    const o = id => mock.db.orders.find(x => x.id === id);
    const alertText = async () => one(await p.getByTestId('web-alert').last().innerText().catch(() => ''));
    const login = async () => {
      await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
      await p.getByTestId('login-password').fill(PASSWORD);
      await p.getByTestId('login-submit').click(); await wt(2500);
    };
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    await login();

    // 1. Bloqueo de edición: si otra persona tiene el pedido abierto en el editor, no se puede editar
    mock.lockHolder = { name: 'Laura', since: new Date().toISOString() };
    await p.goto(base + '/order-detail?orderId=o2', { waitUntil: 'networkidle' }); await wt(2000);
    await p.getByTestId('edit-order-btn').click(); await wt(2200);
    const locked = await p.getByTestId('edit-locked').innerText().catch(() => '');
    check(`[${tag}] bloqueado: dice quién lo está editando`, /Laura está editando este pedido/.test(locked) && /desde las \d{2}:\d{2}/.test(locked), one(locked));
    check(`[${tag}] … y no enseña el formulario`, !(await p.getByTestId('submit-order-btn').isVisible().catch(() => false)));
    if (tag === 'móvil') await p.screenshot({ path: 'out/t24-bloqueado-movil.png' });
    mock.lockHolder = null; // Laura termina
    await p.getByTestId('edit-locked-retry').click(); await wt(2800);
    check(`[${tag}] al quedar libre se abre el editor`, await p.getByTestId('submit-order-btn').isVisible().catch(() => false));

    // 2. Importe con punto de miles: «1.234,56» se guarda como 1234,56 (antes se guardaba 1,234)
    const cost = p.getByLabel('Coste unitario (fabricante)', { exact: true }).first();
    await cost.scrollIntoViewIfNeeded(); await cost.click(); await cost.press('ControlOrMeta+a'); await cost.press('Backspace');
    await cost.pressSequentially('1.234,56', { delay: 30 });
    await p.getByLabel('Contacto', { exact: true }).first().fill('Ana Torres'); await wt(300);
    check(`[${tag}] al salir del campo se ve el número que se guardará`, (await cost.inputValue()) === '1234,56', await cost.inputValue());

    // 3. Otra persona guardó mientras tanto: aviso, no se escribe encima sin preguntar
    o('o2').updated_at = new Date().toISOString();
    o('o2').next_action = 'Cambio de Laura';
    mock.db.order_history.push({ id: 900, order_id: 'o2', action: 'update', snapshot: { ...o('o2') }, changed_by: 'u2', changed_by_name: 'Laura', changed_at: new Date().toISOString() });
    await p.getByTestId('submit-order-btn').click(); await wt(1200);
    await p.getByTestId('changes-confirm').click(); await wt(2500);
    const conflict = await alertText();
    check(`[${tag}] aviso: otra persona guardó antes`, /Alguien ha guardado antes que tú/.test(conflict) && /Laura/.test(conflict), conflict);
    check(`[${tag}] … y no se ha guardado nada encima`, o('o2').customer.contacto !== 'Ana Torres' && o('o2').next_action === 'Cambio de Laura');
    await p.getByTestId('web-alert-btn-Guardar los míos').click(); await wt(3000);
    check(`[${tag}] «Guardar los míos» guarda`, o('o2').customer.contacto === 'Ana Torres' && o('o2').items[0].costo_unitario === 1234.56, `${o('o2').customer.contacto} · ${o('o2').items[0].costo_unitario}`);
    check(`[${tag}] … y lo de la otra persona queda en el historial`, mock.db.order_history.some(e => e.order_id === 'o2' && e.snapshot.next_action === 'Cambio de Laura'));
    check(`[${tag}] al salir del editor se suelta el bloqueo`, mock.rpcCalls.includes('unlock_order_for_edit'), mock.rpcCalls.join(','));

    // 4. Papelera: un pedido borrado se recupera tal y como estaba
    await p.goto(base + '/order-detail?orderId=o3', { waitUntil: 'networkidle' }); await wt(2000);
    await p.getByTestId('more-actions-btn').click(); await wt(600);
    await p.getByText('Eliminar pedido…', { exact: true }).last().click(); await wt(800);
    await p.getByText('Eliminar', { exact: true }).last().click(); await wt(2200);
    check(`[${tag}] pedido borrado`, !o('o3'));
    await p.goto(base + '/settings', { waitUntil: 'networkidle' }); await wt(2200);
    const trashRow = await p.getByTestId('trash-btn').innerText().catch(() => '');
    check(`[${tag}] Ajustes enseña la papelera con 1 pedido`, /Papelera de pedidos/.test(trashRow) && /1 pedido eliminado/.test(trashRow), one(trashRow));
    await p.getByTestId('trash-btn').click(); await wt(2200);
    const row = await p.getByTestId('trash-row-o3').innerText().catch(() => '');
    check(`[${tag}] en la papelera: referencia, empresa, quién y cuándo`, /PO-O3/.test(row) && /830,06\s€/.test(row) && /Electrónica Moderna/.test(row) && /Eliminado el \d{2}\/\d{2}\/\d{4} · \d{2}:\d{2} por David/.test(row), one(row));
    if (tag === 'móvil') await p.screenshot({ path: 'out/t24-papelera-movil.png' });
    await p.getByTestId('trash-restore-o3').click(); await wt(600);
    await p.getByTestId('web-alert-btn-Recuperar').click(); await wt(2500);
    const restored = await alertText();
    check(`[${tag}] recuperado con su misma referencia`, /Pedido recuperado/.test(restored) && o('o3')?.reference_number === 'TPG-2026-001' && o('o3').items.length === 2, restored);
    await p.getByTestId('web-alert-btn-Seguir aquí').click(); await wt(800);
    check(`[${tag}] … y la papelera queda vacía`, await p.getByTestId('trash-empty').isVisible().catch(() => false));

    // 5. Copia de seguridad completa (administrador)
    await p.goto(base + '/settings', { waitUntil: 'networkidle' }); await wt(2200);
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }).catch(() => null), p.getByTestId('backup-btn').click()]);
    let copy = null;
    try { copy = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); } catch { copy = null; }
    check(`[${tag}] copia de seguridad descargada`, !!dl && /^ao-gestiones-copia-seguridad-.*\.json$/.test(dl.suggestedFilename()), dl ? dl.suggestedFilename() : 'sin descarga');
    check(`[${tag}] … con todos los pedidos y el historial`, !!copy && copy.tablas.orders.length === mock.db.orders.length && copy.tablas.order_history.length === mock.db.order_history.length && copy.tablas.manufacturers.length === mock.db.manufacturers.length, copy ? JSON.stringify(copy.totales) : '');
    check(`[${tag}] … y los usuarios sin correo`, !!copy && copy.tablas.profiles.length === 1 && !('email' in copy.tablas.profiles[0]));
    if (await p.getByTestId('web-alert').count()) { await p.getByTestId('web-alert-btn-OK').click().catch(() => {}); await wt(300); }

    // 6. Cierre de sesión tras 8 horas sin usar la app (también al volver a abrirla)
    await p.evaluate(() => localStorage.setItem('@ao_last_activity', String(Date.now() - 9 * 3600 * 1000)));
    await p.reload({ waitUntil: 'networkidle' }); await wt(3000);
    const notice = await p.getByTestId('idle-logout-notice').innerText().catch(() => '');
    check(`[${tag}] tras 8 horas sin uso se cierra la sesión y lo explica`, /8 horas sin usarse/.test(notice) && await p.getByTestId('login-submit').isVisible().catch(() => false), one(notice));
    await login();
    check(`[${tag}] al volver a entrar no se vuelve a cerrar`, !(await p.getByTestId('login-submit').isVisible().catch(() => false)));

    check(`[${tag}] sin errores de página`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  process.exit(fails ? 1 : 0);
})();
