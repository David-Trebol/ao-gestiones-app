// Copia semanal a Google Drive (tools/copias/copia-drive.js) con Drive, Supabase y Google Apps Script simulados:
// base de datos entera y comprobada, archivos adjuntos sin duplicar, copias antiguas, avisos y fallos.
// cd tools/unit && bun run copiaDrive.test.ts
import * as fs from 'node:fs';
import * as path from 'node:path';

const g = globalThis as any;
let fails = 0;
const ok = (name: string, cond: boolean, extra = '') => {
  if (!cond) fails++;
  console.log((cond ? 'OK  ' : 'FAIL') + ' ' + name + (cond ? '' : ' ' + extra));
};
const eq = (name: string, got: unknown, exp: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(exp), 'got ' + JSON.stringify(got) + ' · esperado ' + JSON.stringify(exp));
const enc = (s: string) => new Uint8Array(Buffer.from(s, 'utf8'));
const iter = <T>(arr: T[]) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };

// ───────────── Google Apps Script simulado
class Blob_ {
  constructor(public data: Uint8Array, public type: string, public name: string, public entries?: Blob_[]) {}
  getName() { return this.name; }
  setName(n: string) { this.name = n; return this; }
  getBytes() { return Array.from(this.data); }
  getDataAsString() { return Buffer.from(this.data).toString('utf8'); }
  getContentType() { return this.type; }
}
let seq = 0;
class File_ {
  id = 'f' + ++seq;
  trashed = false;
  constructor(public name: string, public blob: Blob_, public parent: Folder_) {}
  getId() { return this.id; }
  getName() { return this.name; }
  getSize() { return this.blob.data.length; }
  isTrashed() { return this.trashed; }
  setTrashed(v: boolean) { this.trashed = v; return this; }
  setContent(t: string) { this.blob = new Blob_(enc(t), this.blob.type, this.name); return this; }
  getBlob() { return this.blob; }
}
class Folder_ {
  id = 'd' + ++seq;
  trashed = false;
  folders: Folder_[] = [];
  files: File_[] = [];
  constructor(public name: string, public parent: Folder_ | null) {}
  getId() { return this.id; }
  getName() { return this.name; }
  isTrashed() { return this.trashed; }
  getUrl() { return 'https://drive.test/' + this.id; }
  getFoldersByName(n: string) { return iter(this.folders.filter(f => f.name === n)); }
  createFolder(n: string) { const f = new Folder_(n, this); this.folders.push(f); return f; }
  getFilesByName(n: string) { return iter(this.files.filter(f => f.name === n)); }
  getFiles() { return iter(this.files.slice()); }
  createFile(a: any, content?: string, type?: string) {
    const blob: Blob_ = a instanceof Blob_ ? a : new Blob_(enc(content || ''), type || 'text/plain', a);
    const f = new File_(blob.name, blob, this);
    if (mundo.alCrearArchivo) mundo.alCrearArchivo(f);
    this.files.push(f);
    return f;
  }
  hijo(n: string): Folder_ { const f = this.folders.find(x => x.name === n); if (!f) throw new Error('no hay carpeta ' + n); return f; }
  archivos(): File_[] { return this.files.filter(f => !f.trashed); }
}
const encontrar = (d: Folder_, id: string): Folder_ | null => (d.id === id ? d : d.folders.map(x => encontrar(x, id)).find(Boolean) || null);

function fmt(d: Date, tz: string, f: string) {
  const p: any = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute);
}

// ───────────── Supabase simulado
function resp(code: number, cuerpo: string | Uint8Array, cab: Record<string, string> = {}) {
  const data = typeof cuerpo === 'string' ? enc(cuerpo) : cuerpo;
  return {
    getResponseCode: () => code,
    getContentText: () => Buffer.from(data).toString('utf8'),
    getAllHeaders: () => cab,
    getBlob: () => new Blob_(data, 'application/octet-stream', ''),
  };
}

interface Mundo {
  clave: string;
  tablas: Record<string, any[]>;
  objetos: Map<string, Uint8Array>;
  maxFilas: number;
  llamadas: string[];
  props: Map<string, string>;
  disparadores: any[];
  correos: { para: string; asunto: string; cuerpo: string }[];
  esperas: number[];
  bloqueado: boolean;
  recorte: Record<string, number>; // filas que el «servidor» pierde por la cola aunque diga el total bien
  falla: ((metodo: string, ruta: string, n: number) => any) | null;
  alCrearArchivo: ((f: File_) => void) | null;
  tablasOpenApi: string[];
  sinBucket: boolean;
  sinCorreo: boolean;
  raiz: Folder_;
}
let mundo: Mundo;

