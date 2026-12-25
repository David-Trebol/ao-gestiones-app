# Pila y estructura

- Expo SDK 54 + React Native 0.81 + expo-router 6 + react-native-web (la app se usa como **web**; nativo existe pero no es prioritario). Gestor: **bun** (`bun.lock`). TypeScript estricto.
- Supabase (Auth email+contraseña, Postgres con RLS, Realtime) a través de `@supabase/supabase-js`. Clave publicable en `expo/lib/supabase.ts` (es pública).
- React Query para la caché; contextos con `@nkzw/create-context-hook`.

```
expo/
  app/                     rutas (expo-router)
    _layout.tsx            proveedores, puerta de acceso (login / recuperar contraseña)
    login.tsx              pantalla de entrada: email, contraseña y, si está activado, el código del móvil
    (tabs)/_layout.tsx     navegación principal (ver docs/PLAN.md, fase 1)
    (tabs)/(home)/         Pedidos: index (resumen + lista, o los años), pedidos/[year]/index (un año: sus referencias, /pedidos/2026),
                           pedidos/[year]/[ref] (una referencia de un año: sus pedidos, /pedidos/2026/ESP), order-detail, order-form*
    (tabs)/manufacturers/  Referencias de pedido (tabla manufacturers)
    (tabs)/suppliers/      Fabricantes reales (tabla suppliers); el fabricante y el registro de cada producto se editan en editor/ItemTrackingEditor
    (tabs)/graficos/       Gráficos (solo administradores): lo facturado (entregados) por mes, referencia, fabricante y producto
    (tabs)/buscador/       Buscador único: pedidos (con todos sus datos), clientes, productos, referencias, fabricantes y años;
                           cada resultado lleva a su pestaña (Pedidos en su año y referencia, Referencias, Fabricantes)
    (tabs)/search/         dirección antigua: redirige a /buscador (conserva ?q=)
    (tabs)/settings/       Ajustes: perfil, tema, resumen, usuarios (admin), cambiar contraseña, código del móvil (admin), Excel, copia de seguridad (admin), borrar todo;
                           papelera.tsx = Papelera de pedidos (recuperar borrados); registro.tsx = Registro de administración (admin, solo lectura)
  components/              StatusBadge, SelectSheet, DocumentReview, DateField, WebAlertHost (Alert en web), Toast (aviso breve con botón, p. ej. «Deshacer»; `showToast({…})` desde cualquier sitio), home/OrdersDashboard…
                           home/Ruta.tsx = navegación de Pedidos como un explorador (botón «‹ adónde vuelve», ruta «Pedidos › 2026 › ESP», barra fija); home/Carpetas.tsx = página y cuadrícula de las carpetas; utils/ruta.ts = direcciones y tramos; hooks/usePedidosVista = Lista o Carpetas, recordado
                           Page.tsx = márgenes, ancho máximo, `useRejilla` (columnas de tarjetas), `PageHeader` (cabecera de sección) y `BarraFija` (la que aparece al bajar); `CabeceraDetalle` y `RutaFija`, en home/Ruta.tsx
                           BotonNuevo.tsx = «Nuevo pedido», «Nueva referencia» y «Nuevo fabricante»; Ventana.tsx = ventana de crear o editar y sus casillas (`Casilla`); CodigoMovil.tsx = activar y quitar el código del móvil
                           Tiles.tsx = piezas comunes: IconTile (icono sobre gris), CodeTile (código de la referencia) y StatTile (cifra con icono y etiqueta); Segmented.tsx = selector de opciones (Gráficos y tema de Ajustes)
                           icons.ts = los iconos de la app, uno a uno (importar de 'lucide-react-native' mete sus ~1.500 iconos en la descarga); un icono nuevo se añade ahí
    editor/                piezas del editor del pedido: ItemTrackingEditor (estado, fabricante y registro de cada producto),
                           OrderFiles (archivos del pedido, visor a pantalla completa y panel al lado; FilesGrid = solo ver), ChangesReview (resumen antes de guardar),
                           EditLockScreen (pantalla de espera si otra persona está editando el pedido)
    charts/                Charts.tsx: columnas por periodo, barras ordenadas y tabla (vistas normales, sin librería)
    order/                 HistoryList (historial de cambios de la ficha, con «Restaurar»)
  hooks/                   useOrderHistory (lee order_history y calcula qué cambió en cada versión), useOrderEditLock (bloqueo de edición), useOrderActions (duplicar y eliminar un pedido, con «Deshacer»; lo usa el editor), useGuardado (guardar en las ventanas de Referencias y Fabricantes: no repite si se pulsa dos veces ni mezcla una respuesta tardía con otra ventana),
                           useDeletedOrders (papelera), useJumpTarget (llegar desde el Buscador: resaltar y enseñar un elemento), useAdminLog (registro de administración, de 50 en 50)
  contexts/                AuthContext (sesión, perfil, usuarios), DataContext (todas las lecturas y escrituras), ThemeContext
  constants/               colors.ts (paleta claro/oscuro), theme.ts (tipos, radios, sombras; `zona()` = zona de toque de 44 px alrededor de un botón más pequeño, porque `hitSlop` no hace nada en la web; `pastilla()` = opción elegida de un selector), supplierLog.ts (trámites del fabricante: nombres, iconos y colores; `supplierInk()` = su color para texto), animation.ts, navigation.ts (`pilaOptions`: pantallas sin la cabecera del sistema)
  utils/
    calculations.ts        FÓRMULAS (no tocar sin permiso) y formato de moneda/fechas
    orderFilters.ts        filtros, orden, reglas de «requieren atención» y retrasos
    hoy.ts                 qué toca hoy: retrasos, fechas próximas, acciones y pagos pendientes (vista «Hoy», components/home/HoyVista)
    supplierPending.ts     qué falta por recibir y por pagar con cada fabricante (components/suppliers/PendienteFabricantes)
    nif.ts                 avisos de NIF y email (nunca bloquean)
    orderSheet.ts          hoja de pedido en PDF: qué lleva; pdfText.ts escribe el archivo (texto, líneas y logotipo)
    orderForm.ts           pedido → datos del editor (orderToFormData) y secciones a las que salta «Editar» (EDIT_SECTIONS)
    docread/               lectura local de documentos (ver abajo)
    exportExcel.ts         exportar a .xlsx
    orderDocuments.ts      subir, descargar y preparar los archivos del pedido (Storage, cubo order-documents)
    orderDiff.ts           lista de cambios «antes → ahora» que se enseña antes de guardar
    numbers.ts             lectura de importes escritos a mano (coma decimal, punto de miles)
    activity.ts            última actividad (renovar el bloqueo de edición; cerrar sesión tras 8 h sin uso)
    codigoMovil.ts         código del móvil: si falta en la sesión, casilla de 6 cifras, clave legible y dibujo QR
    backup.ts              copia de seguridad completa en JSON (solo admin)
    registro.ts            registro de administración: cada apunte en palabras
    serverErrors.ts        errores del servidor siempre en español (`describeError`, `translateServerMessage`); buildInfo.ts = etiqueta de versión de Ajustes
    search.ts              motor del Buscador: índice de todo, búsqueda sin acentos ni espacios, trozos resaltados y lo más parecido
    analytics.ts           cifras de Gráficos y de coste/beneficio de la ficha (solo entregados; coste y beneficio solo con coste apuntado)
  public/vendor/           pdf.js 6 (módulo, worker y decodificadores wasm) y tesseract (núcleo, worker e idioma «spa») servidos por la propia web
  public/fonts/            letra Inter (latín, latín extendido y griego) y su licencia, servida por la propia web
  vendor/                  librería de Excel (SheetJS) guardada en el proyecto; por qué y cómo actualizarla, en vendor/LEEME.md
tools/                     pruebas (ver «Pruebas»)
tools/copias/              copia-drive.js: copia semanal a Google Drive (Google Apps Script que pega el propietario; ver docs/copias.md)
docs/PLAN.md               plan por fases, estado y decisiones pendientes
```

*El detalle y el formulario están dentro de `(tabs)/(home)/` para que la barra lateral no desaparezca al abrir un pedido. Las URL no cambian (`/order-detail?orderId=…`, `/order-form?editOrderId=…`).

Vercel: raíz `expo`, `bun install`, `buildCommand` de `expo/vercel.json` (`npx expo export --platform web` con `EXPO_PUBLIC_BUILD_TIME` y `EXPO_PUBLIC_BUILD_SHA`, que son la versión de Ajustes), salida `dist`, reescrituras SPA en `expo/vercel.json`. Cada push a `main` despliega a producción; comprobar el estado del despliegue y abrir la web.

Desarrollo: `cd expo && bun install && npx expo start --web`.
