/**
 * AO Gestiones · Copia semanal a Google Drive
 * ============================================
 * Se pega en un proyecto de Google Apps Script de TU cuenta de Google (script.google.com). Cada domingo de
 * madrugada guarda en tu Drive, dentro de «AO Gestiones · Copias»:
 *   · Base de datos / copia-AAAA-MM-DD_HHMM.zip   Todas las tablas (un .json por tabla), comprobado al guardar.
 *   · Archivos / order-documents / <pedido> / …   Los PDF y fotos de los pedidos. Solo añade; nunca borra.
 *   · Estado de la copia.txt                      Cómo salió la última copia.
 * Si algo falla te escribe un correo. La clave de Supabase NO está en este archivo: va en «Ajustes del proyecto →
 * Propiedades de la secuencia de comandos» con el nombre SUPABASE_KEY. Guía paso a paso: docs/copias.md.
 *
 * Funciones para ejecutar desde el editor: probar (no cambia nada importante), instalar (programa la copia semanal
 * y hace la primera), copiaSemanal (una copia ahora), desinstalar (quita la programación).
 * Las funciones que acaban en «_» son internas. Este mismo archivo se prueba en el ordenador con Drive y Supabase
 * simulados (tools/unit/copiaDrive.test.ts).
 */

// ───────────────────────── Ajustes (lo único que puede interesar cambiar)
const AJUSTES = {
  SUPABASE_URL: 'https://ixsosbtieclihoizmszq.supabase.co',
  BUCKET: 'order-documents', // dónde guarda la app los archivos de los pedidos
  CARPETA: 'AO Gestiones · Copias', // carpeta que se crea en «Mi unidad»
  ZONA: 'Europe/Madrid',
  DIA: 'SUNDAY',
  HORA: 3,
  SEMANAS_COMPLETAS: 12, // se guardan todas las copias de las últimas 12 semanas; de las anteriores, la primera de cada mes
  AVISAR_SIEMPRE: true, // true: un correo cada semana con el resultado; false: solo si algo falla
  PAGINA: 1000, // filas por petición (Supabase no da más de 1000)
  MAX_MS: 4.5 * 60 * 1000, // tiempo máximo por ejecución (Google corta a los 6 minutos); si falta, sigue en otra ejecución
  MAX_CONTINUACIONES: 30,
  REINTENTOS: 3,
};

// Mismas tablas (y orden) que la «Copia de seguridad» de Ajustes (expo/utils/backup.ts); el test las compara.
const TABLAS = [
  { nombre: 'orders', clave: 'id' },
  { nombre: 'manufacturers', clave: 'id' },
  { nombre: 'suppliers', clave: 'id' },
  { nombre: 'years', clave: 'year' },
  { nombre: 'order_history', clave: 'id' },
  // Usuarios: nombre, rol y si está activo; sin correos ni contraseñas (igual que la copia de Ajustes)
  { nombre: 'profiles', clave: 'id', columnas: 'id,display_name,role,active,created_at' },
  { nombre: 'admin_log', clave: 'id' }, // registro de administración: lleva nombres, pero ningún correo
];
const TABLAS_IGNORADAS = ['order_edit_locks']; // quién está editando ahora mismo: no tiene nada que guardar

// ───────────────────────── Funciones que se ejecutan desde el editor o desde la programación

/** Comprueba que todo está listo (clave, Supabase, Drive) sin hacer ninguna copia. Ejecútala primero. */
function probar() {
  comprobarClave_(claveSupabase_());
  const lineas = [];
  for (const t of TABLAS) lineas.push('  · ' + t.nombre + ': ' + contarFilas_(t) + ' filas');
  pedir_('get', '/storage/v1/bucket/' + AJUSTES.BUCKET); // el almacén de archivos también tiene que aceptar la clave
  lineas.push('  · almacén de archivos «' + AJUSTES.BUCKET + '»: accesible');
  const nuevas = tablasNuevas_();
  if (nuevas && nuevas.length) lineas.push('  ! Tablas que esta copia aún no guarda: ' + nuevas.join(', '));
  const raiz = carpetaRaiz_();
  const prueba = raiz.createFile('prueba.txt', 'Prueba de la copia de AO Gestiones', 'text/plain');
  prueba.setTrashed(true);
  const para = destinatario_();
  lineas.push('  · avisos por correo a: ' + (para || 'nadie (no se pudo saber tu correo)'));
  console.log('PRUEBA CORRECTA: Supabase responde, la clave sirve y se puede escribir en Drive (' + raiz.getUrl() + ').\n' + lineas.join('\n'));
}

