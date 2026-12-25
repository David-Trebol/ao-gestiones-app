# Pruebas (tools/)

Las pruebas e2e usan **Playwright con un Supabase simulado** (`tools/e2e/mock.js`): no tocan la base de datos real. El tiempo real también se simula (`routeRealtime(ctx)`: `rt.change(tabla, tipo, fila)` manda un aviso y `rt.closeAll()` corta la conexión).
Casi todas aceptan `BASE=https://ao-gestiones-pedidos.vercel.app` para probar la web publicada con Supabase igualmente simulado (t1, t2, t4, t7, t10–t29 y las de capturas).

```bash
cd tools && npm install && npx playwright install chromium
./serve.sh out/dist 8780                     # servir la compilación (en Mac sin setsid: npx -y serve -s out/dist -l 8780)
PORT=8780 node e2e/t1.js                     # entrar / contraseña incorrecta
PORT=8780 node e2e/t2.js                     # crear, editar, decimales, renumerar, duplicar, borrar
PORT=8780 node e2e/t4.js                     # duplicar año, búsqueda, fabricantes, ajustes, salir
PORT=8780 node e2e/t9-home.js                # inicio, filtros, detalle, estado, autocompletar, seguimiento
PORT=8780 node e2e/t5-scan.js samples/01-factura-proveedor.pdf 390 prueba   # lectura de documentos (también con BASE=https://…; sirve cualquier archivo de samples/)
PORT=8780 node e2e/t7-errors.js              # errores de lectura y cancelar
PORT=8780 node e2e/t10-fase2.js              # selector de fabricante con buscador, menú de fabricantes, copia completa, borrado protegido
PORT=8780 node e2e/t11-solapes.js            # que al cambiar de pantalla no se vea la anterior por debajo (BASE=https://… para probar la web publicada)
PORT=8780 node e2e/t12-buscadores.js         # Buscador: qué encuentra (CP, teléfono, email, producto, archivo…), filtros, ejemplos y a dónde lleva (ficha, carpeta, año, Referencias, Fabricantes), «Volver» y «atrás» del navegador; sin los buscadores antiguos
PORT=8780 node e2e/t13-solapes-elementos.js  # detector de elementos que se pisan o se salen (también dentro de la barra de navegación), en 7 tamaños, claro y oscuro (BIG=1 con 300 pedidos; ONLY=horizontal,xs solo esos tamaños; PAGES=gráficos,ficha solo esas pantallas; BASE=https://… para la web publicada)
PORT=8780 node e2e/t20-cabeceras.js         # cabeceras de seguridad (CSP): entrar, leer PDF y foto, Excel (BASE=https://… para las reales)
PORT=8780 node e2e/t21-permisos.js          # borrar referencias: el admin sí, el usuario normal no ve la opción
PORT=8780 node e2e/t14-ficha.js              # ficha de solo lectura: nada se cambia desde ella, todo a la vista, sin menú «…» (eliminar, con confirmación, está en el editor), «Editar» por bloque, referencia en el editor
PORT=8780 node e2e/t23-historial.js          # historial de cambios en la ficha y «Restaurar» (salir sin guardar no cambia nada)
PORT=8780 node e2e/t22-editor.js             # editor: seguimiento de productos, entrega, archivos (subida, panel, visor), resumen de cambios, aviso al salir
PORT=8780 node e2e/t25-graficos.js           # Gráficos: cifras, filtros, barras, tablas, «Aún sin facturar», resumen económico de la ficha (móvil y ordenador), solo admin; las 6 pestañas: solo iconos en 320 y 360, con nombres desde 375, y barra lateral en 844×390, 812×375, 768, 1024 y 1440
PORT=8780 node e2e/shots-graficos.js        # capturas de Gráficos y del resumen de la ficha en 7 tamaños (DARK=1 oscuro, ONLY=xs,movil)
PORT=8780 node e2e/t24-seguridad.js          # bloqueo de edición, aviso si otra persona guardó antes, importe «1.234,56», papelera, copia de seguridad, cierre tras 8 h
PORT=8780 node e2e/t26-auditoria.js          # arreglos de la auditoría: ficha y editor por enlace, página inexistente, papelera, años, avisos sobre ventanas, sesión sin conexión, guardar un pedido que otro borró y doble clic en «Guardar»
PORT=8780 node e2e/t27-cuentas.js            # contraseña errónea, recuperar contraseña, cuenta desactivada, alta de usuario con sus avisos, tema guardado, correo de la ficha
PORT=8780 node e2e/t28-ocr-fotos.js          # lector con OCR en la propia app: foto, foto girada y PDF escaneado (empresa, NIF, CP) sin llamadas externas
PORT=8780 node e2e/t29-volumen-archivos.js  # tiempo real por partes, ponerse al día (reconexión, carga, vuelta a la pestaña), carpetas de 50 en 50, archivos reducidos y sin caché
N=1000,5000,10000 PERFILES=ordenador,movil FOCO=1 PORT=8780 node e2e/perf-volumen.js   # medición con miles de pedidos (OUT=archivo.json guarda los datos)
PORT=8780 node e2e/t30-tanda1.js            # «Deshacer» al eliminar (aviso, recuperar, abrir, se cierra solo, ratón encima, ya recuperado), Ctrl + K / Cmd + K, versión en Ajustes, errores del servidor en español al crear un usuario y «volver» a la lista como estaba (EXPECT_SHA=<código> para exigir la versión publicada; tarda ~1 min por tamaño)
PORT=8780 node e2e/t32-arreglos-auditoria.js # Auditoría del 17/12/2026: «1,5»/«-3» en Cantidad y «12,3,4» en un importe avisan y dejan el número bueno (ordenador, móvil y tabla ancha), guardar sin conexión no dice «eliminado», entrar sin conexión no dice «desactivada», fecha del Excel a las 0:30
PORT=8780 node e2e/t33-mejoras-visuales.js  # Mejoras visuales del 17/12/2026: estados en una fila y primer pedido a la vista en 390, 3 + 2 en 320, cliente antes que la referencia (tarjeta y Buscador), estado calculado del editor entero y con «Cancelar pedido» de 40 px (390 y 320), cifras de la ficha en 2 × 2 en tablet, sello «PDF» y botones de 44 px, gráficos con 120 px por periodo como mucho, grises del modo oscuro
PORT=8780 node e2e/t34-estado-por-productos.js  # Estado del pedido según sus productos: «Enviado parcialmente» y «Entregado parcialmente» en lista, Buscador y ficha (borde discontinuo, paso a medias, «3 de 4 entregados»), contadores y filtro por etapa, pedidos de antes sin cambios; ordenador, móvil y móvil oscuro
PORT=8780 node e2e/t35-ficha-movil.js  # Ficha (18/12/2026): en 390 × 844 se ve el primer producto al abrir; cabecera corta en móvil y tablet (sin dirección ni productos, con fecha, teléfono, email y IVA junto al total), «Productos» antes que «Progreso»; producto con «sin IVA» y con IVA, cifras en dos líneas sin perder ninguna y «Sin fabricante» en una línea; en ordenador la cabecera como antes; nada se sale en 320, 390, 844 × 390, 768 y 1440
PORT=8780 node e2e/t36-orden-referencia.js  # Orden dentro de una referencia (20/12/2026): en la carpeta ACM 2026, 634, 633 y 628 (la más alta arriba aunque se creara antes) y detrás el pedido sin número propio; en 1440, 768 y 390
PORT=8780 node e2e/t37-ficha-editar.js       # Ficha y editor (20/12/2026): «Editar pedido» arriba (sin «…»); al bajar, barra fija con volver, referencia, cliente y «Editar», dentro de la pantalla y sin pisarse; «Duplicar» y «Eliminar» al final del editor, a la vista y sin taparse; duplicar (con el servidor lento, «Duplicando…» y un segundo toque no hace nada), «Eliminar» no borra si otra persona tiene el pedido bloqueado, y eliminar con un cambio sin guardar (avisa, vuelve a Pedidos sin preguntar y «Deshacer» lo recupera); con la barra oculta, sus botones no reciben el foco del teclado; el pedido nuevo no los tiene; con «reducir movimiento» la barra no se desliza. En 1920, 1440, 1024, 768, 844 × 390, 390 y 320 (ONLY=390x844 para uno solo)
PORT=8780 node e2e/t38-explorador.js        # Pedidos como un explorador (20/12/2026): /pedidos/2026 y /pedidos/2026/ACM con título, «‹ adónde vuelve» y ruta; «‹ ACM», atrás y adelante del navegador; al recargar sigue en el mismo sitio y «volver» sube; recuerda «Por año y referencia»; la ruta del pedido y la barra fija llevan a cada nivel; «Pedidos» del menú cierra el pedido y deja su carpeta (otra vez: al principio); lo abierto desde el Buscador vuelve al Buscador con lo buscado (botón y navegador); al recargar un pedido, «‹ ACM»; desde la lista, «‹ Pedidos»; enlaces antiguos. En 390 y 1440
PORT=8780 node e2e/t39-accesibilidad.js      # Accesibilidad (21/12/2026): en ~50 pantallas, ventanas y avisos, claro y oscuro: letra de 12 px o más (casillas de 16 en el móvil), contraste de 4,5:1, zonas de toque de 44 px y controles con nombre; «Enter» en Referencias y Fabricantes; pantalla de error con el tema y los detalles plegados (SIZES=390x844 TEMAS=claro solo eso; VER=1 lista también los iconos de menos de 3:1)
PORT=8780 node e2e/t40-aspecto.js            # Aspecto y colocación (21/12/2026): las seis pestañas con el mismo ancho y título, columnas de Referencias y Fabricantes, nombres para crear, ventanas que caben, primer pedido a la vista en el móvil tumbado, avisos que filtran, un solo «Leer documento», hueco de las tarjetas del editor, aviso a la vista si no se puede leer un documento, Papelera (volver y vacía), que nada tape «volver» ni «Editar» y que pulsar dos veces no guarde dos veces los años. En 9 tamaños a la vez (SIZES=390x844 para uno)
PORT=8780 node e2e/t41-seguridad.js          # Seguridad (21/12/2026): código del móvil al entrar (equivocado, pegado con espacio, al recargar, con otra cuenta, contraseña olvidada, activado o cerrado desde otro dispositivo), activarlo y quitarlo, registro de administración, copia y «Eliminar todo» apuntados, usuario normal sin nada de eso, letra propia, lo que llega a destiempo (cancelar «Eliminar todo» con la copia a medias, otra cuenta en otra pestaña, activar en dos pestañas, la sesión cerrada mientras se activa o se escribe el código, entrar al día siguiente, el registro sin conexión, la lista vacía sin poder comprobar la sesión, el tiempo real con el código) y ninguna conexión fuera de la web y de Supabase (SIZES=390x844,…; TANDA=1 solo las de tamaños, TANDA=2 solo las de una vez; SOLO_FALLOS=1)
PORT=8780 node e2e/t42-control.js            # Control del negocio (25/12/2026): vista «Hoy», «Pendiente» de Fabricantes, hoja en PDF (y que no lleve nada interno), pedido nuevo para el mismo cliente, avisos de NIF y email y filtros del Buscador, en los 7 tamaños. SIZES para elegirlos, OUT para fotos, DARK=1 en oscuro
PORT=8780 node e2e/t31-notas.js             # «Notas» del pedido: ficha (orden y bloque vacío), «Editar» → apartado del editor, resumen de cambios, historial plegado y desplegado, Buscador (la referencia de otro pedido saca los dos, también sin ceros) y «Duplicar» copia las notas
PORT=8780 node e2e/shots-auditoria.js        # capturas de la entrada y 14 pantallas en 7 tamaños + desbordes y errores (DARK=1 oscuro, ONLY=xs,movil)
node e2e/shots-editor.js                     # capturas del editor en 7 tamaños (DARK=1 oscuro, NOFILE=1 sin archivo → tabla a ≥1680)
node e2e/shots-dark.js 8780                  # capturas en modo oscuro; también shots-login.js y shots-carpetas.js
node e2e/shots.js <prefijo> 8780 [normal|big] home,detail,form,manufacturers,settings   # capturas en 6 tamaños + comprobación de desbordes
cd unit && bun run calc.test.ts              # fórmulas
cd unit && bun run search.test.ts            # motor del Buscador (acentos, CP, teléfono, NIF, referencias, clientes y productos agrupados, carpetas «ESP 2026»)
cd unit && bun run analytics.test.ts         # cifras de Gráficos (entregados del todo, coste solo con coste apuntado, meses y trimestres)
cd unit && bun run orderStatus.test.ts       # estado del pedido según sus productos («Enviado parcialmente», pedidos de antes, Cancelado)
cd unit && bun run hoy.test.ts               # qué pedido va en cada grupo de «Hoy» y qué falta con cada fabricante
cd unit && bun run nif.test.ts               # NIF, NIE y CIF, email y NIF repetido con otro nombre
cd unit && bun run orderSheet.test.ts        # hoja de pedido en PDF: archivo bien formado, importes, nada interno y varias páginas
cd unit && bun run numbers.test.ts           # lectura de importes escritos a mano (coma decimal, punto de miles)
cd unit && bun run contact.test.ts           # enlaces de teléfono y correo (texto detrás, dos teléfonos, «?cc=» añadido)
cd unit && bun run references.test.ts        # orden dentro de una referencia: la referencia propia más alta arriba, sin número propio detrás
cd unit && bun run ordersSync.test.ts         # unir lo cambiado con la lista (orden, borrados, nada que cambiar)
cd unit && bun run serverErrors.test.ts      # errores del servidor en español (traducciones, lo ya español se deja igual, aviso general) y etiqueta de versión de Ajustes
cd unit && bun run codigoMovil.test.ts       # código del móvil: cuándo hace falta, limpiar lo pegado, clave y dibujo, avisos en español
cd unit && bun run registro.test.ts          # registro de administración: cada apunte en palabras y estado de la revisión de permisos
cd unit && bun run copiaDrive.test.ts         # copia semanal a Drive (tools/copias/copia-drive.js) con Drive, Supabase y Apps Script simulados: tablas por páginas, copia comprobada, archivos sin duplicar, copias antiguas, fallos y avisos, poco tiempo, programación; el archivo no usa nada que Apps Script no entienda ni lleva claves
cd unit && bun run pdfFromJpegs.test.ts       # PDF hecho con las fotos de sus páginas (se abre con PDF.js)
cd docread && bun run check.ts               # lector con los 7 documentos de muestra (necesita pdfjs-dist 3.11 y tesseract con «spa»; la web usa PDF.js 6.5.438)
```

Código del móvil en el simulador: `mock.factores = [{ id, factor_type: 'totp', status: 'verified' }]` lo deja activado y `CODIGO` (de `mock.js`) es el que da por bueno; sin él, el simulador no enseña datos, como el servidor. `mock.sesionMuerta = true` simula una sesión cerrada desde otro dispositivo y `mock.fallaRegistro = true`, que no se pueda apuntar.

El simulador también hace de Storage (subir y descargar archivos), guarda `order_history` como el disparador real (cambios y borrados), entiende `.range()`/`.limit()` y las funciones del bloqueo de edición (`mock.lockHolder = { name }` simula que otra persona edita; `mock.rpcCalls` apunta las llamadas). Playwright no deja leer el contenido de un archivo subido como Blob: el simulador lo apunta igual y, al descargarlo, sirve el que la prueba ponga en `mock.uploadFallback`.

`seed.js` = 5 pedidos de ejemplo; `seedbig.js` = 300 pedidos con nombres largos, importes grandes y 40 líneas. Capturas y resultados en `tools/out/` (ignorado por git). Las pruebas de `tools/e2e` están ajustadas a la interfaz publicada (diseño estilo Apple y fase 2).
