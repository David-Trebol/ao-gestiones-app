/**
 * Buscador único (pedido por el propietario el 16/12/2026): una sola búsqueda que mira a la vez en
 * - pedidos, con todos sus campos: referencias, cliente, contacto, dpto., direcciones, CP y población, provincia, país,
 *   teléfonos, email, NIF, su nº de pedido, oferta/proforma, factura, recibo, condiciones, dirección de entrega,
 *   productos, fabricantes, envíos, responsable, siguiente acción, notas, archivos, importe y fechas;
 * - clientes (agrupados por empresa), productos, referencias de pedido (ESP, ONS…), fabricantes y años.
 *
 * Reglas: sin acentos ni mayúsculas; cada palabra tiene que salir en algún campo (da igual el orden);
 * «ACM-2026-1» encuentra «ACM-2026-001», «912345678» encuentra «+34 912 345 678» y «B-1234» encuentra «B1234».
 * Todo se hace en el navegador con los datos ya cargados: sin servicios externos.
 */
import type { Manufacturer, Order, OrderStatus, Supplier } from '../types';

// ------------------------------------------------------------------ normalizar

const MARKS = /[̀-ͯ]/g;
/** Minúsculas y sin acentos («Peñíscola» → «peniscola») */
export const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(MARKS, '');
/** Solo letras y números («B-12.345/A» → «b12345a») */
const squash = (f: string): string => f.replace(/[^a-z0-9]/g, '');
/** Sin ceros a la izquierda en cada número («acm-2026-001» → «acm-2026-1») */
const unpad = (f: string): string => f.replace(/(^|[^0-9])0+(?=[0-9])/g, '$1');

/** Texto plegado con la posición original de cada letra (para resaltar lo encontrado) */
function foldMap(s: string): { f: string; map: number[] } {
  let f = '';
  const map: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const part = fold(s[i]);
    for (let k = 0; k < part.length; k++) {
      f += part[k];
      map.push(i);
    }
  }
  return { f, map };
}

// ------------------------------------------------------------------ campos y palabras

/** Un campo en el que se busca: el texto tal cual y sus formas para comparar */
interface Field {
  label: string;
  value: string;
  f: string;
  c: string;
  /** forma sin ceros a la izquierda, solo en referencias y números de documento */
  z: string | null;
  /** importancia del campo para ordenar los resultados */
  w: number;
  /** ya se ve en la fila del resultado (no hace falta explicarlo debajo) */
  shown: boolean;
}

function mk(label: string, raw: unknown, w: number, opts: { ref?: boolean; shown?: boolean } = {}): Field | null {
  const value = typeof raw === 'number' ? (Number.isFinite(raw) ? String(raw) : '') : typeof raw === 'string' ? raw.trim() : '';
  if (!value) return null;
  const f = fold(value);
  return { label, value, f, c: squash(f), z: opts.ref ? squash(unpad(f)) : null, w, shown: !!opts.shown };
}

/** Una palabra de la búsqueda */
export interface Term {
  f: string;
  c: string;
  z: string | null;
  /** comparar también sin signos (tiene guiones o puntos, mezcla letras y números o es un número) */
  loose: boolean;
  /** si la palabra es un año (1900–2099) */
  year: number | null;
}

export function parseQuery(q: string): Term[] {
  const out: Term[] = [];
  for (const f of fold(q).split(/\s+/)) {
    const c = squash(f);
    if (!c) continue; // solo signos («-», «·»): no cuentan
    const letters = /[a-z]/.test(c);
    const digits = /[0-9]/.test(c);
    out.push({
      f,
      c,
      z: letters && digits ? squash(unpad(f)) : null,
      loose: f !== c || digits,
      year: /^(19|20)[0-9]{2}$/.test(c) ? Number(c) : null,
    });
  }
  return out;
}

const hit = (t: Term, x: Field): boolean =>
  x.f.includes(t.f) || (t.loose && t.c.length > 1 && x.c.includes(t.c)) || (t.z !== null && x.z !== null && x.z.includes(t.z));

/** Puntos de una coincidencia: la importancia del campo, más si es el campo entero o empieza por la palabra */
const points = (t: Term, x: Field): number =>
  x.w + (x.f === t.f || x.c === t.c || (t.z !== null && x.z === t.z) ? 12 : x.f.startsWith(t.f) || (t.loose && x.c.startsWith(t.c)) ? 4 : 0);