/** Programa la copia semanal y hace la primera ahora. */
function instalar() {
  comprobarClave_(claveSupabase_());
  desinstalar();
  ScriptApp.newTrigger('copiaSemanal')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay[AJUSTES.DIA])
    .atHour(AJUSTES.HORA)
    .nearMinute(15)
    .inTimezone(AJUSTES.ZONA)
    .create();
  console.log('Copia semanal programada (domingos de madrugada). Haciendo la primera copia ahora…');
  copiaSemanal();
}

/** La copia completa: base de datos y archivos. Es la que ejecuta la programación. */
function copiaSemanal() {
  ejecutar_({ baseDeDatos: true, archivos: true });
}

/** Sigue con los archivos que no dio tiempo a copiar (se programa sola cuando hace falta). */
function continuarArchivos() {
  ejecutar_({ baseDeDatos: false, archivos: true });
}

/** Quita la programación (no borra nada de Drive). */
function desinstalar() {
  quitarProgramacion_('copiaSemanal');
  quitarProgramacion_('continuarArchivos');
  cancelarSeguridad_();
}

function cancelarSeguridad_() {
  PropertiesService.getScriptProperties().deleteProperty('EN_MARCHA');
  quitarProgramacion_('vigilarCopia');
}

/** La lanza sola la vigilancia, 15 minutos después de empezar cada copia: si Google la cortó, sigue o avisa. No hace falta ejecutarla a mano.
 *  (Sin «_» al final: Apps Script trata como privadas esas funciones y un disparador podría no encontrarla.) */
function vigilarCopia() {
  const props = PropertiesService.getScriptProperties();
  const fecha = props.getProperty('EN_MARCHA');
  if (!fecha) return;
  let raiz = null;
  let estado = { ahora: fecha, problemas: ['La ejecución anterior se cortó antes de terminar. Ejecuta «copiaSemanal» de nuevo.'] };
  try {
    raiz = carpetaRaiz_();
    const indice = leerIndice_(carpeta_(raiz, 'Archivos'));
    const avance = indice.avance;
    if (avance && avance.ahora === fecha) {
      estado = Object.assign({}, avance, { problemas: estado.problemas.concat(avance.problemas) });
    }
    if (estado.archivos && indice.pendientes.length) {
      props.setProperty('ULTIMO', JSON.stringify(avance));
      const errores = [];
      programarContinuacion_(errores);
      if (!errores.length) {
        cancelarSeguridad_();
        return;
      }
      estado.problemas = estado.problemas.concat(errores);
    }
  } catch (e) {
    estado.problemas.push(e.message);
  }
  avisar_(estado, raiz);
  cancelarSeguridad_();
  if (raiz) guardarTexto_(raiz, 'Estado de la copia.txt', textoEstado_(estado), 'text/plain');
}

// ───────────────────────── Una ejecución completa

function ejecutar_(que) {
  const inicio = Date.now();
  const ahora = new Date();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Ya hay otra copia en marcha. Espera a que termine.');
  const props = PropertiesService.getScriptProperties();
  try {
    // Vigilancia por si Google corta la ejecución a los 6 minutos. Si no se puede programar, la copia se hace igual y se avisa.
    const avisos = [];
    try {
      quitarProgramacion_('vigilarCopia');
      ScriptApp.newTrigger('vigilarCopia').timeBased().after(15 * 60000).create();
    } catch (e) {
      avisos.push('No se pudo programar la vigilancia por si Google corta la copia: ' + e.message);
    }
    const anterior = que.baseDeDatos ? null : leerJson_(props.getProperty('ULTIMO'));
    props.setProperty('EN_MARCHA', anterior ? anterior.ahora : ahora.toISOString());
    quitarProgramacion_('continuarArchivos');
    if (que.baseDeDatos) props.setProperty('CONTINUACIONES', '0');
    hacerCopia_(que, inicio, ahora, props, anterior, avisos);
  } finally {
    lock.releaseLock();
  }
}