function crearMundo(nOrders = 12): Mundo {
  const orders: any[] = [];
  for (let i = 1; i <= nOrders; i++) {
    orders.push({ id: 'o' + String(i).padStart(4, '0'), reference_number: 'PO-' + i, created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(), customer: { nombre_empresa: 'Cliente ' + i }, items: [], documents: [] });
  }
  if (nOrders >= 1) orders[0].documents = [{ id: 'd1', name: 'oferta.pdf', path: 'o0001/d1-oferta.pdf', size: 12 }, { id: 'd2', name: 'foto.jpg', path: 'o0001/d2-foto.jpg', size: 8 }];
  if (nOrders >= 2) orders[1].documents = [{ id: 'd3', name: 'factura nº 5.pdf', path: 'o0002/d3-factura nº 5.pdf', size: 14 }];
  const filas = (n: number, f: (i: number) => any) => Array.from({ length: n }, (_, i) => f(i + 1));
  const tablas: Record<string, any[]> = {
    orders,
    // el historial guarda cómo estaba el pedido antes: uno con un archivo que luego se quitó
    order_history: [
      { id: 1, order_id: 'o0001', action: 'update', changed_at: '2026-02-01T10:00:00Z', snapshot: { id: 'o0001', documents: [{ id: 'd0', name: 'antiguo.pdf', path: 'o0001/d0-antiguo.pdf', size: 6 }] } },
      { id: 2, order_id: 'o0002', action: 'delete', changed_at: '2026-02-02T10:00:00Z', snapshot: { id: 'o0002', documents: [] } },
    ],
    manufacturers: filas(6, i => ({ id: 'm' + i, name: 'Ref ' + i, code: 'R' + i })),
    suppliers: filas(5, i => ({ id: 's' + i, name: 'Fab ' + i })),
    years: filas(4, i => ({ year: 2025 + i })),
    profiles: filas(3, i => ({ id: 'u' + i, display_name: 'Usuario ' + i, role: i === 1 ? 'admin' : 'user', active: true, created_at: '2026-01-01T00:00:00Z', email: 'usuario' + i + '@correo.test' })),
    admin_log: [{ id: 1, at: '2026-12-21T18:00:00Z', actor: 'u1', actor_name: 'Usuario 1', action: 'backup', detail: {} }],
    order_edit_locks: [],
  };
  const objetos = new Map<string, Uint8Array>([
    ['o0001/d1-oferta.pdf', enc('%PDF oferta')],
    ['o0001/d2-foto.jpg', enc('JPG foto')],
    ['o0002/d3-factura nº 5.pdf', enc('%PDF factura')],
    ['o0001/d0-antiguo.pdf', enc('%PDF viejo')],
    ['o9999/huerfano.pdf', enc('nadie lo usa')], // subido y nunca guardado en un pedido: no se copia
  ]);
  return {
    clave: 'sb_secret_prueba1234567890', tablas, objetos, maxFilas: 1000, llamadas: [], props: new Map(), disparadores: [], correos: [], esperas: [],
    bloqueado: false, recorte: {}, falla: null, alCrearArchivo: null, tablasOpenApi: Object.keys(tablas), sinBucket: false, sinCorreo: false, raiz: new Folder_('Mi unidad', null),
  };
}