interface Match {
  score: number;
  pairs: [Term, Field][];
  /** todas las palabras coinciden con el principio o el total de un campo que se ve (nombre, código…) */
  strong: boolean;
}

/** ¿Están todas las palabras en estos campos? Devuelve los puntos y dónde salió cada una */
function matchAll(terms: Term[], fields: Field[]): Match | null {
  let score = 0;
  let strong = true;
  const pairs: [Term, Field][] = [];
  for (const t of terms) {
    let best = -1;
    let bestStrong = false;
    for (const x of fields) {
      if (!hit(t, x)) continue;
      pairs.push([t, x]);
      const p = points(t, x);
      if (p > best) best = p;
      if (x.shown && p > x.w) bestStrong = true;
    }
    if (best < 0) return null;
    score += best;
    strong = strong && bestStrong;
  }
  return { score, pairs, strong };
}

// ------------------------------------------------------------------ dónde ha salido (para explicar el resultado)

export interface Snippet {
  label: string;
  value: string;
  /** trozos a resaltar [inicio, fin) en `value` */
  ranges: [number, number][];
}

function highlight(value: string, terms: Term[]): [number, number][] {
  const { f, map } = foldMap(value);
  const found: [number, number][] = [];
  for (const t of terms) {
    const i = f.indexOf(t.f);
    if (i >= 0) found.push([map[i], map[i + t.f.length - 1] + 1]);
  }
  found.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of found) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

/** Trozos de `value` que coinciden con la búsqueda, para resaltarlos */
export function markRanges(value: string, query: string): [number, number][] {
  return value ? highlight(value, parseQuery(query)) : [];
}

/** Campos que no se ven en la fila y explican por qué ha salido (solo de palabras que no estén ya a la vista) */
function snippetsOf(pairs: [Term, Field][], max = 2): Snippet[] {
  const visible = new Set<Term>();
  for (const [t, x] of pairs) if (x.shown) visible.add(t);
  const byField = new Map<Field, Term[]>();
  for (const [t, x] of pairs) {
    if (x.shown || visible.has(t)) continue;
    byField.set(x, [...(byField.get(x) ?? []), t]);
  }
  return [...byField.entries()]
    .sort((a, b) => b[1].length - a[1].length || b[0].w - a[0].w)
    .slice(0, max)
    .map(([x, ts]) => ({ label: x.label, value: x.value, ranges: highlight(x.value, ts) }));
}

// ------------------------------------------------------------------ índice

export const STATUS_TEXT: Record<OrderStatus, string> = {
  pending: 'Pendiente',
  processing: 'Procesando',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

const ddmmyyyy = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
};
/** Importe con coma decimal y sin puntos de miles («2670,47»): así también lo encuentra «2.670,47» */
const amount = (n: number): string => (Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : '');
const time = (iso: string | null | undefined): number => (iso ? new Date(iso).getTime() || 0 : 0);
const productKey = (name: string): string => fold(name).replace(/\s+/g, ' ').trim();
const clientKey = (name: string): string => squash(fold(name));