function hacerCopia_(que, inicio, ahora, props, previo, avisos) {
  // «problemas» son los de esta ejecución (los que avisan por correo); «heredados», los de la copia semanal que la continúa
  let estado = { ahora: ahora.toISOString(), bd: null, archivos: null, quitadas: 0, problemas: avisos.slice(), heredados: [] };
  let raiz = null;
  let pendientes = 0;
  try {
    comprobarClave_(claveSupabase_());
    raiz = carpetaRaiz_();
    if (!que.baseDeDatos) {
      // Continuación: se parte del estado de la copia semanal y solo se renueva lo de archivos
      if (previo) estado = { ahora: previo.ahora, bd: previo.bd, archivos: null, quitadas: previo.quitadas || 0, problemas: estado.problemas, heredados: previo.problemas || [] };
    }
    let lista = null;
    if (que.baseDeDatos) {
      try {
        const r = copiaBaseDeDatos_(raiz, ahora);
        estado.bd = r.bd;
        estado.quitadas = r.quitadas;
        lista = r.archivos;
      } catch (e) {
        estado.problemas.push('Base de datos: ' + e.message);
      }
      const nuevas = tablasNuevas_();
      if (nuevas && nuevas.length) {
        estado.problemas.push('Hay tablas nuevas que esta copia no guarda: ' + nuevas.join(', ') + '. Pídele a Claude que las añada a la copia.');
      }
    }
    if (que.archivos) {
      if (que.baseDeDatos && lista === null) {
        estado.problemas.push('Archivos: no se copiaron porque no se pudo leer la base de datos (de ahí se sabe qué archivos hay).');
      } else {
        try {
          estado.archivos = copiaArchivos_(raiz, lista, inicio, estado, previo && previo.archivos);
          pendientes = estado.archivos.pendientes;
        } catch (e) {
          estado.problemas.push('Archivos: ' + e.message);
        }
      }
    }
    if (pendientes > 0) programarContinuacion_(estado.problemas);
  } catch (e) {
    estado.problemas.push(e.message);
  }
  try {
    if (raiz) guardarTexto_(raiz, 'Estado de la copia.txt', textoEstado_(estado), 'text/plain');
  } catch (e) {
    console.log('No se pudo escribir «Estado de la copia.txt»: ' + e.message);
  }
  props.setProperty('ULTIMO', JSON.stringify(resumenEstado_(estado)));
  avisar_(estado, raiz);
  cancelarSeguridad_();
  if (estado.problemas.length) throw new Error('La copia terminó con problemas:\n- ' + estado.problemas.join('\n- '));
  console.log(textoEstado_(estado));
}

function resumenEstado_(estado) {
  // Se recuerda para que una continuación sepa de dónde viene (cada problema se acorta: la propiedad admite 9 KB)
  const recordados = estado.heredados.concat(estado.problemas).slice(0, 10).map(function (p) { return String(p).slice(0, 300); });
  return { ahora: estado.ahora, bd: estado.bd, archivos: estado.archivos, quitadas: estado.quitadas, problemas: recordados };
}

// ───────────────────────── Base de datos

function copiaBaseDeDatos_(raiz, ahora) {
  const datos = {};
  const totales = {};
  for (const t of TABLAS) {
    datos[t.nombre] = leerTabla_(t);
    totales[t.nombre] = datos[t.nombre].length;
  }
  const lista = rutasDeArchivos_(datos);
  const nombreZip = nombreCopia_(ahora);
  const resumen = {
    aplicacion: 'AO Gestiones · Libro de pedidos',
    formato: 1,
    estructura: 'un .json por tabla',
    creada: ahora.toISOString(),
    proyecto: AJUSTES.SUPABASE_URL,
    totales: totales,
    archivos_referenciados: lista.length,
    tablas_sin_copiar: TABLAS_IGNORADAS,
  };
  const piezas = TABLAS.map(function (t) {
    return Utilities.newBlob(JSON.stringify(datos[t.nombre], null, 1), 'application/json', t.nombre + '.json');
  });
  piezas.push(Utilities.newBlob(JSON.stringify(resumen, null, 1), 'application/json', 'resumen.json'));
  piezas.push(Utilities.newBlob(textoLeeme_(ahora), 'text/plain', 'LEEME.txt'));
  const carpetaBD = carpeta_(raiz, 'Base de datos');
  const fichero = carpetaBD.createFile(Utilities.zip(piezas, nombreZip));
  try {
    verificarZip_(fichero, totales);
  } catch (e) {
    fichero.setTrashed(true);
    throw e;
  }
  // Solo con la copia nueva ya comprobada se quitan las más antiguas
  const quitadas = aplicarRetencion_(carpetaBD, ahora);
  return { bd: { zip: nombreZip, bytes: fichero.getSize(), totales: totales }, quitadas: quitadas, archivos: lista };
}

/** Lee una tabla entera, por páginas, y comprueba que salieron todas las filas. */
function leerTabla_(t) {
  const antes = contarFilas_(t);
  const filas = [];
  let vueltas = 0;
  while (filas.length < antes) {
    const filtro = filas.length ? '&' + t.clave + '=gt.' + encodeURIComponent(filas[filas.length - 1][t.clave]) : '';
    const r = pedir_('get', '/rest/v1/' + t.nombre + '?select=' + (t.columnas || '*') + '&order=' + t.clave + '.asc&limit=' + AJUSTES.PAGINA + filtro);
    const pagina = JSON.parse(r.getContentText());
    if (!Array.isArray(pagina)) throw new Error('«' + t.nombre + '»: Supabase dio una respuesta que no es una lista.');
    if (!pagina.length) break;
    for (const f of pagina) filas.push(f);
    if (++vueltas > 100000) throw new Error('«' + t.nombre + '»: demasiadas páginas.');
  }
  const despues = contarFilas_(t);
  const minimo = Math.min(antes, despues);
  if (filas.length < minimo) {
    throw new Error('«' + t.nombre + '»: se leyeron ' + filas.length + ' filas pero la tabla tiene ' + minimo + ' o más. La copia estaría incompleta.');
  }
  return filas;
}

