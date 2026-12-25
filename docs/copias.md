# Copia automática a Google Drive

Cada domingo de madrugada, un programa de **tu cuenta de Google** guarda en tu Drive una copia de toda la base de datos y de los archivos adjuntos de los pedidos. Si algo falla, te llega un correo. Código: [`tools/copias/copia-drive.js`](../tools/copias/copia-drive.js) (Google Apps Script). Elegido por el propietario el 17/12/2026 («Google Drive»).

**Estado:** el programa está escrito y probado con Drive y Supabase simulados (126 comprobaciones). **Todavía no está instalado ni probado en Google de verdad**: hasta que el propietario siga los pasos de abajo y salga la primera copia, no cuenta como hecho.

## Qué guarda

En «Mi unidad» se crea la carpeta **AO Gestiones · Copias**:

| Dónde | Qué |
|---|---|
| `Base de datos / copia-AAAA-MM-DD_HHMM.zip` | Un `.json` por tabla (pedidos, historial y pedidos borrados, referencias de pedido, fabricantes, años, usuarios y registro de administración), `resumen.json` y un `LEEME.txt`. Al guardarla se abre y se comprueba que cada tabla trae todas sus filas; si no, no se queda. |
| `Archivos / order-documents / <pedido> / <archivo>` | Los PDF y fotos de los pedidos, también los que se quitaron de un pedido y siguen en su historial. Cada semana se revisan los archivos del índice. Si faltan, están en la papelera o tienen otro tamaño, se vuelven a copiar desde Supabase. El resumen indica cuántos se recuperaron. Si cambia el tamaño, se conserva también la versión dañada con el mismo nombre. |
| `Estado de la copia.txt` | Cómo salió la última copia, con los recuentos. |

- **Cuántas copias se guardan:** todas las de las últimas 12 semanas y, de las anteriores, la primera de cada mes. Las demás pasan a la papelera de Drive (30 días para recuperarlas). Solo se quitan después de hacer bien una copia nueva.
- **Usuarios:** nombre, rol y si está activo; sin correos ni contraseñas (igual que la «Copia de seguridad» de Ajustes).
- **Qué pesa:** hoy casi nada (12 pedidos, 0 archivos: unos 8 KB comprimidos). Con unos 1.000 pedidos al año y 2–3 archivos por pedido: 1–2 MB por copia semanal (12 semanas ≈ 15–25 MB) y 0,5–1 GB al año de archivos (cifras estimadas con lo medido: 2,5 KB por pedido y ≈3 KB por cada cambio guardado en el historial). Drive gratis son 15 GB.

## Instalación (una vez, unos 10 minutos, desde un ordenador)

1. **Clave secreta de Supabase.** En supabase.com → proyecto «AO Gestiones» → ⚙ *Project Settings* → *API Keys* → *Secret keys* → *New secret key*, con nombre `copia-drive`; cópiala (empieza por `sb_secret_`). Si solo ves la pestaña *Legacy*, sirve la `service_role`. Da acceso total a los datos: no la pegues en chats, correos ni GitHub. Se puede revocar desde la misma pantalla cuando quieras.
2. **Programa en Google.** Entra en script.google.com con tu cuenta de Google (la de tu Drive) → *Nuevo proyecto* → ponle «AO Gestiones · Copia a Drive». Borra lo que hay en `Código.gs` y pega todo el contenido de <https://raw.githubusercontent.com/David-Trebol/ao-gestiones-app/main/tools/copias/copia-drive.js> (ábrelo, Cmd+A, Cmd+C). Guarda.
3. **Pon la clave.** A la izquierda, ⚙ *Configuración del proyecto* → abajo, *Propiedades de la secuencia de comandos* → *Añadir propiedad*: nombre `SUPABASE_KEY`, valor la clave del paso 1 → *Guardar*. (Esa clave solo vive ahí; no está en el código ni en GitHub.)
4. **Pruébalo.** Vuelve al editor (`<>`), arriba elige la función **`probar`** → *Ejecutar*. Google pide permisos (Drive, servicios externos, correo): *Revisar permisos* → tu cuenta → *Configuración avanzada* → *Ir a AO Gestiones · Copia a Drive (no seguro)* → *Permitir*. Sale «no seguro» porque el programa es tuyo y Google no lo ha revisado; es normal. Abajo, en el *Registro de ejecución*, debe poner **PRUEBA CORRECTA** con las filas de cada tabla.
5. **Actívalo.** Elige **`instalar`** → *Ejecutar*. Programa la copia semanal (domingos de madrugada, hora de Madrid) y hace la primera ahora. La carpeta aparece en Drive y el correo «Copia de seguridad: correcta» llega al terminar todos los adjuntos.

Después de instalar, hay que anotar aquí la fecha y que la primera copia salió bien, y actualizar `docs/riesgos.md`.

## Cómo saber que sigue funcionando

Cada domingo se guarda un `.zip` nuevo y llega **un solo correo** «Copia de seguridad: correcta» cuando termina todo, adjuntos incluidos. Si hay muchos adjuntos, la copia sigue sola en varias tandas y, mientras tanto, `Estado de la copia.txt` pone **EN CURSO**. Si algo falla, llega enseguida un correo «CON PROBLEMAS» que dice qué pasó, y esa semana ya no llega el de «correcta».

