// Ficha del pedido (18/12/2026): en el móvil se ven los productos al abrir y cada producto va más limpio.
// Móvil y tablet: cabecera corta (referencia, fecha, estado, cliente, teléfono, email y total con su IVA), «Productos»
// antes que «Progreso del pedido». Cada producto: importe «sin IVA» y con IVA debajo, cifras en dos líneas y,
// sin fabricante ni nada apuntado, una sola línea. En ordenador la cabecera sigue como antes (con la fecha).
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
const plain = t => (t || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[390, 844, 'móvil'], [320, 640, 'móvil 320'], [844, 390, 'móvil horizontal'], [768, 1024, 'tablet'], [1440, 900, 'ordenador']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 768, hasTouch: w < 768 || h < 500 });
    const mock = createMock(); seed(mock.db);
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', mock.handler);
    await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const wt = ms => p.waitForTimeout(ms);
    await p.goto(base + '/', { waitUntil: 'networkidle' }); await wt(1000);
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test');
    await p.getByTestId('login-password').fill(PASSWORD);
    await p.getByTestId('login-submit').click(); await wt(2800);
    await p.goto(base + '/order-detail?orderId=o1', { waitUntil: 'networkidle' }); await wt(2800);
    const T = `[${tag} ${w}×${h}]`;
    const box = async id => p.getByTestId(id).first().evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; });

    // 1. Cabecera
    const hero = plain(await p.getByTestId('hero-card').innerText());
    check(`${T} cabecera: fecha del pedido debajo de la referencia`, /\d{2}\/\d{2}\/\d{4}/.test(plain(await p.getByTestId('hero-date').innerText())));
    check(`${T} cabecera: cliente, teléfono y email`, hero.includes('Construcciones García') && hero.includes('+34 912 345 678') && hero.includes('compras@empresa.es'), hero.slice(0, 160));
    check(`${T} cabecera: IVA junto al total`, plain(await p.getByTestId('vat-badge').innerText()) === 'Con IVA 21 %');
    if (w < 1024) {
      check(`${T} cabecera corta: sin dirección, sin nombres de productos y sin «N productos · M uds»`, !hero.includes('Calle Mayor') && !hero.includes('Motor eléctrico') && !/productos ·/.test(hero), hero);
      const prod = await box('item-row-0');
      const prog = await box('progress-card');
      check(`${T} «Productos» va antes que «Progreso del pedido»`, prod.top < prog.top, `${Math.round(prod.top)} / ${Math.round(prog.top)}`);
    } else {
      check(`${T} ordenador: la cabecera sigue con la dirección y los productos`, hero.includes('Calle Mayor') && hero.includes('Motor eléctrico'), hero.slice(0, 200));
    }
    if (w === 390) {
      // la barra de pestañas flota abajo (unos 75 px): el importe del primer producto se ve sin desplazar
      const t0 = await box('item-total-0');
      // con la letra de Windows, Android y Linux (Inter, más ancha) el nombre del cliente pasa a dos líneas: esa de más no cuenta
      const deMas = await p.evaluate(() => {
        const e = [...document.querySelectorAll('*')].filter(x => !x.children.length && x.textContent === 'Construcciones García S.A.').sort((a, b) => parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0];
        const alto = parseFloat(getComputedStyle(e).lineHeight); return Math.max(0, e.getBoundingClientRect().height - alto);
      });
      check(`${T} al abrir se ve el primer producto con su importe`, deMas < 40 && t0.bottom - deMas <= h - 80, `abajo en ${Math.round(t0.bottom)} de ${h}${deMas ? `, con ${Math.round(deMas)} del nombre en dos líneas` : ''}`);
    }

    // 2. Cada producto
    if (w < 1024) {
      const row = plain(await p.getByTestId('item-row-0').innerText());
      check(`${T} producto: importe «sin IVA» y debajo con IVA`, plain(await p.getByTestId('item-total-0').innerText()) === '912,00 € sin IVA' && row.includes('1103,52 € con IVA'), row.slice(0, 160));
      const figs = plain(await p.getByTestId('item-figs-0').innerText());
      check(`${T} producto: cifras en dos líneas sin perder ninguna`, ['2 × 456,00 € neto', 'dto. 5 %', 'IVA 21 %', 'Coste 640,00 €', '(320,00 € ud.)', 'Beneficio 272,00 €'].every(x => figs.includes(x)), figs);
    }
    const sup = await box('item-supbox-0');
    check(`${T} sin fabricante ni nada apuntado: una sola línea`, plain(await p.getByTestId('item-supbox-0').innerText()) === 'Sin fabricante' && sup.height <= 32, `${Math.round(sup.height)} px`);

    // 3. Nada se sale por los lados
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${T} nada se sale por la derecha`, over <= 1, `${over} px`);
    check(`${T} sin errores de la página`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `FALLAN ${fails}` : 'OK   todo bien');
  process.exit(fails ? 1 : 0);
})();
