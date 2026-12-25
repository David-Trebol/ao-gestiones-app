# Historial del proyecto (conversación con el propietario)

Resumen de todo lo hablado y decidido con el propietario (David) desde que la app salió de Rork hasta el 17/12/2026. Sirve para que una sesión nueva de Claude Code sepa **por qué** las cosas son como son. El estado técnico al día está en `docs/PLAN.md`; las reglas, en `CLAUDE.md`.

> El repositorio es público: aquí no hay correos, contraseñas ni datos de clientes. No los añadas.

## Cómo trabaja el propietario

- Escribe en español, a menudo por voz y con prisa: mensajes largos, con erratas («clawd code» = Claude Code, «planin» = planning). Interpretar la intención, no la letra.
- Revisa **siempre en la web publicada** (https://ao-gestiones-pedidos.vercel.app), sobre todo en ordenador y móvil. Si un cambio no está publicado, para él no existe («publícalo ya, para que se vean los cambios»).
- Valora que se le diga claramente qué está hecho, qué está probado y qué falta. No le gustan las sorpresas con sus datos.
- Le gusta ver referencias visuales (capturas del Excel antiguo) y que se adapte el estilo, **no** que se cambie lo que guarda la app.
- Aprueba o rechaza propuestas con frases cortas («vale», «hazlos», «actívalo pausando otra cosa»). Las decisiones de negocio y de dinero (plan de pago, pausar proyectos, borrar datos) son suyas: preguntar antes.

## Línea de tiempo

### Octubre 2026 · Salir de Rork
- La app («Flow», luego «AO Gestiones») estaba hecha en Rork. Pidió sacarla y trabajarla en local, con una base de datos real para comprobar que guarda bien.
- Se eligió **Supabase** (proyecto «AO Gestiones», París, plan gratis), **Vercel** para la web y un **repositorio GitHub nuevo y público** (no el antiguo «AO-Gestiones»).
- En su Mac quedó una copia antigua sin git en `~/Documents` (`expo/`, `ios-floworders/`, `rork.json`) y `~/Documents/AO-Gestiones/` (zip original, hoja `AO-Gestiones-Supabase.xlsx`, `Documentos-de-prueba/` con los documentos de muestra). No son la fuente de verdad: lo es este repositorio.

### 30/10/2026 · Lectura de documentos sin IA
- Primero se probó una función Edge con IA (`extract-order`). **El propietario la rechazó**: «no uses ninguna IA anexada… necesito que sea sin API… pero que lo haga bien».
- Se rehízo todo en el navegador: PDF.js para PDF con texto y Tesseract (español) para fotos y escaneados, servidos desde `expo/public/vendor`, más reglas propias (NIF/CIF/NIE con letra de control, CP → provincia, emisor/cliente, líneas que cuadran cantidad × precio − dto, IVA y totales). Corrección de inclinación y prueba de giros para fotos malas.
- Pantalla de revisión: nada se aplica sin marcarlo y nunca se pisa un dato existente. `extract-order` quedó desactivada (410). Detalle en `docs/lectura-documentos.md`.
- Regla fija desde entonces: **cada cambio se publica en Vercel** para que él lo vea.

### Principios de noviembre · Rediseño y seguimiento
- Se aplicó un rediseño de UX: inicio con resumen y filtros, ficha del pedido con resumen arriba, formulario por secciones, marca «AO Gestiones» en vez de «Flow».
- Enseñó una captura de su **Excel antiguo** (un bloque por pedido: Empresa, Contacto, Dpto., Su pedido-Nº Ref, Dir. 1/2, CP-Población, Provincia/País, Telf. 1/2, Email, NIF, Oferta/Proforma, Cond. Entrega, Cond. Pago, FRA/Vcto. Recibo) «para que lo veas, no que modifiques». Aprobó los apartados de seguimiento propuestos: **fecha prevista, responsable, siguiente acción y aviso de retraso** (columnas `expected_date`, `owner`, `next_action`, opcionales).

### 13/11/2026 · «No me deja entrar»
- Pidió credenciales y luego que se cambiaran. La causa real: **Supabase había pausado el proyecto** por 7 días sin uso. El plan gratis solo permite 2 proyectos activos; con su permiso se **pausó «TaskFlow»** y se reactivó AO Gestiones. Nunca se le escribió ni eligió contraseña (regla 8 de `CLAUDE.md`).

### 16/11/2026 · Auditoría, plan y paso a Claude Code
- Pidió revisar la app entera («tiene que ser responsive con todo… herramienta interna para la gestión de pedidos de la empresa») y hacer un plan de mejoras antes de tocar nada. Auditoría con capturas: https://claude.ai/artifact/MmmE6qeFAjeX4QpSss1KRu → `docs/PLAN.md` (fases 0–4).
- Aprobó aplicar el plan y después **pasar la gestión a Claude Code**: se crearon `CLAUDE.md`, `docs/`, `tools/` (pruebas con Supabase simulado) y los agentes `.claude/agents` (revisor-ux, qa-pruebas, datos-supabase).
- Aprobó la **llamada automática cada 3 días** (`.github/workflows/keepalive-supabase.yml`) para que Supabase no se pause, y que «Facturación total» no sume los cancelados.
- Ese mismo día, en Claude Code: fase 1 terminada, estética estilo Apple, formulario plegable y en horizontal, arreglo de pantallas solapadas.

### 17/11/2026 · Marca Alpha Omega
- Pidió más color, aprovechar el ancho y ver referencia y cliente «de un golpe, como su Excel». Se tomó la marca de alphaomega-electronics.com: azul petróleo `#002A39`, naranja `#FF8718`, azul acero `#7FA4B7`, tipografía Figtree. Entrada, lista, ficha (como una factura), formulario, Fabricantes, Ajustes y vista por año rehechos con la marca. Auditoría con detector de solapes.

### 19/11/2026 · «Vidrio cálido» y pedidos como el Excel
- Pidió reordenar los pedidos, que eran «un tocho de información», poniendo primero lo importante: **nombre del cliente, referencia, importe total, cantidad de productos, breve descripción de productos y dirección**, como en el Excel «que entrabas y veías todo de una».
- Resultado en `main` (commits `a586334` y `a7508d1`): estilo «vidrio cálido» (reglas en `.claude/skills/estilo-vidrio-ao`), lista en bloques cliente | pedido | productos | total, ficha con cliente, dirección, contacto, productos y total arriba; animaciones que respetan «reducir movimiento»; «Pedidos» en la navegación vuelve siempre a la lista.
- 24/11/2026: el propietario pidió **olvidarse del vídeo de TikTok** que usó de referencia. No volver a mencionarlo ni tomarlo como referencia.

### 16/12/2026 · Ficha de solo lectura y editor completo
- Pidió que la ficha del pedido **no deje tocar nada** (para que nada se cambie ni se pierda sin querer), que muestre todo sin pulsar (también el historial con el fabricante), que aproveche mejor el espacio y que **conserve toda la información actual**. Todo se edita en un **editor completo**: referencia, estado, cliente (facturación y entrega), productos con fabricante, estado y registro, envío, IVA, documentos y condiciones, seguimiento, y el PDF de la proforma o factura guardado con el pedido y visible al lado «como en el lector». La pantalla principal, después (le gusta «Por año / referencia»).
- Decidido con él: guardar los archivos (Storage), dirección de entrega opcional (por defecto la de facturación), historial de cambios con quién y cuándo y poder restaurar, e IVA «que se vea claro, sin cambiar nada».
- Parte 1 (el editor) publicada el 16/12: pidió subirla para verla en Vercel. Mudanza a Hostinger: aplazada («ahora no»).
- Parte 2 (rama `ficha-lectura`): ficha de solo lectura con «Editar» en cada bloque (abre el editor en esa parte), registro con el fabricante y dirección de entrega a la vista, «Con IVA 21 %» / «Sin IVA», archivos, historial con «Restaurar» y Duplicar/Eliminar en el menú «…». Lo que antes se cambiaba en la ficha (estado del pedido y de cada producto, fabricante, registro, referencia) ahora se hace en el editor, con resumen antes de guardar.
- Barra lateral con el móvil en horizontal (844×390): la inicial del usuario tapaba «Ajustes». Ahora, en pantallas bajas, la barra va más junta y, si no cabe, no muestra ese bloque (el perfil está en Ajustes). El detector de solapes (t13) revisa también la navegación.

## Estado al 30/11/2026 (traspaso a sesión nueva)

**Hecho y publicado (26–27/11):**
- Logo nuevo en la web, la pestaña, el icono del móvil y dentro de la app.
- Auditoría de seguridad y diseño; el informe es privado y está en `tools/out/` (fuera de git). Sus puntos pendientes se consultan ahí, no aquí.
- Permisos de borrado reforzados para el administrador (ver `docs/datos.md`).
- Formulario: botón grande «Rellenar desde PDF o foto». Ajustes: «Zona peligrosa» aparte. Revisión de móvil a 320 px.
- Paquete para Hostinger listo y probado en Apache local: `bash tools/hostinger/preparar.sh`. Guía en `docs/hostinger.md`.

**En marcha: mudanza a Hostinger.** Quiere dejar Supabase (límite de proyectos del plan gratis y pausas) y tenerlo todo en Hostinger. Explicado:
- Un hosting compartido (plan Single) solo aloja la web; la base de datos seguiría en Supabase.
- Para tenerlo todo en Hostinger: **A) VPS con Supabase instalado (recomendado, la app casi no cambia)** o B) rehacer el servidor en PHP + MySQL (mucho trabajo).
- Pendiente de él: elegir A o B y aclarar qué quería decir con «el dominio en Supabase». Siguiente paso: mirar con él los planes VPS de Hostinger. Él contrata y paga; no comprar el Single todavía.
- La web de Vercel se sigue usando mientras tanto.