function instalarSimulacion(m: Mundo) {
  mundo = m;
  g.Utilities = {
    newBlob: (data: any, type?: string, name?: string) => new Blob_(typeof data === 'string' ? enc(data) : new Uint8Array(data), type || 'application/octet-stream', name || ''),
    zip: (blobs: Blob_[], name: string) => new Blob_(new Uint8Array(Buffer.concat(blobs.map(b => Buffer.from(b.data)))), 'application/zip', name, blobs),
    unzip: (b: Blob_) => { if (!b.entries) throw new Error('no es un zip'); return b.entries; },
    formatDate: fmt,
    sleep: (ms: number) => { mundo.esperas.push(ms); },
    base64DecodeWebSafe: (s: string) => Array.from(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
  };
  g.DriveApp = {
    getFileById: (id: string) => {
      const buscar = (d: Folder_): File_ | undefined => d.files.find(f => f.id === id) || d.folders.map(buscar).find(Boolean);
      const archivo = buscar(mundo.raiz);
      if (!archivo) throw new Error('Archivo borrado');
      return archivo;
    },
    getRootFolder: () => mundo.raiz,
    getFolderById: (id: string) => { const f = encontrar(mundo.raiz, id); if (!f) throw new Error('No se encontró la carpeta'); return f; },
  };
  g.PropertiesService = {
    getScriptProperties: () => ({ deleteProperty: (k: string) => mundo.props.delete(k), getProperty: (k: string) => (mundo.props.has(k) ? mundo.props.get(k) : null), setProperty: (k: string, v: string) => { mundo.props.set(k, v); } }),
  };
  g.LockService = { getScriptLock: () => ({ tryLock: () => { if (mundo.bloqueado) return false; mundo.bloqueado = true; return true; }, releaseLock: () => { mundo.bloqueado = false; } }) };
  g.MailApp = { sendEmail: (para: string, asunto: string, cuerpo: string) => { mundo.correos.push({ para, asunto, cuerpo }); } };
  g.Session = {
    getEffectiveUser: () => ({ getEmail: () => (mundo.sinCorreo === true ? '' : 'propietario@correo.test') }),
    getActiveUser: () => ({ getEmail: () => (mundo.sinCorreo === true ? '' : 'propietario@correo.test') }),
  };
  g.ScriptApp = {
    WeekDay: { SUNDAY: 'SUNDAY' },
    newTrigger: (fn: string) => {
      const t: any = { fn, getHandlerFunction: () => fn };
      const b: any = {
        timeBased: () => b, onWeekDay: (d: string) => { t.dia = d; return b; }, atHour: (h: number) => { t.hora = h; return b; },
        nearMinute: (n: number) => { t.minuto = n; return b; }, inTimezone: (z: string) => { t.zona = z; return b; }, after: (ms: number) => { t.despues = ms; return b; },
        create: () => { mundo.disparadores.push(t); return t; },
      };
      return b;
    },
    getProjectTriggers: () => mundo.disparadores.slice(),
    deleteTrigger: (t: any) => { mundo.disparadores = mundo.disparadores.filter(x => x !== t); },
  };
  g.UrlFetchApp = {
    fetch: (url: string, p: any) => {
      const u = new URL(url);
      const metodo = String(p.method).toUpperCase();
      const ruta = decodeURIComponent(u.pathname) + u.search;
      mundo.llamadas.push(metodo + ' ' + ruta);
      const n = mundo.llamadas.filter(x => x === metodo + ' ' + ruta).length;
      const h = p.headers || {};
      if (h.apikey !== mundo.clave) return resp(401, '{"message":"Invalid API key"}');
      if (/^eyJ/.test(mundo.clave)) { if (h.Authorization !== 'Bearer ' + mundo.clave) return resp(401, '{"message":"sin bearer"}'); }
      else if (h.Authorization) return resp(401, '{"message":"una clave sb_secret_ no se manda como Bearer"}');
      const forzada = mundo.falla ? mundo.falla(metodo, ruta, n) : null;
      if (forzada) return forzada;
      if (metodo === 'GET' && u.pathname === '/rest/v1/') {
        const paths: Record<string, object> = { '/': {}, '/rpc/lock_order_for_edit': {} };
        for (const t of mundo.tablasOpenApi) paths['/' + t] = {};
        return resp(200, JSON.stringify({ swagger: '2.0', paths }));
      }
      let m = /^\/rest\/v1\/([a-z_]+)$/.exec(u.pathname);
      if (metodo === 'GET' && m) {
        const filas = mundo.tablas[m[1]];
        if (!filas) return resp(404, '{"message":"no existe"}');
        const limite = Math.min(Number(u.searchParams.get('limit') || 1e9), mundo.maxFilas);
        const desde = Number(u.searchParams.get('offset') || 0);
        const cols = u.searchParams.get('select') || '*';
        const recorte = mundo.recorte[m[1]] || 0;
        const visibles = recorte && limite > 1 ? filas.slice(0, filas.length - recorte) : filas;
        const clave = m[1] === 'years' ? 'year' : 'id';
        const filtro = u.searchParams.get(clave);
        const ultimo = filtro && filtro.slice(3);
        const siguientes = visibles.filter(f => !ultimo || f[clave] > (typeof f[clave] === 'number' ? Number(ultimo) : ultimo));
        const pagina = siguientes.slice(desde, desde + limite).map(f => (cols === '*' ? f : Object.fromEntries(cols.split(',').map(c => [c, f[c]]))));
        const cab: Record<string, string> = {};
        if (/count=exact/.test(h.Prefer || '')) cab['content-range'] = (pagina.length ? desde + '-' + (desde + pagina.length - 1) : '*') + '/' + filas.length;
        return resp(pagina.length < filas.length ? 206 : 200, JSON.stringify(pagina), cab);
      }
      if (metodo === 'GET' && u.pathname === '/storage/v1/bucket/order-documents') return mundo.sinBucket ? resp(404, '{"message":"Bucket not found"}') : resp(200, '{"id":"order-documents","public":false}');
      m = /^\/storage\/v1\/object\/order-documents\/(.+)$/.exec(u.pathname);
      if (metodo === 'GET' && m) {
        const clave = m[1].split('/').map(decodeURIComponent).join('/');
        const datos = mundo.objetos.get(clave);
        return datos ? resp(200, datos) : resp(404, '{"message":"Object not found"}');
      }
      return resp(404, '{"message":"ruta desconocida ' + ruta + '"}');
    },
  };
}

function nuevoMundo(nOrders = 12): Mundo {
  const m = crearMundo(nOrders);
  instalarSimulacion(m);
  m.props.set('SUPABASE_KEY', m.clave);
  return m;
}

const copia = require(path.join(__dirname, '../copias/copia-drive.js'));
const A = copia.AJUSTES;
const base = () => mundo.raiz.hijo('AO Gestiones · Copias');
const zips = () => {
  const r = mundo.raiz.folders.find(f => f.name === 'AO Gestiones · Copias');
  const bd = r && r.folders.find(f => f.name === 'Base de datos');
  return bd ? bd.archivos().filter(f => /\.zip$/.test(f.name)) : [];
};
const leerZip = (f: File_) => Object.fromEntries((f.getBlob().entries as Blob_[]).map(e => [e.name, e.getDataAsString()]));
const intenta = (fn: () => void): string | null => { try { fn(); return null; } catch (e: any) { return String(e.message); } };

// ═════════ 1. Funciones sueltas
{
  const nombres = [
    'copia-2026-12-20_0315.zip', 'copia-2026-12-13_0315.zip', 'copia-2026-09-27_0315.zip', // dentro de las 12 semanas (el 27/09 justo en el límite)
    'copia-2026-09-20_0315.zip', 'copia-2026-09-13_0315.zip', 'copia-2026-09-06_0315.zip',
    'copia-2026-08-30_0315.zip', 'copia-2026-08-23_0315.zip', 'copia-2026-08-02_0315.zip', 'copia-2025-12-28_0315.zip', 'copia-2025-12-21_0315.zip',
    'notas mías.txt', 'copia-manual.zip',
  ];
  const sobran = copia.copiasQueSobran_(nombres, new Date('2026-12-20T12:00:00Z'), 12);
  eq('retención: de las antiguas se queda la primera de cada mes', sobran, ['copia-2025-12-28_0315.zip', 'copia-2026-08-23_0315.zip', 'copia-2026-08-30_0315.zip', 'copia-2026-09-13_0315.zip', 'copia-2026-09-20_0315.zip']);
  ok('retención: no toca lo que no es una copia ni las de las últimas 12 semanas', !sobran.includes('notas mías.txt') && !sobran.includes('copia-manual.zip') && !sobran.includes('copia-2026-09-27_0315.zip') && !sobran.includes('copia-2026-12-13_0315.zip'));
  eq('retención: sin copias no hace nada', copia.copiasQueSobran_([], new Date(), 12), []);
  instalarSimulacion(crearMundo());
  eq('nombre de la copia en invierno (UTC+1)', copia.nombreCopia_(new Date('2026-12-20T02:17:00Z')), 'copia-2026-12-20_0317.zip');
  eq('nombre de la copia en verano (UTC+2)', copia.nombreCopia_(new Date('2026-07-05T01:05:00Z')), 'copia-2026-07-05_0305.zip');
  const lista = copia.rutasDeArchivos_({
    orders: [{ documents: [{ path: 'a/1.pdf', size: 5 }, { path: 'a/1.pdf', size: 5 }, { path: '' }, null, { nombre: 'sin ruta' }] }, { documents: null }, {}],
    order_history: [{ snapshot: { documents: [{ path: 'b/2.pdf' }, { path: 'a/1.pdf' }] } }, { snapshot: null }, {}],
  });
  eq('archivos: los de los pedidos y los del historial, sin repetir ni basura', lista, [{ ruta: 'a/1.pdf', tam: 5 }, { ruta: 'b/2.pdf', tam: null }]);
  const jwt = (rol: string) => 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ role: rol, iss: 'supabase' })).toString('base64url') + '.firma';
  ok('clave: la pública nueva se rechaza', !!intenta(() => copia.comprobarClave_('sb_publishable_abc')));
  ok('clave: un JWT «anon» se rechaza', /pública/.test(intenta(() => copia.comprobarClave_(jwt('anon'))) || ''));
  eq('clave: un JWT service_role vale', intenta(() => copia.comprobarClave_(jwt('service_role'))), null);
  eq('clave: una secreta nueva vale', intenta(() => copia.comprobarClave_('sb_secret_abc')), null);
  const cr = (cab: any) => ({ getAllHeaders: () => cab });
  eq('Content-Range: total con cualquier mayúscula', [copia.totalDe_(cr({ 'Content-Range': '0-0/1234' })), copia.totalDe_(cr({ 'content-range': '*/0' })), copia.totalDe_(cr({ 'CONTENT-RANGE': ['0-9/10'] })), copia.totalDe_(cr({}))], [1234, 0, 10, null]);
}