function orderFields(o: Order, refs: Map<string, Manufacturer>, supNames: Map<string, string>): Field[] {
  const c = o.customer ?? ({} as Order['customer']);
  const ref = refs.get(o.manufacturer_id);
  const out: (Field | null)[] = [
    mk('Referencia', o.reference_number, 10, { ref: true, shown: true }),
    mk('Referencia propia', o.custom_reference, 10, { ref: true, shown: true }),
    mk('Referencia de pedido', ref?.name ?? o.manufacturer_name, 5, { shown: true }),
    mk('Código', ref?.code ?? o.manufacturer_code, 5, { ref: true, shown: true }),
    // el nombre que tenía al crearse, por si la referencia se renombró después
    ref && o.manufacturer_name && fold(o.manufacturer_name) !== fold(ref.name) ? mk('Referencia de pedido', o.manufacturer_name, 4) : null,
    mk('Año', o.year, 3, { shown: true }),
    mk('Estado', STATUS_TEXT[o.status], 2, { shown: true }),
    mk('Cliente', c.nombre_empresa, 8, { shown: true }),
    mk('Contacto', c.contacto, 6, { shown: true }),
    mk('Dpto.', c.departamento, 3),
    mk('Su pedido', c.numero_referencia_pedido, 6, { ref: true }),
    mk('Dirección', c.direccion_1, 3),
    mk('Dirección', c.direccion_2, 3),
    mk('CP y población', c.codigo_postal, 4),
    mk('Provincia', c.provincia, 3),
    mk('País', c.pais, 2),
    mk('Teléfono', c.telefono_1, 5),
    mk('Teléfono', c.telefono_2, 5),
    mk('Email', c.email, 6),
    mk('NIF', c.nif, 7, { ref: true }),
    mk('Oferta / proforma', c.oferta_proforma, 6, { ref: true }),
    mk('Factura', c.numero_factura, 6, { ref: true }),
    mk('Recibo', c.numero_recibo, 5, { ref: true }),
    mk('Cond. de entrega', c.condiciones_entrega, 1),
    mk('Cond. de pago', c.condiciones_pago, 1),
    mk('Entregar a', c.entrega_nombre, 4),
    mk('Contacto de entrega', c.entrega_contacto, 4),
    mk('Teléfono de entrega', c.entrega_telefono, 4),
    mk('Dirección de entrega', c.entrega_direccion_1, 3),
    mk('Dirección de entrega', c.entrega_direccion_2, 3),
    mk('CP de entrega', c.entrega_codigo_postal, 4),
    mk('Provincia de entrega', c.entrega_provincia, 3),
    mk('País de entrega', c.entrega_pais, 2),
    mk('Responsable', o.owner, 3),
    mk('Siguiente acción', o.next_action, 2),
    // Notas: texto libre; se busca también como referencia («va con el ESP-2026-12» sale al buscar «ESP-2026-0012»)
    mk('Notas', o.notes, 4, { ref: true }),
    mk('Total', amount(o.total_with_vat), 1),
    mk('Fecha', ddmmyyyy(o.created_at), 1),
    mk('Fecha prevista', ddmmyyyy(o.expected_date), 1),
  ];
  for (const it of o.items ?? []) {
    out.push(mk('Producto', it.product_name, 4));
    const current = it.supplier_id ? supNames.get(it.supplier_id) : undefined;
    out.push(mk('Fabricante', current ?? it.supplier_name, 4));
    if (current && it.supplier_name && fold(current) !== fold(it.supplier_name)) out.push(mk('Fabricante', it.supplier_name, 3));
    for (const ev of it.supplier_log ?? []) out.push(mk('Nota del fabricante', ev.note, 1));
  }
  for (const sh of o.shipping_items ?? []) out.push(mk('Envío', sh.description, 1));
  for (const d of o.documents ?? []) out.push(mk('Archivo', d.name, 2));
  return out.filter((x): x is Field => x !== null);
}

interface ClientEntry {
  key: string;
  name: string;
  nif: string;
  contact: string;
  email: string;
  phone: string;
  place: string;
  orders: number;
  last: string;
  fields: Field[];
}
interface ProductEntry {
  key: string;
  name: string;
  orders: number;
  units: number;
  suppliers: string[];
  fields: Field[];
}
interface ReferenceEntry {
  manufacturer: Manufacturer;
  orders: number;
  years: number[];
  fields: Field[];
}
interface SupplierEntry {
  supplier: Supplier;
  products: number;
  orders: number;
  fields: Field[];
}

export interface SearchIndex {
  orders: { order: Order; fields: Field[]; t: number }[];
  clients: ClientEntry[];
  products: ProductEntry[];
  references: ReferenceEntry[];
  suppliers: SupplierEntry[];
  /** pedidos por año y por año + referencia */
  years: Map<number, { orders: number; refs: Map<string, number> }>;
}

