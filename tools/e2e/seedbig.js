// 300 pedidos, referencias y nombres largos, importes grandes y pedidos con muchas líneas
const { seed } = require('./seed');
exports.seedBig = db => {
  seed(db);
  const mfs = db.manufacturers;
  const L = { id: 'm9', name: 'Fabricación Industrial de Componentes Electromecánicos del Mediterráneo', code: 'FIC', active_years: [], created_at: '2025-01-01' };
  db.manufacturers.push(L);
  const sts = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
  const now = Date.now();
  for (let i = 0; i < 300; i++) {
    const m = i % 7 === 0 ? L : mfs[i % 3];
    const nLines = i % 25 === 0 ? 40 : 1 + (i % 4);
    const items = Array.from({ length: nLines }, (_, k) => {
      const q = 1 + ((i + k) % 9), t = 10 + ((i * 37 + k * 13) % 900) * (i % 50 === 0 ? 900 : 1);
      const v = t; return { product_name: `Artículo ${k + 1} de referencia larguísima con descripción técnica detallada ${i}-${k}`, quantity: q, costo_unitario: t / q * 0.6, tpv_unitario: 0, total_sin_iva: t, descuento_porcentaje: 0, vat_percentage: 21, pvp_neto_sin_iva: +(v / q).toFixed(2), valor_sin_iva: +v.toFixed(2), beneficio_bruto: +(v * 0.4).toFixed(2), valor_con_iva: +(v * 1.21).toFixed(2) };
    });
    const ex = items.reduce((s, x) => s + x.valor_sin_iva, 0);
    const created = new Date(now - (i * 3 + 1) * 86400000).toISOString();
    const updated = new Date(now - (i % 40) * 86400000).toISOString();
    const year = new Date(created).getFullYear();
    db.orders.push({ id: 'b' + i, reference_number: `${m.code}-${year}-${String(100 + i).padStart(3, '0')}`, custom_reference: i % 5 === 0 ? `PEDIDO-CLIENTE-MUY-LARGO-${i}-REVISION-B` : '', manufacturer_id: m.id, manufacturer_name: m.name, manufacturer_code: m.code, year, status: sts[i % 5],
      customer: { nombre_empresa: i % 11 === 0 ? '' : i % 3 === 0 ? `Corporación Internacional de Distribución y Logística Integral Número ${i} S.L.U.` : `Cliente ${i} S.L.`, contacto: 'Ana Pérez', departamento: '', direccion_1: 'Calle Mayor 1', direccion_2: '', codigo_postal: '28001', provincia: 'Madrid', pais: 'España', telefono_1: '600000000', telefono_2: '', email: `c${i}@x.es`, nif: 'B12345678', numero_referencia_pedido: `SU-${i}`, oferta_proforma: '', condiciones_entrega: '', condiciones_pago: '', numero_factura: i % 4 === 0 ? `FA-${i}` : '', numero_recibo: '' },
      items, shipping_items: [], shipping_cost: 0, total_ex_vat: +ex.toFixed(2), total_vat: +(ex * 0.21).toFixed(2), total_with_vat: +(ex * 1.21).toFixed(2), created_at: created, updated_at: updated, expected_date: i % 3 === 0 ? new Date(now + (i % 2 ? -1 : 1) * (i % 30) * 86400000).toISOString().slice(0, 10) : null, owner: ['', 'David', 'Laura Gómez Fernández', 'Equipo de compras'][i % 4], next_action: i % 6 === 0 ? 'Confirmar con el fabricante la fecha de salida del camión y avisar al cliente' : '' });
    if (!db.years.some(y => y.year === year)) db.years.push({ year });
  }
};

// Volumen: n pedidos repartidos en años de 1.000 (el 40 % de cada año en «Acme», para tener una carpeta grande)
const EMPRESA = ['Construcciones', 'Instalaciones', 'Talleres', 'Montajes', 'Electricidad', 'Climatización', 'Automatismos', 'Suministros'];
const APELLIDO = ['García', 'López', 'Martínez', 'Sánchez', 'Pérez', 'Gómez', 'Fernández', 'Ruiz', 'Díaz', 'Moreno'];
const PRODUCTO = ['Motor eléctrico 5HP trifásico 400V IE3', 'Variador de frecuencia 3kW', 'Sensor inductivo M12 PNP', 'Contactor 25A bobina 230V', 'Autómata compacto 24 E/S', 'Fuente de alimentación 24V 10A', 'Reductor coaxial 1:20', 'Encoder incremental 1024 ppr'];
const ESTADO = ['pending', 'processing', 'shipped', 'delivered', 'delivered', 'delivered', 'cancelled'];

