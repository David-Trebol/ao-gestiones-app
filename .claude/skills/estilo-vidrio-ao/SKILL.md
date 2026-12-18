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
- Estados: `STATUS_DOT` (components/StatusBadge.tsx) da el color de cada estado; la píldora es punto + nombre sobre su tinte, con borde discontinuo si es «… parcialmente».
- Movimiento (`constants/motion.ts`): `enter()` para entradas escalonadas, `fx('lift')` para elevar al pasar el ratón, `useCountUp()` para cifras y la lente que se desliza en pestañas y en el selector de vista. `WebGlobalStyles` anula animaciones y transiciones con «reducir movimiento»: no hace falta nada más, pero no uses JavaScript que mueva cosas sin pasar por ahí.

## Letra y medidas
- Letra: `-apple-system, BlinkMacSystemFont, "Inter", …` (`FONT_FAMILY`). Inter se carga de Google Fonts (lo permite la CSP de vercel.json).
- Título grande 34/700 (40 desde 600 px de ancho); títulos de sección 22–26/700; cliente 17/600; referencia 15/600 con el año en gris; totales 700 en `tabular-nums`.
- Radios: 20–22 en tarjetas, 14 en cajas internas (productos), 999 en píldoras y botones. Filtros: píldoras de 44 px con borde fino.
- Navegación: barra de pestañas flotante (móvil), carril de 84 px (768–1199) y barra lateral de 248 px (≥ 1200). Nombres de las pestañas a 11 px en 390 px y a 10,5 px en 375 px; solo iconos en 360 y 320 px.

## Orden de la información (como el Excel)
1. Cliente (empresa, contacto, documentos, incidencias, teléfono y email).
2. Referencia, fecha y referencia de pedido·año (y fabricantes).
3. Productos: «N productos · M uds», puntos de estado y nombres (`itemsSummary`).
4. Total con IVA y estado.

La tabla del ordenador (`OrderTable`, ≥ 1100 px) va de izquierda a derecha y la tarjeta (`OrderCardItem`) de arriba abajo; en 700–1099 px, tarjetas en dos columnas (`OrderCards`).

## Comprobar siempre
- `node e2e/t13-solapes-elementos.js` (también con `BIG=1`), `node e2e/t11-solapes.js` y `node e2e/t33-mejoras-visuales.js` (en 390 × 844 el primer pedido se ve sin bajar; «Procesando» y «Referencias» no se cortan).
- Capturas en claro y oscuro a 320, 390, 844×390, 768, 1024, 1440 y 1920. Mide los textos con la letra del sistema, que es la más ancha.