## 16/12/2026 · Seguridad y datos, y Gráficos

Pidió revisar que todo se guarda bien y no se pierde nada («es un libro contable con información sensible») y la seguridad. Le gusta el historial de quién cambia qué. En el móvil la ficha le parece bien; «Progreso del pedido» se queda; el **resumen económico** sí hay que revisarlo, ligado a los gráficos.
- Elegido por él: copia de seguridad, papelera de pedidos, blindar «Eliminar todo», cerrar sesión tras 8 h sin uso, y **bloqueo de edición** (idea suya: si uno edita, el otro no puede).
- Gráficos: pestaña nueva, **solo administradores**, facturado = **solo pedidos entregados**, por referencia de pedido **y** por fabricante del producto, con coste, venta, IVA y beneficio; «hazlo bastante extenso y detallado para luego ajustar». La pantalla Fabricantes se queda como está.
- Va parte por parte y pide que le pregunte las dudas.
- Hecho: Gráficos y el resumen económico de la ficha (venta, coste, beneficio y margen). El beneficio se suma solo con los productos que tienen coste (antes la ficha contaba como beneficio la venta entera de los que no lo tenían); se le explica y puede pedir volver a lo de antes. Ningún producto real tiene aún el coste apuntado. Con cinco pestañas, en un móvil en horizontal muy bajo (menos de 380 px de alto) la barra lateral enseña solo los iconos.

## 16/12/2026 · Buscador único

Vio Gráficos («está muy bien»; aún no salen cifras porque no hay pedidos entregados con coste: lo irán mirando). Pidió quitar todos los buscadores y dejar una sola pestaña «Buscador», «hiper mega conectado», que encuentre cualquier dato (año, referencia, correo, nº de pedido, producto, ubicación, CP, persona…) y lleve a la pestaña de cada cosa: un fabricante, a Fabricantes; un pedido, a su año, su referencia y el pedido.
- Hecho así: ver «Buscador único» en `docs/PLAN.md`. Llegó por mensaje de voz y no se le pudo preguntar antes; lo decidido por defecto se le cuenta al publicar (pestaña al final, solo iconos en móviles estrechos, los filtros de Pedidos se quedan, clientes y productos afinan la búsqueda porque no tienen pestaña propia).

## 16/12/2026 · Auditoría completa

Le gustó el Buscador («está súper bien») y pidió una auditoría «ultra mega compleja» de todo: cada apartado, el funcionamiento, el aspecto, los textos, la colocación, la seguridad, los enlaces y los accesos; corregir lo flojo y hacer aparte un plan de mejoras sin aplicarlo («se van a aceptar todas»).
- Hecho: ver «Auditoría completa» en `docs/PLAN.md`. El informe (con lo de seguridad que no va en este repositorio público), el plan de 47 mejoras y 11 preguntas están en un documento de Claude que se le pasó por enlace.
- Lo que cambia datos o la forma de trabajar (fichas de clientes, cambios en lote, Población y Vencimiento, Gráficos por fecha de factura, borrar archivos quitados) queda como pregunta en ese documento, sin aplicar.

## 17/12/2026 · Volumen, privacidad y archivos