export function buildSearchIndex(orders: Order[], manufacturers: Manufacturer[], suppliers: Supplier[], years: number[] = []): SearchIndex {
  const refs = new Map(manufacturers.map(m => [m.id, m]));
  const supNames = new Map(suppliers.map(x => [x.id, x.name]));
  // del más reciente al más antiguo: el primero de cada cliente o producto da el nombre y los datos que se enseñan
  const sorted = orders.slice().sort((a, b) => time(b.created_at) - time(a.created_at));

  const yearMap: SearchIndex['years'] = new Map();
  for (const y of years) if (!yearMap.has(y)) yearMap.set(y, { orders: 0, refs: new Map() });
  const refOrders = new Map<string, number>();
  const refYears = new Map<string, Set<number>>();

  const clients = new Map<string, { entry: ClientEntry; values: Map<string, Set<string>> }>();
  const products = new Map<string, { entry: ProductEntry; spellings: Map<string, number>; orders: Set<string>; suppliers: Set<string> }>();
  const supProducts = new Map<string, number>();
  const supOrders = new Map<string, Set<string>>();

  const indexed = sorted.map(o => {
    const y = yearMap.get(o.year) ?? { orders: 0, refs: new Map<string, number>() };
    y.orders += 1;
    y.refs.set(o.manufacturer_id, (y.refs.get(o.manufacturer_id) ?? 0) + 1);
    yearMap.set(o.year, y);
    refOrders.set(o.manufacturer_id, (refOrders.get(o.manufacturer_id) ?? 0) + 1);
    const ry = refYears.get(o.manufacturer_id) ?? new Set<number>();
    ry.add(o.year);
    refYears.set(o.manufacturer_id, ry);

    const c = o.customer ?? ({} as Order['customer']);
    const ck = clientKey(c.nombre_empresa ?? '');
    if (ck) {
      let cl = clients.get(ck);
      if (!cl) {
        const place = [c.codigo_postal, c.provincia].filter(v => v?.trim()).join(' ') || c.pais || '';
        cl = {
          entry: { key: ck, name: c.nombre_empresa.trim(), nif: c.nif ?? '', contact: c.contacto ?? '', email: c.email ?? '', phone: c.telefono_1 || c.telefono_2 || '', place, orders: 0, last: o.created_at, fields: [] },
          values: new Map(),
        };
        clients.set(ck, cl);
      }
      cl.entry.orders += 1;
      const add = (label: string, v: string | undefined) => {
        const t = v?.trim();
        if (!t) return;
        const set = cl!.values.get(label) ?? new Set<string>();
        set.add(t);
        cl!.values.set(label, set);
      };
      add('Cliente', c.nombre_empresa);
      add('Contacto', c.contacto);
      add('NIF', c.nif);
      add('Email', c.email);
      add('Teléfono', c.telefono_1);
      add('Teléfono', c.telefono_2);
      add('Dirección', c.direccion_1);
      add('CP y población', c.codigo_postal);
      add('Provincia', c.provincia);
      add('País', c.pais);
      add('Dpto.', c.departamento);
    }

    const live = o.status !== 'cancelled';
    for (const it of o.items ?? []) {
      const name = it.product_name?.trim();
      const supplierName = (it.supplier_id ? supNames.get(it.supplier_id) : undefined) ?? it.supplier_name ?? '';
      if (name) {
        const pk = productKey(name);
        let pr = products.get(pk);
        if (!pr) {
          pr = { entry: { key: pk, name, orders: 0, units: 0, suppliers: [], fields: [] }, spellings: new Map(), orders: new Set(), suppliers: new Set() };
          products.set(pk, pr);
        }
        pr.spellings.set(name, (pr.spellings.get(name) ?? 0) + 1);
        pr.orders.add(o.id);
        pr.entry.units += Number(it.quantity) || 0;
        if (supplierName.trim()) pr.suppliers.add(supplierName.trim());
      }
      if (live && it.supplier_id) {
        supProducts.set(it.supplier_id, (supProducts.get(it.supplier_id) ?? 0) + 1);
        const so = supOrders.get(it.supplier_id) ?? new Set<string>();
        so.add(o.id);
        supOrders.set(it.supplier_id, so);
      }
    }
    return { order: o, fields: orderFields(o, refs, supNames), t: time(o.created_at) };
  });

  const clientWeights: Record<string, [number, boolean]> = {
    Cliente: [8, true],
    Contacto: [6, false],
    NIF: [7, false],
    Email: [6, false],
    Teléfono: [5, false],
    Dirección: [3, false],
    'CP y población': [4, false],
    Provincia: [3, false],
    País: [2, false],
    'Dpto.': [3, false],
  };
  const clientList = [...clients.values()].map(({ entry, values }) => {
    for (const [label, set] of values) {
      const [w, shown] = clientWeights[label] ?? [2, false];
      for (const v of set) {
        const fl = mk(label, v, w, { shown, ref: label === 'NIF' });
        if (fl) entry.fields.push(fl);
      }
    }
    return entry;
  });

  const productList = [...products.values()].map(({ entry, spellings, orders: os, suppliers: sp }) => {
    // la forma de escribirlo más usada (con empate, la del pedido más reciente: va primero en `sorted`)
    let best = entry.name;
    let bestN = 0;
    for (const [n, k] of spellings) if (k > bestN) [best, bestN] = [n, k];
    entry.name = best;
    entry.orders = os.size;
    entry.suppliers = [...sp];
    for (const n of spellings.keys()) {
      const fl = mk('Producto', n, 6, { shown: true });
      if (fl) entry.fields.push(fl);
    }
    for (const n of sp) {
      const fl = mk('Fabricante', n, 3);
      if (fl) entry.fields.push(fl);
    }
    return entry;
  });

  const referenceList: ReferenceEntry[] = manufacturers.map(m => ({
    manufacturer: m,
    orders: refOrders.get(m.id) ?? 0,
    years: [...new Set([...(m.active_years ?? []), ...(refYears.get(m.id) ?? [])])].sort((a, b) => b - a),
    fields: [mk('Referencia de pedido', m.name, 8, { shown: true }), mk('Código', m.code, 10, { ref: true, shown: true })].filter((x): x is Field => x !== null),
  }));

  const supplierList: SupplierEntry[] = suppliers.map(x => ({
    supplier: x,
    products: supProducts.get(x.id) ?? 0,
    orders: supOrders.get(x.id)?.size ?? 0,
    fields: [
      mk('Fabricante', x.name, 8, { shown: true }),
      mk('Contacto', x.contact, 5),
      mk('Teléfono', x.phone, 5),
      mk('Email', x.email, 5),
      mk('Notas', x.notes, 1),
    ].filter((f): f is Field => f !== null),
  }));

  return { orders: indexed, clients: clientList, products: productList, references: referenceList, suppliers: supplierList, years: yearMap };
}