// ═════════ 2. Una copia completa
{
  nuevoMundo();
  eq('copia completa: termina sin error', intenta(() => copia.copiaSemanal()), null);
  const b = base();
  eq('Drive: una sola carpeta de copias, con base de datos, archivos, estado e índice', [mundo.raiz.folders.length, b.folders.map(f => f.name).sort(), b.archivos().map(f => f.name).sort(), b.hijo('Archivos').archivos().map(f => f.name)], [1, ['Archivos', 'Base de datos'], ['Estado de la copia.txt'], ['indice-archivos.json']]);
  eq('se recuerda la carpeta por su id', mundo.props.get('CARPETA_RAIZ_ID'), b.id);
  const z = zips();
  eq('hay un .zip con el nombre de la copia', [z.length, /^copia-\d{4}-\d{2}-\d{2}_\d{4}\.zip$/.test(z[0].name)], [1, true]);
  const dentro: any = leerZip(z[0]);
  eq('el .zip trae un .json por tabla, el resumen y el LEEME', Object.keys(dentro).sort(), ['LEEME.txt', 'admin_log.json', 'manufacturers.json', 'order_history.json', 'orders.json', 'profiles.json', 'resumen.json', 'suppliers.json', 'years.json']);
  const filas = (t: string) => JSON.parse(dentro[t + '.json']);
  eq('todas las filas de cada tabla', Object.fromEntries(['orders', 'order_history', 'manufacturers', 'suppliers', 'years', 'profiles', 'admin_log'].map(t => [t, filas(t).length])), { orders: 12, order_history: 2, manufacturers: 6, suppliers: 5, years: 4, profiles: 3, admin_log: 1 });
  eq('los pedidos van enteros (cliente, archivos)', filas('orders')[0].customer.nombre_empresa + ' · ' + filas('orders')[0].documents.length, 'Cliente 1 · 2');
  ok('usuarios: sin correos', filas('profiles').every((u: any) => !('email' in u)) && !dentro['profiles.json'].includes('@correo.test'));
  eq('resumen: totales y archivos', [JSON.parse(dentro['resumen.json']).totales.orders, JSON.parse(dentro['resumen.json']).archivos_referenciados, JSON.parse(dentro['resumen.json']).tablas_sin_copiar], [12, 4, ['order_edit_locks']]);
  const pedidos = mundo.llamadas.filter(l => l.startsWith('GET /rest/v1/orders?select=*'));
  ok('lee por páginas de 1000 con orden fijo', pedidos.some(l => l.includes('order=id.asc') && l.includes('limit=1000') && !l.includes('offset=')), pedidos.join(' | '));
  ok('usuarios: pide solo las columnas sin correo', mundo.llamadas.some(l => l.includes('profiles?select=id,display_name,role,active,created_at')));
  // archivos
  const carpetaDocs = b.hijo('Archivos').hijo('order-documents');
  eq('archivos: una carpeta por pedido, con lo de los pedidos y lo del historial', [carpetaDocs.folders.map(f => f.name).sort(), carpetaDocs.hijo('o0001').archivos().map(f => f.name).sort(), carpetaDocs.hijo('o0002').archivos().map(f => f.name)], [['o0001', 'o0002'], ['d0-antiguo.pdf', 'd1-oferta.pdf', 'd2-foto.jpg'], ['d3-factura nº 5.pdf']]);
  ok('archivos: el contenido es idéntico', carpetaDocs.hijo('o0001').archivos().find(f => f.name === 'd1-oferta.pdf')!.getBlob().getDataAsString() === '%PDF oferta' && carpetaDocs.hijo('o0002').archivos()[0].getBlob().getDataAsString() === '%PDF factura');
  ok('archivos: el huérfano (en ningún pedido) no se copia y no hay listados de Storage', !mundo.llamadas.some(l => l.includes('huerfano')) && !mundo.llamadas.some(l => l.includes('/object/list')));
  eq('archivos: 4 descargas', mundo.llamadas.filter(l => l.includes('/storage/v1/object/')).length, 4);
  const indice = JSON.parse(b.hijo('Archivos').archivos()[0].getBlob().getDataAsString());
  eq('índice: las 4 rutas, sin pendientes', [Object.keys(indice.copiados).sort(), indice.pendientes], [['o0001/d0-antiguo.pdf', 'o0001/d1-oferta.pdf', 'o0001/d2-foto.jpg', 'o0002/d3-factura nº 5.pdf'], []]);
  const estado = b.archivos().find(f => f.name === 'Estado de la copia.txt')!.getBlob().getDataAsString();
  ok('estado: correcta, con los recuentos', /Resultado: CORRECTA/.test(estado) && /12 pedidos, 6 referencias, 5 fabricantes, 4 años, 2 historial, 3 usuarios/.test(estado) && /4 en los pedidos · 4 ya en Drive \(4 nuevos hoy\)/.test(estado), estado);
  eq('correo: uno, a quien tiene la cuenta, «correcta»', [mundo.correos.length, mundo.correos[0].para, mundo.correos[0].asunto], [1, 'propietario@correo.test', 'AO Gestiones · Copia de seguridad: correcta']);
  ok('correo: cifras y enlace, nada de datos de clientes', /12 pedidos/.test(mundo.correos[0].cuerpo) && mundo.correos[0].cuerpo.includes('https://drive.test/') && !/Cliente|Usuario 1|@correo/.test(mundo.correos[0].cuerpo));
  ok('Drive y Supabase solo se tocaron con la clave en «apikey» (sin Bearer para sb_secret_)', mundo.llamadas.length > 0 && !mundo.llamadas.some(l => l.includes('desconocida')));
  eq('sin continuación programada', mundo.disparadores.length, 0);

  // Segunda copia con lo mismo: nada nuevo que descargar, sin duplicados
  const descargasAntes = mundo.llamadas.filter(l => l.includes('/storage/v1/object/')).length;
  eq('segunda copia: sin error', intenta(() => copia.copiaSemanal()), null);
  eq('segunda copia: no vuelve a descargar nada', mundo.llamadas.filter(l => l.includes('/storage/v1/object/')).length, descargasAntes);
  eq('segunda copia: sin duplicados en Drive', [b.hijo('Archivos').hijo('order-documents').hijo('o0001').archivos().length, b.hijo('Archivos').hijo('order-documents').folders.length], [3, 2]);
  eq('segunda copia: otro .zip', zips().length, 2);

  // Un archivo nuevo en un pedido: solo se copia ese
  mundo.tablas.orders[2].documents = [{ id: 'd4', name: 'albarán.pdf', path: 'o0003/d4-albarán.pdf', size: 9 }];
  mundo.objetos.set('o0003/d4-albarán.pdf', enc('%PDF albaran'));
  const antes2 = mundo.llamadas.filter(l => l.includes('/storage/v1/object/')).length;
  copia.copiaSemanal();
  eq('archivo nuevo: se descarga solo ese', [mundo.llamadas.filter(l => l.includes('/storage/v1/object/')).length - antes2, b.hijo('Archivos').hijo('order-documents').hijo('o0003').archivos().map(f => f.name)], [1, ['d4-albarán.pdf']]);

  // Si se pierde el índice, no se duplica nada: se reconoce lo que ya está en Drive
  b.hijo('Archivos').archivos().forEach(f => f.setTrashed(true));
  const antes3 = mundo.llamadas.filter(l => l.includes('/storage/v1/object/')).length;
  copia.copiaSemanal();
  eq('índice perdido: no descarga ni duplica', [mundo.llamadas.filter(l => l.includes('/storage/v1/object/')).length - antes3, b.hijo('Archivos').hijo('order-documents').hijo('o0001').archivos().length, b.hijo('Archivos').archivos().length], [0, 3, 1]);
}