Preguntó si la app aguanta 500–1.000 pedidos al año con los PDF de facturas, que siga fluida y quién guarda los datos: no quiere nada en el navegador («si yo tengo 300 PDFs de facturas de clientes, no me interesa que estén en el navegador»). Después pidió que los archivos se guarden en su base de datos aunque sea con menos calidad.
- Hecho: ver «Volumen, privacidad y archivos» en `docs/PLAN.md`; las mediciones, en el doc de la auditoría.
- Dónde está todo: pedidos y archivos en su Supabase (París); los archivos, en un almacenamiento privado que solo abren los usuarios activos. El navegador solo guarda la sesión y las preferencias (tema, última actividad).
- Queda en sus manos: plan Pro de Supabase cuando los archivos se acerquen a 1 GB y añadir Proveedores al tiempo real (propuesto).

## 17/12/2026 · Seguir con las mejoras, por pasos

Recibió el resumen del plan de 47 mejoras (8 esperan respuesta suya, 2 no se harán ahora y 37 están listas) y escribió «continúa con las mejoras previstas». Mientras se trabajaba pidió **terminar primero el paso 1** y, si se quería, preparar un plan para ir paso a paso.
- Hecho: ver «Mejoras paso a paso» en `docs/PLAN.md`. Paso 1: «Deshacer» al eliminar un pedido, Ctrl + K al Buscador, versión en Ajustes y errores del servidor en español; «volver a la lista como estaba» ya funcionaba.
- Preguntado dónde quería la copia automática semanal, contestó «Google Drive». Preguntó cuánto pesaría: hoy casi nada (12 pedidos, 0 archivos); con 1.000 pedidos al año, 1–2 MB por copia y 0,5–1 GB al año de archivos (ver `docs/copias.md`).
- Paso 2 hecho en el código: programa de Google Apps Script en su cuenta (sin GitHub Actions: repo público y los datos pasarían por GitHub; un robot de Google no puede guardar en un Drive personal). Falta que lo instale él (necesita una clave secreta de Supabase, que pega él, y aceptar permisos de Google).
- Sin respuesta suya todavía a las demás preguntas del documento de la auditoría. No insistir.

## 17/12/2026 · Notas del pedido, historial plegable y productos

Pidió (dictado desde el móvil) un apartado de texto libre en la ficha del pedido que el Buscador encuentre siempre («si apunto que un pedido va con otro, al buscar la referencia del otro tienen que salir los dos»), debajo de «Cliente» y «Pedido y documentos», con «Archivos del pedido» e «Historial de cambios» debajo y el historial como desplegable «para que no ocupe tanto». Además: «Productos está roto: con el coste y más datos, la zona de la derecha no se ve».
- Hecho: bloque **«Notas»** (él propuso «Notas» o «Anotaciones»; se eligió «Notas») con su «Editar» como los demás. Lo encuentran el Buscador y el filtro de la lista, y entra en el historial, en el resumen de cambios y en el Excel.
- «Duplicar» copia también las notas: preguntado, contestó «Que se copien».
- El historial de cambios empieza plegado; la cabecera dice cuántos cambios hay y quién hizo el último y cuándo.
- Productos en ordenador: las columnas se eligen según el ancho real. De 1024 a 1440 px, «Beneficio» y «Con IVA» se salían por la derecha. Descuento e IVA, con coma decimal («7,5 %»).
- Pidió aprovechar Codex para ahorrar uso de Claude («sin venirse arriba»): Codex hizo las pruebas del Buscador con notas y Claude las revisó.

## 17/12/2026 · Auditoría con Codex

Pidió «aprovecha a Codex y haz una auditoría funcional, visual y de bugs, de seguridad y estética».
- Codex revisó el código (fallos y seguridad) y 75 capturas (15 pantallas en móvil, tablet y ordenador, claro y oscuro); Claude comprobó sus hallazgos en el código, en Supabase y en las capturas, y pasó todas las pruebas (28 de punta a punta, 883 comprobaciones, 0 fallos).
- Resultado y propuestas en el documento privado de la auditoría, sección «Auditoría del 17/12/2026» (lo de seguridad no se copia aquí).
- Eligió el orden: «Sí, en ese orden» (primero los fallos, luego seguridad, luego lo visual). Arreglados los fallos 1 a 7:
  - Cantidad y precios: lo que no se entiende sin adivinar ya no se guarda como otra cifra. Por ejemplo, «1,5» en Cantidad se guardaba como 15, «-3» como 3 y «12,3,4» como 1234. Ahora avisa debajo del campo, o de la línea en la tabla ancha, y deja el último número bueno. «1.500» en Cantidad sigue valiendo 1500.
  - Sin conexión: al guardar ya no dice «se ha eliminado mientras lo editabas» y al entrar ya no dice «cuenta desactivada». Sale el aviso de conexión y no se pierde nada.
  - Excel: el nombre lleva la fecha de aquí. Antes, entre las 0:00 y la 1:00 (las 2:00 en verano) salía la del día anterior.
  - Copia a Drive, hecho con Codex y revisado: cada semana comprueba que los archivos copiados siguen en Drive, no están en la papelera y tienen el mismo tamaño; si no, los vuelve a copiar. Las tablas se leen por su clave, para no saltarse filas si alguien borra mientras se copia.
- Puesta a punto: quitada del repositorio la carpeta `ios-floworders/` (prototipo antiguo de iPhone en Swift, de Rork, que no se usaba). El lector de PDF pasa de PDF.js 3.11.174 a 6.5.438; lee los 7 documentos de muestra igual que antes y también PDF escaneados en JPEG 2000 y fax (CCITT).
- Mejoras visuales de la auditoría (todas menos la 2, que espera su decisión sobre «Entregado» con productos sin enviar):
  - Pedidos en el móvil: desde 360 px, los 5 estados van en una sola fila dentro de un panel, y los filtros en dos filas (sin el icono del principio). En 390 × 844 el primer pedido se ve entero sin bajar; antes quedaba debajo de la barra. En 320 px, los estados siguen en 3 + 2, más compactos.
  - Decidido por defecto (se le cuenta al publicar): en esa fila del móvil los importes salen exactos hasta 99.999,99 €; por encima, sin céntimos, y desde un millón, en millones («1,23 M€»), para que no se corten. El importe exacto lo lee el lector de pantalla, y en ordenador y tablet no cambia.
  - Tarjetas de pedido (lista, carpeta) y filas del Buscador: el cliente arriba y más grande, y la referencia debajo, en naranja y más pequeña.
  - Ya no se cortan con «…» el producto pendiente de pago, el resumen de productos de la tarjeta, una referencia manual larga ni los datos del cliente en el Buscador: van en dos líneas.
  - Modo oscuro: los grises secundarios, un tono más claros.
  - Botones «Ver», «Descargar» y «Quitar» de los archivos con 44 px de alto. La barra de abajo, 6 px más ancha a cada lado, con letra de 11 px en un móvil de 390 (antes 10); en 360 o menos, solo iconos, como antes.
  - La miniatura de un PDF lleva el sello «PDF» (una primera página casi en blanco parecía un recuadro vacío).
  - Ficha en tablet: las 4 cifras en 2 × 2 cuando no caben en una fila (antes, 3 y la cuarta sola).
  - Editor: el estado se elige en un selector agrupado, con las 5 opciones del mismo ancho y el color de cada estado (en 320 px, 3 + 2).
  - Gráficos: cada periodo ocupa como mucho 120 px; con uno o dos meses el gráfico ya no es una barra suelta en un recuadro enorme.