/** Cuántas filas tiene la tabla según Supabase (sin leerla). */
function contarFilas_(t) {
  const r = pedir_('get', '/rest/v1/' + t.nombre + '?select=' + t.clave + '&limit=1', { cabeceras: { Prefer: 'count=exact' } });
  const total = totalDe_(r);
  if (total === null) throw new Error('Supabase no dijo cuántas filas tiene «' + t.nombre + '»; así no se puede comprobar que la copia esté entera.');
  return total;
}

/** Las tablas que existen en Supabase y esta copia no conoce (o null si no se pudo mirar). */
function tablasNuevas_() {
  try {
    const r = pedir_('get', '/rest/v1/');
    const rutas = Object.keys((JSON.parse(r.getContentText()) || {}).paths || {});
    const del = rutas.filter(function (p) { return p !== '/' && p.indexOf('/rpc/') !== 0; }).map(function (p) { return p.slice(1); });
    if (!del.length) return null;
    const conocidas = TABLAS.map(function (t) { return t.nombre; }).concat(TABLAS_IGNORADAS);
    return del.filter(function (n) { return conocidas.indexOf(n) < 0; });
  } catch (e) {
    console.log('No se pudo comprobar si hay tablas nuevas: ' + e.message);
    return null;
  }
}

/** Abre el .zip recién guardado en Drive y comprueba que cada tabla trae todas sus filas. */
function verificarZip_(fichero, totales) {
  if (!(fichero.getSize() > 0)) throw new Error('La copia se guardó vacía en Drive.');
  const partes = Utilities.unzip(fichero.getBlob());
  const por = {};
  for (const p of partes) por[p.getName()] = p;
  for (const t of TABLAS) {
    const p = por[t.nombre + '.json'];
    if (!p) throw new Error('Al comprobar la copia falta «' + t.nombre + '.json».');
    const n = JSON.parse(p.getDataAsString()).length;
    if (n !== totales[t.nombre]) throw new Error('Al comprobar la copia, «' + t.nombre + '» trae ' + n + ' filas y debería traer ' + totales[t.nombre] + '.');
  }
  if (!por['resumen.json']) throw new Error('Al comprobar la copia falta «resumen.json».');
}

function nombreCopia_(fecha) {
  return 'copia-' + Utilities.formatDate(fecha, AJUSTES.ZONA, 'yyyy-MM-dd_HHmm') + '.zip';
}

/**
 * Qué copias hay que quitar: las de más de `semanas` semanas, salvo la primera de cada mes. Nunca toca archivos que no
 * se llamen copia-AAAA-MM-DD_HHMM.zip. Va a la papelera de Drive (30 días para recuperarlas).
 */
function copiasQueSobran_(nombres, hoy, semanas) {
  const limite = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()) - semanas * 7 * 86400000;
  const antiguas = [];
  for (const n of nombres) {
    const m = /^copia-(\d{4})-(\d{2})-(\d{2})_(\d{4})\.zip$/.exec(n);
    if (!m) continue;
    if (Date.UTC(+m[1], +m[2] - 1, +m[3]) < limite) antiguas.push({ nombre: n, mes: m[1] + '-' + m[2] });
  }
  antiguas.sort(function (a, b) { return a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0; });
  const primeraDelMes = {};
  for (const a of antiguas) if (!primeraDelMes[a.mes]) primeraDelMes[a.mes] = a.nombre;
  return antiguas.filter(function (a) { return primeraDelMes[a.mes] !== a.nombre; }).map(function (a) { return a.nombre; });
}

function aplicarRetencion_(carpetaBD, ahora) {
  const ficheros = [];
  const it = carpetaBD.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (!f.isTrashed()) ficheros.push(f);
  }
  const sobran = copiasQueSobran_(ficheros.map(function (f) { return f.getName(); }), ahora, AJUSTES.SEMANAS_COMPLETAS);
  let quitadas = 0;
  for (const f of ficheros) {
    if (sobran.indexOf(f.getName()) >= 0) {
      f.setTrashed(true);
      quitadas++;
    }
  }
  return quitadas;
}

