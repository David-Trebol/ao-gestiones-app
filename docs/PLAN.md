# Plan de mejoras · estado al 17/12/2026

Auditoría completa con capturas: https://claude.ai/artifact/MmmE6qeFAjeX4QpSss1KRu

Diagnóstico: la app funciona y los datos son correctos, pero su estructura era la de una app de móvil estirada: en ordenador la navegación iba abajo, cada pantalla tenía un ancho distinto y había elementos repetidos o flotando. El plan arregla primero la estructura común y después cada pantalla. **Cada fase se publica en Vercel y el propietario la valida antes de pasar a la siguiente.**

## Dónde está cada cosa

- `main` = lo publicado. Desde el 16/11/2026 incluye la fase 1 completa (rama `fase-1-estructura` fusionada).
- Pruebas al cerrar la fase 1: `tsc` y `eslint` limpios; t1 OK, t2 18/18, t4 14/14, t9 34/34, t7 OK, t5 OK, fórmulas OK; capturas en 6 tamaños (normal y 300 pedidos) sin desbordes.

## Fase 0 · Que no se caiga ni se pierda nada

- [x] RPC `public.keepalive()` creada en Supabase (no lee ni escribe datos).
- [x] Llamada cada 3 días (aprobada por el propietario el 16/11/2026): workflow `.github/workflows/keepalive-supabase.yml` (06:17 UTC, también a mano desde Actions). Primera ejecución correcta el 16/11/2026 (HTTP 200), aunque GitHub tardó ~1 h en arrancarla.
- [x] Exportar a Excel: `expo/utils/exportExcel.ts` (hojas Pedidos, Líneas, Envíos, Fabricantes; importes con formato €). Botón «Excel» en la lista de Pedidos (exporta lo filtrado). *En la rama.*
- [x] Ajustes → «Descargar copia completa» (Excel con pedidos, líneas, envíos y fabricantes).
- [x] «Eliminar todos los datos»: ventana propia que ofrece descargar la copia antes y solo se activa al escribir `ELIMINAR`.
- [ ] Comprobar en el panel de Supabase (Auth → URL Configuration) que el Site URL es `https://ao-gestiones-pedidos.vercel.app` para el correo de recuperar contraseña. Activar la protección de contraseñas filtradas.
- [ ] Idioma: `document.documentElement.lang = 'es'` (la web se sirve con `lang="en"`); hacerlo en `components/WebGlobalStyles.tsx`.

## Fase 1 · Estructura común

Hecho en la rama:
- [x] `components/AppNav.tsx`: barra lateral con textos y «Nuevo pedido» (≥ 1.200 px), lateral solo con iconos (768–1.199 px), barra inferior en móvil (se oculta en el formulario). Sustituye a la barra de pestañas por defecto (`app/(tabs)/_layout.tsx`, `tabBarPosition` dinámico).
- [x] Ficha y formulario movidos a `app/(tabs)/(home)/` para que la navegación no desaparezca al abrir un pedido (`unstable_settings.initialRouteName = 'index'` para que «Atrás» funcione con enlace directo).
- [x] Pestaña Buscar retirada (`href: null`; `/search` redirige a `/`): el buscador de Pedidos ya busca en todo.
- [x] Cabeceras de navegación ocultas en Pedidos, Fabricantes y Ajustes (cada pantalla tendrá su propia cabecera).
- [x] `components/Page.tsx` (`PageHeader`, `usePageLayout`, ancho común `PAGE_MAX = 1280`, márgenes 16/24/32) y `components/Button.tsx` (botón común de 44 px).

Terminado el 16/11/2026:
- [x] `PageHeader` + `usePageLayout` en Pedidos, Fabricantes y Ajustes; ficha y formulario con el mismo ancho máximo (1.280 px) y márgenes. Ajustes usa una columna de lectura de 820 px alineada a la izquierda; Fabricantes, dos columnas desde 1.024 px.
- [x] En móvil, botón «+ Nuevo» en la cabecera de Pedidos (`header-new-order`); en tablet y ordenador está en la barra lateral. Botón flotante retirado.
- [x] Vista «Por año y fabricante»: sin «Atrás» (migas de pan «Años › año › fabricante»), pedidos con `OrderTable` (≥ 1.100 px) u `OrderCardItem` (1 o 2 columnas). Duplicar un pedido sigue disponible desde su ficha. Sigue pendiente de decisión si pasa a ser «agrupar por» dentro de la lista.
- [x] Pruebas ajustadas: t2 usa `header-new-order`; t4 busca con `home-search` (ya no existe la pestaña Buscar); `ControlOrMeta+a` para que funcionen también en Mac. Nueva `tools/e2e/shots-carpetas.js` (capturas de la vista por año en 3 tamaños).

## Sistema de diseño estilo Apple (publicado el 16/11/2026)

