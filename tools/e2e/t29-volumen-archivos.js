// Volumen y archivos (17/12/2026): tiempo real por partes, carpetas de 50 en 50, archivos guardados
// reducidos, nada de Supabase en la caché del navegador, cambios hechos mientras se descarga la lista
// y vuelta a la pestaña tras un rato fuera.
// Uso: PORT=8780 node e2e/t29-volumen-archivos.js   ·   BASE=https://… node e2e/t29-volumen-archivos.js
const { chromium } = require('playwright');
const path = require('path');
const { createMock, PASSWORD, routeRealtime } = require('./mock');
const { seedVolume } = require('./seedbig');

const base = process.env.BASE || 'http://localhost:' + (process.env.PORT || '8780');
const SUPA = 'https://ixsosbtieclihoizmszq.supabase.co/**';
const SAMPLES = path.join(__dirname, '../samples');
let fails = 0;
const check = (name, ok, extra) => {
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (ok || extra === undefined ? '' : ' → ' + extra));
};
const wt = ms => new Promise(r => setTimeout(r, ms));
const kb = n => Math.round(n / 1024) + ' KB';

(async () => {
  const b = await chromium.launch();

  // Archivos de prueba: una foto grande de un documento y un PDF escaneado de 2 páginas
  const gen = await b.newPage();
  const photoB64 = await gen.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 3200; c.height = 2400;
    const x = c.getContext('2d');
    x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#222'; x.font = '38px Arial';
    for (let i = 0; i < 44; i++) x.fillText(`Línea ${i + 1} · Factura FA-2026-${1000 + i} · Importe ${(i * 137.5).toFixed(2)} € · Cliente de prueba S.L.`, 110, 100 + i * 52);
    const img = x.getImageData(0, 0, c.width, c.height); const d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    x.putImageData(img, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  const photoBuf = Buffer.from(photoB64, 'base64');
  await gen.setContent(`<html><body style="margin:0">${[0, 1].map(() => `<img src="data:image/jpeg;base64,${photoB64}" style="width:100%;display:block;page-break-after:always">`).join('')}</body></html>`);
  await gen.waitForTimeout(500);
  const scanBuf = await gen.pdf({ format: 'A4', printBackground: true });
  await gen.close();
  console.log(`Foto de prueba: ${kb(photoBuf.length)} · PDF escaneado de prueba: ${kb(scanBuf.length)}`);

  for (const [w, h, tag] of [[1440, 900, 'ordenador'], [390, 844, 'móvil']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    // Copia de lo que la app sube al almacenamiento (Playwright no deja leer el cuerpo de un envío con archivo)
    await ctx.addInitScript(() => {
      window.__uploads = [];
      window.__cacheModes = [];
      const orig = window.fetch;
      window.fetch = async function (input, init) {
        try {
          const url = typeof input === 'string' ? input : input.url;
          if (/supabase\.co\/(rest|storage|auth)\//.test(url)) window.__cacheModes.push((init && init.cache) || (typeof input !== 'string' && input.cache) || 'default');
          if (/\/storage\/v1\/object\//.test(url) && init && init.body instanceof FormData) {
            for (const [, v] of init.body.entries()) {
              if (!(v instanceof Blob)) continue;
              const buf = new Uint8Array(await v.arrayBuffer());
              let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
              window.__uploads.push({ url, size: v.size, type: v.type, b64: btoa(s) });
            }
          }
        } catch {}
        return orig.apply(this, arguments);
      };
    });
    const mock = createMock();
    seedVolume(mock.db, 400);
    await ctx.route(SUPA, mock.handler);
    const rt = await routeRealtime(ctx);
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    const visible = async id => p.getByTestId(id).first().isVisible().catch(() => false);
    const cards = '[data-testid^="order-card-"], [data-testid^="order-row-"]';
    const ordersCallsSince = n => mock.calls.slice(n).filter(c => c.includes('/rest/v1/orders'));

    await p.goto(base + '/?r=' + Date.now(), { waitUntil: 'networkidle' });
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click();
    await p.locator(cards).first().waitFor({ timeout: 30000 });
    await wt(1500);

    // ---------- Nada en la caché del navegador
    const modes = await p.evaluate(() => window.__cacheModes);
    check(`[${tag}] todas las peticiones a Supabase van con «no guardar en caché» (${modes.length})`, modes.length > 3 && modes.every(m => m === 'no-store'), JSON.stringify(modes.slice(0, 8)));
    check(`[${tag}] el navegador no guarda pedidos (solo la sesión y preferencias)`, await p.evaluate(() => Object.keys(localStorage).every(k => /^sb-|^@ao_/.test(k)) && !Object.values(localStorage).some(v => /Construcciones|nombre_empresa/.test(v))));

    // ---------- Tiempo real por partes
    check(`[${tag}] tiempo real conectado`, rt.joined.length >= 1);
    await p.goto(base + '/order-detail?orderId=o2', { waitUntil: 'networkidle' });
    await p.getByTestId('ref-value').first().waitFor({ timeout: 20000 });
    await wt(1500);
    let n0 = mock.calls.length;
    const o2 = mock.db.orders.find(o => o.id === 'o2');
    o2.customer = { ...o2.customer, nombre_empresa: 'Cliente Cambiado en Directo S.L.' };
    o2.updated_at = new Date().toISOString();
    rt.change('orders', 'UPDATE', { id: 'o2' });
    await p.getByText('Cliente Cambiado en Directo S.L.').filter({ visible: true }).first().waitFor({ timeout: 8000 }).catch(() => {});
    let calls = ordersCallsSince(n0);
    check(`[${tag}] otro usuario cambia un pedido: la ficha se actualiza sola`, await p.getByText('Cliente Cambiado en Directo S.L.').filter({ visible: true }).first().isVisible().catch(() => false));
    check(`[${tag}] … y solo se descarga ese pedido`, calls.some(c => c.includes('id=in.(o2)')) && !calls.some(c => c.includes('order=created_at')), calls.join(' | '));

    await p.getByTestId('nav-Pedidos').first().click();
    await p.locator(cards).first().waitFor({ timeout: 20000 });
    await wt(800);
    n0 = mock.calls.length;
    const now = new Date().toISOString();
    mock.db.orders.push({ ...JSON.parse(JSON.stringify(mock.db.orders.find(o => o.id === 'o1'))), id: 'onuevo', reference_number: 'ACM-2026-901', customer: { nombre_empresa: 'Pedido Recién Llegado S.L.' }, status: 'pending', created_at: now, updated_at: now });
    rt.change('orders', 'INSERT', { id: 'onuevo' });
    await p.getByText('Pedido Recién Llegado S.L.').first().waitFor({ timeout: 8000 }).catch(() => {});
    calls = ordersCallsSince(n0);
    check(`[${tag}] pedido nuevo de otro usuario: aparece en la lista`, await p.getByText('Pedido Recién Llegado S.L.').first().isVisible().catch(() => false));
    check(`[${tag}] … descargando solo ese pedido`, calls.some(c => c.includes('id=in.(onuevo)')) && !calls.some(c => c.includes('order=created_at')), calls.join(' | '));

    n0 = mock.calls.length;
    mock.db.orders = mock.db.orders.filter(o => o.id !== 'onuevo');
    rt.change('orders', 'DELETE', null, { id: 'onuevo' });
    await wt(1500);
    check(`[${tag}] pedido borrado por otro usuario: desaparece sin descargar nada`, !(await p.getByText('Pedido Recién Llegado S.L.').first().isVisible().catch(() => false)) && ordersCallsSince(n0).length === 0, ordersCallsSince(n0).join(' | '));

    // Se corta la conexión; mientras, alguien cambia un pedido y borra otro
    const o4name = mock.db.orders.find(o => o.id === 'o4')?.customer?.nombre_empresa;
    rt.closeAll();
    await wt(300);
    const o3 = mock.db.orders.find(o => o.id === 'o3');
    o3.customer = { ...o3.customer, nombre_empresa: 'Cambio Sin Aviso S.L.' };
    o3.updated_at = new Date().toISOString();
    mock.db.orders = mock.db.orders.filter(o => o.id !== 'o4');
    n0 = mock.calls.length;
    for (let i = 0; i < 40 && rt.joined.length === 0; i++) await wt(500);
    await wt(2500);
    calls = mock.calls.slice(n0);
    check(`[${tag}] al reconectar se pone al día con lo cambiado (sin descargar todo)`, calls.some(c => c.includes('updated_at=gt.')) && calls.some(c => c.startsWith('HEAD /rest/v1/orders')), calls.join(' | ').slice(0, 300));
    check(`[${tag}] … y si falta un pedido borrado sin aviso, recarga la lista`, calls.some(c => c.includes('order=created_at')) && !(await p.getByTestId('order-card-o4').count()) && !(await p.getByTestId('order-row-o4').count()));
    await p.getByTestId('nav-Buscador').first().click();
    await p.getByTestId('global-search').first().fill('Cambio Sin Aviso');
    await wt(1200);
    check(`[${tag}] el cambio hecho sin aviso ya se encuentra en el Buscador`, await p.getByTestId('search-order-o3').first().isVisible().catch(() => false));
    if (o4name) {
      await p.getByTestId('global-search').first().fill(o4name);
      await wt(1200);
      check(`[${tag}] el pedido borrado sin aviso ya no aparece`, !(await p.getByTestId('search-order-o4').count()));
    }

    // ---------- Carpeta con muchos pedidos: de 50 en 50
    await p.getByTestId('nav-Pedidos').first().click();
    await p.getByTestId('home-mode-carpetas').first().click(); await wt(600);
    await p.getByTestId(`year-folder-${new Date().getFullYear()}`).first().click(); await wt(800);
    await p.getByTestId('manufacturer-folder-ACM').first().click(); await wt(1200);
    const inFolder = mock.db.orders.filter(o => o.manufacturer_id === 'm1' && o.year === new Date().getFullYear()).length;
    check(`[${tag}] carpeta de ${inFolder} pedidos: pinta 50`, (await p.locator(cards).count()) === 50, await p.locator(cards).count());
    const moreText = (await p.getByTestId('folder-more').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    check(`[${tag}] … con «Mostrar más (50 de ${inFolder})»`, moreText.includes(`Mostrar más (50 de ${inFolder})`), moreText);
    await p.getByTestId('folder-more').first().click(); await wt(800);
    check(`[${tag}] «Mostrar más» pinta 50 más`, (await p.locator(cards).count()) === 100, await p.locator(cards).count());
    await p.getByTestId('home-mode-lista').first().click().catch(() => {});

    // ---------- Archivos reducidos al guardar
    await p.goto(base + '/order-form?editOrderId=o1', { waitUntil: 'networkidle' });
    await wt(2000);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByTestId('files-attach').first().click()]);
    await fc.setFiles([
      { name: 'foto-factura.jpg', mimeType: 'image/jpeg', buffer: photoBuf },
      { name: 'albaran-escaneado.pdf', mimeType: 'application/pdf', buffer: scanBuf },
      { name: '01-factura-proveedor.pdf', mimeType: 'application/pdf', buffer: require('fs').readFileSync(path.join(SAMPLES, '01-factura-proveedor.pdf')) },
    ]);
    for (let i = 0; i < 60 && (await p.locator('[data-testid^="file-card-p:"]').count()) < 3; i++) await wt(500);
    const cardsText = (await p.locator('[data-testid^="file-card-p:"]').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
    check(`[${tag}] se añaden los 3 archivos`, cardsText.length === 3, cardsText.length);
    check(`[${tag}] la foto y el escaneado dicen «reducido de …»`, cardsText.filter(t => /reducido de/.test(t)).length === 2, cardsText.join(' || ').slice(0, 300));
    check(`[${tag}] la factura digital ligera se queda tal cual`, cardsText.some(t => /01-factura-proveedor/.test(t) && !/reducido/.test(t)));

    await p.getByTestId('submit-order-btn').first().click(); await wt(800);
    if (await visible('changes-confirm')) await p.getByTestId('changes-confirm').click();
    for (let i = 0; i < 40 && (mock.db.orders.find(o => o.id === 'o1').documents || []).length < 3; i++) await wt(500);
    const docs = mock.db.orders.find(o => o.id === 'o1').documents || [];
    const photoDoc = docs.find(d => /foto-factura/.test(d.name));
    const scanDoc = docs.find(d => /albaran-escaneado/.test(d.name));
    const digDoc = docs.find(d => /01-factura-proveedor/.test(d.name));
    check(`[${tag}] guardados los 3 archivos en el pedido`, docs.length === 3, JSON.stringify(docs.map(d => d.name)));
    check(`[${tag}] foto guardada en JPEG reducido (${photoDoc && kb(photoDoc.size)} de ${kb(photoBuf.length)})`, !!photoDoc && photoDoc.mime === 'image/jpeg' && photoDoc.size < 700 * 1024 && photoDoc.original_size === photoBuf.length, JSON.stringify(photoDoc));
    check(`[${tag}] PDF escaneado guardado reducido (${scanDoc && kb(scanDoc.size)} de ${kb(scanBuf.length)})`, !!scanDoc && scanDoc.mime === 'application/pdf' && scanDoc.size <= scanBuf.length * 0.6 && scanDoc.original_size === scanBuf.length, JSON.stringify(scanDoc));
    check(`[${tag}] PDF digital guardado tal cual`, !!digDoc && digDoc.size === 2971 && !digDoc.original_size, JSON.stringify(digDoc));
    const ups = await p.evaluate(() => window.__uploads.map(u => ({ size: u.size, type: u.type, head: atob(u.b64.slice(0, 8)).slice(0, 4), b64: u.b64 })));
    const scanUp = ups.find(u => scanDoc && u.size === scanDoc.size && u.head === '%PDF');
    check(`[${tag}] lo que se sube es lo reducido (no el original)`, ups.length === 3 && !ups.some(u => u.size === photoBuf.length || u.size === scanBuf.length) && !!scanUp, JSON.stringify(ups.map(u => [u.size, u.type, u.head])));

    // El PDF reducido se abre en el visor de la app
    if (scanDoc && scanUp) {
      mock.db.storage[`order-documents/${scanDoc.path}`] = { buf: Buffer.from(scanUp.b64, 'base64'), type: 'application/pdf' };
      await p.goto(base + '/order-form?editOrderId=o1', { waitUntil: 'networkidle' });
      await wt(2000);
      await p.getByTestId(`file-view-s:${scanDoc.id}`).first().click().catch(() => {});
      await p.getByTestId('doc-page-0').first().waitFor({ timeout: 15000 }).catch(() => {});
      check(`[${tag}] el PDF reducido se ve en la app`, await visible('doc-page-0'));
      const pages = await p.locator('[data-testid^="doc-page-"]').count();
      check(`[${tag}] … con sus 2 páginas`, pages === 2, pages);
    }
    check(`[${tag}] sin errores en la página`, errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }
  // ---------- Otro usuario cambia un pedido justo mientras esta app descarga la lista; luego, vuelta a la pestaña
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const mock = createMock();
    seedVolume(mock.db, 400);
    let hold = false, held = false;
    await ctx.route(SUPA, route => {
      const rq = route.request();
      if (hold && rq.method() === 'GET' && /\/rest\/v1\/orders\?/.test(rq.url()) && /order=created_at/.test(rq.url())) {
        hold = false;
        // la respuesta se calcula ya (foto de antes del cambio) y se entrega 3 s después
        const slow = new Proxy(route, { get: (t, k) => (k === 'fulfill' ? async o => { held = true; await wt(3000); return t.fulfill(o); } : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
        return mock.handler(slow);
      }
      return mock.handler(route);
    });
    const rt = await routeRealtime(ctx);
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    const cards = '[data-testid^="order-card-"], [data-testid^="order-row-"]';
    await p.goto(base + '/?r=' + Date.now(), { waitUntil: 'networkidle' });
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    hold = true;
    await p.getByTestId('login-submit').click();
    for (let i = 0; i < 60 && !(held && rt.joined.length); i++) await wt(100);
    const o2 = mock.db.orders.find(o => o.id === 'o2');
    o2.customer = { ...o2.customer, nombre_empresa: 'Cambio Durante La Carga S.L.' };
    o2.updated_at = new Date().toISOString();
    rt.change('orders', 'UPDATE', { id: 'o2' });
    await p.locator(cards).first().waitFor({ timeout: 30000 });
    const found = async (q, id) => {
      await p.getByTestId('nav-Buscador').first().click();
      await p.getByTestId('global-search').first().fill(q);
      return p.getByTestId(`search-order-${id}`).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
    };
    check('[carga] cambio de otro usuario mientras se descargaba la lista: no se pierde', held && (await found('Cambio Durante La Carga', 'o2')), `retenida=${held} conectado=${rt.joined.length}`);
    await p.getByTestId('nav-Pedidos').first().click();

    // Se va a otra pestaña 31 s; mientras, alguien cambia un pedido y el aviso no llega
    const vis = e => p.evaluate(e => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => e });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => e === 'hidden' });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    }, e);
    await wt(1000);
    await vis('hidden');
    const o3 = mock.db.orders.find(o => o.id === 'o3');
    o3.customer = { ...o3.customer, nombre_empresa: 'Cambio Mientras Estaba Fuera S.L.' };
    o3.updated_at = new Date().toISOString();
    await wt(31000);
    const n0 = mock.calls.length;
    await vis('visible');
    await wt(2000);
    const calls = mock.calls.slice(n0).filter(c => c.includes('/rest/v1/orders'));
    check('[foco] al volver a la pestaña tras 31 s fuera se ve lo cambiado', await found('Cambio Mientras Estaba Fuera', 'o3'));
    check('[foco] … pidiendo solo lo cambiado y la cuenta, sin descargar todo', calls.some(c => c.includes('updated_at=gt.')) && calls.some(c => c.startsWith('HEAD /rest/v1/orders')) && !calls.some(c => c.includes('order=created_at')), calls.join(' | ').slice(0, 300));
    check('[carga y foco] sin errores en la página', errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  await b.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