// ------------------------------------------------------------------ buscar

export interface OrderHit { order: Order; score: number; snippets: Snippet[] }
export interface ClientHit { key: string; name: string; nif: string; contact: string; email: string; phone: string; place: string; orders: number; last: string; score: number; snippets: Snippet[] }
export interface ProductHit { key: string; name: string; orders: number; units: number; suppliers: string[]; score: number }
export interface ReferenceHit { manufacturer: Manufacturer; orders: number; years: number[]; score: number; strong: boolean }
export interface SupplierHit { supplier: Supplier; products: number; orders: number; score: number; strong: boolean; snippets: Snippet[] }
export interface YearHit { year: number; orders: number; references: number }
export interface FolderHit { year: number; manufacturer: Manufacturer; orders: number }

/** Lo que más se parece a lo buscado, para llevar directamente a su sitio */
export type TopHit =
  | { kind: 'order'; hit: OrderHit }
  | { kind: 'folder'; hit: FolderHit }
  | { kind: 'year'; hit: YearHit }
  | { kind: 'reference'; hit: ReferenceHit }
  | { kind: 'supplier'; hit: SupplierHit };

export interface SearchResults {
  query: string;
  orders: OrderHit[];
  clients: ClientHit[];
  products: ProductHit[];
  references: ReferenceHit[];
  suppliers: SupplierHit[];
  years: YearHit[];
  folders: FolderHit[];
  top: TopHit | null;
  total: number;
}

const EMPTY: Omit<SearchResults, 'query'> = { orders: [], clients: [], products: [], references: [], suppliers: [], years: [], folders: [], top: null, total: 0 };

