// Ficha del pedido de SOLO LECTURA: desde ella no se cambia nada (ni estados, ni fabricantes, ni la referencia),
// enseña todo sin pulsar (registro con el fabricante, dirección de entrega, archivos, IVA) y cada bloque tiene «Editar»,
// que abre el editor en esa parte. En ordenador (1440) y móvil (390).
// PORT=8780 node e2e/t14-ficha.js   (BASE=https://… para la web publicada)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const OUT = process.env.OUT || path.join(__dirname, '../out');
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
const HTML = '<html><body style="font-family:Arial;font-size:14px;padding:40px"><h2>OFERTA Nº OF-123</h2><p>Construcciones García S.A.</p></body></html>';
const inView = loc => loc.evaluate(e => { const r = e.getBoundingClientRect(); return r.top > -8 && r.top < innerHeight * 0.6; });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const pdf = path.join(OUT, 'oferta-ficha.pdf');
  { const pg = await b.newPage(); await pg.setContent(HTML); await pg.pdf({ path: pdf, format: 'A4' }); await pg.close(); }
  const pdfBuf = fs.readFileSync(pdf);

  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'móvil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 });
    const mock = createMock(); seed(mock.db);
    const o1 = () => mock.db.orders.find(o => o.id === 'o1');
    // datos que solo enseña la ficha nueva: registro con el fabricante, dirección de entrega y un archivo guardado
    mock.db.suppliers.push({ id: 's1', name: 'Siemens Distribución', contact: 'Luis', phone: '', email: '', notes: '', created_at: '2026-01-01' });
    Object.assign(o1().items[0], {
      supplier_id: 's1', supplier_name: 'Siemens Distribución',
      supplier_log: [
        { id: 'l1', type: 'ordered', date: '2026-11-10', note: 'Pedido nº 4471', created_at: '2026-11-10T09:00:00Z' },
        { id: 'l2', type: 'received', date: '2026-11-20', created_at: '2026-11-20T09:00:00Z' },
      ],
    });
    Object.assign(o1().customer, { entrega_nombre: 'Obra Polígono Sur', entrega_direccion_1: 'Calle del Hierro 8', entrega_codigo_postal: '28320', entrega_provincia: 'Madrid' });
    o1().documents = [{ id: 'd1', name: 'oferta-OF-123.pdf', path: 'o1/d1-oferta-OF-123.pdf', mime: 'application/pdf', size: pdfBuf.length, kind: 'oferta', uploaded_at: '2026-12-01T10:00:00Z', uploaded_by: 'David' }];
    mock.db.storage['order-documents/o1/d1-oferta-OF-123.pdf'] = { buf: pdfBuf, type: 'application/pdf' };
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2500);
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2500);
    const before = JSON.stringify(o1());

    // 1. Desde la ficha no se cambia nada
    const gone = await Promise.all(['change-status', 'item-status-all', 'item-status-all-head', 'ref-edit', 'duplicate-order-btn', 'item-log-0', 'reactivate-btn'].map(id => p.getByTestId(id).count()));
    check(`[${tag}] ya no hay controles para cambiar nada en la ficha`, gone.every(n => n === 0), gone.join(','));
    check(`[${tag}] el estado del pedido se ve`, (await p.getByTestId('order-status').innerText()).includes('Entregado'));
    // (cada uno en el centro de la pantalla: en móvil, abajo está la barra de pestañas)
    for (const id of ['item-status-0', 'step-pending', 'item-supplier-0']) {
      const el = p.getByTestId(id).first();
      await el.evaluate(e => e.scrollIntoView({ block: 'center' })); await wt(300);
      await el.click({ force: true }); await wt(500);
    }
    check(`[${tag}] pulsar el estado de un producto, un paso o el fabricante no cambia nada`, JSON.stringify(o1()) === before && mock.db.order_history.length === 0 && p.url().includes('/order-detail'));

    // 2. Todo a la vista, sin pulsar
    const t = await p.evaluate(() => document.body.innerText);
    check(`[${tag}] registro con el fabricante a la vista (nota y fechas)`, await p.getByTestId('item-logentry-0-0').first().isVisible() && /Pedido nº 4471/.test(t) && /20\/11\/2026/.test(t) && /10\/11\/2026/.test(t));
    check(`[${tag}] dirección de facturación y de entrega`, /Dirección de facturación/.test(t) && /Obra Polígono Sur[\s\S]*Calle del Hierro 8/.test(await p.getByTestId('delivery-cell').innerText()));
    check(`[${tag}] IVA claro junto al total`, (await p.getByTestId('vat-badge').innerText()).trim() === 'Con IVA 21 %');
    check(`[${tag}] total con su IVA en el resumen`, /IVA de los productos \(21 %\)/.test(t));
    await p.getByTestId('files-card').scrollIntoViewIfNeeded(); await wt(1500);
    check(`[${tag}] el archivo guardado se ve, sin «Quitar» ni cambiar el tipo`, await p.getByTestId('file-card-s:d1').isVisible() && (await p.getByTestId('file-remove-s:d1').count()) === 0 && !(await p.getByTestId('file-kind-s:d1').innerText()).includes('▾'));
    await p.getByTestId('file-view-s:d1').click(); await wt(3000);
    check(`[${tag}] «Ver» abre el documento`, await p.getByTestId('doc-page-0').isVisible().catch(() => false));
    await p.getByTestId('file-viewer-close').click(); await wt(600);
    // el historial empieza plegado (17/12/2026): la cabecera dice que no hay cambios y al pulsarla se despliega
    const histHead = await p.getByTestId('history-card').innerText();
    check(`[${tag}] historial plegado al abrir la ficha («Sin cambios desde que se creó»)`, (await p.getByTestId('history-card-toggle').getAttribute('aria-expanded')) === 'false' && /Sin cambios desde que se creó/.test(histHead) && !/Pedido creado el/.test(histHead), histHead.replace(/\s+/g, ' '));
    await p.getByTestId('history-card-toggle').click(); await wt(700);
    const hist = await p.getByTestId('history-card').innerText();
    check(`[${tag}] historial: aún sin cambios y con la fecha de creación`, /Aún no hay cambios guardados/.test(hist) && /Pedido creado el/.test(hist));

    // 3. Sin menú «…» (20/12/2026): «Editar pedido» arriba; duplicar y eliminar están en el editor (eliminar pide confirmación)
    check(`[${tag}] la ficha no tiene menú «…»`, (await p.getByTestId('more-actions-btn').count()) === 0);
    await p.getByTestId('edit-order-btn').click(); await wt(2500);
    check(`[${tag}] el editor tiene Duplicar y Eliminar`, (await p.getByTestId('duplicate-order-btn').count()) === 1 && (await p.getByTestId('delete-order-btn').count()) === 1);
    await p.getByTestId('delete-order-btn').click(); await wt(800);
    check(`[${tag}] eliminar pide confirmación`, await p.getByTestId('web-alert').isVisible());
    await p.getByTestId('web-alert-btn-Cancelar').click(); await wt(600);
    check(`[${tag}] al cancelar no se borra`, !!o1());
    await p.getByTestId('form-cancel').click(); await wt(2000);

    // 4. «Editar» de cada bloque abre el editor en esa parte
    await p.getByTestId('edit-block-cliente').click(); await wt(2800);
    check(`[${tag}] «Editar» del cliente abre el editor`, /\/order-form/.test(p.url()) && /section=cliente/.test(p.url()), p.url());
    check(`[${tag}] … y va directo a «Cliente»`, await inView(p.getByTestId('section-cliente')));
    await p.goBack(); await wt(2000);
    check(`[${tag}] volver sin cambios no pregunta nada`, p.url().includes('/order-detail') && (await p.getByTestId('web-alert').count()) === 0, p.url());
    await p.getByTestId('edit-block-seguimiento').click(); await wt(2800);
    check(`[${tag}] «Editar» del seguimiento va al seguimiento, abierto`, (await inView(p.getByTestId('section-seguimiento'))) && await p.getByLabel('Siguiente acción', { exact: true }).first().isVisible());
    await p.goBack(); await wt(2000);

    // 5. La referencia manual se cambia en el editor (con resumen antes de guardar)
    await p.getByTestId('edit-block-pedido').first().click(); await wt(2800);
    check(`[${tag}] «Editar» del progreso va a «Pedido» (estado y referencia)`, await inView(p.getByTestId('section-pedido')));
    await p.getByTestId('manual-ref-input').fill('REF-NUEVA'); await wt(300);
    await p.getByTestId('submit-order-btn').click(); await wt(1200);
    check(`[${tag}] el resumen enseña la referencia nueva antes de guardar`, /REF-NUEVA/.test(await p.getByTestId('changes-review').innerText()) && o1().custom_reference === 'PO-O1');
    await p.getByTestId('changes-confirm').click(); await wt(2800);
    check(`[${tag}] se guarda la referencia manual`, o1().custom_reference === 'REF-NUEVA', o1().custom_reference);
    check(`[${tag}] vuelve a la ficha con la referencia nueva`, p.url().includes('/order-detail') && /REF-NUEVA/.test(await p.getByTestId('ref-value').innerText()));
    check(`[${tag}] sin errores de la página`, errs.length === 0, errs.join(' / '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} fallos` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
