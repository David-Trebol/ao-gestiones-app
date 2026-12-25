// Aspecto y colocación (21/12/2026): mismo ancho y misma rejilla en todas las pantallas, dos cabeceras (sección y detalle),
// «Nuevo pedido», «Nueva referencia» y «Nuevo fabricante», un solo «Leer documento», resumen bajo en el móvil tumbado,
// Papelera vacía con una sola explicación y tarjetas del editor con el mismo hueco por abajo.
// node e2e/t40-aspecto.js   (PORT o BASE). SIZES=390x844,1440x900
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const SIZES = (process.env.SIZES || '320x568,390x844,568x320,640x360,844x390,768x1024,1024x768,1440x900,1920x1080').split(',').map(s => s.split('x').map(Number));
// columnas de tarjetas en Referencias y Fabricantes
const COLS = { 320: 1, 390: 1, 568: 1, 640: 1, 667: 2, 768: 2, 844: 2, 1024: 2, 1440: 3, 1920: 4 };
let fails = 0; const salida = [];

const una = async (b, [w, h]) => {
  const tag = `${w}×${h}`, movil = w < 768 || h < 500, bajo = h < 500;
  const check = (name, ok, extra = '') => { salida.push(`${ok ? 'OK  ' : 'FAIL'} [${tag}] ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++; };
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: movil, hasTouch: movil, reducedMotion: 'reduce' });
  const mock = createMock(); const db = mock.db; seed(db);
  for (let i = 1; i < 10; i++) db.suppliers.push({ id: 's' + i, name: `Fabricante ${i}`, contact: i % 2 ? 'Luis' : '', phone: i % 3 ? '' : '+34 911 222 333', email: '', notes: '', created_at: '2026-01-02' });
  for (let i = 4; i < 10; i++) db.manufacturers.push({ ...db.manufacturers[0], id: 'm' + i, name: `Referencia ${i}`, code: `RF${i}` });
  const o1 = db.orders.find(o => o.id === 'o1');
  o1.items[0] = { ...o1.items[0], supplier_id: 's1', supplier_name: 'Fabricante 1', supplier_log: [{ id: 'e1', type: 'payment_pending', date: '2026-11-20', note: '', created_at: '2026-11-20T10:00:00Z' }] };
  const borrado = JSON.parse(JSON.stringify(db.orders.find(o => o.id === 'o3')));
  db.order_history.push({ id: 900, order_id: 'z1', action: 'delete', snapshot: { ...borrado, id: 'z1' }, changed_at: '2026-12-10T10:00:00Z', changed_by_name: 'David' });
  // con `espera`, el servidor tarda en guardar; `envios` apunta lo que se le manda guardar
  let espera = 0; const envios = [];
  await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', async r => { const q = r.request(); if (/rest\/v1/.test(q.url()) && !['GET', 'HEAD', 'OPTIONS'].includes(q.method())) { envios.push(`${q.method()} ${new URL(q.url()).pathname.split('/').pop()}`); if (espera) await new Promise(f => setTimeout(f, espera)); } return mock.handler(r); });
  await ctx.route('wss://**', r => r.abort());
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const wt = ms => p.waitForTimeout(ms);
  const ir = async (u, espera) => { await p.goto(base + u, { waitUntil: 'load' }); await p.locator(espera).filter({ visible: true }).first().waitFor({ timeout: 10000 }); await wt(450); };
  const id = t => p.getByTestId(t).filter({ visible: true }).first();
  // lo que se ve de cada elemento (las pantallas de debajo siguen montadas, ocultas)
  const mide = sel => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[aria-hidden="true"]'); }).map(e => {
    const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), dcha: Math.round(r.right), abajo: Math.round(r.bottom), w: Math.round(r.width), letra: getComputedStyle(e).fontSize, txt: e.innerText || '', aria: e.getAttribute('aria-label') || '' };
  }), sel);
  const ruta = () => new URL(p.url()).pathname;
  // La barra que aparece al bajar, mientras está escondida, no puede tapar los botones de debajo: se prueba punto a punto
  const tapados = ids => p.evaluate(ts => ts.map(t => {
    const e = [...document.querySelectorAll(`[data-testid="${t}"]`)].find(x => x.getBoundingClientRect().width > 0 && !x.closest('[aria-hidden="true"]')); if (!e) return `${t} no está`;
    const r = e.getBoundingClientRect(); let mal = 0;
    for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const x = document.elementFromPoint(r.left + r.width * i / 12, r.top + r.height * j / 12); if (x && x !== e && !e.contains(x) && !x.contains(e)) mal++; }
    return mal ? `${t} ${Math.round(100 * mal / 121)} %` : '';
  }).filter(Boolean), ids);

  await p.goto(base + '/', { waitUntil: 'load' });
  await p.getByTestId('login-username').fill('admin@ao-gestiones.test'); await p.getByTestId('login-password').fill(PASSWORD); await p.getByTestId('login-submit').click();
  await p.getByTestId('counter-pending').waitFor(); await wt(500);

  // 1. Las seis pestañas: el mismo título (letra y margen) y el mismo ancho
  const cab = {};
  for (const [k, u] of [['Pedidos', '/'], ['Referencias', '/manufacturers'], ['Fabricantes', '/suppliers'], ['Gráficos', '/graficos'], ['Ajustes', '/settings'], ['Buscador', '/buscador']]) {
    await ir(u, '[role="heading"]');
    cab[k] = await p.evaluate(() => {
      const t = [...document.querySelectorAll('[role="heading"]')].find(e => e.getBoundingClientRect().width > 0 && !e.closest('[aria-hidden="true"]'));
      const caja = t.parentElement.parentElement.getBoundingClientRect();
      return { letra: getComputedStyle(t).fontSize, x: Math.round(t.getBoundingClientRect().left), izda: Math.round(caja.left), dcha: Math.round(caja.right), lineas: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) };
    });
    if (k === 'Referencias' || k === 'Fabricantes') {
      // 2. Tarjetas: las columnas que tocan, todas iguales y hasta el borde derecho
      const tarj = await mide(k === 'Referencias' ? '[data-testid^="edit-manufacturer-"]' : '[data-testid^="supplier-card-"]');
      const cols = new Set(tarj.map(t => t.x)).size, anchos = [...new Set(tarj.map(t => t.w))], fin = Math.max(...tarj.map(t => t.dcha));
      check(`${k}: ${COLS[w]} columna${COLS[w] > 1 ? 's' : ''} iguales, de borde a borde`, cols === COLS[w] && anchos.length === 1 && cab[k].dcha - fin <= cols && tarj[0].x === cab[k].izda, `${cols} · ${anchos.join('/')} px · hasta ${fin} de ${cab[k].dcha}`);
    }
  }
  const v = Object.values(cab), igual = f => new Set(v.map(f)).size === 1;
  check('las seis pestañas empiezan y acaban en el mismo sitio', igual(c => c.izda) && igual(c => c.dcha) && igual(c => c.x), v.map(c => `${c.izda}–${c.dcha}`).join(' '));
  // a 320 px, «Referencias» y «Fabricantes» llevan el botón al lado y su título es un poco menor
  check('las seis llevan el título del mismo tamaño y en una línea', (w < 375 || igual(c => c.letra)) && v.every(c => c.lineas === 1), v.map(c => `${c.letra}·${c.lineas}`).join(' '));

  // 3. Crear se llama igual en todas partes
  const nombre = async (t, largo) => { const [e] = await mide(`[data-testid="${t}"]`); return !!e && e.aria === largo && (e.txt.trim() === (w < 600 ? largo.split(' ')[0] : largo) || (!e.txt.trim() && t === 'nav-new-order')); };
  await ir('/manufacturers', '[data-testid="create-manufacturer-btn"]'); check('«Nueva referencia»', await nombre('create-manufacturer-btn', 'Nueva referencia'));
  await id('create-manufacturer-btn').click(); await wt(500);
  const ventana = () => p.evaluate(() => { const d = [...document.querySelectorAll('[aria-modal="true"], [role="dialog"]')].pop(); return d ? d.innerText : ''; });
  let tv = await ventana(); check('su ventana: «Nueva referencia», «Cancelar» y «Crear»', /Nueva referencia/.test(tv) && /Cancelar/.test(tv) && /Crear/.test(tv), tv.replace(/\n+/g, ' | '));
  const campo = await p.getByTestId('create-code-input').boundingBox(), boton = await p.getByText('Crear', { exact: true }).last().boundingBox();
  check('… y cabe entera', campo.y + campo.height <= boton.y && boton.y + boton.height <= h, `casilla hasta ${Math.round(campo.y + campo.height)}, botón en ${Math.round(boton.y)}`);
  await ir('/manufacturers', '[data-testid="manufacturer-menu-m1"]'); await id('manufacturer-menu-m1').click(); await wt(300); await p.getByText('Editar nombre y código', { exact: true }).last().click(); await wt(500);
  tv = await ventana(); check('al editar: «Editar referencia» y «Guardar»', /Editar referencia/.test(tv) && /Guardar/.test(tv) && !/Actualizar/.test(tv));
  await ir('/suppliers', '[data-testid="create-supplier-btn"]'); check('«Nuevo fabricante»', await nombre('create-supplier-btn', 'Nuevo fabricante'));
  await id('create-supplier-btn').click(); await wt(500); tv = await ventana(); check('su ventana: «Nuevo fabricante» y «Crear»', /Nuevo fabricante/.test(tv) && /Crear/.test(tv) && !/Añadir/.test(tv));
  if (w === 844) { const nt = await p.getByTestId('supplier-notes-input').boundingBox(), cr = await p.getByTestId('supplier-save-btn').boundingBox(); check('… con el móvil tumbado, sus cinco casillas caben sin bajar', nt.y + nt.height <= cr.y, `«Notas» hasta ${Math.round(nt.y + nt.height)}, botón en ${Math.round(cr.y)}`); }
  // Con la conexión lenta, pulsar dos veces no guarda dos veces: ni al asignar años ni al crear uno
  const dosVeces = async t => { const n = envios.length; espera = 700; await p.evaluate(x => { const e = [...document.querySelectorAll('[role="button"]')].filter(b => b.textContent.trim() === x).pop(); e.click(); e.click(); }, t); await wt(1700); espera = 0; return envios.slice(n); };
  await ir('/manufacturers', '[data-testid="manufacturer-menu-m1"]'); await id('manufacturer-menu-m1').click(); await wt(300); await p.getByText('Asignar años', { exact: true }).last().click(); await wt(500);
  let env = await dosVeces('Guardar'); check('«Asignar años»: dos pulsaciones guardan una vez y se cierra', env.filter(x => /manufacturers/.test(x)).length === 1 && !/Asignar años/.test(await ventana()), env.join(', '));
  await ir('/', '[data-testid="counter-pending"]'); await id('home-mode-carpetas').click(); await wt(400); await p.getByText('Nuevo año', { exact: true }).filter({ visible: true }).first().click(); await wt(500); await p.getByTestId('year-input').fill('2031');
  env = await dosVeces('Crear'); check('«Nuevo año»: dos pulsaciones lo crean una vez y se cierra', env.filter(x => /years/.test(x)).length === 1 && db.years.some(y => y.year === 2031) && (await p.getByTestId('year-input').count()) === 0, env.join(', '));
  await id('home-mode-lista').click(); await wt(300);
  await ir('/', '[data-testid="counter-pending"]'); check('«Nuevo pedido»', await nombre(w < 768 ? 'header-new-order' : 'nav-new-order', 'Nuevo pedido'));

  // 4. Móvil tumbado: el primer pedido (cliente, estado y referencia) se ve sin bajar, y los avisos filtran
  if (bajo) {
    const tarjeta = '[data-testid^="order-card-"]'; const [t] = await mide(tarjeta); const [r] = await mide('[data-testid^="order-ref-"]');
    // en 844 px se ve entero lo principal; desde 640, al menos que empieza la lista (en 568 × 320 no cabe)
    if (w >= 768) check('el primer pedido se ve sin bajar', !!t && t.y < 280 && r.abajo <= h, `tarjeta en ${t?.y}, referencia hasta ${r?.abajo} de ${h}`);
    else if (w >= 640) check('los contadores, los avisos y los filtros dejan ver que empieza la lista', !!t && t.y < h, `tarjeta en ${t?.y} de ${h}`);
    const todos = (await mide(tarjeta)).length;
    for (const k of ['incidents', 'attention']) {
      const n = Number((await mide(`[data-testid="filter-${k}"]`))[0]?.txt.match(/\d+/)?.[0]);
      await id(`filter-${k}`).click(); await wt(500); const con = (await mide(tarjeta)).length; const puesto = await id(`filter-${k}`).getAttribute('aria-pressed');
      await id(`filter-${k}`).click(); await wt(500);
      check(`«${k === 'incidents' ? 'incidencias por resolver' : 'requieren atención'}» filtra la lista y, al volver a pulsar, la deja como estaba`, n > 0 && con === n && puesto === 'true' && (await mide(tarjeta)).length === todos, `${todos} → ${con}`);
    }
  }

  // … también con otro filtro puesto (la incidencia es de 2026 y se está mirando 2025)
  if (bajo) {
    await p.getByRole('button', { name: 'Año. Cambiar' }).click(); await wt(500); await p.getByText('2025', { exact: true }).last().click(); await wt(600);
    await id('filter-incidents').click(); await wt(500); check('con el año 2025 puesto, «incidencias por resolver» enseña la de 2026', (await mide('[data-testid^="order-card-"]')).length === 1);
  }

  // 5. Ficha: referencia, fecha y estado arriba
  await ir('/order-detail?orderId=o1', '[data-testid="detail-back"]');
  const arriba = await p.evaluate(H => { const v = []; const wk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (wk.nextNode()) { const e = wk.currentNode.parentElement, r = e.getBoundingClientRect(); if (r.width && r.top >= 0 && r.bottom <= H / 2 + 4 && !e.closest('[aria-hidden="true"]')) v.push(wk.currentNode.textContent); } return v.join(' '); }, h);
  let tp = await tapados(['detail-back', 'edit-order-btn']); check('en la ficha, nada tapa «volver» ni «Editar»', tp.length === 0, tp.join(', '));
  check('la ficha enseña arriba la referencia, la fecha y el estado', /PO-O1/.test(arriba) && /\d{2}\/\d{2}\/2026/.test(arriba) && /Entregado/.test(arriba));

  // 6. Editor: un solo sitio para leer un documento y todas las tarjetas con el mismo hueco por abajo
  for (const [k, u] of [['pedido nuevo', '/order-form'], ['al editar', '/order-form?editOrderId=o1']]) {
    await ir(u, '[data-testid="submit-order-btn"]'); await wt(500);
    const leer = (await mide('[role="button"]')).filter(e => /leer (datos de un )?documento|rellenar desde/i.test(`${e.txt} ${e.aria}`)).length;
    check(`${k}: un solo «Leer documento»`, leer === 1, String(leer));
    const huecos = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="section-"]')].filter(e => !/toggle|focused/.test(e.dataset.testid)).map(card => {
      const R = card.getBoundingClientRect(); let max = 0;
      for (const e of card.querySelectorAll('*')) {
        const c = getComputedStyle(e), q = e.getBoundingClientRect(); if (q.width <= 1 || q.height <= 1 || c.visibility === 'hidden') continue;
        if (!/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(c.backgroundColor) || parseFloat(c.borderBottomWidth) > 0 || (!e.childElementCount && e.textContent.trim())) max = Math.max(max, q.bottom);
      }
      return [card.dataset.testid.slice(8), Math.round(R.bottom - max)];
    }));
    check(`${k}: ninguna tarjeta acaba pegada a su contenido`, huecos.length >= 7 && huecos.every(([, n]) => n >= 16), huecos.filter(([, n]) => n < 16).map(x => x.join(' ')).join(', '));
  }

  // … y si no se puede leer, el aviso (que sale arriba) queda a la vista aunque el botón esté más abajo
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), id('files-read').click()]);
  await fc.setFiles({ name: 'roto.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 roto') });
  await id('scan-error').waitFor({ timeout: 20000 }); await wt(700); const [er] = await mide('[data-testid="scan-error"]');
  check('un documento que no se puede leer: el aviso queda a la vista', er.y >= 0 && er.abajo <= h, `de ${er.y} a ${er.abajo} de ${h}`);

  // 7. Papelera: la misma cabecera que una carpeta, «‹ Ajustes» siempre vuelve y, vacía, una sola explicación centrada
  await ir('/pedidos/2026', '[data-testid="carpeta-titulo"]'); const [cv] = await mide('[data-testid="carpeta-volver"]'), [ct] = await mide('[data-testid="carpeta-titulo"]');
  tp = await tapados(['carpeta-volver']); check('en las carpetas, nada tapa «volver»', tp.length === 0, tp.join(', '));
  await ir('/settings/papelera', '[data-testid="trash-row-z1"]'); tp = await tapados(['papelera-volver']); check('en la Papelera, nada tapa «volver»', tp.length === 0, tp.join(', ')); const [pv] = await mide('[data-testid="papelera-volver"]'), [pt] = await mide('[data-testid="papelera-titulo"]');
  check('Papelera y carpetas: la misma cabecera', pv.x === cv.x && pv.y === cv.y && pt.x === ct.x && pt.letra === ct.letra && pv.txt.trim() === 'Ajustes', `${pv.x},${pv.y} ${pt.letra} / ${cv.x},${cv.y} ${ct.letra}`);
  check('con pedidos, explica cómo se recuperan', (await mide('[data-testid="papelera-subtitulo"]')).length === 1);
  await id('papelera-volver').click(); await wt(900); check('abierta por su enlace, «‹ Ajustes» lleva a Ajustes', ruta() === '/settings' && (await mide('[data-testid="trash-btn"]')).length === 1, ruta());
  await id('trash-btn').click(); await id('papelera-volver').waitFor(); await wt(600); await id('papelera-volver').click(); await wt(900); check('desde Ajustes, también', ruta() === '/settings', ruta());
  await id('trash-btn').click(); await id('papelera-volver').waitFor(); await wt(600); await p.goBack(); await wt(900); check('… y «atrás» del navegador', ruta() === '/settings' && (await mide('[data-testid="trash-btn"]')).length === 1, ruta());
  db.order_history.length = 0; await ir('/settings/papelera', '[data-testid="trash-empty"]');
  const [caja] = await mide('[data-testid="trash-empty"]');
  const textos = await p.evaluate(() => { const c = document.querySelector('[data-testid="trash-empty"]'); return [...c.querySelectorAll('div[dir]')].filter(e => e.textContent.trim()).map(e => { const r = e.getBoundingClientRect(); return { centro: r.left + r.width / 2, abajo: r.bottom, alin: getComputedStyle(e).textAlign }; }); });
  check('vacía: una sola explicación, centrada', (await mide('[data-testid="papelera-subtitulo"]')).length === 0 && textos.length === 2 && textos.every(t => t.alin === 'center' && Math.abs(t.centro - (caja.x + caja.w / 2)) <= 1));
  check('… que se lee sin bajar', textos.every(t => t.abajo <= h), `hasta ${Math.round(textos[1]?.abajo)} de ${h}`);
  check('sin errores de la página', errs.length === 0, errs.join(' | ').slice(0, 200));
  await ctx.close();
};

(async () => {
  const b = await chromium.launch();
  await Promise.all(SIZES.map(t => una(b, t).catch(e => { fails++; salida.push(`FAIL [${t.join('×')}] se ha parado — ${e.message.split('\n').slice(0, 4).join(' ').slice(0, 260)}`); })));
  await b.close();
  console.log(salida.sort((x, y) => x.slice(5).localeCompare(y.slice(5), 'es', { numeric: true })).join('\n'));
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