## 17/12/2026 · Estado del pedido por productos

Explicó que un pedido no cabe en un solo estado: «cada producto es de su padre y de su madre» (uno se pide a un fabricante, otro ya está pagado, otro entregado). Su sentido de los estados: Pendiente = no se ha hecho nada; Procesando = ya se ha pedido al fabricante; Enviado = enviado; Entregado = el cierre final.
- Eligió la propuesta «cada producto manda y el pedido lo resume», con estados parciales: «si hay 3 de 4 enviados, enviado parcialmente; 3 entregados de 4, entregado parcialmente; 2 de 2 entregados, entregado (no "entregado completamente")».
- Hecho (`utils/orderStatus.ts`; detalle en `docs/datos.md`, «Estados»):
  - Cada producto se marca en el editor: Pendiente, Procesando, Enviado o Entregado (antes «Sin empezar», «Pendiente»…). El registro con el fabricante (pedido, pendiente de pago, pagado, recibido) sigue igual, por producto.
  - El estado del pedido ya no se elige: lo dicen sus productos. En el editor se ve calculado, con su recuento («3 de 4 enviados»), y solo hay un botón «Cancelar pedido» / «Quitar la cancelación».
  - Lista, Buscador, ficha, Excel e historial de cambios dicen «Enviado parcialmente», «Entregado parcialmente»…; la insignia parcial lleva el borde discontinuo y, en la ficha, el paso va a medias con su recuento.
  - Pedidos de antes, sin estado en ningún producto: se ven igual que antes (sus productos siguen el estado del pedido). No se ha cambiado ningún dato guardado.
  - Contadores y filtro por estado: lo parcial cuenta en su etapa («Entregado parcialmente» en Entregado). Gráficos: facturado solo lo entregado del todo.
  - Fuera los avisos «Todos los productos han salido, cambia el estado…», que ya no hacen falta.
- No hecho (se propone si hace falta): cancelar un producto suelto (cambiaría importes) y que apuntar «Pedido» en el registro del fabricante pase el producto a Procesando solo.

## 18/12/2026 · Aspecto de la ficha del pedido

Pidió una recomendación para la ficha. Se le propusieron seis mejoras, con capturas: ver los productos al abrir en el móvil, productos más limpios, menos botones «Editar», bloques vacíos más pequeños, totales cuadrados en el ordenador y punto de miles. Eligió las dos primeras («Sí, la 1 y la 2»).
- Hecho:
  - Móvil y tablet (menos de 1024 px): la cabecera naranja deja la referencia, la fecha del pedido, el estado, el cliente con contacto, teléfono y email, y el total con su IVA al lado. La dirección, los nombres de los productos y «N productos · M uds» siguen en «Cliente», en «Productos» y en la cifra «Productos». En el móvil, las 4 cifras van más bajas.
  - Móvil y tablet: «Productos» va justo debajo de las cifras y «Progreso del pedido» después. En un móvil de 390 × 844, al abrir se ve el primer producto con su estado y su importe; si el pedido está «… parcialmente», su nombre.
  - La fecha del pedido (la misma que en la lista) sale debajo de la referencia en todos los tamaños.
  - Cada producto: su importe dice «sin IVA», con el importe con IVA debajo. Las siete cifras sueltas pasan a dos líneas («2 × 456,00 € neto · dto. 5 % · IVA 21 %» y «Coste … · Beneficio …»). Sin fabricante y sin nada apuntado, una sola línea «Sin fabricante», también en la tabla de ordenador.
  - Codex revisó el cambio: 4 avisos ciertos, arreglados (una cifra que podía desbordar, el total que podía recortarse, el contraste de la fecha y los «·» que podían quedar sueltos).
- Propuestas que esperan su decisión: menos botones «Editar», bloques vacíos más pequeños, totales cuadrados en el ordenador y punto de miles.

## 18/12/2026 · Rediseño visual: dirección elegida

Pidió recolocar y rediseñar todo (posición, tamaños, letra y colores) sin cambiar los textos ni las funciones, con un estilo moderno, funcional y profesional y animaciones «estilo Apple», usando skills, agentes y Codex. A cinco preguntas contestó «1-b 2-a 3-a 4-b 5-no tengo preferencia, segun esas indicaciones prueba»:
- Color: grises neutros y azul solo en botones y enlaces; la marca, solo en el logo.
- Letra: la del sistema de Apple en iPhone y Mac, e Inter en lo demás.
- Fondo liso y tarjetas limpias; el vidrio, solo en las barras flotantes.
- Animaciones vistosas, como las páginas de producto de Apple, respetando «reducir movimiento».
- Sin web de referencia. Se mantienen el modo claro y el oscuro, y toda la información a la vista sin pulsar.
- Hecho: maqueta navegable de la lista (las dos vistas) y de la ficha, con datos de ejemplo, en una página privada de Claude («Maqueta del rediseño»). Codex y el revisor de UX la revisaron; se corrigió lo cierto (por ejemplo, datos de las filas que faltaban y la tabla de ordenador desalineada). Probada a 320, 390, 844×390, 768, 1024, 1440 y 1920 px, en claro, en oscuro y con movimiento reducido. La app no se ha tocado.
- Dio el visto bueno («Sí, empieza»). Primer paso en la app: letra, colores y fondo nuevos en toda la app, y navegación, píldoras de estado y lista de pedidos como en la maqueta. Las demás pantallas solo cambian de color y se recolocan en los pasos siguientes (ficha, formulario y resto).
- Revisado por un agente revisor de código y por el revisor de UX (Codex se quedó sin cupo ese día). Se arregló lo cierto: azul de la pestaña activa en oscuro, contador elegido con contraste suficiente, gris secundario #636366, «reducir movimiento» sin retrasos, botones de sección de 44 px, columnas fijas en las carpetas y vidrio algo más opaco. El carril de la tableta tiene un tamaño intermedio con nombres para el móvil girado (844 × 390).
- Medidas que se mantienen de la auditoría: en 390 × 844 el primer pedido se ve sin bajar, «Procesando» y «Referencias» se leen enteros (nombres de pestaña a 11 px en 390 y a 10,5 en 375; solo iconos en 360 y 320) y los cinco estados van en fila desde 360 px (tres y dos en 320).