// ───────────────────────── Archivos adjuntos

/** Las rutas de todos los archivos que algún pedido tiene o tuvo (también los de versiones antiguas del historial). */
function rutasDeArchivos_(datos) {
  const vistas = {};
  const lista = [];
  const mirar = function (documentos) {
    if (!Array.isArray(documentos)) return;
    for (const d of documentos) {
      if (d && typeof d.path === 'string' && d.path && !vistas[d.path]) {
        vistas[d.path] = true;
        lista.push({ ruta: d.path, tam: typeof d.size === 'number' ? d.size : null });
      }
    }
  };
  for (const o of datos.orders || []) mirar(o.documents);
  for (const h of datos.order_history || []) mirar(h.snapshot && h.snapshot.documents);
  return lista;
}

/** Copia a Drive los archivos que aún no están. Devuelve el recuento; lo que no da tiempo queda «pendiente». */
function copiaArchivos_(raiz, lista, inicio, estado, prev) {
  const carpetaArchivos = carpeta_(raiz, 'Archivos');
  const indice = leerIndice_(carpetaArchivos);
  const continuacion = lista === null;
  if (continuacion) lista = indice.pendientes; // continuación: lo que quedó sin copiar
  const cache = {};
  const referenciados = prev ? prev.referenciados : lista.length;
  if (!continuacion) {
    // Revisar también los archivos antiguos que ya no salen en los pedidos.
    const rutas = new Set(lista.map(function (a) { return a.ruta; }));
    for (const ruta of Object.keys(indice.copiados).concat(Object.keys(indice.reparar))) {
      if (!rutas.has(ruta)) lista.push({ ruta: ruta });
    }
  }
  let recuperados = (prev && prev.recuperados) || 0;
  let nuevos = prev ? prev.nuevos : 0;
  let enDrive = prev ? prev.enDrive : 0;
  // El recuento y la cola se guardan juntos para poder retomar el mismo punto.
  function guardarAvance(restantes) {
    estado.archivos = { referenciados: referenciados, recuperados: recuperados, enDrive: enDrive, nuevos: nuevos, pendientes: restantes.length };
    guardarIndice_(carpetaArchivos, indice, restantes, resumenEstado_(estado));
  }
  guardarAvance(lista);
  let desdeGuardado = 0;
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (Date.now() - inicio >= AJUSTES.MAX_MS) {
      guardarAvance(lista.slice(i));
      return estado.archivos;
    }
    const anterior = indice.copiados[a.ruta];
    if (anterior && !archivoValido_(anterior)) {
      // Conservar el tamaño incluso si la descarga falla y se reintenta otra semana.
      indice.reparar[a.ruta] = anterior.tam;
      delete indice.copiados[a.ruta];
    }
    if (!indice.copiados[a.ruta]) {
      if (Date.now() - inicio >= AJUSTES.MAX_MS) {
        guardarAvance(lista.slice(i));
        return estado.archivos;
      }
      try {
        const como = copiarArchivo_(carpetaArchivos, a, indice, cache);
        if (indice.reparar[a.ruta] !== undefined) {
          recuperados++;
          delete indice.reparar[a.ruta];
        } else if (como === 'copiado') nuevos++;
      } catch (e) {
        estado.problemas.push('No se pudo copiar el archivo «' + a.ruta + '»: ' + e.message);
      }
    }
    if (indice.copiados[a.ruta]) enDrive++;
    if (++desdeGuardado >= (anterior ? 100 : 20)) {
      guardarAvance(lista.slice(i + 1));
      desdeGuardado = 0;
    }
  }
  guardarAvance([]);
  return estado.archivos;
}

function archivoValido_(entrada) {
  try {
    const archivo = DriveApp.getFileById(entrada.id);
    return !archivo.isTrashed() && archivo.getSize() === entrada.tam;
  } catch (e) {
    // Drive lanza una excepción si el archivo ya no existe.
    return false;
  }
}