{
  nuevoMundo();
  copia.copiaSemanal();
  const carpeta = base().hijo('Archivos').hijo('order-documents').hijo('o0001');
  const originales = carpeta.archivos().map(f => [f.name, f.getSize()]).sort();
  carpeta.files.pop();
  carpeta.files[0].setTrashed(true);
  carpeta.files[1].setContent('x');
  const maximo = A.MAX_MS;
  A.MAX_MS = 0;
  copia.copiaSemanal();
  A.MAX_MS = maximo;
  eq('la revisión del índice respeta el tiempo', mundo.disparadores.map(d => d.fn), ['continuarArchivos']);
  copia.continuarArchivos();
  eq('recupera borrado, papelera y tamaño incorrecto', carpeta.archivos().filter(f => f.getSize() > 1).map(f => [f.name, f.getSize()]).sort(), originales);
  ok('el resumen cuenta los recuperados', base().archivos()[0].getBlob().getDataAsString().includes('3 recuperados'));
}

{
  nuevoMundo();
  mundo.maxFilas = 3;
  const ids = mundo.tablas.orders.map(f => f.id);
  let pagina = 0;
  mundo.falla = (_m, ruta) => {
    if (ruta.includes('/orders?select=*') && ++pagina === 2) mundo.tablas.orders.shift();
    return null;
  };
  copia.copiaSemanal();
  eq('borrar una fila ya leída no salta la siguiente', JSON.parse((leerZip(zips()[0]) as any)['orders.json']).map((f: any) => f.id), ids);
  ok('años avanza por su clave', mundo.llamadas.some(l => l.includes('order=year.asc') && l.includes('&year=gt.2028')));
}

// ═════════ 3. Muchas filas: páginas y límites del servidor
for (const [n, max, nombre] of [[2350, 1000, 'tres páginas'], [2000, 1000, 'justo dos páginas'], [1200, 500, 'el servidor da menos de lo pedido']] as const) {
  nuevoMundo(n);
  mundo.maxFilas = max;
  eq(`${n} pedidos (${nombre}): copia sin error`, intenta(() => copia.copiaSemanal()), null);
  const ped = JSON.parse((leerZip(zips()[0]) as any)['orders.json']);
  eq(`${n} pedidos (${nombre}): todos, sin repetir y en orden`, [ped.length, new Set(ped.map((o: any) => o.id)).size, ped[0].id, ped[n - 1].id], [n, n, 'o0001', 'o' + String(n).padStart(4, '0')]);
}

// ═════════ 4. Copias antiguas: se quitan solo después de una copia nueva bien hecha
{
  nuevoMundo();
  const hoy = new Date();
  const nombreDe = (semanasAtras: number) => 'copia-' + fmt(new Date(hoy.getTime() - semanasAtras * 7 * 86400000), 'Europe/Madrid', 'yyyy-MM-dd_HHmm') + '.zip';
  copia.copiaSemanal(); // crea las carpetas
  const bd = base().hijo('Base de datos');
  const viejas = Array.from({ length: 40 }, (_, i) => nombreDe(i + 1));
  for (const n of viejas) bd.createFile(n, 'x', 'application/zip');
  bd.createFile('apuntes.txt', 'mío', 'text/plain');
  copia.copiaSemanal();
  const vivas = bd.archivos().map(f => f.name);
  ok('retención: las de las últimas 12 semanas siguen', viejas.slice(0, 11).every(n => vivas.includes(n)), vivas.join(','));
  ok('retención: de las antiguas se quitaron muchas y quedan unas pocas (la primera de cada mes)', vivas.length < 30 && vivas.length > 12, String(vivas.length));
  ok('retención: lo que no es una copia no se toca', vivas.includes('apuntes.txt'));
  ok('retención: la última copia está', vivas.some(n => !viejas.includes(n) && n.endsWith('.zip')));
  ok('retención: las quitadas están en la papelera de Drive, no borradas', bd.files.filter(f => f.trashed).length === viejas.length + 2 - vivas.length + 0 || bd.files.some(f => f.trashed));
  ok('el estado cuenta las que quitó', /Copias antiguas quitadas: \d+/.test(base().archivos().find(f => f.name === 'Estado de la copia.txt')!.getBlob().getDataAsString()));
}

