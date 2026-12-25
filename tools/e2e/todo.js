// Ejecuta todas las pruebas e2e a la vez y al final dice cuáles fallan. Lo usan GitHub Actions y quien quiera pasarlas en su ordenador.
//   PORT=8780 node e2e/todo.js                 todas, de 6 en 6 (JUNTAS=3 para menos)
//   PORT=8780 node e2e/todo.js t42 t13         solo las que empiezan por eso
//   PARTE=2/6 node e2e/todo.js                 la segunda de seis partes con un tiempo parecido (así las reparte Actions)
// Si no hay nada en ese puerto, sirve él mismo out/dist. Deja lo que escribe cada prueba en out/pruebas/.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), registros = path.join(raiz, 'out/pruebas');
const PORT = process.env.PORT || '8780', JUNTAS = Math.max(1, Math.floor(Number(process.env.JUNTAS)) || 6);

// nombre · segundos que tarda (para repartir) · variables · archivo y argumentos
const t13 = 't13-solapes-elementos.js', t39 = 't39-accesibilidad.js', t41 = 't41-seguridad.js', t42 = 't42-control.js', t43 = 't43-carga.js';
const zonas = [['xs', 70], ['móvil', 70], ['horizontal', 70], ['tablet', 70], ['portátil,ordenador', 137], ['ancho', 70]];
const TRABAJOS = [
  ...zonas.map(([z, s]) => [`t13-${z}`, s, { ONLY: z }, t13]),
  ...zonas.map(([z, s]) => [`t13-300-${z}`, s, { ONLY: z, BIG: '1' }, t13]),
  ['t39-móvil', 193, { POOL: '2', SIZES: '320x568,360x740,375x812,390x844' }, t39],
  ['t39-tableta', 190, { POOL: '2', SIZES: '844x390,768x1024,1024x768' }, t39],
  ['t39-ordenador', 130, { POOL: '2', SIZES: '1440x900,1920x1080' }, t39],
  ['t41-móvil', 13, { TANDA: '1', SIZES: '320x568,390x844,844x390' }, t41],
  ['t41-ordenador', 11, { TANDA: '1', SIZES: '768x1024,1440x900' }, t41],
  ['t41-una-vez', 19, { TANDA: '2' }, t41],
  ['t42-móvil', 18, { SIZES: '320x568,390x844,844x390' }, t42],
  ['t42-ordenador', 19, { SIZES: '768x1024,1024x768,1440x900,1920x1080' }, t42],
  ['t42-oscuro', 21, { DARK: '1' }, t42],
  ['t43-móvil', 15, { SIZES: '320x568,390x844,844x390' }, t43],
  ['t43-ordenador', 15, { SIZES: '768x1024,1024x768,1440x900,1920x1080' }, t43],
  ['t5', 11, {}, 't5-scan.js samples/01-factura-proveedor.pdf'],
  ...Object.entries({
    't1.js': 8, 't2.js': 45, 't4.js': 32, 't7-errors.js': 17, 't9-home.js': 62, 't10-fase2.js': 24, 't11-solapes.js': 36, 't12-buscadores.js': 84,
    't14-ficha.js': 78, 't15-volver-pedidos.js': 33, 't16-estado-productos.js': 194, 't17-fabricantes.js': 121, 't18-referencia.js': 88,
    't19-escaneo-ref.js': 28, 't20-cabeceras.js': 12, 't21-permisos.js': 32, 't22-editor.js': 68, 't23-historial.js': 64, 't24-seguridad.js': 92,
    't25-graficos.js': 332, 't26-auditoria.js': 126, 't27-cuentas.js': 54, 't28-ocr-fotos.js': 30, 't29-volumen-archivos.js': 151, 't30-tanda1.js': 146,
    't31-notas.js': 60, 't32-arreglos-auditoria.js': 70, 't33-mejoras-visuales.js': 66, 't34-estado-por-productos.js': 104, 't35-ficha-movil.js': 41,
    't36-orden-referencia.js': 23, 't37-ficha-editar.js': 144, 't38-explorador.js': 113, 't40-aspecto.js': 39,
  }).map(([f, s]) => [f.replace(/[-.].*/, ''), s, {}, f]),
].map(([nombre, seg, env, cmd]) => ({ nombre, seg, env, cmd })).sort((a, b) => b.seg - a.seg);

// Una prueba nueva que nadie apunte aquí no se ejecutaría nunca: se avisa como un fallo
const sinApuntar = fs.readdirSync(__dirname).filter(f => /^t\d+[-.].*js$/.test(f) && !TRABAJOS.some(t => t.cmd.split(' ')[0] === f));

