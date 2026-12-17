// Lector de documentos en el navegador con OCR (Tesseract en la propia página, sin servicios externos):
// una foto, una foto girada 90° y un PDF escaneado. Comprueba que la revisión propone el NIF, el CP y la empresa.
// PORT=8780 node e2e/t28-ocr-fotos.js
const path = require('path');
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const S = path.join(__dirname, '../samples');
let fails = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`OK ${name}`);
  else { fails++; console.log(`FAIL ${name} ${extra}`); }
};
const plain = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const CASES = [
  ['04-factura-foto.png', 'talleres martinez', 'A28765436', '28009'],
  ['05-factura-girada-90.jpg', 'talleres martinez', 'A28765436', '28009'],
  ['07-presupuesto-escaneado.pdf', 'clinica dental arenal', 'B29334455', '29001'],
];

(async () => {
  const b = await chromium.launch();
  for (const [file, empresa, nif, cp] of CASES) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', r => mock.handler(r));
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    // Peticiones a otros sitios desde que se elige el archivo (la letra de Google Fonts se carga con la app, no con el lector)
    let watching = false; const outside = [];
    p.on('request', r => {
      const u = new URL(r.url());
      if (watching && u.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname) && !u.hostname.endsWith('supabase.co') && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) outside.push(u.hostname);
    });
    const wt = ms => p.waitForTimeout(ms);
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(800);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2500);
    await p.goto(base + '/order-form', { waitUntil: 'networkidle' }); await wt(1800);
    const t0 = Date.now(); watching = true;
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByTestId('scan-document-btn').click()]);
    await fc.setFiles(path.join(S, file));
    const ok = await p.getByText('Revisar datos del documento').waitFor({ timeout: 240000 }).then(() => true).catch(() => false);
    const secs = ((Date.now() - t0) / 1000).toFixed(0);
    check(`[${file}] se lee y abre la revisión (${secs} s)`, ok);
    if (ok) {
      await wt(800);
      const t = plain(await p.evaluate(() => document.body.innerText + ' | ' + [...document.querySelectorAll('input,textarea')].map(i => i.value).join(' | ')));
      check(`[${file}] propone la empresa`, t.includes(empresa));
      check(`[${file}] propone el NIF ${nif}`, t.includes(nif.toLowerCase()), t.match(/nif[^|]{0,40}/)?.[0]);
      check(`[${file}] propone el CP ${cp}`, t.includes(cp));
    }
    check(`[${file}] sin llamadas a servicios externos`, outside.length === 0, [...new Set(outside)].join(', '));
    check(`[${file}] sin errores en la página`, errs.length === 0, errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FALLOS` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