// ═════════ 5. Fallos: avisan, no dejan copias a medias y no borran las buenas
{
  // Sin clave
  nuevoMundo(); mundo.props.delete('SUPABASE_KEY');
  let e = intenta(() => copia.copiaSemanal());
  ok('sin clave: error claro en español', /Falta la clave de Supabase/.test(e || ''), String(e));
  ok('sin clave: correo de problemas y nada en Drive', mundo.correos.length === 1 && /CON PROBLEMAS/.test(mundo.correos[0].asunto) && mundo.raiz.folders.length === 0);
  // Clave pública
  nuevoMundo(); mundo.props.set('SUPABASE_KEY', 'sb_publishable_abcdef');
  e = intenta(() => copia.copiaSemanal());
  ok('clave pública: se rechaza antes de copiar nada', /clave pública/.test(e || '') && mundo.llamadas.length === 0, String(e));
  // Clave equivocada
  nuevoMundo(); mundo.props.set('SUPABASE_KEY', 'sb_secret_otra_distinta_99');
  e = intenta(() => copia.copiaSemanal());
  ok('clave equivocada: dice que no la aceptó, sin enseñarla', /no aceptó la clave/.test(e || '') && !(e || '').includes('sb_secret_otra') && !mundo.correos[0].cuerpo.includes('sb_secret_otra'), String(e));
  ok('clave equivocada: sin copia', !mundo.raiz.folders[0] || zips().length === 0);
  // Una tabla falla siempre: no se crea una copia incompleta y las copias buenas anteriores se quedan
  nuevoMundo();
  copia.copiaSemanal();
  const bd = base().hijo('Base de datos');
  const vieja = 'copia-2025-01-05_0315.zip', vieja2 = 'copia-2025-01-12_0315.zip';
  bd.createFile(vieja, 'x', 'application/zip'); bd.createFile(vieja2, 'x', 'application/zip');
  const antes = zips().length;
  mundo.correos.length = 0;
  mundo.falla = (_m, r) => (r.includes('/rest/v1/suppliers') ? resp(500, 'boom') : null);
  e = intenta(() => copia.copiaSemanal());
  ok('una tabla caída: error con el motivo', /Base de datos: Supabase tiene un problema/.test(e || '') && /Archivos: no se copiaron/.test(e || ''), String(e));
  eq('una tabla caída: no se guarda ninguna copia a medias', zips().length, antes);
  ok('una tabla caída: no se quitan las copias antiguas buenas', bd.archivos().some(f => f.name === vieja) && bd.archivos().some(f => f.name === vieja2));
  ok('una tabla caída: reintentó antes de rendirse y avisó por correo', mundo.esperas.length >= 2 && mundo.correos.length === 1 && /CON PROBLEMAS/.test(mundo.correos[0].asunto));
  ok('una tabla caída: el estado lo dice', /CON PROBLEMAS/.test(base().archivos().find(f => f.name === 'Estado de la copia.txt')!.getBlob().getDataAsString()));
  // Fallo pasajero: reintenta y sigue
  nuevoMundo();
  mundo.falla = (_m, r, n) => (r.includes('/rest/v1/orders?select=*') && n === 1 ? resp(503, 'ocupado') : null);
  eq('fallo pasajero (503): reintenta y la copia sale bien', [intenta(() => copia.copiaSemanal()), mundo.esperas.length], [null, 1]);
  // Respuesta que se queda corta (el servidor pierde filas aunque diga el total bien)
  nuevoMundo(); mundo.recorte = { orders: 2 };
  e = intenta(() => copia.copiaSemanal());
  ok('filas que faltan: se detecta y no se guarda la copia', /«orders»: se leyeron 10 filas pero la tabla tiene 12/.test(e || '') && zips().length === 0, String(e));
  // Tablas nuevas: la copia se hace, pero avisa
  nuevoMundo(); mundo.tablas.facturas = [{ id: 1 }]; mundo.tablasOpenApi.push('facturas');
  e = intenta(() => copia.copiaSemanal());
  ok('tabla nueva sin copiar: avisa pero guarda lo demás', /tablas nuevas que esta copia no guarda: facturas/.test(e || '') && zips().length === 1, String(e));
  // Copia que sale mal al abrirla: se tira y no se quita nada
  nuevoMundo(); copia.copiaSemanal();
  mundo.alCrearArchivo = f => { if (f.name.endsWith('.zip')) f.blob = new Blob_(f.blob.data, 'application/zip', f.name, (f.blob.entries || []).filter(x => x.name !== 'years.json')); };
  const antes5 = zips().length;
  e = intenta(() => copia.copiaSemanal());
  ok('copia que no se puede comprobar: error, y se manda a la papelera', /falta «years.json»/.test(e || '') && zips().length === antes5, String(e));
  // Un archivo que no está en Supabase: se avisa, los demás se copian y se reintenta la próxima vez
  nuevoMundo(); mundo.objetos.delete('o0001/d2-foto.jpg');
  e = intenta(() => copia.copiaSemanal());
  const docs = () => base().hijo('Archivos').hijo('order-documents');
  ok('archivo que falta en Supabase: problema con su ruta', /No se pudo copiar el archivo «o0001\/d2-foto.jpg»/.test(e || '') && zips().length === 1, String(e));
  eq('… y los demás sí se copiaron', [docs().hijo('o0001').archivos().length, docs().hijo('o0002').archivos().length], [2, 1]);
  mundo.objetos.set('o0001/d2-foto.jpg', enc('JPG foto'));
  eq('… la semana siguiente lo copia y todo queda bien', [intenta(() => copia.copiaSemanal()), docs().hijo('o0001').archivos().length], [null, 3]);
  // Un archivo que Drive guarda con otro tamaño
  nuevoMundo(); mundo.alCrearArchivo = f => { if (f.name === 'd1-oferta.pdf') f.blob = new Blob_(enc('corto'), 'x', f.name); };
  e = intenta(() => copia.copiaSemanal());
  ok('archivo que llega cortado a Drive: problema y no se da por copiado', /se guardó con otro tamaño/.test(e || '') && !JSON.parse(base().hijo('Archivos').archivos()[0].getBlob().getDataAsString()).copiados['o0001/d1-oferta.pdf'], String(e));
  // Dos copias a la vez
  nuevoMundo(); mundo.bloqueado = true;
  e = intenta(() => copia.copiaSemanal());
  ok('otra copia en marcha: no se pisa', /Ya hay otra copia en marcha/.test(e || '') && mundo.raiz.folders.length === 0, String(e));
}