function elegir() {
  const pedidas = process.argv.slice(2);
  if (pedidas.length) return TRABAJOS.filter(t => pedidas.some(p => t.nombre === p || t.nombre.startsWith(`${p}-`)));
  if (!process.env.PARTE) return TRABAJOS;
  const [n, de] = process.env.PARTE.split('/').map(Number);
  const partes = Array.from({ length: de }, () => ({ seg: 0, lista: [] }));
  // de la más larga a la más corta, cada una a la parte que menos lleva
  for (const t of TRABAJOS) { const p = partes.reduce((a, b) => (b.seg < a.seg ? b : a)); p.seg += t.seg; p.lista.push(t); }
  return partes[n - 1].lista;
}

function ejecutar(t) {
  return new Promise(fin => {
    const ini = Date.now(), log = path.join(registros, `${t.nombre}.log`);
    const env = { ...process.env, PORT, ...t.env };
    delete env.BASE;
    const h = spawn(process.execPath, t.cmd.split(' ').map((x, i) => (i ? x : `e2e/${x}`)), { cwd: raiz, env });
    let txt = '';
    h.stdout.on('data', d => (txt += d)); h.stderr.on('data', d => (txt += d));
    const tope = setTimeout(() => { txt += '\nFAIL se ha quedado parada: más de 15 minutos'; h.kill('SIGKILL'); }, 15 * 60000);
    h.on('close', salida => {
      clearTimeout(tope); fs.writeFileSync(log, txt);
      // t13 y alguna más escriben FAIL sin salir con error: cuentan las dos cosas
      const malas = txt.split('\n').filter(l => !/^\s*OK\b/.test(l) && (/^\s*(MAL|✗)/.test(l) || /\bFAIL\b/.test(l.replace(/\b0 FAIL\b/g, ''))));
      fin({ ...t, bien: salida === 0 && !malas.length, malas, txt, seg: Math.round((Date.now() - ini) / 1000), oks: (txt.match(/^\s*OK/gm) || []).length });
    });
  });
}

const responde = () => fetch(`http://localhost:${PORT}/`).then(r => r.ok, () => false);

(async () => {
  fs.mkdirSync(registros, { recursive: true });
  let servidor;
  if (!(await responde())) {
    servidor = spawn(process.execPath, [require.resolve('serve/build/main.js'), '-s', 'out/dist', '-l', PORT, '-L'], { cwd: raiz, stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await responde()); i++) await new Promise(r => setTimeout(r, 200));
    if (!(await responde())) { console.log('FAIL no se pudo servir out/dist: ¿está compilada la web?'); servidor.kill(); process.exit(1); }
  }
  const cola = elegir(), total = cola.length, fallan = [], ini = Date.now();
  if (!total) { console.log('FAIL ninguna prueba se llama así'); servidor?.kill(); process.exit(1); }
  const pendientes = [...cola];
  await Promise.all(Array.from({ length: Math.min(JUNTAS, total) }, async () => {
    for (let t; (t = pendientes.shift()); ) {
      let r = await ejecutar(t), segunda = false;
      // Una segunda oportunidad (ordenador cargado), pero diciéndolo: si pasa a la segunda, se ve en el resumen
      if (!r.bien) { const antes = r; r = await ejecutar(t); segunda = r.bien; if (segunda) console.log(`     ${t.nombre}, a la primera: ${antes.malas[0] ?? antes.txt.trim().split('\n').pop()}`); }
      console.log(`${r.bien ? 'OK  ' : 'FAIL'} ${r.nombre} · ${r.oks} comprobaciones · ${r.seg} s${segunda ? ' · A LA SEGUNDA' : ''}`);
      if (!r.bien) fallan.push(r);
    }
  }));
  servidor?.kill();
  for (const r of fallan) {
    console.log(`\n──── ${r.nombre} (${r.cmd})`);
    console.log((r.malas.length ? r.malas.slice(0, 25) : r.txt.trim().split('\n').slice(-15)).join('\n'));
  }
  if (sinApuntar.length) console.log(`\nFAIL pruebas sin apuntar en todo.js: ${sinApuntar.join(', ')}`);
  console.log(`\n${total - fallan.length} de ${total} bien en ${Math.round((Date.now() - ini) / 1000)} s`);
  process.exit(fallan.length || sinApuntar.length ? 1 : 0);
})();
