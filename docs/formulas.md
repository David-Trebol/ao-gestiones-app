# Fórmulas (utils/calculations.ts) — no cambiar sin permiso

- Línea: si `total_sin_iva > 0` → `valor_sin_iva = total_sin_iva × (1 − dto/100)`; si no → `tpv_unitario × (1 − dto/100) × cantidad`. `beneficio_bruto = valor_sin_iva − costo_unitario × cantidad`. `valor_con_iva = valor_sin_iva × (1 + IVA/100)`.
- Gasto de envío: `total_sin_iva` si > 0, si no `costo_unitario × cantidad`; con su IVA.
- Pedido: `total_ex_vat` y `total_vat` = solo productos; `total_with_vat = productos + IVA + gastos de envío con IVA + shipping_cost` («Envío extra», importe fijo sin IVA).
- Sumas de coste, beneficio y margen (ficha y Gráficos, `utils/analytics.ts`): solo de las líneas con `costo_unitario > 0`. Una línea sin coste apuntado no cuenta como beneficio (hasta el 16/12/2026 la ficha sumaba su venta entera como beneficio). Margen = beneficio ÷ venta sin IVA de esas líneas. Se usan los importes guardados de cada línea (los mismos que enseña la ficha).
- Gráficos: facturado = solo pedidos «Entregado» del todo (un «Entregado parcialmente» no cuenta; ver `docs/datos.md`, «Estados»); el mes es el de alta del pedido (`created_at`) porque no hay fecha de factura; el filtro de año usa el año del pedido. Por fabricante y por producto, sin envíos.
- Moneda: `Intl.NumberFormat('es-ES', EUR)` (4 cifras sin punto de miles: «2670,47 €»; cambiarlo está pendiente de decisión).
