# Librerías guardadas en el proyecto

## `xlsx-0.20.3.tgz` · SheetJS (Excel)

Crea los archivos de Excel (`utils/exportExcel.ts`). Se guarda aquí porque sus autores ya no la publican en npm: allí se quedó en la 0.18.5, sin las correcciones de seguridad posteriores.

- **Origen:** https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz (web oficial de SheetJS), descargada el 21/12/2026 y sin cambios.
- **Licencia:** Apache-2.0.
- **SHA-512:** `a0b0eade3c3b01c2ea2961f60210a9553665f267fa5f661178ff8d7a1d12254cd5fc1759623b61f78b46e6da22301d4f3eb62dc4e09f6a850292fb6e1fedc024`
- `package.json` apunta a `file:vendor/xlsx-0.20.3.tgz`: `bun install` no depende de que esa web funcione. El archivo no se publica con la app.

Comprobar que no ha cambiado:

```bash
shasum -a 512 expo/vendor/xlsx-0.20.3.tgz
```

### Actualizarla

1. Mira la última versión en https://cdn.sheetjs.com y guarda aquí `xlsx-X.Y.Z.tgz`.
2. Cambia la versión en `expo/package.json`, borra la antigua y pasa `bun install` en `expo/` (actualiza `bun.lock`).
3. Apunta en este archivo la versión, la fecha y el SHA-512 nuevos.
4. Pasa las pruebas que descargan un Excel (con la web en local, ver `docs/pruebas.md`): `t10-fase2.js`, `t20-cabeceras.js` y `t32-arreglos-auditoria.js`.
