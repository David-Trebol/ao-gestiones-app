// Accesibilidad (21/12/2026): en todas las pantallas, formularios, menús y avisos, en claro y en oscuro:
//  - ninguna letra de menos de 12 px (en el móvil, casillas de 16 px o más para que el iPhone no amplíe la página);
//  - contraste de los textos, de lo escrito y de los ejemplos de las casillas de 4,5:1 (3:1 en letra grande);
//  - zona de toque de 44 × 44 px o más en botones, enlaces, casillas y opciones (cuenta la ampliada con `zona()`);
//  - las zonas ampliadas responden hasta la punta y no le quitan el toque al botón de al lado (se toca de verdad);
//  - ningún control sin nombre para los lectores de pantalla.
// Además: «Enter» guarda en Referencias y Fabricantes, y la pantalla de error usa el tema con los detalles plegados.
// node e2e/t39-accesibilidad.js   (PORT o BASE). SIZES=390x844,1440x900 · TEMAS=claro,oscuro · POOL=7 · VER=1 enseña también los iconos de menos de 3:1
const path = require('path');
const { chromium } = require('playwright');
const { createMock, PASSWORD } = require('./mock');
const { seed, seedFicha } = require('./seed');
const base = process.env.BASE || `http://localhost:${process.env.PORT || 8780}`;
const OUT = path.join(__dirname, '..', 'out');
const TEMAS = (process.env.TEMAS || 'claro,oscuro').split(',');
const SIZES = (process.env.SIZES || '390x844,1440x900,320x568,844x390,768x1024').split(',').map(s => s.split('x').map(Number));
// sin SIZES: móvil y ordenador en los dos modos; los demás tamaños, en claro
const TURNOS = SIZES.flatMap(([w, h]) => TEMAS.filter(t => process.env.SIZES || t === 'claro' || w === 390 || w === 1440).map(t => [w, h, t]));

const results = [];
const check = (n, ok, x = '') => results.push((ok ? 'OK  ' : 'FAIL') + ' ' + n + (x ? ' — ' + x : ''));