export function runSearch(index: SearchIndex, query: string): SearchResults {
  const terms = parseQuery(query);
  if (!terms.length) return { query, ...EMPTY };

  const orders: OrderHit[] = [];
  for (const e of index.orders) {
    const m = matchAll(terms, e.fields);
    if (!m) continue;
    orders.push({ order: e.order, score: m.score, snippets: snippetsOf(m.pairs) });
  }
  const recency = new Map(index.orders.map(e => [e.order.id, e.t]));
  orders.sort((a, b) => b.score - a.score || (recency.get(b.order.id) ?? 0) - (recency.get(a.order.id) ?? 0));

  const clients: ClientHit[] = [];
  for (const c of index.clients) {
    const m = matchAll(terms, c.fields);
    if (!m) continue;
    clients.push({ key: c.key, name: c.name, nif: c.nif, contact: c.contact, email: c.email, phone: c.phone, place: c.place, orders: c.orders, last: c.last, score: m.score, snippets: snippetsOf(m.pairs, 1) });
  }
  clients.sort((a, b) => b.score - a.score || b.orders - a.orders || a.name.localeCompare(b.name, 'es'));

  const products: ProductHit[] = [];
  for (const p of index.products) {
    const m = matchAll(terms, p.fields);
    if (!m) continue;
    products.push({ key: p.key, name: p.name, orders: p.orders, units: p.units, suppliers: p.suppliers, score: m.score });
  }
  products.sort((a, b) => b.score - a.score || b.orders - a.orders || a.name.localeCompare(b.name, 'es'));

  const references: ReferenceHit[] = [];
  for (const r of index.references) {
    const m = matchAll(terms, r.fields);
    if (!m) continue;
    references.push({ manufacturer: r.manufacturer, orders: r.orders, years: r.years, score: m.score, strong: m.strong });
  }
  references.sort((a, b) => b.score - a.score || b.orders - a.orders || a.manufacturer.name.localeCompare(b.manufacturer.name, 'es'));

  const suppliers: SupplierHit[] = [];
  for (const x of index.suppliers) {
    const m = matchAll(terms, x.fields);
    if (!m) continue;
    suppliers.push({ supplier: x.supplier, products: x.products, orders: x.orders, score: m.score, strong: m.strong, snippets: snippetsOf(m.pairs, 1) });
  }
  suppliers.sort((a, b) => b.score - a.score || b.orders - a.orders || a.supplier.name.localeCompare(b.supplier.name, 'es'));

  // Años y carpetas (año + referencia): «2026» lleva al año; «ESP 2026» o «2026 espuña», a esa carpeta
  const years: YearHit[] = [];
  const folders: FolderHit[] = [];
  const yearTerms = terms.filter(t => t.year !== null && index.years.has(t.year));
  if (yearTerms.length === 1) {
    const y = yearTerms[0].year as number;
    const info = index.years.get(y)!;
    const rest = terms.filter(t => t !== yearTerms[0]);
    if (!rest.length) years.push({ year: y, orders: info.orders, references: info.refs.size });
    else {
      for (const r of index.references) {
        if (!matchAll(rest, r.fields)) continue;
        const n = info.refs.get(r.manufacturer.id) ?? 0;
        if (n > 0 || (r.manufacturer.active_years ?? []).includes(y)) folders.push({ year: y, manufacturer: r.manufacturer, orders: n });
      }
      folders.sort((a, b) => b.orders - a.orders || a.manufacturer.name.localeCompare(b.manufacturer.name, 'es'));
    }
  }

  // Ir directamente: la referencia exacta de un pedido, una carpeta, un año, o el nombre exacto de una referencia o un fabricante
  const whole = fold(query.trim());
  const wholeC = squash(whole);
  const wholeZ = squash(unpad(whole));
  const isWhole = (v: string | null | undefined) => {
    if (!v) return false;
    const f = fold(v.trim());
    return f === whole || (wholeC.length > 1 && squash(f) === wholeC) || (/[a-z]/.test(wholeC) && /[0-9]/.test(wholeC) && squash(unpad(f)) === wholeZ);
  };
  let top: TopHit | null = null;
  const exactOrder = orders.find(h => isWhole(h.order.reference_number) || isWhole(h.order.custom_reference));
  if (exactOrder) top = { kind: 'order', hit: exactOrder };
  else if (folders.length === 1) top = { kind: 'folder', hit: folders[0] };
  else if (years.length === 1) top = { kind: 'year', hit: years[0] };
  else {
    const exactRef = references.find(r => isWhole(r.manufacturer.code) || isWhole(r.manufacturer.name));
    const exactSup = suppliers.find(x => isWhole(x.supplier.name));
    if (exactRef) top = { kind: 'reference', hit: exactRef };
    else if (exactSup) top = { kind: 'supplier', hit: exactSup };
  }

  const total = orders.length + clients.length + products.length + references.length + suppliers.length + years.length + folders.length;
  return { query, orders, clients, products, references, suppliers, years, folders, top, total };
}

/** Ejemplos reales para la pantalla vacía: la última referencia, un cliente, un CP, un producto, un fabricante y un año */
export function searchExamples(orders: Order[], suppliers: Supplier[]): string[] {
  const sorted = orders.slice().sort((a, b) => time(b.created_at) - time(a.created_at));
  const out: string[] = [];
  const push = (v: string | undefined | null) => {
    const t = v?.trim();
    if (t && !out.some(x => fold(x) === fold(t))) out.push(t);
  };
  const last = sorted[0];
  if (last) {
    push(last.reference_number);
    push(last.customer?.nombre_empresa);
  }
  const cp = sorted.map(o => o.customer?.codigo_postal?.match(/\b\d{5}\b/)?.[0]).find(Boolean);
  push(cp);
  push(sorted.flatMap(o => o.items ?? []).map(i => i.product_name).find(n => !!n?.trim()));
  push(suppliers[0]?.name);
  if (last) push(String(last.year));
  return out.slice(0, 6);
}