Si Google corta la copia (le deja 6 minutos cada vez), una vigilancia la revisa unos 15 minutos después de empezar: si puede, la continúa; si no, te avisa por correo. Si un domingo no llega ningún correo, la programación se ha parado: vuelve a ejecutar `instalar`.

En la lista de funciones del editor también salen `continuarArchivos` y `vigilarCopia`: las usa el propio programa y no hace falta ejecutarlas.

## Si algo falla

| El mensaje dice | Qué hacer |
|---|---|
| Falta la clave de Supabase | Paso 3: la propiedad `SUPABASE_KEY` no está o está vacía. |
| Esa es la clave pública | Pegaste la clave pública (`sb_publishable_…` o `anon`). Hace falta la secreta o la `service_role`. |
| Supabase no aceptó la clave (401/403) | Mal copiada, revocada o de otro proyecto: cópiala de nuevo. Si usas una `sb_secret_…` y solo falla lo de `/storage`, prueba con la `service_role` (pestaña *Legacy*). |
| Supabase tiene un problema ahora mismo (500…) | Es cosa de Supabase. Reintenta solo unas veces; si sigue, ejecuta `copiaSemanal` más tarde. |
| se leyeron N filas pero la tabla tiene M | La lectura salió incompleta y **no se guardó la copia**. Ejecuta `copiaSemanal`; si se repite, pídele ayuda a Claude. |
| Hay tablas nuevas que esta copia no guarda | Se añadió una tabla a la app y falta en la copia: pídele a Claude que la añada (a `tools/copias/copia-drive.js` y a `expo/utils/backup.ts`; una prueba comprueba que coincidan). |
| No se pudo copiar el archivo «…» | Ese archivo falla y los demás se copian; la semana siguiente se reintenta. Si se repite, pídele ayuda a Claude. |
| Ya hay otra copia en marcha | Espera unos minutos. |
| Quedan archivos por copiar… | Quedan archivos por revisar o copiar: la copia sigue sola en otra ejecución (hasta 30 seguidas); si no acaba, ejecuta `copiaSemanal`. |

## Recuperar datos

Abre una sesión con Claude en este proyecto y dile qué quieres recuperar y de qué fecha («el pedido PO-12 tal como estaba el 15/12», «todo»). Para quien restaure: descargar el `.zip` de Drive, leer el `.json` de la tabla y reinsertar con la clave secreta por la API REST (`order_history` ya guarda cada pedido antes de cada cambio); los archivos se vuelven a subir al almacén `order-documents` con la misma ruta que tienen en `Archivos/`.

## Cambiar cosas, parar, revocar

- **Ajustes** (arriba del script, objeto `AJUSTES`): `AVISAR_SIEMPRE` (`false` = correo solo si falla), `SEMANAS_COMPLETAS`, `DIA` y `HORA` (después hay que volver a ejecutar `instalar`).
- **Parar:** ejecutar `desinstalar` (quita la programación; no borra nada de Drive).
- **Si la clave se filtrara:** en Supabase, revocar la clave `copia-drive`; crear otra y cambiar la propiedad `SUPABASE_KEY`.
- No borres ni muevas cosas dentro de «AO Gestiones · Copias»: el script se apoya en ellas (si se pierde `indice-archivos.json` no duplica nada, pero tarda más).

## Límites (a propósito o por probar)

- **Solo probado en simulación.** La primera ejecución en Google es la prueba de verdad (autenticación con la clave en Storage, permisos de Drive, el zip).
- **Tamaño:** pensado para el tamaño actual y algunos miles de pedidos. Con decenas de miles, la copia podría no caber en el tiempo o la memoria que da Google; el correo avisaría y habría que cambiar de sistema.
- **Solo copia los archivos que algún pedido (o su historial) tiene o tuvo.** Uno subido que nunca se guardó en un pedido no se copia.
- **No guarda la estructura de la base de datos** (tablas, permisos, funciones: las 19 migraciones del proyecto), que hoy solo existe dentro de Supabase. Sirve para recuperar datos en el mismo proyecto; para reconstruir uno nuevo desde cero haría falta guardar también el esquema (propuesta pendiente).
- **Usuarios:** no guarda correos ni contraseñas; si se perdiera el proyecto, las cuentas habría que crearlas de nuevo.
- La clave la ve cualquiera que pueda editar ese proyecto de Google Apps Script (solo tú): no lo compartas.

## Por qué así

- Google Apps Script en tu cuenta: los datos solo pasan de Supabase a tu Google, sin terceros; la clave no sale de ahí (el repositorio es público); no hace falta crear proyectos en Google Cloud ni pegar claves en GitHub.
- Se descartó GitHub Actions: el repositorio es público (los registros también) y los datos pasarían por sus servidores; además un robot de Google («cuenta de servicio») no puede guardar archivos en un Drive personal.
- La lista de archivos sale de los propios pedidos y su historial (no de listar el almacén carpeta a carpeta, que a miles de pedidos no cabría en los 6 minutos que da Google).
- Pruebas: `cd tools/unit && bun run copiaDrive.test.ts` (Drive, Supabase y Apps Script simulados: tablas por páginas, copia comprobada, archivos sin duplicar, copias antiguas, fallos, poco tiempo, programación). Comprueba también que el archivo no usa nada que Apps Script no entienda y que no lleva claves.