const medir = ({ tactil, quieto }) => {
  const vis = e => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const c = getComputedStyle(n); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05 || n.getAttribute('aria-hidden') === 'true') return false; } return true; };
  const rgba = s => { const m = s.match(/[\d.]+/g); return m ? [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]] : [0, 0, 0, 0]; };
  const sobre = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => v / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const lienzo = rgba(getComputedStyle(document.body).backgroundColor);
  // color de fondo real de un elemento: suma las capas translúcidas que tiene debajo (null si hay una imagen o un degradado)
  const fondo = e => { const pila = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const c = getComputedStyle(n); const b = rgba(c.backgroundColor); if (b[3] > 0) { pila.push(b); if (b[3] >= .999) break; } if (c.backgroundImage.includes('gradient') || n.tagName === 'IMG') return null; } let x = pila.length && pila[pila.length - 1][3] >= .999 ? pila.pop() : lienzo[3] ? lienzo : [245, 245, 247, 1]; while (pila.length) x = sobre(pila.pop(), x); return x; };
  const opacidad = e => { let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o; };
  const id = e => { for (let n = e; n && n.nodeType === 1; n = n.parentElement) if (n.dataset && n.dataset.testid) return n.dataset.testid; return ''; };
  const out = { letra: [], contraste: [], toque: [], roba: [], nombre: [], icono: [] };
  const tocables = [], zonas = new Map();
  const modal = [...document.querySelectorAll('[aria-modal="true"]')].filter(vis).pop();
  for (const e of (modal || document.body).querySelectorAll('*')) {
    if (!vis(e)) continue;
    const st = getComputedStyle(e);
    const apagado = !!e.closest('[aria-disabled="true"],[disabled]');
    const txt = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    const px = parseFloat(st.fontSize);
    if (txt) {
      if (px < 12) out.letra.push([px, txt.slice(0, 40), id(e)]);
      const b = fondo(e);
      if (b && !apagado) { const f = rgba(st.color); const k = contraste(sobre([f[0], f[1], f[2], f[3] * opacidad(e)], b), b); if (k < (px >= 24 || (px >= 18.66 && +st.fontWeight >= 700) ? 3 : 4.5)) out.contraste.push([+k.toFixed(2), txt.slice(0, 40), id(e)]); }
    }
    const campo = (e.tagName === 'INPUT' && !['checkbox', 'file'].includes(e.type) && e.getAttribute('role') !== 'switch') || e.tagName === 'TEXTAREA';
    if (campo) {
      if (px < (tactil ? 16 : 12)) out.letra.push([px, 'casilla: ' + (e.placeholder || e.getAttribute('aria-label') || ''), id(e)]);
      const b = fondo(e); // lo escrito o, si está vacía, el ejemplo
      if (b && (e.value || e.placeholder) && !apagado) { const k = contraste(sobre(rgba((e.value ? st : getComputedStyle(e, '::placeholder')).color), b), b); if (k < 4.5) out.contraste.push([+k.toFixed(2), (e.value ? 'escrito: ' + e.value : 'ejemplo: ' + e.placeholder).slice(0, 40), id(e)]); }
    }
    if (e.tagName === 'svg' && !apagado) { const s = e.getAttribute('stroke'); if (s && /rgb|#/.test(s)) { const t = document.createElement('i'); t.style.color = s; document.body.appendChild(t); const f = rgba(getComputedStyle(t).color); t.remove(); const b = fondo(e); if (b) { const k = contraste(sobre([f[0], f[1], f[2], f[3] * opacidad(e)], b), b); if (k < 3) out.icono.push([+k.toFixed(2), s, id(e)]); } } }
    const rol = e.getAttribute('role');
    if ((['button', 'link', 'tab', 'checkbox', 'switch', 'radio', 'menuitem', 'option', 'combobox'].includes(rol) || ['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) || e.getAttribute('tabindex') === '0') && !e.closest('[inert]')) {
      const r = e.getBoundingClientRect();
      // lo que sobresale la zona ampliada: la capa se coloca desde dentro del borde, así que el borde se descuenta
      const q = getComputedStyle(e, '::after');
      const mas = (v, borde) => (q.content === 'none' || q.position !== 'absolute' || v === 'auto' ? 0 : Math.max(0, -parseFloat(v) - parseFloat(borde)));
      const z = { l: mas(q.left, st.borderLeftWidth), r: mas(q.right, st.borderRightWidth), t: mas(q.top, st.borderTopWidth), b: mas(q.bottom, st.borderBottomWidth) };
      const w = r.width + z.l + z.r, h = r.height + z.t + z.b;
      tocables.push(e); zonas.set(e, z);
      if (w < 43.5 || h < 43.5) out.toque.push([`${Math.round(w)}×${Math.round(h)}`, (e.getAttribute('aria-label') || e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40), id(e)]);
      const etiqueta = (e.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => (i && document.getElementById(i)?.innerText) || '').join(' ');
      if (!(e.getAttribute('aria-label') || etiqueta || e.innerText || e.placeholder || e.title || '').trim() && e.type !== 'file') out.nombre.push([id(e), rol || e.tagName.toLowerCase()]);
    }
  }
  // y ahora se tocan de verdad los que tienen la zona ampliada o la tienen cerca
  const con = tocables.filter(e => e.dataset.zy || e.getAttribute('role') === 'switch');
  const cerca = (a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return p.left - 13 < q.right && p.right + 13 > q.left && p.top - 13 < q.bottom && p.bottom + 13 > q.top; };
  const nombre = e => (e.getAttribute('aria-label') || e.innerText || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 30);
  const responde = (e, x, y) => { const h = document.elementFromPoint(x, y); return h && (e === h || e.contains(h) || h.contains(e)); };
  for (const e of tocables) {
    const amplia = con.includes(e);
    if (quieto && !amplia) continue; // con la barra fija puesta no se mueve la página: solo se tocan sus botones
    if (!amplia && !con.some(z => z !== e && !z.contains(e) && !e.contains(z) && cerca(z, e))) continue;
    const antes = []; for (let n = e.parentElement; n; n = n.parentElement) if (n.scrollHeight > n.clientHeight || n.scrollWidth > n.clientWidth) antes.push([n, n.scrollTop, n.scrollLeft]);
    if (!quieto) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = e.getBoundingClientRect(), z = zonas.get(e), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    // dentro de su dibujo (centro y bordes) tiene que responder él, no la zona ampliada del de al lado
    if (!quieto) for (const [x, y] of [[cx, cy], [cx, r.top + 2], [cx, r.bottom - 2], [r.left + 2, cy], [r.right - 2, cy]]) {
      const otro = tocables.find(t => t !== e && !t.contains(e) && !e.contains(t) && t.contains(document.elementFromPoint(x, y)));
      if (!otro) continue;
      const o = otro.getBoundingClientRect(); // con el punto dentro del dibujo del otro, es una barra que tapa, no su zona
      if (x < o.left || x > o.right || y < o.top || y > o.bottom) { out.roba.push([nombre(otro), 'pisa a', nombre(e), id(e)]); break; }
    }
    // y en la punta de su zona ampliada también: que no la recorte ni la tape nada
    if (amplia && responde(e, cx, cy)) for (const [x, y, lado] of [[cx, r.top - z.t + 1, 'arriba'], [cx, r.bottom + z.b - 1, 'abajo'], [r.left - z.l + 1, cy, 'izquierda'], [r.right + z.r - 1, cy, 'derecha']]) {
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight || responde(e, x, y)) continue;
      out.roba.push(['no responde ' + lado, nombre(e), id(e)]); break;
    }
    for (const [n, t, l] of antes) { n.scrollTop = t; n.scrollLeft = l; }
  }
  return out;
};

(async () => {
  const b = await chromium.launch();
  const hoja = await b.newPage(); await hoja.setContent('<html><body><h2>OFERTA Nº OF-123</h2></body></html>'); const pdfBuf = await hoja.pdf({ format: 'A4' }); await hoja.close();
  const fallos = new Map(); const medidas = new Set(); const sin = [];
  const una = async ([w, h, tema]) => {
    const movil = w < 768 || h < 500; const tag = `${w}×${h}${tema === 'oscuro' ? ' oscuro' : ''}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: movil, hasTouch: movil, reducedMotion: 'reduce' });
    if (tema === 'oscuro') await ctx.addInitScript(() => localStorage.setItem('@ao_theme_mode', 'dark'));
    const mock = createMock(); seed(mock.db); seedFicha(mock.db, pdfBuf);
    const [s1] = mock.db.suppliers; Object.assign(s1, { phone: '+34 911 222 333', email: 'pedidos@fabricante.test', notes: 'Portes incluidos' });
    for (let i = 2; i < 9; i++) mock.db.suppliers.push({ id: 's' + i, name: `Fabricante ${i}`, contact: '', phone: '', email: '', notes: '', created_at: '2026-01-02' }); // con siete o más, el selector lleva buscador
    const o1 = mock.db.orders.find(o => o.id === 'o1');
    Object.assign(o1.customer, { telefono_1: '+34 968 000 111', telefono_2: '+34 600 000 222', email: 'compras@cliente.test' });
    o1.items[0].supplier_log.push({ id: 'l4', type: 'paid', date: '2026-12-01', created_at: '2026-12-01T09:00:00Z' }, { id: 'l5', type: 'other', date: '2026-12-02', note: 'Llamada', created_at: '2026-12-02T09:00:00Z' });
    // la Papelera sale del historial: un pedido borrado que ya no está en la lista
    mock.db.order_history.push({ id: 900, order_id: 'o9', action: 'delete', snapshot: { ...JSON.parse(JSON.stringify(mock.db.orders.find(o => o.id === 'o4'))), id: 'o9', reference_number: 'PO-O9 (2025)' }, changed_by: 'u1', changed_by_name: 'David', changed_at: '2026-12-10T10:00:00Z' });
    // guardar tarda (como con mala conexión) y se cuenta cuántas veces se manda
    let espera = 0; const guardados = t => mock.calls.filter(c => new RegExp(`^(POST|PATCH) /rest/v1/${t}\\b`).test(c)).length;
    await ctx.route('https://ixsosbtieclihoizmszq.supabase.co/**', async r => { if (espera && /^(POST|PATCH)$/.test(r.request().method())) await new Promise(f => setTimeout(f, espera)); return mock.handler(r); }); await ctx.route('wss://**', r => r.abort());
    const p = await ctx.newPage(); const w8 = ms => p.waitForTimeout(ms);
    const m = async pant => {
      medidas.add(pant);
      const r = await p.evaluate(medir, { tactil: movil, quieto: /al bajar/.test(pant) });
      for (const k of Object.keys(r)) for (const f of r[k]) { const c = k + '|' + JSON.stringify(f); if (!fallos.has(c)) fallos.set(c, { k, f, en: [] }); fallos.get(c).en.push(`${pant} ${tag}`); }
    };
    // abre una dirección, espera a algo que solo está en esa pantalla, la mide y va haciendo pasos; cada uno se mide
    // detrás ('-' delante del nombre: paso sin medir)
    const SENAL = [['/pedidos/', '[data-testid="carpeta-titulo"]'], ['/order-detail', '[data-testid="products-card"], [data-testid="detail-back"]'], ['/order-form?edit', '[data-testid="product-name-0"]'], ['/order-form', '[data-testid="manufacturer-select"]'], ['/manufacturers', '[data-testid="manufacturer-menu-m1"]'], ['/suppliers', '[data-testid^="supplier-menu-"]'], ['/graficos', '[data-testid="evolution"], [data-testid="chart-evolution"]'], ['/buscador?q=zzzz', '[data-testid="search-empty"]'], ['/buscador?q', '[data-testid^="search-group-"]'], ['/buscador', '[data-testid="search-intro"], [data-testid="search-examples"]'], ['/settings/papelera', '[data-testid^="trash-row-"]'], ['/settings', '[data-testid="app-version"]'], ['/no-existe', '[data-testid="not-found"]'], ['/', '[data-testid="counter-pending"]']];
    const abre = async ruta => { await p.goto(base + ruta, { waitUntil: 'load' }); await p.locator(SENAL.find(([r]) => ruta.startsWith(r))[1]).locator('visible=true').first().waitFor({ timeout: 15000 }); await w8(700); };
    const ir = async (ruta, pant, pasos = []) => {
      try { await abre(ruta); } catch (e) { sin.push(`${pant || ruta} ${tag}: no se ha abierto`); return; }
      if (pant) await m(pant);
      for (const [n, f] of pasos) { try { await f(); await w8(450); if (!n.startsWith('-')) await m(n); } catch (e) { sin.push(`${n} ${tag}: ${e.message.split('\n')[0].slice(0, 90)}`); return; } }
    };
    const toca = s => p.locator(s).first().click({ timeout: 4000 });
    const id = t => toca(`[data-testid="${t}"]`);
    const texto = t => p.getByText(t, { exact: true }).first().click({ timeout: 4000 });
    const baja = ancla => p.evaluate(a => { let e = document.querySelector(`[data-testid="${a}"]`); while (e && !(e.scrollHeight > e.clientHeight + 5 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement; if (e) e.scrollTop = 700; }, ancla);

    await p.goto(base + '/', { waitUntil: 'load' }); await w8(900); await m('entrada');
    await p.getByTestId('login-username').fill('admin@ao-gestiones.test'); await p.getByTestId('login-password').fill('otra'); await p.getByTestId('login-submit').click(); await w8(700); await m('entrada·contraseña mala');
    await p.getByTestId('login-password').fill(PASSWORD); await p.getByTestId('login-submit').click(); await p.getByTestId('counter-pending').waitFor({ timeout: 15000 }); await w8(900);
    await m('pedidos');
    try { await id('counter-delivered'); await w8(400); await m('pedidos·estado elegido'); await id('counter-delivered'); } catch (e) { sin.push(`pedidos·estado ${tag}`); }
    await ir('/', '', [['hoy', () => id('home-mode-hoy')], ['carpetas', async () => { await id('home-mode-carpetas'); await p.locator('[data-testid^="year-folder-"]').first().waitFor({ timeout: 5000 }); }]]);
    await ir('/pedidos/2026/ACM', 'carpeta de una referencia', [['carpeta al bajar', () => baja('carpeta-titulo')]]);
    await ir('/order-detail?orderId=o1', 'ficha', [['ficha·historial', () => id('history-card-toggle')], ['ficha·al bajar', () => baja('detail-back')], ['ficha·archivo', () => toca('[data-testid^="file-view-"]')]]);
    await ir('/order-detail?orderId=o5', 'ficha cancelada');
    await ir('/order-form?editOrderId=o1', 'editor', [
      ['editor·añadir apunte', () => id('edit-item-log-add-0')],
      ...['received', 'payment_pending', 'paid', 'other'].map(t => [`editor·apunte ${t}`, () => id(`edit-item-log-type-0-${t}`)]),
      ['editor·estado de todos', () => id('edit-items-status-all')],
    ]);
    await ir('/order-form?editOrderId=o1', '', [['editor·fabricante', () => id('edit-item-supplier-0')], ['editor·fabricante nuevo', () => texto('+ Nuevo fabricante…')]]);
    await ir('/order-form?editOrderId=o1', '', [['editor·tipo de archivo', () => toca('[data-testid^="file-kind-"]')]]);
    if (w >= 1440) await ir('/order-form?editOrderId=o1', '', [['editor·documento oculto', () => toca('[data-testid="files-panel"] [aria-label^="Ocultar"]')]]);
    await ir('/order-form?editOrderId=o1', '', [['-cambio', async () => { await p.getByTestId('product-name-0').fill('Motor cambiado'); }], ['editor·revisar cambios', () => p.locator('[data-testid="submit-order-btn"]:visible').last().click({ timeout: 4000 })]]);
    await ir('/order-form?editOrderId=o1', '', [['editor·aviso de eliminar', () => id('delete-order-btn')]]);
    await ir('/order-form', 'nuevo', [['nuevo·referencias', () => id('manufacturer-select')], ['nuevo·con referencia', () => p.getByRole('menuitem').first().click({ timeout: 4000 })], ['nuevo·con errores', () => p.locator('[data-testid="submit-order-btn"]:visible').last().click({ timeout: 4000 })]]);
    await ir('/manufacturers', 'referencias', [['referencias·menú', () => toca('[data-testid^="manufacturer-menu-"]')], ['referencias·años', () => texto('Asignar años')]]);
    await ir('/manufacturers', '', [['referencias·crear', () => id('create-manufacturer-btn')]]);
    await ir('/suppliers', 'fabricantes', [['fabricantes·menú', () => toca('[data-testid^="supplier-menu-"]')], ['fabricantes·editar', () => texto('Editar datos')]]);
    await ir('/suppliers', '', [['fabricantes·pendiente', () => p.getByTestId('suppliers-vista').getByText(/^Pendiente/).click({ timeout: 4000 })]]);
    await ir('/suppliers', '', [['fabricantes·abierto', () => toca('[data-testid^="supplier-toggle-"]')]]);
    await ir('/graficos', 'gráficos', [['gráficos·tabla', () => toca('[data-testid^="table-toggle-"]')]]);
    await ir('/buscador', 'buscador'); await ir('/buscador?q=garcia', 'búsqueda'); await ir('/buscador?q=siemens', 'búsqueda'); await ir('/buscador?q=zzzz', 'búsqueda sin resultados');
    await ir('/settings', 'ajustes', [['ajustes·usuario', () => toca('[data-testid^="user-row-"]')]]);
    await ir('/settings', '', [['ajustes·usuario nuevo', () => id('add-user-btn')]]);
    await ir('/settings', '', [['ajustes·borrar', () => id('delete-all-btn')]]);
    await ir('/settings/papelera', 'papelera'); await ir('/no-existe', 'no existe');
    // otra persona está editando el pedido; y el aviso con «Deshacer» tras eliminar uno
    mock.lockHolder = { name: 'Laura', since: new Date().toISOString() };
    await p.goto(base + '/order-form?editOrderId=o1', { waitUntil: 'load' }); await p.getByTestId('edit-locked-back').waitFor({ timeout: 10000 }).then(() => m('pedido ocupado'), () => sin.push(`pedido ocupado ${tag}`)); mock.lockHolder = null;
    await ir('/order-form?editOrderId=o5', '', [['-eliminar', () => id('delete-order-btn')], ['-confirmar', () => id('web-alert-btn-Eliminar')], ['aviso «Deshacer»', () => p.getByTestId('toast-action').waitFor({ timeout: 5000 })]]);
    // revisión de un documento leído
    await ir('/order-form', '', [['revisión del documento', async () => {
      const [fc] = await Promise.all([p.waitForEvent('filechooser', { timeout: 5000 }), id('scan-document-big')]);
      await fc.setFiles(path.join(__dirname, '..', 'samples', '03-presupuesto-dos-columnas.pdf')); await p.getByText('Revisar datos del documento').waitFor({ timeout: 60000 }); await w8(500);
    }]]);

    if (w === 390 || w === 1440) {
      const T = `[${tag}]`, nm = `Nueva ${w}`, casilla = t => p.getByTestId(t);
      // dos pulsaciones en el mismo instante, como al apretar «Enter» con prisa, y el botón detrás
      const dosEnter = () => p.evaluate(() => { for (let i = 0; i < 2; i++) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })); });
      // «Enter» en Referencias: del nombre al código vacío y, desde el código, se crea
      await abre('/manufacturers'); await id('create-manufacturer-btn'); await w8(400); let n = guardados('manufacturers');
      await casilla('create-name-input').press('Enter'); await w8(400);
      check(`${T} «Enter» con el nombre vacío avisa y no guarda`, guardados('manufacturers') === n && (await p.getByTestId('web-alert').count()) === 1);
      await abre('/manufacturers'); await id('create-manufacturer-btn'); await w8(400);
      await casilla('create-name-input').fill(nm); await casilla('create-name-input').press('Enter'); await w8(300);
      check(`${T} «Enter» en el nombre pasa al código si está vacío`, await p.evaluate(() => document.activeElement?.dataset?.testid === 'create-code-input') && guardados('manufacturers') === n);
      espera = 600; await casilla('create-code-input').fill('NVA'); await dosEnter(); await p.getByText('Crear', { exact: true }).last().click({ force: true }); await w8(1300); // «force»: mientras guarda, el botón está apagado
      check(`${T} «Enter» dos veces y el botón: se guarda una sola vez y se cierra`, guardados('manufacturers') === n + 1 && mock.db.manufacturers.some(x => x.name === nm) && (await casilla('create-code-input').count()) === 0, `${guardados('manufacturers') - n} envíos`);
      const edita = async mId => { await toca(`[data-testid="manufacturer-menu-${mId}"]`); await w8(300); await texto('Editar nombre y código'); await w8(400); };
      n = guardados('manufacturers'); await edita('m1'); await casilla('edit-name-input').fill('Acme cambiada'); await casilla('edit-name-input').press('Enter');
      // con la conexión lenta: se cancela, se abre otra y la respuesta de la primera no la cierra ni la vacía
      await w8(100); await texto('Cancelar'); await w8(300); await edita('m2'); await casilla('edit-name-input').fill('A medias'); await w8(1000);
      check(`${T} «Enter» guarda el nombre cambiado`, guardados('manufacturers') === n + 1 && mock.db.manufacturers.find(x => x.id === 'm1').name === 'Acme cambiada');
      check(`${T} una respuesta que llega tarde no toca el formulario abierto después`, (await casilla('edit-name-input').count()) === 1 && (await casilla('edit-name-input').inputValue()) === 'A medias');
      // … y en Fabricantes; en «Notas», «Enter» es otra línea
      await abre('/suppliers'); await id('create-supplier-btn'); await w8(400); n = guardados('suppliers');
      await casilla('supplier-name-input').fill('Fabricante Enter'); await casilla('supplier-notes-input').fill('Una'); await casilla('supplier-notes-input').press('Enter'); await casilla('supplier-notes-input').type('Dos'); await w8(300);
      check(`${T} «Enter» en «Notas» no guarda: pasa de línea`, guardados('suppliers') === n && (await casilla('supplier-notes-input').inputValue()) === 'Una\nDos');
      await casilla('supplier-phone-input').focus(); await dosEnter(); await w8(1300);
      check(`${T} «Enter» dos veces seguidas añade el fabricante una sola vez y cierra`, guardados('suppliers') === n + 1 && mock.db.suppliers.some(x => x.name === 'Fabricante Enter') && (await casilla('supplier-name-input').count()) === 0, `${guardados('suppliers') - n} envíos`);
      espera = 0;

      // «Cuenta activa»: la zona del interruptor, 12 px por encima y por debajo, también lo cambia (y una sola vez)
      await abre('/settings'); await toca('[data-testid^="user-row-"]'); await w8(500);
      const sw = p.locator('input[role="switch"][aria-label="Cuenta activa"]');
      if (await sw.count()) {
        await sw.scrollIntoViewIfNeeded(); const c0 = await sw.isChecked(); const r = await sw.boundingBox();
        await p.mouse.click(r.x + r.width / 2, r.y + 3); await w8(300);
        check(`${T} el interruptor se cambia tocando cerca (44 px)`, r.height >= 43.5 && (await sw.isChecked()) === !c0, JSON.stringify(r));
      }

      // Pantalla de error: con un fallo provocado al escribir importes
      await ctx.addInitScript(() => { const d = Object.getOwnPropertyDescriptor(Intl.NumberFormat.prototype, 'format'); Object.defineProperty(Intl.NumberFormat.prototype, 'format', { configurable: true, get() { if (sessionStorage.getItem('romper')) throw new Error('fallo de prueba'); return d.get.call(this); } }); });
      await p.evaluate(() => { sessionStorage.setItem('romper', '1'); localStorage.setItem('ao.pedidos.vista', 'lista'); });
      await p.goto(base + '/', { waitUntil: 'load' }); await w8(1800);
      const caja = p.getByTestId('error-boundary');
      const hay = await caja.count();
      check(`${T} pantalla de error a la vista`, hay > 0);
      if (hay) {
        await m('pantalla de error');
        const tarjeta = await caja.evaluate(e => getComputedStyle(e).backgroundColor);
        check(`${T} … con los colores del tema`, tarjeta === (tema === 'oscuro' ? 'rgb(28, 28, 30)' : 'rgb(255, 255, 255)'), tarjeta);
        check(`${T} … sin detalles técnicos a la vista`, (await p.getByTestId('error-boundary-detail').count()) === 0);
        await id('error-boundary-details'); await w8(300);
        check(`${T} … que se abren con su botón`, /fallo de prueba/.test(await p.getByTestId('error-boundary-detail').innerText()));
        await m('pantalla de error·detalles');
        await p.screenshot({ path: path.join(OUT, `t39-error-${w}${tema === 'oscuro' ? '-oscuro' : ''}.png`) });
        await p.evaluate(() => sessionStorage.removeItem('romper')); await id('error-boundary-reset'); await w8(1200);
        check(`${T} «Reintentar» vuelve a la pantalla`, (await p.getByTestId('error-boundary').count()) === 0 && (await p.getByTestId('counter-pending').count()) > 0);
      }
    }
    await ctx.close();
  };
  const cola = [...TURNOS];
  await Promise.all(Array.from({ length: Number(process.env.POOL || 7) }, async () => { while (cola.length) { const t = cola.shift(); await una(t).catch(e => check(`se ha parado en ${t.join(' ')}`, false, e.message.split('\n')[0])); } }));
  await b.close();
  const de = k => [...fallos.values()].filter(x => x.k === k);
  const di = k => de(k).slice(0, 12).map(x => `\n        ${JSON.stringify(x.f)} · ${[...new Set(x.en)].slice(0, 3).join(' | ')}`).join('');
  check(`letra de 12 px o más en ${medidas.size} pantallas y ventanas`, !de('letra').length, di('letra'));
  check('contraste de los textos y de los ejemplos', !de('contraste').length, di('contraste'));
  check('zonas de toque de 44 px', !de('toque').length, di('toque'));
  check('las zonas ampliadas responden enteras y no pisan al botón de al lado', !de('roba').length, di('roba'));
  check('todos los controles tienen nombre', !de('nombre').length, di('nombre'));
  if (process.env.VER) console.log('Iconos de menos de 3:1 (al lado de su nombre):' + di('icono'));
  check('se han podido abrir todas las pantallas', !sin.length, sin.slice(0, 12).map(x => '\n        ' + x).join(''));
  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('OK')).length} bien, ${results.filter(r => r.startsWith('FAIL')).length} mal`);
  process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
})();