function copiarArchivo_(base, a, indice, cache) {
  const partes = [AJUSTES.BUCKET].concat(a.ruta.split('/').filter(function (p) { return p; }));
  const nombre = partes.pop();
  if (!nombre) throw new Error('la ruta no tiene nombre de archivo');
  const dir = carpetaDe_(base, partes, cache);
  // ¿Ya está en Drive (por ejemplo, si se perdió el índice)? Entonces no se vuelve a copiar.
  const esperado = indice.reparar[a.ruta];
  const it = dir.getFilesByName(nombre);
  while (it.hasNext()) {
    const f = it.next();
    if (!f.isTrashed() && f.getSize() > 0 && (esperado === undefined || f.getSize() === esperado)) {
      indice.copiados[a.ruta] = { id: f.getId(), tam: f.getSize() };
      return 'ya estaba';
    }
  }
  const r = pedir_('get', '/storage/v1/object/' + AJUSTES.BUCKET + '/' + a.ruta.split('/').map(encodeURIComponent).join('/'));
  const blob = r.getBlob();
  const bytes = blob.getBytes().length;
  if (!(bytes > 0)) throw new Error('el archivo llegó vacío');
  if (esperado !== undefined && bytes !== esperado) throw new Error('el tamaño descargado no coincide con el índice');
  blob.setName(nombre);
  const f = dir.createFile(blob);
  if (f.getSize() !== bytes) {
    f.setTrashed(true);
    throw new Error('se guardó con otro tamaño (' + f.getSize() + ' en vez de ' + bytes + ' bytes)');
  }
  indice.copiados[a.ruta] = { id: f.getId(), tam: bytes };
  return 'copiado';
}

function leerIndice_(carpetaArchivos) {
  const f = buscarArchivo_(carpetaArchivos, 'indice-archivos.json');
  const j = f ? leerJson_(f.getBlob().getDataAsString()) : null;
  return { avance: j && j.avance, reparar: (j && j.reparar) || {}, copiados: (j && j.copiados) || {}, pendientes: (j && j.pendientes) || [] };
}

function guardarIndice_(carpetaArchivos, indice, pendientes, avance) {
  indice.pendientes = pendientes;
  guardarTexto_(carpetaArchivos, 'indice-archivos.json', JSON.stringify({ version: 1, avance: avance, actualizado: new Date().toISOString(), copiados: indice.copiados, reparar: indice.reparar, pendientes: pendientes }), 'application/json');
}

function programarContinuacion_(problemas) {
  const props = PropertiesService.getScriptProperties();
  const hechas = parseInt(props.getProperty('CONTINUACIONES') || '0', 10);
  if (hechas >= AJUSTES.MAX_CONTINUACIONES) {
    problemas.push('Quedan archivos por copiar y ya se hicieron ' + hechas + ' ejecuciones seguidas. Ejecuta «copiaSemanal» a mano o pídele ayuda a Claude.');
    return;
  }
  props.setProperty('CONTINUACIONES', String(hechas + 1));
  quitarProgramacion_('continuarArchivos');
  ScriptApp.newTrigger('continuarArchivos').timeBased().after(60 * 1000).create();
}

function quitarProgramacion_(funcion) {
  for (const t of ScriptApp.getProjectTriggers()) {
    if (t.getHandlerFunction() === funcion) ScriptApp.deleteTrigger(t);
  }
}

// ───────────────────────── Supabase

function claveSupabase_() {
  const k = PropertiesService.getScriptProperties().getProperty('SUPABASE_KEY');
  if (!k || !k.trim()) {
    throw new Error('Falta la clave de Supabase. En «Ajustes del proyecto» (la rueda dentada), en «Propiedades de la secuencia de comandos», añade una propiedad llamada SUPABASE_KEY con la clave secreta.');
  }
  return k.trim();
}

/** Rechaza la clave pública: con ella RLS devolvería las tablas vacías y la copia saldría «bien» pero sin datos. */
function comprobarClave_(clave) {
  if (/^sb_publishable_/.test(clave)) {
    throw new Error('Esa es la clave pública (sb_publishable_…). Hace falta la clave secreta (sb_secret_…) o la service_role.');
  }
  if (/^eyJ/.test(clave)) {
    let rol = null;
    try {
      let p = clave.split('.')[1] || '';
      while (p.length % 4) p += '=';
      rol = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p)).getDataAsString()).role || null;
    } catch (e) {
      rol = null; // no se pudo leer: se sigue y que decida Supabase
    }
    if (rol && rol !== 'service_role') {
      throw new Error('Esa clave es de tipo «' + rol + '» (pública). Hace falta la clave service_role o una clave secreta.');
    }
  }
}

function sinParametros_(ruta) {
  return ruta.split('?')[0];
}