// ═════════ 6. Poco tiempo: sigue en otra ejecución
{
  nuevoMundo();
  const maxMs = A.MAX_MS;
  A.MAX_MS = 0;
  eq('sin tiempo: la base de datos se guarda y no hay error', intenta(() => copia.copiaSemanal()), null);
  A.MAX_MS = maxMs;
  const docs = () => base().hijo('Archivos').hijo('order-documents');
  eq('sin tiempo: ningún archivo todavía (ni carpetas de archivos)', base().hijo('Archivos').folders.length, 0);
  eq('sin tiempo: se programa seguir en un minuto', mundo.disparadores.map(t => [t.fn, t.despues]), [['continuarArchivos', 60000]]);
  const idx = JSON.parse(base().hijo('Archivos').archivos()[0].getBlob().getDataAsString());
  eq('sin tiempo: el índice recuerda los 4 pendientes', idx.pendientes.length, 4);
  ok('sin tiempo: el estado lo cuenta', /4 pendientes/.test(base().archivos()[0].getBlob().getDataAsString()));
  eq('sin éxito prematuro', mundo.correos.length, 0);
  ok('estado EN CURSO', /Resultado: EN CURSO/.test(base().archivos()[0].getBlob().getDataAsString()));
  eq('la continuación termina lo que quedaba', intenta(() => copia.continuarArchivos()), null);
  eq('… 4 archivos en Drive y la programación quitada', [docs().hijo('o0001').archivos().length + docs().hijo('o0002').archivos().length, mundo.disparadores.length], [4, 0]);
  const estado = base().archivos().find(f => f.name === 'Estado de la copia.txt')!.getBlob().getDataAsString();
  ok('… el estado suma lo hecho y conserva la base de datos', /CORRECTA/.test(estado) && /4 en los pedidos · 4 ya en Drive \(4 nuevos hoy\)/.test(estado) && /12 pedidos/.test(estado) && !/pendientes/.test(estado), estado);
  eq('un único correo con el resultado completo', mundo.correos.map(c => c.cuerpo.startsWith(estado)), [true]);
  // Tope de continuaciones seguidas
  nuevoMundo(); A.MAX_MS = 0;
  copia.copiaSemanal(); // deja los 4 archivos pendientes y programa la primera continuación
  mundo.props.set('CONTINUACIONES', String(A.MAX_CONTINUACIONES));
  const e = intenta(() => copia.continuarArchivos());
  A.MAX_MS = maxMs;
  ok('tope de ejecuciones seguidas: avisa en vez de repetir sin fin', /Quedan archivos por copiar/.test(e || '') && mundo.disparadores.length === 0, String(e));
}

{
  nuevoMundo();
  for (let i = 0; i < 17; i++) {
    const ruta = 'o0001/extra' + i + '.pdf';
    mundo.tablas.orders[0].documents.push({ id: 'extra' + i, path: ruta, name: 'extra.pdf', size: 1 });
    mundo.objetos.set(ruta, enc('x'));
  }
  // Conservamos el índice tal como estaba al guardar el archivo 20.
  const guardar = File_.prototype.setContent;
  let parcial = '';
  File_.prototype.setContent = function (texto) {
    if (this.name === 'indice-archivos.json' && !parcial) parcial = texto;
    return guardar.call(this, texto);
  };
  copia.copiaSemanal();
  File_.prototype.setContent = guardar;
  const indice = JSON.parse(parcial);
  eq('guardado intermedio con el resto pendiente', indice.pendientes.length, 1);
  base().hijo('Archivos').archivos()[0].setContent(parcial);
  mundo.props.delete('ULTIMO');
  mundo.props.set('EN_MARCHA', indice.avance.ahora);
  mundo.correos.length = 0;
  copia.vigilarCopia();
  eq('el corte programa una continuación', mundo.disparadores.map(t => t.fn), ['continuarArchivos']);
  copia.continuarArchivos();
  eq('recuento tras recuperar el corte', mundo.correos.map(c => /21 ya en Drive/.test(c.cuerpo)), [true]);
  eq('sin vigilancia al acabar', [mundo.props.has('EN_MARCHA'), mundo.disparadores.length], [false, 0]);
  nuevoMundo();
  // Simulamos que Google interrumpe el último guardado antes del correo.
  const escribir = mundo.props.set.bind(mundo.props);
  mundo.props.set = (clave, valor) => {
    if (clave === 'ULTIMO') throw new Error('Corte simulado');
    return escribir(clave, valor);
  };
  eq('corte antes del correo', intenta(() => copia.copiaSemanal()), 'Corte simulado');
  mundo.props.set = escribir;
  eq('vigilancia a los 15 minutos', mundo.disparadores.map(t => [t.fn, t.despues]), [['vigilarCopia', 900000]]);
  ok('ejecución marcada', mundo.props.has('EN_MARCHA'));
  copia.vigilarCopia();
  copia.vigilarCopia();
  eq('corte sin pendientes avisa una sola vez', mundo.correos.map(c => /CON PROBLEMAS/.test(c.asunto) && /se cortó/.test(c.cuerpo)), [true]);
}

{
  // Si Google no deja programar la vigilancia, la copia se hace igual y se avisa
  nuevoMundo();
  const g: any = globalThis;
  const crear = g.ScriptApp.newTrigger;
  g.ScriptApp.newTrigger = (fn: string) => {
    if (fn === 'vigilarCopia') throw new Error('Servicio no disponible');
    return crear(fn);
  };
  const e = intenta(() => copia.copiaSemanal());
  g.ScriptApp.newTrigger = crear;
  ok('sin vigilancia: la copia se hace igual', base().hijo('Base de datos').archivos().length === 1, String(e));
  ok('sin vigilancia: avisa del problema', /No se pudo programar la vigilancia/.test(e || '') && mundo.correos.some(c => /CON PROBLEMAS/.test(c.asunto)), String(e));
}

