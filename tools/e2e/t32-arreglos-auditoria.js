// Arreglos de la auditoría del 17/12/2026: números mal escritos en el editor (avisa y deja el último número bueno),
// mensajes sin conexión al entrar y al guardar, y la fecha del Excel con la hora de España. En ordenador y móvil.
// PORT=8780 node e2e/t32-arreglos-auditoria.js   (BASE=https://… para la web publicada; Supabase sigue simulado)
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
    const o = id => mock.db.orders.find(x => x.id === id);
    const body = async () => one(await p.locator('body').innerText());

    // 1. Números mal escritos en el editor
    await p.goto(base() + '/order-form?editOrderId=o1&section=productos', { waitUntil: 'networkidle' }); await wait(2600);
    const qty0 = o('o1').items[0].quantity;
    const imp0 = o('o1').items[0].total_sin_iva;
    const q = p.getByLabel('Cantidad', { exact: true }).first();
    await q.fill('1,5'); await q.blur(); await wait(400);
    const warn = await body();
    check(`[${tag}] «1,5» en Cantidad: avisa y deja el número de antes`, (await q.inputValue()) === String(qty0) && /«1,5» no vale en Cantidad/.test(warn), await q.inputValue());
    await q.fill('-3'); await q.blur(); await wait(400);
    check(`[${tag}] «-3» en Cantidad: tampoco vale`, (await q.inputValue()) === String(qty0) && /«-3» no vale/.test(await body()));
    await q.fill('1.500'); await q.blur(); await wait(400);
    check(`[${tag}] «1.500» en Cantidad sí vale (1500) y se quita el aviso`, (await q.inputValue()) === '1500' && !/no vale en Cantidad/.test(await body()), await q.inputValue());
    await q.fill(String(qty0)); await q.blur(); await wait(300);
    const imp = p.getByLabel('Importe línea antes de dto.', { exact: true }).first();
    await imp.fill('12,3,4'); await imp.blur(); await wait(400);
    const shownImp = String(imp0).replace('.', ',');
    check(`[${tag}] «12,3,4» en un importe: avisa y deja ${shownImp} (antes se guardaba 1234)`, (await imp.inputValue()) === shownImp && /«12,3,4» no es un número válido/.test(await body()), await imp.inputValue());
    await imp.fill('1.234,5'); await imp.blur(); await wait(400);
    check(`[${tag}] «1.234,5» sí vale (1234,5)`, (await imp.inputValue()) === '1234,5' && !/no es un número válido/.test(await body()), await imp.inputValue());

    // 2. Guardar sin conexión justo cuando otra persona ha guardado: no dice que el pedido se ha eliminado
    await p.goto(base() + '/order-form?editOrderId=o2', { waitUntil: 'networkidle' }); await wait(2400);
    o('o2').updated_at = new Date().toISOString(); // otra persona guarda mientras tanto
    await p.route(u => /\/rest\/v1\/orders\?select=id&id=eq\./.test(u.href), r => r.abort('internetdisconnected'));
    await p.getByLabel('Empresa', { exact: true }).first().fill('Prueba Sin Conexión S.L.');
    await p.getByTestId('submit-order-btn').first().click(); await wait(900);
    if (await p.getByTestId('changes-confirm').count()) await p.getByTestId('changes-confirm').first().click();
    await wait(2500);
    const al = one(await p.getByTestId('web-alert').last().innerText().catch(() => ''));
    check(`[${tag}] sin conexión al comprobar el choque: «No se pudo guardar» y no «se ha eliminado»`, /No se pudo guardar/.test(al) && /No se ha perdido nada/.test(al) && !/eliminado/.test(al), al.slice(0, 160));
    check(`[${tag}] … y no se ha guardado nada encima`, o('o2').customer.nombre_empresa !== 'Prueba Sin Conexión S.L.');
    await p.unroute(u => /\/rest\/v1\/orders\?select=id&id=eq\./.test(u.href)).catch(() => {});
    check(`[${tag}] sin errores de la página`, log.filter(l => !/internetdisconnected|ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load resource/i.test(l)).length === 0, log.join(' / ').slice(0, 300));
    await b.close();
  }

  // 1b. Tabla ancha de productos (1920, pedido sin archivos): el aviso sale debajo de la línea
  {
    const { b, p, wait, mock, doLogin } = await boot({ login: false, viewport: { width: 1920, height: 1080 } });
    seed(mock.db);
    await doLogin();
    const id = mock.db.orders.find(x => !(x.documents || []).length).id;
    await p.goto(base() + '/order-form?editOrderId=' + id + '&section=productos', { waitUntil: 'networkidle' }); await wait(2600);
    const qty0 = mock.db.orders.find(x => x.id === id).items[0].quantity;
    const row = p.getByTestId('item-row-0');
    const q = row.getByLabel('Cantidad', { exact: true });
    const imp = row.getByLabel('Importe línea antes de dto.', { exact: true });
    const imp0 = await imp.inputValue();
    const warnText = async () => one(await p.getByTestId('num-warn-0').innerText().catch(() => ''));
    await q.fill('1,5'); await q.blur(); await wait(400);
    await imp.fill('12,3,4'); await imp.blur(); await wait(400);
    let warn = await warnText();
    check('[tabla ancha] «1,5» en Cantidad y «12,3,4» en Importe: los dos avisos debajo de la línea y se quedan los números de antes',
      (await q.inputValue()) === String(qty0) && (await imp.inputValue()) === imp0 && /«1,5» no vale en Cantidad/.test(warn) && /«12,3,4» no es un número válido en Importe línea antes de dto\. Usa/.test(warn), `${await q.inputValue()} · ${await imp.inputValue()} · ${warn}`);
    check('[tabla ancha] … sin punto doble en «dto.»', !/dto\.\./.test(warn));
    const redBorder = async l => l.evaluate(el => getComputedStyle(el).borderTopColor);
    check('[tabla ancha] … y los dos campos se marcan en rojo', (await redBorder(q)) === (await redBorder(imp)) && (await redBorder(q)) !== (await redBorder(row.getByLabel('IVA %', { exact: true }))), `${await redBorder(q)} · ${await redBorder(row.getByLabel('IVA %', { exact: true }))}`);
    await q.fill('3'); await wait(300);
    warn = await warnText();
    check('[tabla ancha] al arreglar Cantidad se quita su aviso y sigue el del importe', !/Cantidad/.test(warn) && /Importe/.test(warn), warn);
    await imp.fill('961'); await wait(300); // otro número: si es el mismo que ya hay, el campo no cambia
    check('[tabla ancha] … y al arreglar el importe ya no queda ningún aviso', (await p.getByTestId('num-warn-0').count()) === 0);
    await b.close();
  }

  // 3. Entrar cuando falla la red al comprobar la cuenta: no dice «desactivada»
  {
    const { b, p, wait, mock, doLogin } = await boot({ login: false });
    seed(mock.db);
    await p.route(u => /\/rest\/v1\/profiles/.test(u.href), r => r.abort('internetdisconnected'));
    await doLogin();
    await p.getByTestId('login-submit').waitFor({ state: 'visible', timeout: 20000 }).catch(() => {}); await wait(1500);
    const t = one(await p.locator('body').innerText());
    check('[entrar] sin conexión al comprobar la cuenta: no dice «desactivada» y sigue en la entrada', !/desactivada/.test(t) && (await p.getByTestId('login-submit').count()) === 1, t.slice(0, 200));
    await b.close();
  }

  // 4. Excel descargado a las 0:30 en España: lleva la fecha de ese día (antes, la del día anterior)
  {
    const { b, p, wait, mock, doLogin } = await boot({ login: false, viewport: { width: 1440, height: 900 }, context: { timezoneId: 'Europe/Madrid', acceptDownloads: true } });
    seed(mock.db);
    await p.clock.setFixedTime(new Date('2026-12-17T23:30:00Z')); // 00:30 del 18/12/2026 en Madrid (antes de entrar)
    await doLogin();
    await p.goto(base() + '/', { waitUntil: 'networkidle' }); await wait(2000);
    const name = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.getByText('Excel', { exact: true }).first().click()]).then(([d]) => d.suggestedFilename(), () => '');
    check('[excel] a las 0:30 del 18/12/2026 en España el archivo lleva 2026-12-18 (antes, 2026-12-17)', /2026-12-18\.xlsx$/.test(name), name || 'sin descarga');
    await b.close();
  }

  console.log(fails ? `\n${fails} fallos` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