/** Una petición a Supabase con reintentos si hay un fallo pasajero. Devuelve la respuesta o lanza un error en español. */
function pedir_(metodo, ruta, opciones) {
  const o = opciones || {};
  const clave = claveSupabase_();
  const cabeceras = { apikey: clave };
  if (/^eyJ/.test(clave)) cabeceras.Authorization = 'Bearer ' + clave; // las claves sb_secret_ no son JWT: solo «apikey»
  const extra = o.cabeceras || {};
  for (const k in extra) cabeceras[k] = extra[k];
  const peticion = { method: metodo, headers: cabeceras, muteHttpExceptions: true, followRedirects: true };
  if (o.json !== undefined) {
    peticion.contentType = 'application/json';
    peticion.payload = JSON.stringify(o.json);
  }
  let ultimo = '';
  for (let intento = 1; intento <= AJUSTES.REINTENTOS; intento++) {
    let r = null;
    try {
      r = UrlFetchApp.fetch(AJUSTES.SUPABASE_URL + ruta, peticion);
    } catch (e) {
      ultimo = 'No se pudo conectar con Supabase (' + sinParametros_(ruta) + '): ' + String(e.message || e).split(clave).join('***');
    }
    if (r) {
      const codigo = r.getResponseCode();
      if (codigo >= 200 && codigo < 300) return r;
      ultimo = explicarError_(codigo, ruta, r, clave);
      if (codigo !== 429 && codigo < 500) throw new Error(ultimo); // un error «de verdad» no mejora reintentando
    }
    if (intento < AJUSTES.REINTENTOS) Utilities.sleep(2000 * intento);
  }
  throw new Error(ultimo);
}

function explicarError_(codigo, ruta, r, clave) {
  const donde = sinParametros_(ruta);
  if (codigo === 401 || codigo === 403) {
    return 'Supabase no aceptó la clave (código ' + codigo + ') al pedir ' + donde + '. Revisa que SUPABASE_KEY sea la clave secreta, bien copiada y no revocada.';
  }
  if (codigo === 404) return 'Supabase no encontró ' + donde + ' (código 404).';
  if (codigo >= 500) return 'Supabase tiene un problema ahora mismo (código ' + codigo + ') al pedir ' + donde + '.';
  let detalle = '';
  try {
    detalle = String(r.getContentText()).slice(0, 200).split(clave).join('***');
  } catch (e) {
    detalle = '';
  }
  return 'Supabase respondió con el código ' + codigo + ' al pedir ' + donde + (detalle ? ': ' + detalle : '.');
}

function cabecera_(r, nombre) {
  const h = r.getAllHeaders() || {};
  const buscado = nombre.toLowerCase();
  for (const k in h) {
    if (k.toLowerCase() === buscado) return Array.isArray(h[k]) ? h[k][0] : h[k];
  }
  return null;
}

// De la cabecera Content-Range («0-0/1234», o «asterisco/0» si la tabla está vacía) saca el total: 1234 (o null si no viene)
function totalDe_(r) {
  const v = cabecera_(r, 'Content-Range');
  const m = v ? /\/(\d+)\s*$/.exec(String(v)) : null;
  return m ? parseInt(m[1], 10) : null;
}

// ───────────────────────── Drive

function carpeta_(padre, nombre) {
  const it = padre.getFoldersByName(nombre);
  while (it.hasNext()) {
    const c = it.next();
    if (!c.isTrashed()) return c;
  }
  return padre.createFolder(nombre);
}

function carpetaDe_(base, partes, cache) {
  let actual = base;
  let clave = '';
  for (const p of partes) {
    clave += '/' + p;
    if (!cache[clave]) cache[clave] = carpeta_(actual, p);
    actual = cache[clave];
  }
  return actual;
}

/** La carpeta «AO Gestiones · Copias»; se recuerda por su id para que no importe si le cambias el nombre. */
function carpetaRaiz_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_RAIZ_ID');
  if (id) {
    try {
      const c = DriveApp.getFolderById(id);
      if (!c.isTrashed()) return c;
    } catch (e) {
      // la carpeta ya no existe: se crea otra
    }
  }
  const c = carpeta_(DriveApp.getRootFolder(), AJUSTES.CARPETA);
  props.setProperty('CARPETA_RAIZ_ID', c.getId());
  return c;
}

function buscarArchivo_(carpeta, nombre) {
  const it = carpeta.getFilesByName(nombre);
  while (it.hasNext()) {
    const f = it.next();
    if (!f.isTrashed()) return f;
  }
  return null;
}

function guardarTexto_(carpeta, nombre, texto, tipo) {
  const f = buscarArchivo_(carpeta, nombre);
  if (f) {
    f.setContent(texto);
    return f;
  }
  return carpeta.createFile(nombre, texto, tipo);
}

function leerJson_(texto) {
  try {
    return texto ? JSON.parse(texto) : null;
  } catch (e) {
    return null;
  }
}

// ───────────────────────── Textos y avisos

function fecha_(d) {
  return Utilities.formatDate(d, AJUSTES.ZONA, 'dd/MM/yyyy HH:mm');
}