/** n pedidos repartidos en años de 1.000; el 40 % de cada año en «Acme» para tener una carpeta grande */
exports.seedVolume = (db, n) => {
  seed(db);
  for (let k = 0; k < 9; k++) db.manufacturers.push({ id: 'mv' + k, name: `Fabricante ${k + 1} Industrial S.A.`, code: 'F' + String.fromCharCode(65 + k) + 'X', active_years: [], created_at: '2024-01-01' });
  const mfs = db.manufacturers;
  const years = Math.max(1, Math.round(n / 1000));
  const yNow = new Date().getFullYear();
  const seq = {};
  const now = Date.now();
  for (let i = 0; i < n; i++) {
    const year = yNow - (i % years);
    const m = i % 10 < 4 ? mfs[0] : mfs[1 + (i % (mfs.length - 1))];
    const key = m.code + year;
    seq[key] = (seq[key] || 0) + 1;
    const created = new Date(Math.min(now - 86400000, new Date(year, (i * 7) % 12, 1 + (i % 27), 10).getTime())).toISOString();
    const items = Array.from({ length: 1 + (i % 5) }, (_, k) => {
      const q = 1 + ((i + k) % 9), price = 40 + ((i * 37 + k * 13) % 900);
      const v = +(price * q).toFixed(2);
      return { product_name: PRODUCTO[(i + k) % PRODUCTO.length], quantity: q, costo_unitario: +(price * 0.6).toFixed(2), tpv_unitario: price, total_sin_iva: v, descuento_porcentaje: 0, vat_percentage: 21, pvp_neto_sin_iva: price, valor_sin_iva: v, beneficio_bruto: +(v * 0.4).toFixed(2), valor_con_iva: +(v * 1.21).toFixed(2), ...(k % 2 ? { supplier_id: 's1', supplier_name: 'Siemens Distribución' } : {}) };
    });
    const ex = items.reduce((s, x) => s + x.valor_sin_iva, 0);
    const empresa = `${EMPRESA[i % EMPRESA.length]} ${APELLIDO[(i * 3) % APELLIDO.length]} ${i % 2 ? 'S.L.' : 'S.A.'}`;
    db.orders.push({
      id: 'v' + i, reference_number: `${m.code}-${year}-${String(seq[key]).padStart(3, '0')}`, custom_reference: i % 4 === 0 ? `PED-${year}-${i}` : '',
      manufacturer_id: m.id, manufacturer_name: m.name, manufacturer_code: m.code, year, status: ESTADO[i % ESTADO.length],
      customer: { nombre_empresa: empresa, contacto: `${['Ana', 'Luis', 'Marta', 'Jorge'][i % 4]} ${APELLIDO[i % APELLIDO.length]}`, departamento: i % 3 ? 'Compras' : '', direccion_1: `Calle Industria ${1 + (i % 90)}, nave ${1 + (i % 12)}`, direccion_2: i % 5 ? '' : 'Polígono Industrial Sur', codigo_postal: String(28000 + (i % 900)), provincia: 'Madrid', pais: 'España', telefono_1: `91${String(1000000 + i).slice(-7)}`, telefono_2: i % 3 ? '' : `6${String(10000000 + i).slice(-8)}`, email: `compras${i}@cliente${i % 300}.es`, nif: `B${String(10000000 + i).slice(-8)}`, numero_referencia_pedido: `SU-${i}`, oferta_proforma: i % 2 ? `OF-${year}-${i}` : '', condiciones_entrega: 'Portes pagados', condiciones_pago: 'Transferencia 30 días', numero_factura: i % 3 ? `FA-${year}-${i}` : '', numero_recibo: '' },
      items, shipping_items: [], shipping_cost: 0, total_ex_vat: +ex.toFixed(2), total_vat: +(ex * 0.21).toFixed(2), total_with_vat: +(ex * 1.21).toFixed(2),
      documents: i % 2 ? [{ id: 'd' + i, name: `Factura FA-${year}-${i}.pdf`, path: `v${i}/d${i}-Factura.pdf`, mime: 'application/pdf', size: 180000 + (i % 50) * 1000, kind: 'factura', uploaded_at: created }] : [],
      created_at: created, updated_at: created, expected_date: i % 3 === 0 ? new Date(now + ((i % 2 ? -1 : 1) * (i % 30)) * 86400000).toISOString().slice(0, 10) : null,
      owner: ['', 'David', 'Laura', 'Equipo de compras'][i % 4], next_action: i % 6 === 0 ? 'Confirmar con el fabricante la fecha de salida' : '',
    });
  }
  for (let k = 0; k < years; k++) if (!db.years.some(y => y.year === yNow - k)) db.years.push({ year: yNow - k });
};
