---
name: estilo-vidrio-ao
description: Estilo visual de AO Gestiones tras el rediseño del 18/12/2026 (sustituye al «vidrio cálido»). Úsala al crear o retocar cualquier pantalla de la app para que mantenga el mismo aspecto: grises neutros, azul solo en botones y enlaces, letra del sistema de Apple o Inter, fondo liso con tarjetas limpias, vidrio solo en barras flotantes, animaciones con «reducir movimiento» y datos ordenados como el Excel de pedidos.
---

# Estilo de AO Gestiones (rediseño del 18/12/2026)

Lo eligió el propietario el 18/12/2026 («1-b 2-a 3-a 4-b») y lo aprobó con la maqueta («Sí, empieza»). La referencia es la página privada «Maqueta del rediseño» en Claude. Los textos, los datos y las funciones no cambian con el estilo.

## Piezas de código (no inventar otras)
- `constants/colors.ts`: grises de Apple (#F5F5F7 de fondo, #1D1D1F de texto, #6E6E73 secundario; en oscuro #000, #1C1C1E, #F5F5F7, #A1A1A6). Azul `primary` (#0066CC / #2997FF) para enlaces y `primaryFill` (#0071E3, texto `onPrimary` blanco) para botones. `fill` es el gris de controles y casillas. `brand` (naranja) **solo en el logo y la marca**; nunca de fondo con texto blanco (2,4:1).
- `panel(colors, isDark)` (constants/theme.ts): tarjeta lisa (`surface`) con sombra suave (`CARD_SHADOW_WEB`), sin desenfoque ni borde. Para contenedores: tarjetas, tablas y cifras.
- `heroFill(colors)`: la tarjeta protagonista es blanca como las demás; el texto encima va en `colors.onHero`.
- `liquidGlass()`: solo barras y controles flotantes (barra de pestañas del móvil, carril de la tableta y título compacto). La barra lateral del ordenador es una tarjeta lisa.
- **Dos cabeceras, y solo dos.** De sección (las seis pestañas): `PageHeader` (components/Page.tsx), con el título grande y la acción a la derecha, y `CompactTitleBar` al bajar. De detalle (carpeta, Papelera, ficha y lo que se abra desde una sección): `CabeceraDetalle` (components/home/Ruta.tsx), con «‹ adónde vuelve», la acción, la ruta si la hay y el título grande, y `RutaFija` al bajar. El editor del pedido lleva la variante de edición: «Cancelar», título y botón de guardar. La cabecera del sistema está quitada en todas partes (`pilaOptions`).
- Barras que aparecen al bajar: siempre con `BarraFija` (components/Page.tsx). Escondida no se puede pulsar ni alcanzar con el tabulador; no la imites con `opacity` y `disabled`, porque taparía los botones de debajo.
- Crear: `BotonNuevo` («Nuevo pedido», «Nueva referencia», «Nuevo fabricante»; en el móvil, «Nuevo» o «Nueva»). Sus ventanas, con `Ventana` y `Casilla`: «Crear» para lo nuevo y «Guardar» para lo que ya existe. «Añadir» queda para las líneas de dentro de un pedido (producto, gasto, apunte, archivo).
- Tarjetas en rejilla: `useRejilla()` (components/Page.tsx), columnas iguales de borde a borde. Todas las pantallas comparten márgenes y ancho máximo (`usePageLayout`, `PAGE_MAX` = 1600).
- Pantalla o lista vacía: `EmptyState`, con una sola explicación. Si ya lo explica la tarjeta, la cabecera no lo repite.
- Estados: `STATUS_DOT` (components/StatusBadge.tsx) da el color de cada estado; la píldora es punto + nombre sobre su tinte, con borde discontinuo si es «… parcialmente».
- Movimiento (`constants/motion.ts`): `enter()` para entradas escalonadas, `fx('lift')` para elevar al pasar el ratón, `useCountUp()` para cifras y la lente que se desliza en pestañas y en el selector de vista. `WebGlobalStyles` anula animaciones y transiciones con «reducir movimiento»: no hace falta nada más, pero no uses JavaScript que mueva cosas sin pasar por ahí.

## Letra y medidas
- Letra: `-apple-system, BlinkMacSystemFont, "Inter", …` (`FONT_FAMILY`). Inter la sirve la propia web: `expo/public/fonts` y `@font-face` en `expo/public/index.html`. De fuera no se puede cargar: la CSP de vercel.json solo admite letras propias.
- Ninguna letra de menos de 12 px; en el móvil, las casillas de 16 px o más (si no, el iPhone amplía la página al escribir). Contraste de 4,5:1 o más.
- Todo lo que se pulsa tiene 44 px de zona de toque. Si el botón se ve más pequeño, `zona(y, x)` (constants/theme.ts) agranda solo la zona; `hitSlop` no hace nada en la web.
- Título grande 34/700 (40 desde 600 px de ancho; en el móvil tumbado, 22); títulos de sección 22–26/700; cliente 17/600; referencia 15/600 con el año en gris; totales 700 en `tabular-nums`.
- Radios: 20–22 en tarjetas, 14 en cajas internas (productos), 999 en píldoras y botones. Filtros: píldoras de 44 px con borde fino.
- Navegación: barra de pestañas flotante (móvil), carril de 88 px (768–1199) y barra lateral de 248 px (≥ 1200). Nombres de las pestañas a 12 px en 390 y 375 px; solo iconos en 360 y 320 px.
- Hueco interior de las tarjetas: 18 px o más por los cuatro lados, también por abajo.
- Móvil tumbado (`short`, menos de 500 px de alto): todo más bajo. En Pedidos, contadores en una fila y avisos en píldoras, para que el primer pedido se vea sin bajar; en las ventanas, casillas de dos en dos.

## Orden de la información (como el Excel)
1. Cliente (empresa, contacto, documentos, incidencias, teléfono y email).
2. Referencia, fecha y referencia de pedido·año (y fabricantes).
3. Productos: «N productos · M uds», puntos de estado y nombres (`itemsSummary`).
4. Total con IVA y estado.

La tabla del ordenador (`OrderTable`, ≥ 1100 px) va de izquierda a derecha y la tarjeta (`OrderCardItem`) de arriba abajo; en 700–1099 px, tarjetas en dos columnas (`OrderCards`).

## Comprobar siempre
- `node e2e/t13-solapes-elementos.js` (también con `BIG=1`), `node e2e/t11-solapes.js` y `node e2e/t33-mejoras-visuales.js` (en 390 × 844 el primer pedido se ve sin bajar; «Procesando» y «Referencias» no se cortan).
- `node e2e/t39-accesibilidad.js` (letra, contraste y zonas de toque en todas las pantallas) y `node e2e/t40-aspecto.js` (cabeceras, rejilla, anchos, nombres de los botones y huecos).
- Capturas en claro y oscuro a 320, 390, 844×390, 768, 1024, 1440 y 1920. Mide los textos con la letra del sistema, que es la más ancha.