function textoLeeme_(ahora) {
  return [
    'COPIA DE SEGURIDAD · AO Gestiones · Libro de pedidos',
    'Creada el ' + fecha_(ahora) + ' (hora de Madrid).',
    '',
    'Qué hay aquí: un archivo .json por tabla de la base de datos, y resumen.json con cuántas filas tiene cada una.',
    '  orders.json         pedidos, con su cliente, productos, envíos y la lista de archivos',
    '  order_history.json  historial de cambios y pedidos borrados (cada vez que se cambia un pedido se guarda cómo estaba)',
    '  manufacturers.json  referencias de pedido',
    '  suppliers.json      fabricantes',
    '  years.json          años',
    '  profiles.json       usuarios (nombre, rol y si está activo; sin correos ni contraseñas)',
    '  admin_log.json      registro de administración (copias, cambios de usuarios y borrados)',
    '',
    'Los archivos adjuntos (PDF y fotos) no van dentro del .zip: están en la carpeta «Archivos» de esta misma carpeta de Drive.',
    'Para recuperar algo: abre una sesión con Claude en el proyecto AO Gestiones, dile qué quieres recuperar y de qué fecha.',
  ].join('\n');
}

function filasTexto_(totales) {
  const etiqueta = { orders: 'pedidos', order_history: 'historial', manufacturers: 'referencias', suppliers: 'fabricantes', years: 'años', profiles: 'usuarios', admin_log: 'apuntes del registro' };
  return TABLAS.map(function (t) { return (totales[t.nombre] || 0) + ' ' + (etiqueta[t.nombre] || t.nombre); }).join(', ');
}

function textoEstado_(estado) {
  const L = [];
  const problemas = (estado.heredados || []).concat(estado.problemas);
  L.push('Última copia: ' + fecha_(new Date(estado.ahora)) + ' (hora de Madrid)');
  L.push('Resultado: ' + (problemas.length ? 'CON PROBLEMAS' : estado.archivos && estado.archivos.pendientes ? 'EN CURSO' : 'CORRECTA'));
  if (estado.bd) {
    L.push('Base de datos: ' + estado.bd.zip + ' (' + Math.round(estado.bd.bytes / 1024) + ' KB) · ' + filasTexto_(estado.bd.totales));
    if (estado.quitadas) L.push('Copias antiguas quitadas: ' + estado.quitadas + ' (están 30 días en la papelera de Drive)');
  } else {
    L.push('Base de datos: no se pudo copiar esta vez');
  }
  if (estado.archivos) {
    const a = estado.archivos;
    L.push('Archivos adjuntos: ' + a.referenciados + ' en los pedidos · ' + a.enDrive + ' ya en Drive (' + a.nuevos + ' nuevos hoy)' + (a.recuperados ? ' · ' + a.recuperados + ' recuperados (faltaban o estaban dañados en Drive)' : '') + (a.pendientes ? ' · ' + a.pendientes + ' pendientes (siguen en unos minutos)' : ''));
  }
  if (problemas.length) {
    L.push('');
    L.push('Problemas:');
    for (const p of problemas) L.push('- ' + p);
  }
  return L.join('\n');
}

/** El correo de quien tiene la cuenta de Google donde está este script (a él van los avisos). */
function destinatario_() {
  let correo = '';
  try {
    correo = Session.getEffectiveUser().getEmail();
  } catch (e) {
    correo = '';
  }
  if (!correo) {
    try {
      correo = Session.getActiveUser().getEmail();
    } catch (e) {
      correo = '';
    }
  }
  return correo || '';
}

function avisar_(estado, raiz) {
  const mal = estado.problemas.length > 0;
  if (!mal && (!AJUSTES.AVISAR_SIEMPRE || estado.heredados.length || (estado.archivos && estado.archivos.pendientes))) return;
  try {
    const para = destinatario_();
    if (!para) {
      console.log('No se pudo saber tu correo, así que no se envía el aviso.');
      return;
    }
    const asunto = 'AO Gestiones · Copia de seguridad: ' + (mal ? 'CON PROBLEMAS' : 'correcta');
    const cuerpo = textoEstado_(estado) + (raiz ? '\n\nCarpeta en Drive: ' + raiz.getUrl() : '') + (mal ? '\n\nSi no sabes qué hacer, abre una sesión con Claude en el proyecto AO Gestiones y pega este correo.' : '');
    MailApp.sendEmail(para, asunto, cuerpo);
  } catch (e) {
    console.log('No se pudo enviar el correo de aviso: ' + e.message);
  }
}

// Para las pruebas en el ordenador (en Google Apps Script «module» no existe y esto no hace nada)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    AJUSTES, TABLAS, TABLAS_IGNORADAS,
    probar, instalar, copiaSemanal, continuarArchivos, desinstalar, vigilarCopia,
    copiasQueSobran_, nombreCopia_, rutasDeArchivos_, comprobarClave_, totalDe_, textoEstado_,
  };
}