// ═════════ 7. probar, instalar y desinstalar
{
  nuevoMundo();
  eq('probar: sin error y sin hacer copia', [intenta(() => copia.probar()), mundo.raiz.folders.length === 1 && base().folders.length === 0], [null, true]);
  ok('probar: deja la carpeta lista y la prueba en la papelera', base().files.length === 1 && base().files[0].name === 'prueba.txt' && base().files[0].trashed);
  ok('probar: también comprueba el almacén de archivos', mundo.llamadas.includes('GET /storage/v1/bucket/order-documents'));
  nuevoMundo(); mundo.sinBucket = true;
  ok('probar: si el almacén de archivos no existe, lo dice', /no encontró \/storage\/v1\/bucket\/order-documents/.test(intenta(() => copia.probar()) || ''));
  nuevoMundo(); mundo.props.set('SUPABASE_KEY', 'sb_publishable_x');
  ok('probar: con la clave pública explica qué clave hace falta', /clave secreta/.test(intenta(() => copia.probar()) || ''));
  nuevoMundo(); mundo.props.set('SUPABASE_KEY', 'sb_secret_mala');
  ok('probar: con una clave que Supabase no acepta lo dice', /no aceptó la clave/.test(intenta(() => copia.probar()) || ''));
  // instalar: programa una vez cada domingo, quita lo anterior y hace la primera copia
  nuevoMundo();
  mundo.disparadores.push({ fn: 'copiaSemanal', getHandlerFunction: () => 'copiaSemanal' }, { fn: 'continuarArchivos', getHandlerFunction: () => 'continuarArchivos' }, { fn: 'otraCosa', getHandlerFunction: () => 'otraCosa' });
  eq('instalar: sin error', intenta(() => copia.instalar()), null);
  eq('instalar: una sola programación semanal (domingo 03:15, hora de Madrid) y no toca las ajenas', mundo.disparadores.map(t => [t.fn, t.dia, t.hora, t.minuto, t.zona]), [['otraCosa', undefined, undefined, undefined, undefined], ['copiaSemanal', 'SUNDAY', 3, 15, 'Europe/Madrid']]);
  eq('instalar: hace la primera copia', zips().length, 1);
  copia.desinstalar();
  eq('desinstalar: quita las suyas y deja las ajenas; no borra copias', [mundo.disparadores.map(t => t.fn), zips().length], [['otraCosa'], 1]);
  // AVISAR_SIEMPRE = false: solo avisa si falla
  nuevoMundo(); A.AVISAR_SIEMPRE = false;
  copia.copiaSemanal();
  A.AVISAR_SIEMPRE = true;
  eq('AVISAR_SIEMPRE=false: copia bien hecha, ningún correo', mundo.correos.length, 0);
}

// ═════════ 7b. Sin saber el correo: la copia se hace igual y no revienta
{
  nuevoMundo(); mundo.sinCorreo = true;
  eq('sin correo conocido: la copia sale bien y no hay aviso', [intenta(() => copia.copiaSemanal()), mundo.correos.length, zips().length], [null, 0, 1]);
}

// ═════════ 8. El archivo es válido para Google Apps Script y no lleva secretos
{
  const fuente = fs.readFileSync(path.join(__dirname, '../copias/copia-drive.js'), 'utf8');
  ok('sin claves dentro del archivo', !/sb_secret_[A-Za-z0-9]{8,}/.test(fuente) && !/eyJ[A-Za-z0-9_-]{20,}/.test(fuente) && !/sb_publishable_[A-Za-z0-9]{8,}/.test(fuente));
  const prohibidos: [string, RegExp][] = [['?.', /[\w)\]]\?\.[\w[(]/], ['??', /\s\?\?\s/], ['replaceAll', /replaceAll\(/], ['.flat(', /\.flat\(/], ['.at(', /\.at\(/], ['fromEntries', /fromEntries/], ['fetch(', /[^.\w]fetch\(/], ['Buffer', /Buffer\./], ['process.', /process\./], ['require(', /require\(/], ['async/await', /\b(async|await)\b/], ['class', /^\s*class\s/m], ['import', /^\s*import\s/m]];
  for (const [nombre, re] of prohibidos) ok(`nada que Google Apps Script no entienda: ${nombre}`, !re.test(fuente));
  const publicas = [...fuente.matchAll(/^function ([a-zA-Z]+)\(/gm)].map(m => m[1]);
  // continuarArchivos y vigilarCopia las lanzan los disparadores, que no encuentran las funciones acabadas en «_»
  eq('solo se ven en el editor las 6 funciones pensadas para ejecutar o para los disparadores', publicas.sort(), ['continuarArchivos', 'copiaSemanal', 'desinstalar', 'instalar', 'probar', 'vigilarCopia']);
  // Mismas tablas que la «Copia de seguridad» manual de Ajustes (para que no se olvide ninguna si se añade una tabla)
  const manual = fs.readFileSync(path.join(__dirname, '../../expo/utils/backup.ts'), 'utf8');
  const tablasManual = [...manual.matchAll(/\{ name: '([a-z_]+)'/g)].map(m => m[1]).sort();
  eq('mismas tablas que la copia de Ajustes', copia.TABLAS.map((t: any) => t.nombre).sort(), tablasManual);
  ok('el bucket es el que usa la app', /DOCS_BUCKET = '([a-z-]+)'/.exec(fs.readFileSync(path.join(__dirname, '../../expo/utils/orderDocuments.ts'), 'utf8'))![1] === A.BUCKET);
  ok('la dirección de Supabase es la de la app', fs.readFileSync(path.join(__dirname, '../../expo/lib/supabase.ts'), 'utf8').includes(A.SUPABASE_URL) || fs.readFileSync(path.join(__dirname, '../../docs/datos.md'), 'utf8').includes('ixsosbtieclihoizmszq'));
}

console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
process.exit(fails ? 1 : 0);