Pedido del propietario el 16/11/2026: estética de Apple (tipografía, colores, translucidez) que funcione en web y como app de móvil.
- [x] Tokens nuevos en `constants/colors.ts`: azul del sistema como único color de acción, estados con colores de sistema, `SystemTint` para iconos de colores, vidrio (`glass*`) y brillo de fondo (`ambient`). Contrastes ≥ 4,5:1 comprobados.
- [x] Tipografía: SF en Mac/iPhone, Inter en el resto (desde el 21/12/2026, servida por la propia web); título grande de 34 px como en iOS. Idioma de la página `es`.
- [x] Navegación: barra lateral translúcida de macOS con iconos de colores e icono de la app con degradado; en móvil, barra de pestañas flotante de vidrio (`TAB_BAR_SPACE` reserva su sitio al final de las listas).
- [x] Barra de título de vidrio que aparece al desplazarse (`useCollapsingTitle` + `CompactTitleBar`) en Pedidos y Ajustes.
- [x] Pedidos: contadores como las listas de Recordatorios (en móvil, desplazables en horizontal), buscador de iOS, lista agrupada en móvil, títulos sin mayúsculas.
- [x] Ajustes: iconos en cuadrados de color. Entrada rehecha con el estilo de la app (se quita «Análisis · Métricas en vivo», que no existía).
- [x] Aprobado por el propietario y fusionado con `main`.
- [x] Ficha del pedido: cabecera de iOS («‹ Pedidos», duplicar y «…»), título grande, estado que se toca para cambiarlo, total arriba, secciones agrupadas (resumen económico como lista, no bloque negro). En móvil los productos se ven en la primera pantalla.
- [x] Formulario: barra de hoja de iOS (Cancelar · título · Leer documento), secciones agrupadas, un solo botón de guardar (abajo, con el total).
- [x] Modo oscuro arreglado: el tema de la navegación pintaba un gris claro fijo detrás de las pantallas (`app/_layout.tsx`).
- [x] Arreglado: al abrir el formulario por enlace directo, el fabricante no salía marcado si los pedidos llegaban antes que los fabricantes.
- [x] Arreglado (16/11/2026): las pantallas se veían unas encima de otras al cambiar de pestaña o volver atrás. Las escenas de la navegación tenían fondo transparente y las inactivas siguen pintadas debajo; ahora su fondo es opaco (`sceneBackground`). Prueba: `t11-solapes.js`.
- [ ] Probar en un iPhone real (Safari) y con el teclado abierto.
- Nota: en `t5-scan.js`, «muestra progreso» falla por tiempos (el PDF de muestra se lee en menos de 0,4 s); el resto pasa.

## Rediseño con la marca Alpha Omega (17/11/2026)