## 19/12/2026 · Rediseño de la ficha del pedido

- Pidió seguir con la ficha («Sigue con la ficha») y usar Codex para tareas y revisión.
- Hecho como en la maqueta, sin cambiar textos, botones ni importes: cabecera sobre el fondo (referencia, fecha y estado; cliente en grande; teléfono y email como enlaces), total con su IVA y «Editar pedido» (a la derecha en ordenador, en su tarjeta en el móvil), cifras clave con icono gris, títulos de bloque con su número y «Editar» como enlace azul.
- Orden en ordenador: progreso | seguimiento, productos, lo que nos cuesta | lo que paga el cliente, cliente | pedido y documentos, notas | archivos, historial. En el móvil, el de antes (productos primero).
- «Resumen económico» pasa a dos tarjetas: «Lo que nos cuesta y lo que ganamos» y «Lo que paga el cliente». En ordenador, los totales salen del pie de la tabla de productos, que solo conserva los gastos de envío.
- Las filas de productos ya no se tiñen del color de su estado (colores neutros, como la maqueta): el color va en la chapa del estado. Los trámites del fabricante son etiquetas de color que bajan de línea si no caben.
- Diferencias con la maqueta a propósito: en el móvil las cifras clave son algo más pequeñas, para seguir viendo el primer producto al abrir (decisión del 18/12/2026), y «Pedido y documentos» va en 3 columnas en tableta.
- Codex hizo el historial en recuadros y el script de capturas, y revisó el cambio: no encontró cambios de lógica ni textos perdidos. Se arregló lo cierto: trámites que se cortaban en la tabla de ordenador, contraste de la fecha de «Pagado» y de los enlaces al pasar el ratón, importes largos en las cifras clave y nombres de empresa largos (hasta 3 líneas).

## 19/12/2026 · Limpieza de código y archivos sin uso

- Pidió revisar y borrar el código que no funciona y los datos de la carpeta que no se usan, «con mucho cuidado con la info sensible», y apoyarse en Codex.
- Código quitado, sin cambiar nada de lo que se ve ni de cómo funciona: `components/FolderCard.tsx`, `hooks/useResponsive.ts`, `mocks/sampleData.ts`, el README de plantilla de `expo/`, funciones, tipos y animaciones que nadie usaba, 100 estilos y 16 colores de la paleta sin uso, y 16 paquetes que no se importaban (zod, zustand, expo-auth-session, expo-crypto, expo-blur, expo-image, expo-image-picker, expo-linear-gradient, expo-location, expo-symbols, expo-status-bar, expo-file-system, @expo/vector-icons, react-native-worklets y dos «polyfills»; expo-file-system y los iconos siguen instalados porque Expo los trae).
- Se dejan a propósito: paquetes que hacen falta aunque nadie los importe (expo-constants y expo-linking los pide expo-router; expo-font y expo-web-browser van en app.json; expo-system-ui da el tema claro/oscuro en Android; react-dom y react-native-web, la web; react-native-screens, safe-area y svg, la navegación y los iconos), los `export` que sobran (el código sí se usa) y todos los scripts de `tools/` (siguen sirviendo).
- Archivos: lo generado en `tools/out` (capturas, registros, compilaciones viejas, PDF de prueba y scripts sueltos; 592 MB) y la copia vieja `CLAUDE.md.bak-tokens` van a la Papelera de macOS, en la carpeta «AO Gestiones · archivos sin uso (19-12-2026)»: no se borran del todo. Se quedan el informe privado de la auditoría (en `tools/out/`, fuera de git) y la maqueta (`tools/out/maqueta`), que sirve para los pasos que quedan del rediseño.
- 20/12/2026, con su «Sí, bórralo todo»: también a la Papelera las capturas que dejaron las pruebas de ese día y dos scripts de accesibilidad que otra sesión no llegó a guardar, y borradas las 19 ramas viejas, todas ya incluidas en `main` (aquí y en GitHub). Solo queda la rama `main`.

## 20/12/2026 · Orden de los pedidos dentro de cada referencia

- Pidió que, dentro de cada referencia (carpeta ESP 2026, WALZ 2026…), los pedidos salgan por su referencia con la más alta arriba, «lo que concluye que el último añadido sale primero, así con todos». Ante la duda de su ejemplo, eligió «La más alta arriba»: ESP-634 encima de ESP-633.
- Regla (`sortByReferenceDesc` en `utils/references.ts`): manda el número de la referencia propia (ESP-633, también si se escribió «633»); los pedidos sin número propio van detrás, por su referencia automática (ESP-2026-005, -003…) de mayor a menor; si dos números coinciden, primero el creado más tarde. Antes salían por fecha de creación, el más antiguo arriba.
- La lista general de Pedidos (vista «Lista») no cambia: sigue el menú «Ordenar», que por defecto pone los más recientes arriba.

## 20/12/2026 · Ficha: «Editar» arriba y barra fija; duplicar y eliminar, en el editor

- Pidió subir «Editar pedido» arriba, donde estaban los tres puntos; que al bajar se quede arriba, con animación, junto con la referencia y el nombre, «que entre todo»; y pasar duplicar y borrar al editor, para que los tres puntos no se vean.
- Hecho así: en la ficha, arriba, «‹ Pedidos» a la izquierda y «Editar pedido» a la derecha (en móviles estrechos, «Editar»); ya no está junto al total. Al bajar aparece una barra de vidrio fija con volver, la referencia, el cliente debajo y «Editar»; entra deslizándose desde arriba y, con «reducir movimiento», solo aparece. En 320 px el nombre del cliente se corta con «…» si no cabe; la referencia se ve entera.
- «Duplicar pedido» y «Eliminar pedido» van al final del editor, en el bloque «Duplicar o eliminar» (solo al editar un pedido que ya existe, no en uno nuevo). Mismos avisos de antes, mismo «Deshacer» y misma Papelera. Al eliminar se vuelve a la lista de Pedidos. Si hay cambios sin guardar, el aviso lo dice: al duplicar, la copia sale del pedido tal como está guardado; al eliminar, esos cambios se pierden.
- Revisado con Codex. «Eliminar» sigue ahora la regla del bloqueo de edición (la suya: «si uno edita, el otro no puede»), igual que «Guardar»: si otra persona tiene el pedido abierto para editarlo, avisa de quién es y no lo borra. Mientras duplica o elimina, el botón dice «Duplicando…» o «Eliminando…» y no se puede pulsar otra vez (antes, dos toques seguidos podían crear dos copias).

