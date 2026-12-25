// Editor completo del pedido: seguimiento de cada producto (estado, fabricante, registro), dirección de entrega,
// archivos guardados con el pedido (se suben al guardar y se ven junto al formulario), resumen de cambios antes
// de guardar y aviso al salir sin guardar. En ordenador (1440) y móvil (390).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const OUT = process.env.OUT || path.join(__dirname, '../out');
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
const HTML = `<html><body style="font-family:Arial;font-size:14px;padding:40px"><h2>PROFORMA Nº PF-777</h2>
<p>Talleres Prueba S.L.<br>Avenida del Puerto 22, 46001 Valencia</p><p>2 × Motor eléctrico 5HP · 200,00 €</p></body></html>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const pdf = path.join(OUT, 'proforma-prueba.pdf');
  { const pg = await b.newPage(); await pg.setContent(HTML); await pg.pdf({ path: pdf, format: 'A4' }); await pg.close(); }

  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'móvil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    const mock = createMock(); seed(mock.db);
    mock.uploadFallback = { buf: fs.readFileSync(pdf), type: 'application/pdf' };
    mock.db.suppliers.push({ id: 's1', name: 'Siemens Distribución', contact: 'Luis', phone: '', email: '', notes: '', created_at: '2026-01-01' });
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    const shot = n => p.screenshot({ path: path.join(OUT, `t22-${tag}-${n}.png`) });
    const visible = async id => (await p.getByTestId(id).count()) > 0 && p.getByTestId(id).first().isVisible();
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2500);

    // Desde la ficha, como lo hace el propietario
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(1500);
    await p.getByTestId('edit-order-btn').first().click(); await wt(1800);
    check(`[${tag}] el editor muestra el seguimiento de cada producto`, await visible('edit-item-tracking-0') && await visible('edit-item-tracking-1'));

    // Producto 1: estado, fabricante y un apunte en el registro
    await p.getByTestId('edit-item-status-0-shipped').click(); await wt(200);
    await p.getByTestId('edit-item-supplier-0').click(); await wt(500);
    await p.getByText('Siemens Distribución', { exact: true }).first().click(); await wt(400);
    check(`[${tag}] fabricante elegido`, /Siemens Distribución/.test(await p.getByTestId('edit-item-supplier-0').innerText()));
    await p.getByTestId('edit-item-log-add-0').click(); await wt(300);
    await p.getByTestId('edit-item-log-note-0').fill('Pedido nº 4521');
    await p.getByTestId('edit-item-log-save-0').click(); await wt(300);
    check(`[${tag}] apunte añadido al registro`, await visible('edit-item-log-0-0'), await p.getByTestId('edit-item-tracking-0').innerText().catch(() => ''));

    // Producto 2: fabricante nuevo creado desde el editor
    await p.getByTestId('edit-item-supplier-1').click(); await wt(500);
    await p.getByText('+ Nuevo fabricante…', { exact: true }).first().click(); await wt(400);
    await p.getByTestId('edit-item-newsupplier-input-1').fill('Fabricante Nuevo SA');
    await p.getByTestId('edit-item-newsupplier-save-1').click(); await wt(1200);
    check(`[${tag}] «Nuevo fabricante» lo crea y lo pone en el producto`, mock.db.suppliers.some(x => x.name === 'Fabricante Nuevo SA') && /Fabricante Nuevo SA/.test(await p.getByTestId('edit-item-supplier-1').innerText()));

    // Dirección de entrega distinta
    await p.getByTestId('delivery-toggle').click(); await wt(300);
    await p.getByTestId('delivery-name').fill('Almacén Norte');
    await p.getByTestId('delivery-address').fill('Polígono Sur, nave 3');

    // Adjuntar la proforma
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByTestId('files-attach').click()]);
    await fc.setFiles(pdf); await wt(2500);
    check(`[${tag}] el archivo aparece en «Archivos del pedido»`, (await p.locator('[data-testid^="file-card-p:"]').count()) === 1);
    if (w >= 1440) {
      check(`[${tag}] el documento se ve al lado del formulario`, await visible('files-panel') && await visible('doc-page-0'));
      await shot('1-editor-con-documento');
      await p.getByTestId('files-panel-hide').click(); await wt(400);
      check(`[${tag}] se puede ocultar el documento`, !(await visible('files-panel')) && await visible('files-panel-show'));
      await p.getByTestId('files-panel-show').click(); await wt(400);
    } else {
      await p.locator('[data-testid^="file-view-p:"]').first().click(); await wt(2000);
      check(`[${tag}] «Ver» abre el documento a pantalla completa`, await visible('file-viewer-close') && await visible('doc-page-0'));
      await shot('1-visor');
      await p.getByTestId('file-viewer-close').click(); await wt(400);
    }

    // Salir sin guardar: pregunta antes
    await p.getByTestId('form-cancel').click(); await wt(600);
    const alertTxt = (await visible('web-alert')) ? await p.getByTestId('web-alert').innerText() : '';
    check(`[${tag}] al cancelar con cambios pregunta antes de salir`, /Salir sin guardar/.test(alertTxt), alertTxt.replace(/\n+/g, ' | '));
    if (alertTxt) { await p.getByTestId('web-alert-btn-Seguir editando').click(); await wt(400); }
    check(`[${tag}] «Seguir editando» se queda en el editor`, p.url().includes('order-form') && await visible('edit-item-tracking-0'));

    // Guardar: primero el resumen de cambios
    await p.getByTestId('submit-order-btn').first().click(); await wt(800);
    const rev = (await visible('changes-review')) ? await p.getByTestId('changes-review').innerText() : '';
    for (const t of ['Estado del producto', 'Fabricante', 'Registro: apunte nuevo', 'Empresa o destinatario', 'Archivo nuevo', 'Fabricante Nuevo SA']) check(`[${tag}] el resumen incluye «${t}»`, rev.includes(t));
    check(`[${tag}] el resumen no inventa cambios`, !/Referencia de pedido|Total con IVA|Otros datos/.test(rev));
    check(`[${tag}] antes de confirmar no se ha guardado nada`, !mock.db.orders.find(o => o.id === 'o1').customer.entrega_nombre && Object.keys(mock.db.storage).length === 0);
    await shot('2-resumen');
    await p.getByTestId('changes-confirm').click(); await wt(3000);
    const o1 = mock.db.orders.find(o => o.id === 'o1');
    const it0 = o1.items[0];
    check(`[${tag}] guardado: estado, fabricante y registro del producto`, it0.item_status === 'shipped' && it0.supplier_name === 'Siemens Distribución' && (it0.supplier_log || []).length === 1 && it0.supplier_log[0].note === 'Pedido nº 4521', JSON.stringify({ s: it0.item_status, f: it0.supplier_name, l: it0.supplier_log }));
    check(`[${tag}] guardado: dirección de entrega`, o1.customer.entrega_nombre === 'Almacén Norte' && o1.customer.entrega_direccion_1 === 'Polígono Sur, nave 3' && o1.customer.direccion_1 === 'Calle Mayor 15');
    const doc = (o1.documents || [])[0];
    const stored = doc && mock.db.storage[`order-documents/${doc.path}`];
    const okBody = stored && (stored.buf ? stored.buf.subarray(0, 4).toString() === '%PDF' : stored.bodyHidden);
    check(`[${tag}] guardado: el archivo se subió y quedó apuntado en el pedido`, !!doc && doc.path.startsWith('o1/') && doc.kind === 'proforma' && doc.mime === 'application/pdf' && doc.size > 1000 && !!okBody, JSON.stringify({ doc, stored: stored && { len: stored.buf?.length, hidden: stored.bodyHidden, raw: stored.rawLength } }));
    check(`[${tag}] se guardó una copia de antes del cambio (historial)`, mock.db.order_history.length >= 1 && !mock.db.order_history[0].snapshot.customer.entrega_nombre);
    check(`[${tag}] tras guardar vuelve a la ficha`, !p.url().includes('order-form'), p.url());

    // Volver a abrir: el archivo guardado se ve y la entrega está marcada
    await p.goto(base + '/order-form?editOrderId=o1', { waitUntil: 'networkidle' }); await wt(2500);
    check(`[${tag}] al volver a editar está el archivo guardado`, (await p.locator('[data-testid^="file-card-s:"]').count()) === 1);
    check(`[${tag}] y la dirección de entrega abierta`, await visible('delivery-fields'));
    if (w >= 1440) check(`[${tag}] el documento guardado se descarga y se ve al lado`, await visible('files-panel') && await visible('doc-page-0'));
    await shot('3-reabierto');
    // Sin cambios: sale sin preguntar
    await p.getByTestId('form-cancel').click(); await wt(800);
    check(`[${tag}] sin cambios sale sin preguntar`, !(await visible('web-alert')) && !p.url().includes('order-form'), p.url());

    if (w >= 1440) {
      // Quitar el archivo del pedido: sale en el resumen y el archivo no se borra del almacenamiento
      await p.goto(base + '/order-form?editOrderId=o1', { waitUntil: 'networkidle' }); await wt(2500);
      await p.locator('[data-testid^="file-remove-s:"]').first().click(); await wt(300);
      await p.getByTestId('submit-order-btn').first().click(); await wt(800);
      check(`[${tag}] el resumen avisa de que se quita el archivo`, /Quitado del pedido/.test(await p.getByTestId('changes-review').innerText()));
      await p.getByTestId('changes-confirm').click(); await wt(2500);
      check(`[${tag}] archivo quitado del pedido pero conservado en el almacenamiento`, (mock.db.orders.find(o => o.id === 'o1').documents || []).length === 0 && Object.keys(mock.db.storage).length === 1);

      // Pedido nuevo con archivo: se sube en la carpeta del pedido nuevo
      await p.goto(base + '/order-form', { waitUntil: 'networkidle' }); await wt(1800);
      await p.getByTestId('manufacturer-select').click(); await wt(400);
      await p.getByText('Acme Industries (ACM)', { exact: true }).first().click(); await wt(300);
      await p.getByTestId('customer-empresa').fill('Cliente Archivo S.L.');
      await p.getByTestId('product-name-0').fill('Bomba de agua');
      const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.getByTestId('files-attach').click()]);
      await fc2.setFiles(pdf); await wt(2000);
      const before = mock.db.orders.length;
      await p.getByTestId('submit-order-btn').first().click(); await wt(3000);
      const nuevo = mock.db.orders.find(o => o.customer?.nombre_empresa === 'Cliente Archivo S.L.');
      check(`[${tag}] pedido nuevo creado con su archivo`, mock.db.orders.length === before + 1 && !!nuevo && (nuevo.documents || []).length === 1 && nuevo.documents[0].path.startsWith(nuevo.id + '/') && !!mock.db.storage[`order-documents/${nuevo.documents[0].path}`], JSON.stringify(nuevo?.documents));
    }
    check(`[${tag}] sin errores de la página`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // Girar una tableta grande (o cambiar el ancho de la ventana) no cierra lo que hay abierto ni quita los avisos
  {
    const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(12000);
    await p.goto(base + '/', { waitUntil: 'networkidle' });
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test'); await p.getByTestId('login-password').fill(PASSWORD); await p.getByTestId('login-submit').click();
    await p.getByTestId('home-mode-lista').waitFor();
    await p.goto(base + '/order-form', { waitUntil: 'networkidle' });
    const cant = p.getByLabel('Cantidad').first(); await cant.fill('1,5'); await cant.blur();
    await p.getByTestId('num-warn-0').waitFor();
    await p.setViewportSize({ width: 1024, height: 1366 }); await p.waitForTimeout(500);
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500);
    check('[girar] el aviso de un número mal escrito sigue ahí', await p.getByTestId('num-warn-0').isVisible().catch(() => false));
    const hoja = p.getByRole('dialog', { name: 'Referencia de pedido' });
    await p.getByTestId('manufacturer-select').click(); await hoja.waitFor();
    await p.setViewportSize({ width: 1024, height: 1366 }); await p.waitForTimeout(700);
    check('[girar] la lista de referencias sigue abierta', await hoja.isVisible().catch(() => false));
    await hoja.getByText(/\(ACM\)/).first().click(); await p.waitForTimeout(500);
    check('[girar] y se puede elegir', /ACM/.test(await p.getByTestId('manufacturer-select').innerText()));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FALLO(S)` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