Pedido del propietario: más color y aprovechar el ancho; que la referencia y los datos del cliente se vean de un golpe, como su Excel; buscador en cada año y fabricante. Base: alphaomega-electronics.com (azul petróleo #002A39, naranja #FF8718, azul acero #7FA4B7, Figtree).
- [x] Paleta de marca (`constants/colors.ts`: `brand`, `reference`, `onPrimary`, `nav*`), Figtree, botón principal naranja con texto azul petróleo (6,3:1), barra lateral azul petróleo.
- [x] Ancho máximo 1.600 px. Lista: referencia en naranja, cliente, contacto (teléfono y email), población y calle, fabricante y año, estado con retraso en una línea, total.
- [x] Ficha estilo Excel: cabecera con referencia y total, tarjeta Cliente destacada (teléfono y email con enlace), Pedido y documentos, productos en tabla (≥ 1.200 px), dos columnas sin huecos.
- [x] Buscadores en «Por año y fabricante»: todos los años, un año y un fabricante. (Sustituidos el 16/12/2026 por la pestaña «Buscador».)
- [x] Formulario con la marca: secciones con icono naranja; Cliente en el orden del Excel (rejilla de 3), Documentos debajo; en ordenador, Pedido y Resumen con «Guardar» fijos a la derecha; productos en tabla editable desde 1.680 px (tarjetas por debajo).
- [x] Fabricantes: resumen (fabricantes, con pedidos, pedidos, importe sin cancelados), buscador, tarjetas en rejilla en ordenador (pedidos, importe, último pedido, años) y lista en móvil; modales de marca.
- [x] Ajustes: perfil en azul petróleo con «Cerrar sesión», dos columnas en ordenador, resumen en tarjetas de color, modales de marca.
- [x] Vista «Por año y fabricante»: tarjetas nuevas (`components/home/FolderTile.tsx`) con el año en grande o el código del fabricante, barra de colores con el reparto por estado, pedidos, fabricantes o último pedido e importe sin cancelados.
- [x] Entrada: panel de marca azul petróleo (ALPHAΩMEGA, «Libro de pedidos» y tres funciones que existen) a la izquierda en ordenador; franja de marca arriba en móvil; formulario con borde naranja.
- [x] Auditoría (17/11/2026): QA completa, revisión visual y detector automático de solapes (`t13`). Arreglado: guardar la ref. manual con el ratón en la ficha, cabecera de la ficha en 320 px, importes cortados (fabricantes en móvil, total de la lista, barra de guardar en 320 px), sugerencias de cliente tapadas en móvil, tabla de productos solo desde 1.600 px, estado con su flecha en la misma píldora, barra lateral compacta en horizontal.
- [x] Ficha en ordenador como una factura: Cliente y «Pedido y documentos» (rejilla) lado a lado desde 1.280 px y a la misma altura; productos a todo el ancho con gastos de envío y totales debajo a la derecha; columnas de precio, descuento, coste y beneficio solo si algún producto las usa; estado con su flecha en una píldora de su color.
- [ ] Lector de documentos con imágenes (`tools/docread/check.ts`): este equipo no tiene tesseract; sin comprobar 02–07.

## Fase 2 · Pantalla por pantalla

- [x] Pedidos: contadores compactos que filtran, aviso de atención en una línea que filtra la lista (con «Ver retrasados»), la lista visible desde la primera pantalla, tabla desde 1.100 px y tarjetas en 1 o 2 columnas.
- [x] Ficha: cabecera compacta; en móvil los productos deben verse en la primera pantalla. Hecho el 18/12/2026 (ver «Aspecto de la ficha del pedido»).
- [x] Formulario: fabricante en un selector con buscador (`SelectSheet searchable`, sin acentos); «Leer documento» en la barra superior; un solo botón de guardar.
- [x] Formulario: en móvil, «Seguimiento» y «Documentos y condiciones» se pliegan en una línea si están vacías (se abren solas si tienen datos).
- [x] Formulario en horizontal (alto < 500 px): una sola barra arriba con Cancelar, título con el total (o los datos que faltan) y Guardar; sin barra inferior. Pasa de ~270 a ~340 px útiles.
- [x] Fabricantes: tabla en ordenador, lista agrupada en móvil; tocar la fila edita; acciones con nombre en el menú «…».
- [x] Ajustes como Ajustes de iOS: perfil → apariencia → resumen → usuarios → cuenta → datos → cerrar sesión. Fuera «Estado de pedidos» y «Plataforma».
- [x] «Facturación total» ya no suma los pedidos cancelados (aprobado por el propietario el 16/11/2026); la nota de debajo dice cuántos no cuenta.
- [x] Entrar (`app/login.tsx`): mismo estilo que la app, sin «Análisis · Métricas en vivo» (hecho con el rediseño, 21/12/2026). Se mantienen el alta del primer admin, recuperar contraseña y mostrar/ocultar contraseña.

## Fase 3 · Acabado y accesibilidad

- [x] Contraste de 4,5:1 en todos los textos, también en los ejemplos de las casillas (21/12/2026, paso 3 de las mejoras).
- [x] Zonas de toque de 44 px en botones, enlaces, casillas y opciones (21/12/2026, paso 3 de las mejoras).
- [ ] Foco visible y navegación con teclado en todas las pantallas.
- [ ] Revisar estados vacíos, de carga y de error.
- [ ] Importes siempre con punto de miles (2.670,47 €) **si el propietario lo aprueba**.

## Rediseño de pedidos (pedido el 16/12/2026)

El propietario quiere que la ficha sea **solo para ver** (que nada se cambie sin querer) y que todo se edite en un **editor completo**. Decidido con él: guardar los archivos del pedido, dirección de entrega opcional, historial de cambios con «restaurar» e IVA visible sin cambiar fórmulas.

- [x] **Parte 1 · Editor completo** (rama `editor-pedido`, vista previa antes de publicar): estado, fabricante y registro de cada producto; dirección de entrega; archivos del pedido (se suben al guardar; en ordenador ≥1440 px se ven al lado del formulario); resumen «antes → ahora» antes de guardar; aviso al salir sin guardar. Base de datos: `orders.documents`, cubo `order-documents`, `order_history`.
- [x] **Parte 2 · Ficha de solo lectura** (rama `ficha-lectura`): desde la ficha no se cambia nada (estados, fabricantes y referencia se cambian en el editor); todo a la vista sin pulsar (registro completo con el fabricante, dirección de entrega, archivos), «Editar» en cada bloque que abre el editor en esa parte (resaltada), «Con IVA 21 %» / «Sin IVA» junto al total, historial de cambios (quién, cuándo, antes → ahora) con «Restaurar» (abre el editor con los datos de antes; se guarda tras el resumen, y la restauración queda también en el historial). Duplicar y Eliminar en el menú «…» con confirmación. En el editor, nuevos «Estado de todos» y la propuesta de estado del pedido cuando todos los productos han salido o llegado.
- [ ] **Parte 3 · Pantalla principal** (se mantiene la vista «Por año / referencia», que le gusta).

## Seguridad y datos (pedido el 16/12/2026: «es un libro contable, que no se pierda nada»)

- [x] Revisión: permisos y RLS de cada tabla, archivos privados, funciones; los 12 pedidos reales cuadran al céntimo con sus líneas.
- [x] Bloqueo de edición: una persona a la vez por pedido (idea del propietario); si otra lo tiene abierto, se espera y se abre solo.
- [x] Aviso si otra persona guardó mientras editabas («Guardar los míos» o cancelar); nunca se sobrescribe sin avisar.
- [x] Importes escritos con punto de miles («1.234,56» se guardaba como 1,234).
- [x] Permisos sobrantes quitados en la base de datos (sin sesión no se lee nada; el historial no se puede tocar).
- [x] Papelera de pedidos (recuperar borrados), copia de seguridad completa (admin), «Eliminar todo» con BORRAR TODO y copia previa, cierre de sesión tras 8 h sin uso.
- [x] Lectura por páginas: a partir de 1000 pedidos no se dejaría de ver ninguno.
- [ ] Propietario: cerrar el alta libre en Supabase (ver `docs/riesgos.md`).
- [ ] Propuestas sin aprobar: borrador automático del editor (si se cierra el navegador sin guardar), copias automáticas.

## Gráficos (pedido el 16/12/2026)

Decidido con el propietario: pestaña nueva «Gráficos» junto a Pedidos, Referencias, Fabricantes y Ajustes; **solo administradores**; cuenta como facturado **solo lo entregado**; se reparte **por referencia de pedido (ESP, ONS…) y por fabricante de cada producto**: qué se vendió, cuánto se facturó (sin IVA, IVA y con IVA), cuánto costó y cuánto se ganó. Muy detallado, para ir ajustando después.

- [x] Parte 1 · Pestaña «Gráficos» (solo administradores): facturado con IVA, venta sin IVA, IVA, envíos, coste, beneficio y margen; evolución por meses, trimestres o años; reparto por referencia de pedido, por fabricante y por producto, cada uno con su tabla; «Aún sin facturar»; filtros de año y de medida.
- [x] Resumen económico de la ficha: «Lo que paga el cliente» y «Lo que nos cuesta y lo que ganamos» (venta, coste, beneficio y margen); coste de cada producto en la lista.
- [ ] Datos: a 16/12/2026 ningún producto tiene apuntado su coste, así que coste, beneficio y margen saldrán cuando se apunten.
- [ ] Por decidir: fecha de factura (hoy el mes es el de alta del pedido); «Facturación total» de Ajustes solo con entregados, como en Gráficos.

## Buscador único (pedido el 16/12/2026)

Pedido del propietario: quitar los buscadores de cada pantalla y dejar una sola pestaña «Buscador» que encuentre todo (año, referencia, correo del cliente, nº de pedido, producto, población, CP, persona…) y lleve a la pestaña de cada cosa.

- [x] Pestaña «Buscador» (todos los usuarios, la última del menú): busca en todos los datos del pedido y del cliente, productos, fabricantes, referencias de pedido y años; da igual acentos, mayúsculas y espacios en teléfonos y referencias; resalta lo encontrado y enseña el campo donde está si no se ve. Motor en `utils/search.ts`.
- [x] A dónde lleva: un pedido abre su ficha (desde el 20/12/2026 con «‹ Buscador», que vuelve al Buscador tal como estaba; antes, Pedidos en su año y su referencia con la ficha encima); «ESP 2026», esa carpeta; un año, ese año; una referencia, Referencias (resaltada); un fabricante, Fabricantes (desplegado y resaltado); un cliente o un producto, sus pedidos.
- [x] Quitados los 6 buscadores antiguos (Resumen y lista, todos los años, un año, una referencia, Referencias y Fabricantes); los filtros de Pedidos se quedan.
- [x] Menú con 6 pestañas: en el móvil, solo iconos por debajo de 375 px de ancho; la barra lateral, si no cabe a lo alto, quita el bloque del usuario, el logo y, por último, los nombres.
- [ ] Por decidir con él: posición de la pestaña (hoy la última), atajo de teclado (Ctrl+K) y búsquedas recientes.

## Auditoría completa (pedida el 16/12/2026)

Pedido del propietario: revisar cada apartado (funcionamiento, aspecto, textos, colocación, seguridad, enlaces y accesos), corregir lo que esté mal y hacer aparte un plan de mejoras, sin aplicarlo. El informe completo y el plan de 47 mejoras están en el documento de la auditoría que se le pasó; aquí solo va lo que cambió en la app.

- [x] Ficha y editor abiertos por enlace o al recargar: mientras cargan ya no dicen «Pedido no encontrado»; si el pedido no existe, lo dicen y explican la Papelera. El editor de un pedido que no existe ya no abre un formulario vacío que al guardar creaba un pedido nuevo.
- [x] Pedido borrado por otra persona mientras se editaba: al guardar avisa («No se pudo guardar») en vez de crear un pedido nuevo con lo escrito. Un doble clic en «Guardar» ya no guarda dos veces.
- [x] Sesión: si falla la conexión al comprobar la cuenta, ya no se cierra la sesión; sale «No se pudo comprobar tu cuenta» con «Reintentar» y «Cerrar sesión». Con una cuenta desactivada, la entrada explica por qué no deja pasar (antes volvía a salir sin decir nada).
- [x] Años: «Añadir año» solo acepta cuatro cifras entre 2000 y 2100 y se confirma con Enter; «Duplicar año» avisa antes de copiar si el año siguiente ya tiene pedidos.
- [x] Página de dirección inexistente en español y con el tema, con «Ir a Pedidos» y «Abrir el Buscador». Pantalla de nueva contraseña con el tema (claro y oscuro).
- [x] Eliminar un pedido explica que va a la Papelera (antes decía «de forma permanente»).
- [x] Contraste, medido en todos los textos de 14 pantallas y estados (claro y oscuro, móvil y ordenador): de 28 textos por debajo de 4,5:1 queda uno, un guion decorativo. Texto azul oscuro sobre los botones naranjas (antes blanco, 2,4:1; ahora 6,3:1), incluido «Guardar cambios» del editor; estado elegido en el resumen de Pedidos (antes blanco sobre amarillo, 1,5:1); filtro de incidencias; botones rojos en oscuro. Nuevo tono `primaryOnTint` (#9E4A00 en claro) solo para texto naranja sobre fondos crema: «Ver cuáles», años de Referencias, prefijo de la referencia, «Añadir producto» y «Añadir gasto». El naranja de la marca no cambia.
- [x] A 320 px, «Incidencias por resolver» y el motivo de cada incidencia ya no se cortan (dos líneas).
- [x] Textos: avisos con títulos concretos en vez de «Error» o «Info», plurales («1 pedido»), comillas españolas y «Cargando…».
- [x] Teléfono y correo: los enlaces funcionan aunque el dato lleve texto, como «600 123 123 (oficina)», o dos teléfonos en el mismo campo (se llama al primero).
- [x] Accesibilidad: la web ignoraba `accessibilityState`, así que los lectores de pantalla no sabían qué pestaña, casilla u opción estaba elegida (35 controles); ahora usan `aria-selected`, `aria-checked`, `aria-expanded`, `aria-disabled` y `aria-busy`. Botones anunciados como botones.
- [x] Código: quitadas 3 funciones sin uso que guardaban sin la protección contra sobrescrituras.
- [x] Buscadores: la web pide no aparecer en Google y similares (`robots.txt`, cabecera `X-Robots-Tag` y etiqueta en la página). Antes no había nada y la pantalla de entrada se podía indexar.
- [x] Pruebas nuevas: `t26-auditoria.js` (estos arreglos), `t27-cuentas.js` (entrada, cuenta desactivada, usuarios, tema y correo), `t28-ocr-fotos.js` (foto, foto girada y PDF escaneado leídos en la app), `unit/contact.test.ts` y `shots-auditoria.js` (todas las pantallas en 7 tamaños).
- [ ] Plan de mejoras (47 propuestas en 9 apartados) y 11 preguntas para el propietario: en el documento de la auditoría. El 17/12/2026 aprobó seguir con ellas; se hacen por pasos (ver «Mejoras paso a paso»).

## Volumen, privacidad y archivos (pedido el 17/12/2026)

Pedido del propietario: saber si la app aguanta 500–1.000 pedidos al año con sus PDF y fotos, prepararla si no, que siga fluida y que nada sensible quede guardado en el navegador. Después pidió guardar los archivos en su Supabase aunque sea con menos calidad.

- [x] Medido con 1.000, 5.000 y 10.000 pedidos (`tools/e2e/perf-volumen.js`) en ordenador y en móvil con el procesador 4 veces más lento. Números en el doc de la auditoría.
- [x] Tiempo real por partes: si otro usuario cambia un pedido, cada dispositivo abierto descarga solo ese pedido (1 KB) y no la lista entera (1,9 MB con 1.000 pedidos y 18,9 MB con 10.000, en cada dispositivo y con cada guardado).
- [x] Ponerse al día sin descargarlo todo: al reconectar, al volver a la pestaña tras más de 30 s fuera (antes lo descargaba todo cada vez) y cada 2 minutos si el tiempo real no conecta. Pide lo cambiado y cuenta los pedidos; si falta alguno, recarga la lista. Si la lista aún se está descargando, espera a que termine para no perder cambios.
- [x] La lista se descarga a trozos de 1.000 pedidos a la vez (de 4 en 4), no uno detrás de otro.
- [x] Carpetas con muchos pedidos: se pintan de 50 en 50 con «Mostrar más (50 de N)». Abrir una carpeta de 1.000 pedidos en el móvil lento: de 6,9 s (4,5 s con la pantalla congelada) a 2,2 s (0,2 s).
- [x] Nada de Supabase en la caché del navegador: todas las peticiones van con `cache: 'no-store'`. Los archivos abiertos solo se guardan en memoria mientras la pestaña está abierta y se borran al cerrar sesión.
- [x] Archivos reducidos al subirlos (decisión del propietario, 17/12/2026): fotos de más de 600 KB o 1.800 px y HEIC (si el navegador sabe abrirlas, como Safari; si no, se suben tal cual) → JPEG de 1.800 px como mucho; PDF de más de 600 KB → cada página en JPEG de 1.600 px (hasta 40 páginas), solo si queda en el 60 % o menos. Un PDF digital ligero se guarda tal cual y conserva su texto. La tarjeta del archivo dice «(reducido de …)».
- [x] Pruebas nuevas: `t29-volumen-archivos.js`, `perf-volumen.js`, `unit/ordersSync.test.ts`, `unit/pdfFromJpegs.test.ts` y el tiempo real simulado (`routeRealtime` en `mock.js`).
- [ ] Propuesto, sin aplicar: añadir Proveedores al tiempo real de Supabase (hoy sus cambios no llegan en directo) y pasar al plan Pro antes de que los archivos lleguen a 1 GB (ver `docs/riesgos.md`).

## Notas del pedido y ficha (pedido el 17/12/2026)

- [x] Bloque «Notas» en la ficha, debajo de «Cliente» y «Pedido y documentos», que se edita con «Editar» (columna `orders.notes`, migración `notas_pedido`).
- [x] El Buscador encuentra las notas: si apuntas la referencia de otro pedido, al buscarla salen los dos. El filtro de la lista, el historial y el Excel también las incluyen.
- [x] «Archivos del pedido» e «Historial de cambios» van debajo de las notas; el historial, plegado.
- [x] Productos en ordenador ya no se corta por la derecha: las columnas se adaptan al ancho real.
- [x] Pruebas: `tools/e2e/t31-notas.js`, y comprobaciones nuevas en `tools/unit/search.test.ts`, `t14-ficha.js` y `t23-historial.js`.

## Mejoras paso a paso (aprobado el 17/12/2026: «continúa con las mejoras previstas»)

Del plan de 47 mejoras de la auditoría (documento privado; los números 1.1, 2.3… son los suyos). Se hacen **de un paso en un paso**: cada uno se publica en Vercel, se comprueba en los 7 tamaños y el siguiente no empieza hasta que el propietario lo ha visto. Lo que cambia datos o la forma de trabajar espera su respuesta.

- [x] **Paso 1 · Día a día** (17/12/2026).
  - 1.1 «Deshacer» durante 10 s al eliminar un pedido (`components/Toast.tsx`, aviso que sigue al cambiar de pantalla y no se cierra con el ratón encima): vuelve igual, con su referencia, archivos e historial; si otra persona ya lo recuperó, avisa y manda a la Papelera. Eliminar sigue pidiendo confirmación.
  - 3.1 Ctrl + K (Cmd + K en Mac) desde cualquier pantalla abre el Buscador con el cursor en el campo (y selecciona lo escrito); con un aviso abierto no hace nada. El Buscador lo explica en ordenador y tablet.
  - 7.4 Errores del servidor siempre en español (`utils/serverErrors.ts`, que usan `describeError` y la gestión de usuarios): lo que llega en inglés se traduce y lo desconocido sale como aviso general, sin texto técnico.
  - 8.3 Versión al final de Ajustes: fecha y código del cambio, que pone la compilación (`buildCommand` de `expo/vercel.json` y `tools/hostinger/preparar.sh`); en local sale «Versión de desarrollo».
  - 1.2 «Volver a la lista como estaba» **ya funcionaba** (filtros, carpeta, «Mostrar más» y posición, con el botón, el «atrás» del navegador y «Pedidos»): solo se añadió la prueba.
  - Pruebas: `t30-tanda1.js` y `unit/serverErrors.test.ts`.
- [ ] **Paso 2 · Copia automática a Google Drive** (5.1 y los archivos adjuntos, que hoy no tienen ninguna copia). Elegido Drive el 17/12/2026. Hecho: programa de Google Apps Script (`tools/copias/copia-drive.js`), probado con Drive y Supabase simulados, y guía en `docs/copias.md`. Auditoría del 17/12/2026: ahora comprueba cada semana que lo copiado sigue en Drive (si falta, lo vuelve a copiar) y lee las tablas por su clave. **Falta:** que el propietario lo instale (clave secreta de Supabase + pegar el programa en su Google, unos 10 min en un ordenador) y comprobar la primera copia real. Propuesta aparte: guardar también el esquema de la base de datos.
- [x] **Paso 3 · Accesibilidad y textos** (21/12/2026).
  - 7.1 Ninguna letra de menos de 12 px (había de 10 a 11,5 en el menú del móvil, los contadores, los ejes de los gráficos y el sello «PDF»). En el móvil, las casillas, de 16 px o más para que el iPhone no amplíe la página al escribir.
  - 7.2 Zona de toque de 44 px en todo: papeleras, casillas, opciones, teléfonos, correos e interruptores. Donde el botón se ve igual de pequeño, solo crece lo que se puede tocar (`zona()` en `constants/theme.ts`).
  - 7.3 Trámites del fabricante: texto en un tono oscuro de su color sobre el fondo suave (`supplierInk`), también en modo oscuro. Además, los ejemplos de las casillas, la opción elegida de los selectores (con borde) y el naranja de «Pagado».
  - 7.5 Pantalla de error con los colores de la app y los detalles técnicos plegados.
  - 7.6 «Enter» guarda en Referencias y Fabricantes; en «Notas» sigue siendo otra línea.
  - Prueba: `t39-accesibilidad.js` lo mide en todas las pantallas y ventanas, en claro y en oscuro.
- [x] **Paso 4 · Aspecto y colocación** (21/12/2026).
  - 9.1 Mismos márgenes y mismo ancho en las seis pestañas; carpetas, Referencias y Fabricantes comparten una rejilla de columnas iguales de borde a borde (`useRejilla`).
  - 9.2 La fecha y la referencia ya estaban en la cabecera de la ficha desde el rediseño; comprobado en los siete tamaños.
  - 9.3 Móvil tumbado: contadores en una fila y avisos en píldoras. En 844 × 390 el primer pedido se ve sin bajar.
  - 9.4 «Nuevo pedido», «Nueva referencia», «Nuevo fabricante», «Nuevo año» y «Nuevo usuario»; las ventanas acaban en «Crear» o, al editar, en «Guardar».
  - 9.5 Dos cabeceras: sección (`PageHeader`) y detalle (`CabeceraDetalle`, con «‹ adónde vuelve»). La Papelera ya no usa la del sistema.
  - 9.6 Un solo «Leer documento»: arriba en un pedido nuevo sin archivos; si no, en «Archivos del pedido».
  - 9.7 Papelera vacía: una sola explicación, centrada.
  - Además: «Adjuntar archivo» y las demás tarjetas del editor, con el mismo hueco por abajo que por los lados, y la guía de estilo al día. Arreglado un fallo que ya estaba publicado: la barra escondida de arriba tapaba parte de «‹ volver» y de «Editar».
  - Prueba: `t40-aspecto.js`.
- [x] **Paso 5 · Seguridad y puesta a punto** (21/12/2026; puntos del documento privado de la auditoría).
  - 5.2 «Código del móvil» (Ajustes › Cuenta, administradores): al entrar se pide, además de la contraseña, un código que solo sale en el teléfono. Es voluntario y lo activa cada uno; desde ese momento lo exige también el servidor.
  - 5.3 Cada lunes el servidor se hace pasar por un usuario normal y comprueba que se le niega todo lo de administrador. El resultado sale en el Registro y, si algo falla, GitHub avisa por correo.
  - 5.4 «Registro de administración» (Ajustes › Datos, administradores): quién descargó una copia, borró todos los datos, cambió usuarios o activó y quitó su código, y cuándo. Solo se puede leer.
  - 5.6 Librería de Excel a la 0.20.3, guardada en `expo/vendor` porque ya no se publica en npm. El Excel sale igual (comparado casilla a casilla).
  - 5.7 La pantalla de entrada ya no pregunta nada al servidor. **Falta** borrar en el panel las dos funciones que ya no se usan (lo hace el propietario).
  - 5.8 La letra Inter sale de la propia web: ninguna conexión a Google.
  - Pruebas: `t41-seguridad.js`, `unit/codigoMovil.test.ts` y `unit/registro.test.ts`.
  - **Le toca al propietario:** activar el código con su teléfono y los ajustes del panel de Supabase (`docs/riesgos.md`).
  - Auditoría del 17/12/2026: quitada la carpeta antigua de iPhone y PDF.js actualizado a la 6.5.438. Mejoras visuales de esa auditoría hechas, menos la 2 («Entregado» con productos sin enviar), que espera su decisión.
- [x] **Paso 6 · Control del negocio** (25/12/2026).
  - 1.5 Vista «Hoy» en Pedidos: con retraso, para hoy, próximos 7 días, otras acciones apuntadas y pagos pendientes a fabricantes. Se sigue abriendo en «Resumen y lista». **Los cobros de clientes que vencen no salen**: la app no guarda esa fecha (depende de 2.4, «Vencimiento»).
  - 4.1 «Pendiente» en Fabricantes: productos sin recibir y sin pagar de todos los fabricantes, con los días que hace que se pidieron.
  - 4.2 «Hoja en PDF» en la ficha: datos del cliente, entrega, productos con precio, total y condiciones. No lleva costes, beneficio, fabricantes, estados, notas ni seguimiento. Se ve antes de descargarla o enviarla. Se crea en el navegador, sin librerías ni servicios.
  - 3.3 Filtros de año y estado en los pedidos que encuentra el Buscador.
  - 1.4 «Nuevo pedido para este cliente» en la ficha: copia sus datos, la entrega y las condiciones; no copia productos, notas ni números de pedido, oferta, factura o recibo.
  - 2.1 y 2.2 Avisos de NIF mal escrito, NIF que ya está con otro nombre y email mal escrito. Nunca impiden guardar; el NIF de otros países no se comprueba.
  - Pruebas: `t42-control.js`, `unit/hoy.test.ts`, `unit/nif.test.ts` y `unit/orderSheet.test.ts`.
- [ ] **Paso 7 · Rendimiento y mantenimiento**: 6.1 cargar cada pantalla al abrirla, 8.1 pruebas en cada subida, 8.2 dividir el editor, 8.5 probar en iPhone y Android reales (con su móvil).
- Esperan su respuesta (no se empiezan): 1.6 cambios en lote, 2.3 fichas de clientes, 2.4 Población y Vencimiento, 4.3 Gráficos por fecha de factura, 4.4 Excel con sus columnas (falta la hoja de ejemplo), 5.5 archivos quitados de un pedido, 8.4 dominio propio.
- Con matiz: 1.3 borrador automático y 3.2 búsquedas recientes guardarían datos en el navegador (irían a Supabase o se descartan); 7.7 un solo formato de importes depende de la pregunta del punto de miles.
- No se harán ahora: 6.2 (solo con más de 10.000 pedidos) y 6.3 (consultar sin conexión: obliga a guardar pedidos en el navegador, lo contrario de lo pedido el 17/12).

## Estado del pedido por productos (aprobado el 17/12/2026)

- [x] «Cada producto manda y el pedido lo resume»: estado calculado con «… parcialmente», Cancelado a mano, pedidos de antes sin cambios (`utils/orderStatus.ts`). Pruebas: `unit/orderStatus.test.ts`, `unit/analytics.test.ts`, `e2e/t34-estado-por-productos.js` y `e2e/t16-estado-productos.js`.

## Aspecto de la ficha del pedido (18/12/2026)

- [x] 1. Móvil y tablet: cabecera corta (referencia, fecha, estado, cliente, teléfono, email y total con su IVA), cifras más bajas en el móvil y «Productos» antes que «Progreso del pedido»: al abrir se ven los productos. La fecha va debajo de la referencia en todos los tamaños.
- [x] 2. Productos más limpios: importe «sin IVA» con el importe con IVA debajo, cifras en dos líneas y «Sin fabricante» en una línea. Prueba: `e2e/t35-ficha-movil.js`.
- [ ] 3. Menos botones «Editar» naranjas (9 en la ficha): un lápiz discreto en cada bloque. Espera su decisión.
- [ ] 4. Bloques vacíos («Seguimiento», «Notas», «Archivos») en una línea corta. Espera su decisión.
- [ ] 5. Ordenador: envío, beneficio y lo que paga el cliente en dos columnas alineadas bajo los productos. Espera su decisión.
- [ ] 6. Punto de miles en los importes (pregunta 3 de abajo).

## Rediseño visual (pedido el 18/12/2026)

Cambia la colocación, los tamaños, la letra y los colores; los textos, los datos y las funciones se quedan como están. Dirección elegida: grises neutros con azul solo en botones y enlaces (la marca solo en el logo), letra del sistema de Apple o Inter, fondo liso con tarjetas limpias y vidrio solo en barras flotantes, animaciones vistosas que respetan «reducir movimiento».
- [x] 1. Maqueta navegable de la lista y la ficha con datos de ejemplo (página privada «Maqueta del rediseño» en Claude). Revisada con Codex y con el revisor de UX; probada en los 7 tamaños, claro, oscuro y con movimiento reducido. La app no se ha tocado.
- [x] 2. Visto bueno de la maqueta («Sí, empieza», 18/12/2026).
- [x] 3a. Base y lista: letra, colores y fondo nuevos en toda la app; navegación (barra de pestañas, carril de tableta y barra lateral), píldoras de estado y la lista de pedidos (resumen, incidencias, atención, filtros, tarjetas, tabla y carpetas por año y referencia) como en la maqueta. Skill `estilo-vidrio-ao` actualizada. Las demás pantallas solo cambian de color.
- [x] 3b. Ficha del pedido como en la maqueta: cabecera sin tarjeta (cliente grande, y el total a la derecha en ordenador o en su tarjeta en el móvil), cifras clave con icono gris, «Editar» como enlace azul, bloques en el orden de la maqueta, «Lo que nos cuesta y lo que ganamos» y «Lo que paga el cliente» en dos tarjetas, trámites del fabricante como etiquetas de color e historial en recuadros. Revisado con Codex (19/12/2026).
- [x] Ficha, cambio pedido el 20/12/2026: «Editar pedido» arriba a la derecha en lugar del menú «…»; al bajar, barra fija con volver, referencia, cliente y «Editar» (entra deslizándose); «Duplicar» y «Eliminar» pasan al final del editor (mismos avisos y mismo «Deshacer»).
- [x] 3c. Formulario/editor (20/12/2026): cada apartado es una tarjeta como los bloques de la ficha, con el título dentro, su número en gris y la explicación debajo a lo ancho (sin los cuadros azules de icono); «Resumen» igual y el total sobre gris; en cada fila, las casillas a la misma altura aunque una etiqueta ocupe dos líneas (`FieldGrid`); icono del fabricante y prefijo de la referencia en gris.
- [x] 3d. Resto (21/12/2026): Referencias, Fabricantes, Gráficos, Buscador, Ajustes, Papelera, entrada y ventanas, con las mismas tarjetas que la ficha. Fuera los últimos cuadros de color de los iconos; barras de los gráficos en el azul de la app; «Cerrar sesión» como botón a la vista; las ventanas se desplazan y sus botones quedan siempre visibles. Piezas compartidas nuevas: `components/Tiles.tsx` y `components/Segmented.tsx`. Con esto termina el rediseño.

## Fase 4 · Propuestas de negocio (solo con aprobación)

- [ ] Fichas de clientes reutilizables (hoy el cliente se copia en cada pedido).
- [ ] Campos de la hoja original que faltan: Población y Vencimiento del recibo.

## Decisiones pendientes del propietario

1. Pausa de Supabase: ¿plan Pro o llamada automática (GitHub Actions)?
2. ¿Vista «Por año y fabricante» como pantalla aparte o como «agrupar por» en la lista?
3. ¿Importes con punto de miles siempre?
4. ¿Exportación a Excel con las mismas columnas y orden que su hoja actual? (pedir una hoja vacía de ejemplo)
5. ¿Fichas de clientes? ¿Población y Vencimiento del recibo como campos?
6. ~~¿«Enviado» = enviado por el fabricante o entregado al cliente?~~ Resuelto el 17/12/2026: el estado lo dicen sus productos (ver `docs/datos.md`, «Estados»).
7. Al leer documentos, ¿los precios son de venta o de coste? (hoy se asume venta, con opción de cambiar en la revisión)
8. ¿Quién más usará la app y con qué permisos?
9. «Cerrar sesión» y el cierre tras 8 horas sin usarla cierran hoy la sesión en todos los dispositivos (también en el teléfono). Con el código del móvil activado habría que volver a escribirlo en cada uno. ¿Que cierren solo el dispositivo en el que se está? (21/12/2026)

## Cómo se da por terminada cada fase

1. `npx tsc --noEmit` y `eslint` limpios.
2. Pruebas de `tools/` en verde (e2e, cálculos y, si se toca el lector, `docread/check.ts`).
3. Capturas con `tools/e2e/shots.js` en 6 tamaños, claro y oscuro, con 5 y con 300 pedidos: sin desplazamiento lateral, nada flotando ni tapado.
4. Datos intactos en Supabase (contar pedidos y fabricantes antes y después).
5. Push a `main`, despliegue en Vercel en estado READY y comprobación en https://ao-gestiones-pedidos.vercel.app.