## 20/12/2026 · Navegación en el móvil: más rápida y como un explorador de archivos

- Dijo que en el móvil la navegación va «un poco lenta» y que, al entrar en Años › 2026 › ESP › ESP-633 y darle atrás, volvía a Años. Quiere navegar como en un explorador de archivos: atrás sube un nivel, y quizá una barra arriba para volver.
- Lo medido (Chrome simulando un móvil, datos de prueba): no falta potencia (60 fotogramas por segundo aun 6 veces más lento; un pedido abre en 0,15 s). Lo lento: cada carpeta esperaba medio segundo a su animación de entrada, y el programa pesaba 4 MB, un tercio en iconos sin usar. «‹ Pedidos» sí volvía a la carpeta; lo que fallaba: el gesto atrás del móvil dentro de una carpeta salía de Pedidos, y si el iPhone recargaba la página (pasa al cambiar de app) se volvía al inicio. Causa: las carpetas no tenían dirección propia.
- Aprobó («Sí, hazlo») hacerlo en dos pasos, publicando cada uno para que lo vea:
  1. Más rápida (hecho el 20/12/2026): entrada de carpetas en 0,2 s y 15 ms entre elementos (antes 0,4 s y 50 ms); las animaciones del rediseño (`constants/motion.ts`) con los mismos efectos pero duraciones × 0,45 y retrasos × 0,4; el total que cuenta al abrir un pedido ya no repinta toda la ficha en cada fotograma; solo se cargan los iconos usados (`components/icons.ts`). Medido con el móvil simulado 4 veces más lento, hasta que nada se mueve: carpetas de 1,24 s a 0,56 s, referencia de 0,89 s a 0,41 s, ficha de 2,07 s a 0,92 s. El programa baja de 4,07 MB a 2,33 MB (−43 %; comprimido, de 789 KB a 485 KB). Iconos idénticos en 11 pantallas.
  2. Explorador (hecho el 20/12/2026, con su «Sí, sigue»): cada carpeta con su dirección (Pedidos › 2026 › ESP › ESP-633), atrás sube un nivel (botón, gesto o navegador) y al recargar se sigue en el mismo sitio; barra con la ruta arriba, fija al bajar, cada tramo se puede tocar; el botón de volver dice adónde va («‹ ESP»); al abrir un pedido desde el Buscador o la Papelera, la barra enseña su carpeta y atrás vuelve a donde estaba; Pedidos recuerda Lista o Carpetas.
     - Cómo quedó: `/pedidos/2026` y `/pedidos/2026/ESP` son páginas propias (`app/(tabs)/(home)/pedidos/`); en «Por año y referencia», Pedidos solo enseña los años. La ruta va encima del título de cada carpeta y, en la ficha, encima de la referencia (sustituye a «Referencia»). Al bajar, barra fija con «‹ volver», la ruta y «Nuevo». «Pedidos» del menú con un pedido abierto lo cierra y deja su carpeta; pulsado otra vez, lleva al principio. Al eliminar un pedido se vuelve a su carpeta (antes, a Pedidos, que entonces guardaba la carpeta dentro). Los enlaces antiguos (`/?year=…&ref=…&t=…`) llevan a la carpeta nueva.
     - Revisado también por Codex (solo lectura); corregido lo que encontró: «‹ Buscador» lleva siempre al Buscador aunque luego se pase por otra pestaña; lo abierto desde el Buscador recién cargado tiene Pedidos debajo; una dirección de un año que no existe o de una referencia que no está en ese año dice «Carpeta no encontrada» (sin «Nuevo»); si algo no carga, aviso con «Reintentar» en vez de una carpeta vacía; al volver de un pedido, la carpeta sigue en la misma posición (Chrome la mandaba al final).
     - Detalle técnico: cada cambio de pestaña es ahora un paso del historial (`backBehavior="fullHistory"`); sin eso, abrir un pedido desde el Buscador borraba el paso del Buscador y «atrás» no volvía a él. Prueba nueva: `tools/e2e/t38-explorador.js`.

## 20/12/2026 · Rediseño del editor del pedido (paso 3c)

- Aprobó seguir («Si, sigue»). Solo cambia el aspecto: mismos textos, campos, botones, avisos e importes.
- Cada apartado (Pedido, Cliente, Productos, Envío, Seguimiento, Documentos y condiciones, Notas, Archivos, Duplicar o eliminar) es una tarjeta como los bloques de la ficha: título dentro (20/700), el número en gris al lado («Productos 2», antes «Productos · 2»), la explicación debajo y a lo ancho (antes se estrujaba junto a «Añadir gasto») y los botones a la derecha del título, o debajo si no caben. Fuera los cuadros azules de icono. En el móvil se siguen plegando igual.
- «Resumen» con la misma cabecera, sin el cuadro azul del euro; la fila del total, sobre gris en vez de azul.
- En los productos del móvil, las etiquetas largas («Precio venta unit. (sin IVA)») partían en dos líneas y descolocaban las casillas: ahora las casillas de cada fila quedan a la misma altura, y un aviso bajo una casilla (por ejemplo el del email) no mueve a la de al lado.
- Icono del fabricante, prefijo de la referencia («ACM-») y los iconos de «Revisa los cambios» y del aviso de pedido abierto por otra persona, en gris; el botón «Añadir» de fabricante nuevo, en el azul de los botones. Los colores de los estados y de los trámites del fabricante (Pedido, Recibido, Pagado) se quedan: son estados, no adorno.

## 21/12/2026 · Rediseño del resto de pantallas (paso 3d, el último)

- Aprobó seguir («Sí, sigue»). Solo cambia el aspecto: mismos textos, datos, cálculos y funciones.
- **Referencias:** tarjetas como las carpetas de Pedidos, con el código en gris; años asignados en gris y los que tienen pedidos sin estar asignados, con borde discontinuo.
- **Fabricantes:** icono en gris, teléfono y email en azul, y las cifras al pie con un punto de color solo cuando hay algo pendiente. Al desplegar uno, la tarjeta de al lado ya no se estira.
- **Gráficos:** barras en el azul de la app (antes naranja) sobre un carril gris; «Sin fabricante asignado», en gris.
- **Buscador:** grupos sin iconos de color, con el número en gris al lado del título.
- **Ajustes:** título dentro de cada tarjeta, «Resumen» en una sola, «Cerrar sesión» como botón a la vista. **Papelera:** primero el cliente, luego la referencia y el importe.
- **Entrada:** el naranja, solo en el logo; en el móvil tumbado, la marca a la izquierda y el formulario a la derecha.
- **Ficha y editor:** el tipo de archivo (Oferta, Factura…) era un cuadro naranja; ahora, una etiqueta gris con un punto de su color.
- **Ventanas** (editar, crear, borrar): si no caben, se desplaza el contenido y los botones siguen a la vista. Antes, en el móvil tumbado, «Guardar» podía quedar fuera de la pantalla. El campo en el que se escribe se marca con borde azul.
- Revisado con Codex (solo lectura, sin datos de clientes): de ahí salieron el desplazamiento de «Asignar años», el contraste del gris de los gráficos y los nombres de los interruptores para lectores de pantalla.
- No se ha probado en un iPhone de verdad; las pruebas son con un navegador que simula los tamaños.

## 21/12/2026 · Accesibilidad y textos (paso 3 de las mejoras)

- Aprobó seguir («Sí, sigue») con «letra mínima, botones más fáciles de tocar y esos contrastes».
- **Medido antes y después** en todas las pantallas, ventanas y avisos, en claro y en oscuro: 23 letras de menos de 12 px, 25 textos con poco contraste y 64 botones de menos de 44 px. Ahora, ninguno; lo vigila `t39-accesibilidad.js`.
- **Letra:** 12 px como mínimo. En el menú del móvil cada pestaña ocupa lo que mide su nombre (antes, todas igual), y así caben a 12 px en 390 y 375; en 360 y 320, solo iconos, como antes. El carril de la tableta pasa de 84 a 88 px por lo mismo.
- **Contadores en móviles de 360 px:** los importes de 10.000 € o más van sin céntimos para que quepan (en los demás móviles, desde 100.000 €). El importe exacto sigue en la lista, en la ficha y para los lectores de pantalla.
- **Toque:** la papelera, la «X» y las opciones se ven igual, pero se tocan en 44 px. Los teléfonos y los correos de la ficha y de Fabricantes van en filas de 44 px, para no llamar cuando se quería escribir.
- **Se deja como en la maqueta:** los iconos blancos sobre los círculos de color de los estados no llegan a 3:1, pero son decorativos: el nombre va siempre al lado.
- **Al apuntar un trámite del fabricante**, el botón de guardar es azul como los demás (antes, del color del trámite) y el formulario es una caja blanca con casillas grises: en modo oscuro, la nota no se distinguía del fondo.
- **Pantalla de error:** con los colores de la app y los detalles técnicos plegados.
- **«Enter»** guarda en Referencias y Fabricantes. En una referencia nueva, desde el nombre pasa al código si está vacío. En «Notas» es otra línea.
- **Guardar dos veces seguidas** (dos «Enter» o «Enter» y el botón, con la conexión lenta) creaba dos fabricantes iguales: ya no. Una respuesta que llega tarde tampoco cierra ni vacía la ventana que se haya abierto después.
- Lo revisó Codex (solo lectura del código, sin datos de clientes); de ahí salieron las zonas de toque de los botones con borde y la respuesta tardía.
- No se ha probado en un iPhone de verdad; las pruebas son con un navegador que simula los tamaños.

## 21/12/2026 · Aspecto y colocación (paso 4 de las mejoras)

- Aprobó seguir («Sí, sigue») con los siete puntos del paso, el botón «Adjuntar archivo» y la guía de estilo. No cambian los datos, los cálculos ni la forma de trabajar.
- **Ancho y rejilla:** las seis pestañas empiezan y acaban en el mismo sitio. Las tarjetas de carpetas, Referencias y Fabricantes van en columnas iguales de borde a borde (2 en tableta, 3 en 1440 y 4 en 1920); en el móvil, una debajo de otra.
- **Dos cabeceras:** la de las pestañas (título grande) y la de lo que se abre desde ellas («‹ adónde vuelve» y título). La Papelera ya es como una carpeta y «‹ Ajustes» vuelve siempre, también si se entra por su enlace.
- **Nombres:** crear se dice igual en todas partes («Nuevo pedido», «Nueva referencia», «Nuevo fabricante», «Nuevo año», «Nuevo usuario»). Las ventanas acaban en «Crear» y, al editar, en «Guardar». «Añadir» queda para lo de dentro de un pedido: producto, gasto o apunte.
- **«Leer documento»** está en un solo sitio: arriba en un pedido nuevo sin archivos; si ya tiene archivos, junto a ellos.
- **Móvil tumbado:** los contadores ocupan una fila y los avisos son tres píldoras que filtran la lista. En 844 × 390, el primer pedido se ve sin bajar (antes solo se veían contadores y avisos). Las ventanas ponen las casillas de dos en dos.
- **Papelera vacía:** una sola explicación, centrada.
- **Editor:** «Archivos» y «Cliente» acababan a 6 px del borde de su tarjeta; ahora, a 18 px como los lados.
- **Fallo encontrado al probar, que ya estaba publicado:** la barra que aparece al bajar, aunque no se viera, tapaba parte de «‹ volver», «Nuevo» y «Editar» (entre un 7 % y un 35 % del botón, según la pantalla, y más con «reducir movimiento»), y pulsar justo ahí no hacía nada. Ya no tapa nada; lo vigila `t40-aspecto.js`, que prueba esos botones punto por punto.
- **También arreglado al revisar** (yo y Codex, que solo leyó el código, sin datos de clientes): si no se puede leer un documento, el aviso queda a la vista aunque el botón esté más abajo; pulsar dos veces «Guardar» en «Asignar años» o «Crear» en «Nuevo año» ya no manda dos veces lo mismo; y las píldoras de avisos enseñan justo los pedidos que cuentan aunque haya otro filtro puesto.
- No se ha probado en un iPhone de verdad; las pruebas son con un navegador que simula los tamaños.

## 21/12/2026 · Seguridad y puesta a punto (paso 5 de las mejoras)

- Aprobó seguir («Sí, sigue»). Los ajustes del panel de Supabase y las claves los pone él; Claude lo guía.
- **Código del móvil:** se ofrece a los administradores en Ajustes › Cuenta y cada cuenta tiene el suyo. Al entrar se pide después de la contraseña. Se ha hecho voluntario: hasta que no lo active con su teléfono, todo sigue igual. Al terminar se enseña una clave para guardarla; es lo que permite tener los códigos en otro teléfono y no se puede volver a ver.
- **Si se pierde el teléfono:** con la clave guardada se añade en el nuevo; si hay otra sesión abierta, se quita desde Ajustes; si no, se quita la cuenta de códigos de ese usuario en el panel de Supabase.
- **Registro de administración:** copias, «Eliminar todos los datos», altas, bajas y cambios de usuarios, y activar o quitar el código. Guarda nombres, nunca correos ni contraseñas. Nadie lo puede cambiar ni borrar desde la app, y entra en las copias de seguridad.
- **«Eliminar todos los datos»** lo hace ahora el servidor de una vez (o todo o nada). Antes eran tres borrados seguidos y, si se cortaba la conexión, podía quedarse a medias.
- **Revisión de permisos:** cada lunes, 281 comprobaciones con seis personas inventadas (sin sesión, usuario normal, cuenta desactivada…); todo se deshace. Probada antes abriendo a propósito ocho agujeros: los encontró todos. Si falla o lleva más de 9 días sin hacerse, GitHub avisa por correo.
- **Excel y letra:** la librería de Excel, a su versión actual y dentro del proyecto; la letra Inter, también. La app ya solo se conecta a su propia web y a Supabase.
- **Encontrado al probar y arreglado:** al volver a abrir la ventana del código asomaba un instante la clave anterior, que ya no valía; y en el móvil tumbado el aviso de código equivocado quedaba escondido.
- **Encontrado en la revisión (Claude y Codex) y arreglado antes de publicar:** «Cancelar» con la copia de «Eliminar todo» a medias borraba igual (ahora se para, y cuando ya se está borrando no se puede cancelar); si a mitad se entraba con otra cuenta en otra pestaña, el borrado iba a su nombre (ahora no se borra nada); el aviso con la clave del código se quedaba en pantalla al cerrarse la sesión; quien cerraba la sesión a mano y volvía a entrar al día siguiente podía salir echado por «8 horas sin usarla» (también al entrar con el enlace de «contraseña olvidada»); tras poner el código, los cambios de otros tardaban hasta medio minuto en llegar; y con la sesión cerrada desde otro sitio, la pantalla del código no volvía a pedir la contraseña. Además, mensajes claros si se activa el código en dos pestañas a la vez, si ya estaba quitado o activado en otro dispositivo, o si falla la lectura del registro.
- **Sin probar, solo puede él:** activar el código con un teléfono de verdad y ver en el Registro un cambio de usuario hecho desde su sesión.

## Decisiones ya tomadas (no volver a preguntar)

| Tema | Decisión |
|---|---|
| Lectura de documentos | Sin IA ni APIs externas; PDF.js + Tesseract en el navegador |
| Publicación | Cada cambio a `main` y comprobado en la URL de Vercel |
| Pausa de Supabase | Llamada a `keepalive()` cada 3 días con GitHub Actions (no plan Pro) |
| Archivos adjuntos | Se guardan reducidos en Supabase (fotos y PDF de más de 600 KB); un PDF digital ligero, tal cual. Nunca en el navegador |
| Facturación total | Sin pedidos cancelados |
| Gráficos | Solo administradores; facturado = solo entregados del todo; por referencia de pedido y por fabricante |
| Búsqueda | Una sola pestaña «Buscador» para todo; sin buscadores en cada pantalla |
| Edición simultánea | Bloqueo: un pedido lo edita una persona a la vez |
| Copia automática | A Google Drive, con un correo de aviso cada semana (resultado, sin datos de clientes). No por correo con la copia adjunta: los archivos no caben y es menos seguro. Confirmado el 17/12/2026 |
| Inactividad | Se cierra la sesión tras 8 horas sin usar la app |
| Marca | Alpha Omega: el logo y el nombre. Desde el rediseño del 18/12/2026 la app usa grises neutros y azul |
| Estilo | El del rediseño del 18/12/2026, descrito en `.claude/skills/estilo-vidrio-ao` |
| Seguimiento | Fecha prevista, responsable, siguiente acción, aviso de retraso |
| Palabra «Referencia» | Se deja como está |
| Proyecto TaskFlow | Pausado para dejar sitio a AO Gestiones (plan gratis: 2 activos) |
| Mejoras de la auditoría | Por pasos: cada uno se publica y lo ve él antes de empezar el siguiente |
| Estado del pedido | Lo dicen sus productos (Pendiente → Procesando → Enviado → Entregado, con «… parcialmente»); solo Cancelado se pone a mano. Decidido el 17/12/2026 |
| Ficha en el móvil | Cabecera corta y productos a la vista al abrir; cada producto con «sin IVA» y sus cifras en dos líneas. Decidido el 18/12/2026 |
| Rediseño visual | Grises neutros, azul en botones y enlaces, marca solo en el logo; letra del sistema de Apple o Inter; fondo liso y vidrio solo en barras flotantes; animaciones vistosas con «reducir movimiento». Sustituye a Figtree y al «vidrio cálido». Decidido y aprobado («Sí, empieza») el 18/12/2026 |
| Nombres para crear | «Nuevo pedido», «Nueva referencia», «Nuevo fabricante», «Nuevo año» y «Nuevo usuario»; las ventanas, «Crear» o «Guardar». «Añadir», solo dentro de un pedido. Paso 4, aprobado el 21/12/2026 |
| Navegación de Pedidos | Como un explorador de archivos: Pedidos › 2026 › ESP › pedido, cada carpeta con su dirección; atrás sube un nivel; el botón dice adónde vuelve. Lo abierto desde el Buscador, la Papelera o Fabricantes vuelve allí (antes, a la carpeta). Aprobado el 20/12/2026 |
| Hoja de pedido en PDF | Para el cliente: sin costes, beneficio, fabricantes, estados ni notas internas. Paso 6, aprobado el 25/12/2026 («Sí, empieza»). En la cabecera, el logotipo y «AO Gestiones» (decidido el 25/12/2026); sin NIF, dirección ni teléfono de la empresa mientras no los dé |

## Decisiones que siguen abiertas

Ver la lista al final de `docs/PLAN.md` (vista «Por año», punto de miles, columnas del Excel exportado, fichas de clientes, Población y Vencimiento del recibo, precios de venta o coste al leer documentos, otros usuarios y permisos). Además:
- Comprobar en Supabase Auth el Site URL del correo de recuperar contraseña y activar la protección de contraseñas filtradas (lo tiene que hacer él en el panel o aprobarlo).
- Probar en un iPhone real.

## Cómo empezar una sesión nueva

1. Leer `CLAUDE.md`, este archivo y `docs/PLAN.md`.
2. `git pull` y mirar el último despliegue en Vercel antes de tocar nada.
3. Preguntarle qué quiere ver primero; trabajar en una rama, probar con `tools/`, fusionar en `main`, comprobar la web publicada y contarle en español qué cambió y qué queda.
