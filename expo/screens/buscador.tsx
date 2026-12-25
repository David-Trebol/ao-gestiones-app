import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TextStyle, View, ViewStyle } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { hrefDe, useAbrirDesde } from '@/components/home/Ruta';
import { ArrowRight, Building2, CalendarDays, ChevronDown, ChevronRight, Factory, FolderOpen, Package, Search, X } from '@/components/icons';
import { PageHeader, usePageLayout } from '@/components/Page';
import { CodeTile, IconTile } from '@/components/Tiles';
import SelectSheet from '@/components/SelectSheet';
import { OrderStatusBadge } from '@/components/StatusBadge';
import { canvas, heroFill, panel, webInputReset, zona } from '@/constants/theme';
import { enter } from '@/constants/motion';
import { FOCUS_SEARCH_EVENT } from '@/constants/navigation';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { formatCurrency } from '@/utils/calculations';
import { ORDER_STATUS_LABEL, orderStage } from '@/utils/orderStatus';
import { buildSearchIndex, markRanges, runSearch, searchExamples, type ClientHit, type FolderHit, type OrderHit, type ProductHit, type ReferenceHit, type SearchResults, type Snippet, type SupplierHit, type TopHit, type YearHit } from '@/utils/search';
import type { Manufacturer, Order, OrderStatus, Supplier } from '@/types';
import type { ThemeColors } from '@/constants/colors';

type Kind = 'all' | 'orders' | 'clients' | 'products' | 'references' | 'suppliers' | 'years';

const KINDS: { key: Exclude<Kind, 'all'>; label: string }[] = [
  { key: 'orders', label: 'Pedidos' },
  { key: 'references', label: 'Referencias' },
  { key: 'suppliers', label: 'Fabricantes' },
  { key: 'years', label: 'Años' },
  { key: 'clients', label: 'Clientes' },
  { key: 'products', label: 'Productos' },
];

const web = Platform.OS === 'web';
/** Nombre del atajo según el equipo: «⌘ K» en Mac, «Ctrl + K» en el resto */
const SHORTCUT = web && typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '') ? '⌘ K' : 'Ctrl + K';
const pointer = web ? ({ cursor: 'pointer' } as ViewStyle) : null;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ddmmyyyy = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const countOf = (r: SearchResults, k: Exclude<Kind, 'all'>) => (k === 'years' ? r.years.length + r.folders.length : r[k].length);

const STATUSES: OrderStatus[] = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
function countBy<T, K extends string>(list: T[], key: (x: T) => K): [K, number][] {
  const m = new Map<K, number>();
  for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return [...m];
}

/** Texto con los trozos encontrados resaltados */
function Marked({ value, ranges, mark }: { value: string; ranges: [number, number][]; mark: TextStyle }) {
  if (!ranges.length) return <>{value}</>;
  const out: React.ReactNode[] = [];
  let pos = 0;
  ranges.forEach(([a, b], i) => {
    if (a > pos) out.push(value.slice(pos, a));
    out.push(<Text key={i} style={mark}>{value.slice(a, b)}</Text>);
    pos = b;
  });
  if (pos < value.length) out.push(value.slice(pos));
  return <>{out}</>;
}

/**
 * Buscador único (16/12/2026): una sola búsqueda para todo —pedidos con todos sus datos, clientes, productos,
 * referencias de pedido, fabricantes y años— y cada resultado lleva a su pestaña: un pedido abre Pedidos en su año y
 * su referencia con la ficha encima; un fabricante, Fabricantes; una referencia, Referencias; un año, ese año.
 */
export default function SearchScreen() {
  const router = useRouter();
  const abrirDesdeBuscador = useAbrirDesde('buscador');
  const params = useLocalSearchParams<{ q?: string }>();
  const { colors, isDark } = useTheme();
  const { orders, manufacturers, suppliers, years, isLoading } = useData();
  const { width, content, bottomSpace } = usePageLayout();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const deferred = useDeferredValue(query);
  const [kind, setKind] = useState<Kind>('all');
  const [more, setMore] = useState<Record<string, number>>({});
  // Año y estado: acotan los pedidos encontrados (se quedan puestos al seguir escribiendo y se quitan al borrar la búsqueda)
  const [year, setYear] = useState('');
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [sheet, setSheet] = useState<'year' | 'status' | null>(null);
  const inputRef = useRef<TextInput>(null);
  const twoCols = width >= 1100;
  const narrow = width < 400;
  // móviles estrechos: la referencia propia baja a su línea (solo si coincide) para que la referencia no se corte
  const tinyRows = width < 375;

  // ?q=… (enlaces y la dirección antigua /search)
  useEffect(() => {
    if (typeof params.q === 'string') setQuery(params.q);
  }, [params.q]);
  useEffect(() => setMore({}), [deferred, kind, year, status]);

  // Al entrar en la pestaña, en ordenador y tablet el cursor ya está en el buscador (si está vacío); en el móvil no,
  // para que el teclado no tape los ejemplos nada más entrar
  const queryRef = useRef(query);
  queryRef.current = query;
  const wideRef = useRef(width >= 768);
  wideRef.current = width >= 768;
  useFocusEffect(
    useCallback(() => {
      if (!web || queryRef.current || !wideRef.current) return undefined;
      const t = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }, []),
  );

  // Atajo Ctrl + K / Cmd + K: el cursor va al campo y lo escrito queda seleccionado para escribir encima
  useEffect(() => {
    if (!web) return undefined;
    const focusField = () => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      (el as unknown as { select?: () => void }).select?.();
    };
    window.addEventListener(FOCUS_SEARCH_EVENT, focusField);
    return () => window.removeEventListener(FOCUS_SEARCH_EVENT, focusField);
  }, []);

  const index = useMemo(() => buildSearchIndex(orders, manufacturers, suppliers, years), [orders, manufacturers, suppliers, years]);
  const res = useMemo(() => runSearch(index, deferred), [index, deferred]);
  const examples = useMemo(() => searchExamples(orders, suppliers), [orders, suppliers]);
  const refById = useMemo(() => new Map(manufacturers.map(m => [m.id, m])), [manufacturers]);
  const q = deferred.trim();
  // años y estados que hay entre los pedidos encontrados, con cuántos tiene cada uno
  const orderYears = useMemo(() => countBy(res.orders, h => String(h.order.year)).sort((a, b) => Number(b[0]) - Number(a[0])), [res.orders]);
  const orderStatuses = useMemo(() => {
    const n = new Map(countBy(res.orders, h => orderStage(h.order).status));
    return STATUSES.filter(k => n.has(k)).map(k => [k, n.get(k)!] as const);
  }, [res.orders]);
  const filtered = !!year || !!status;
  const shownOrders = useMemo(
    () => (filtered ? res.orders.filter(h => (!year || String(h.order.year) === year) && (!status || orderStage(h.order).status === status)) : res.orders),
    [res.orders, filtered, year, status],
  );
  const clearFilters = () => {
    setYear('');
    setStatus('');
  };
  // si el grupo elegido se queda sin resultados al seguir escribiendo, se vuelve a «Todo»
  const shownKind: Kind = kind !== 'all' && countOf(res, kind) === 0 ? 'all' : kind;

  // ---- a dónde lleva cada resultado
  const t = () => String(Date.now());
  // pedidos y carpetas se abren en Pedidos con «‹ Buscador»: al volver, el Buscador sigue como estaba (20/12/2026)
  const openOrder = (o: Order) => abrirDesdeBuscador(`/order-detail?orderId=${encodeURIComponent(o.id)}`);
  const openYear = (y: number) => abrirDesdeBuscador(hrefDe({ year: y }));
  const openFolder = (y: number, m: Manufacturer) => abrirDesdeBuscador(hrefDe({ year: y, code: m.code, id: m.id }));
  const openReference = (m: Manufacturer) => router.navigate(`/manufacturers?id=${encodeURIComponent(m.id)}&t=${t()}` as never);
  const openSupplier = (x: Supplier) => router.navigate(`/suppliers?id=${encodeURIComponent(x.id)}&t=${t()}` as never);
  const refine = (text: string) => {
    setQuery(text);
    setKind('all');
  };

  const mark: TextStyle = { fontWeight: '700', color: colors.text, backgroundColor: colors.primarySoftAlt, borderRadius: 3 };
  const card = [s.card, panel(colors, isDark)];
  const refLabel = (o: Order) => {
    const m = refById.get(o.manufacturer_id);
    const name = m?.name ?? o.manufacturer_name;
    const code = m?.code ?? o.manufacturer_code;
    return name && code && name !== code ? `${name} (${code})` : name || code || 'Sin referencia';
  };

  const rowStyle = ({ hovered, pressed }: { pressed: boolean; hovered?: boolean }, first: boolean): ViewStyle[] => [
    s.row,
    !first && s.rowSep,
    (hovered || pressed) && { backgroundColor: colors.fill },
    pointer as ViewStyle,
  ].filter(Boolean) as ViewStyle[];

  const snippetLines = (snips: Snippet[]) =>
    snips.map((sn, i) => (
      <Text key={i} style={s.snippet} numberOfLines={2}>
        <Text style={s.snippetLabel}>{sn.label}: </Text>
        <Marked value={sn.value} ranges={sn.ranges} mark={mark} />
      </Text>
    ));

  // ---- filas
  const orderRow = (h: OrderHit, i: number) => {
    const o = h.order;
    const client = o.customer?.nombre_empresa?.trim() || 'Sin cliente';
    const contact = o.customer?.contacto?.trim();
    const own = o.custom_reference?.trim() ?? '';
    const ownRanges = own ? markRanges(own, q) : [];
    return (
      <Pressable
        key={o.id}
        onPress={() => openOrder(o)}
        style={st => rowStyle(st, i === 0)}
        accessibilityRole="button"
        accessibilityLabel={`Pedido ${o.reference_number}, ${client}. Abrir en Pedidos, ${o.year}, ${refLabel(o)}`}
        testID={`search-order-${o.id}`}
      >
        <View style={s.rowBody}>
          {/* El cliente primero y más grande (es lo que se busca); la referencia, debajo */}
          <View style={[s.rowTop, { alignItems: 'flex-start' }]}>
            <Text style={[s.title, s.titleMain]} numberOfLines={2}>
              <Marked value={client} ranges={markRanges(client, q)} mark={mark} />
              {!narrow && !!contact && (
                <Text style={s.titleSoft}>
                  {' · '}
                  <Marked value={contact} ranges={markRanges(contact, q)} mark={mark} />
                </Text>
              )}
            </Text>
            {!tinyRows && <OrderStatusBadge order={o} size="sm" />}
          </View>
          {narrow && !!contact && (
            // móvil: el contacto en su línea, para que no se corte al final de la del cliente
            <Text style={s.contact} numberOfLines={2}>
              <Marked value={contact} ranges={markRanges(contact, q)} mark={mark} />
            </Text>
          )}
          <View style={[s.rowTop, tinyRows && s.rowTopWrap]}>
            <Text style={[s.ref, { color: colors.reference }]} numberOfLines={1}>
              <Marked value={o.reference_number} ranges={markRanges(o.reference_number, q)} mark={mark} />
            </Text>
            {/* a 320–360 px, el estado junto a la referencia: al lado del cliente le partía el nombre */}
            {tinyRows && <OrderStatusBadge order={o} size="sm" />}
            {!!own && !tinyRows && (
              <Text style={[s.meta, { flexShrink: 1, minWidth: 0 }]} numberOfLines={1}>
                Ref. <Marked value={own} ranges={ownRanges} mark={mark} />
              </Text>
            )}
          </View>
          <View style={s.rowTop}>
            <Text style={[s.meta, { flex: 1 }]} numberOfLines={2}>
              {o.year} › {refLabel(o)}
            </Text>
            <Text style={s.amount}>{formatCurrency(o.total_with_vat)}</Text>
          </View>
          {tinyRows && ownRanges.length > 0 && (
            <Text style={s.snippet} numberOfLines={1}>
              <Text style={s.snippetLabel}>Referencia propia: </Text>
              <Marked value={own} ranges={ownRanges} mark={mark} />
            </Text>
          )}
          {snippetLines(h.snippets)}
        </View>
        <ChevronRight size={18} color={colors.textTertiary} />
      </Pressable>
    );
  };

  const entityRow = (opts: {
    key: string;
    first: boolean;
    icon: React.ReactNode;
    title: React.ReactNode;
    lines: React.ReactNode[];
    onPress: () => void;
    label: string;
    testID: string;
    action?: string;
  }) => (
    <Pressable key={opts.key} onPress={opts.onPress} style={st => rowStyle(st, opts.first)} accessibilityRole="button" accessibilityLabel={opts.label} testID={opts.testID}>
      {opts.icon}
      <View style={s.rowBody}>
        <Text style={s.title} numberOfLines={2}>{opts.title}</Text>
        {opts.lines}
      </View>
      {!!opts.action && !narrow && <Text style={s.action}>{opts.action}</Text>}
      <ChevronRight size={18} color={colors.textTertiary} />
    </Pressable>
  );

  const referenceRow = (h: ReferenceHit, i: number) =>
    entityRow({
      key: h.manufacturer.id,
      first: i === 0,
      icon: <CodeTile code={h.manufacturer.code} size={40} />,
      title: <Marked value={h.manufacturer.name} ranges={markRanges(h.manufacturer.name, q)} mark={mark} />,
      lines: [
        <Text key="m" style={s.meta} numberOfLines={1}>
          Código <Marked value={h.manufacturer.code} ranges={markRanges(h.manufacturer.code, q)} mark={mark} /> · {plural(h.orders, 'pedido', 'pedidos')}
          {h.years.length ? ` · ${h.years.join(', ')}` : ''}
        </Text>,
      ],
      onPress: () => openReference(h.manufacturer),
      label: `Referencia de pedido ${h.manufacturer.name}, código ${h.manufacturer.code}. Abrir en Referencias`,
      testID: `search-reference-${h.manufacturer.id}`,
      action: 'Referencias',
    });

  const supplierRow = (h: SupplierHit, i: number) => {
    const x = h.supplier;
    const contact = [x.contact, x.phone, x.email].filter(v => v?.trim()).join(' · ');
    return entityRow({
      key: x.id,
      first: i === 0,
      icon: <IconTile Icon={Factory} />,
      title: <Marked value={x.name} ranges={markRanges(x.name, q)} mark={mark} />,
      lines: [
        <Text key="n" style={s.meta} numberOfLines={1}>{h.products ? `${plural(h.products, 'producto', 'productos')} en ${plural(h.orders, 'pedido', 'pedidos')}` : 'Aún sin productos en pedidos'}</Text>,
        ...(contact ? [<Text key="c" style={s.meta} numberOfLines={2}><Marked value={contact} ranges={markRanges(contact, q)} mark={mark} /></Text>] : []),
        ...snippetLines(h.snippets.filter(sn => !['Contacto', 'Teléfono', 'Email'].includes(sn.label))),
      ],
      onPress: () => openSupplier(x),
      label: `Fabricante ${x.name}. Abrir en Fabricantes`,
      testID: `search-supplier-${x.id}`,
      action: 'Fabricantes',
    });
  };

  const yearRow = (h: YearHit, i: number) =>
    entityRow({
      key: `y${h.year}`,
      first: i === 0,
      icon: <IconTile Icon={CalendarDays} />,
      title: String(h.year),
      lines: [<Text key="n" style={s.meta}>{`${plural(h.orders, 'pedido', 'pedidos')} en ${plural(h.references, 'referencia', 'referencias')}`}</Text>],
      onPress: () => openYear(h.year),
      label: `Año ${h.year}. Abrir en Pedidos`,
      testID: `search-year-${h.year}`,
      action: 'Pedidos',
    });

  const folderRow = (h: FolderHit, i: number) =>
    entityRow({
      key: `f${h.year}-${h.manufacturer.id}`,
      first: i === 0,
      icon: <IconTile Icon={FolderOpen} />,
      title: `${h.manufacturer.name} (${h.manufacturer.code}) · ${h.year}`,
      lines: [<Text key="n" style={s.meta}>{h.orders ? plural(h.orders, 'pedido', 'pedidos') : 'Sin pedidos todavía'}</Text>],
      onPress: () => openFolder(h.year, h.manufacturer),
      label: `Carpeta ${h.manufacturer.name} ${h.year}. Abrir en Pedidos`,
      testID: `search-folder-${h.year}-${h.manufacturer.code}`,
      action: 'Pedidos',
    });

  const clientRow = (h: ClientHit, i: number) => {
    const details = [h.nif, h.contact, h.email, h.phone, h.place].filter(v => v?.trim()).join(' · ');
    return entityRow({
      key: h.key,
      first: i === 0,
      icon: <IconTile Icon={Building2} />,
      title: <Marked value={h.name} ranges={markRanges(h.name, q)} mark={mark} />,
      lines: [
        <Text key="n" style={s.meta} numberOfLines={1}>{`${plural(h.orders, 'pedido', 'pedidos')} · último ${ddmmyyyy(h.last)}`}</Text>,
        // Datos del cliente en dos líneas: con una sola se cortaban el email o el teléfono
        ...(details ? [<Text key="d" style={s.meta} numberOfLines={2}><Marked value={details} ranges={markRanges(details, q)} mark={mark} /></Text>] : []),
      ],
      onPress: () => refine(h.name),
      label: `Cliente ${h.name}. Ver sus pedidos`,
      testID: `search-client-${i}`,
      action: 'Sus pedidos',
    });
  };

  const productRow = (h: ProductHit, i: number) =>
    entityRow({
      key: h.key,
      first: i === 0,
      icon: <IconTile Icon={Package} />,
      title: <Marked value={h.name} ranges={markRanges(h.name, q)} mark={mark} />,
      lines: [
        <Text key="n" style={s.meta} numberOfLines={2}>
          {`${plural(h.orders, 'pedido', 'pedidos')} · ${h.units} ${h.units === 1 ? 'ud.' : 'uds.'}`}
          {h.suppliers.length ? ` · ${h.suppliers.join(', ')}` : ''}
        </Text>,
      ],
      onPress: () => refine(h.name),
      label: `Producto ${h.name}. Ver los pedidos que lo llevan`,
      testID: `search-product-${i}`,
      action: 'Sus pedidos',
    });

  // ---- filtros de los pedidos encontrados
  const filterChip = (which: 'year' | 'status', label: string, on: boolean) => (
    <Pressable
      key={which}
      onPress={() => setSheet(which)}
      style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
        s.filter,
        on ? { backgroundColor: colors.primarySoft, borderColor: colors.primarySoftAlt } : { backgroundColor: hovered || pressed ? colors.fill : 'transparent', borderColor: colors.divider },
        pointer,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Cambiar`}
      testID={`search-filter-${which}`}
    >
      <Text style={[s.filterText, { color: on ? colors.primaryOnTint : colors.text }, on && { fontWeight: '600' }]} numberOfLines={1}>{label}</Text>
      <ChevronDown size={15} color={on ? colors.primary : colors.textSecondary} />
    </Pressable>
  );
  const orderFilters = (res.orders.length > 1 || filtered) && (
    <View style={s.filters} testID="search-filters">
      {(orderYears.length > 1 || !!year) && filterChip('year', year || 'Año', !!year)}
      {(orderStatuses.length > 1 || !!status) && filterChip('status', status ? ORDER_STATUS_LABEL[status] : 'Estado', !!status)}
      {filtered && (
        <Pressable onPress={clearFilters} style={[s.clearFilters, pointer]} accessibilityRole="button" accessibilityLabel="Quitar los filtros" testID="search-filters-clear">
          <Text style={s.moreText}>Quitar</Text>
        </Pressable>
      )}
    </View>
  );

  // ---- grupos
  const group = (key: Exclude<Kind, 'all'>, title: string, rows: React.ReactNode[], count: number, limit: number, extra?: { all: number; tools: React.ReactNode }) => {
    if (!(extra ? extra.all : count)) return null;
    const max = shownKind === 'all' ? limit + (more[key] ?? 0) : 60 + (more[key] ?? 0);
    const step = shownKind === 'all' ? Math.max(limit, 10) : 60;
    return (
      <View key={key} style={[...card, s.groupCard]} testID={`search-group-${key}`}>
        <View style={s.groupHead}>
          <Text style={s.groupTitle} accessibilityRole="header">
            {title}
            <Text style={s.groupCount}>{`\u2002${extra && extra.all !== count ? `${count} de ${extra.all}` : count}`}</Text>
          </Text>
          {extra?.tools}
        </View>
        {count === 0 && <Text style={[s.body, { paddingVertical: 10 }]} testID="search-filters-empty">Ninguno de los pedidos encontrados es de ese año y estado.</Text>}
        {rows.slice(0, max)}
        {count > max && (
          <Pressable onPress={() => setMore(m => ({ ...m, [key]: (m[key] ?? 0) + step }))} style={[s.moreBtn, pointer]} accessibilityRole="button" testID={`search-more-${key}`}>
            <Text style={s.moreText}>{`Ver ${Math.min(step, count - max)} más (de ${count})`}</Text>
          </Pressable>
        )}
      </View>
    );
  };

  const groups: Record<Exclude<Kind, 'all'>, React.ReactNode> = {
    orders: group('orders', 'Pedidos', shownOrders.map(orderRow), shownOrders.length, twoCols ? 15 : 10, { all: res.orders.length, tools: orderFilters }),
    references: group('references', 'Referencias de pedido', res.references.map(referenceRow), res.references.length, 4),
    suppliers: group('suppliers', 'Fabricantes', res.suppliers.map(supplierRow), res.suppliers.length, 4),
    years: group('years', 'Años y carpetas', [...res.folders.map(folderRow), ...res.years.map((h, i) => yearRow(h, res.folders.length + i))], res.years.length + res.folders.length, 6),
    clients: group('clients', 'Clientes', res.clients.map(clientRow), res.clients.length, 4),
    products: group('products', 'Productos', res.products.map(productRow), res.products.length, 4),
  };

  // ---- lo que más se parece: lleva directamente
  const topCard = (top: TopHit) => {
    let label = '';
    let title = '';
    let sub = '';
    let action = '';
    let go: () => void = () => {};
    if (top.kind === 'order') {
      const o = top.hit.order;
      label = 'Pedido';
      title = o.reference_number;
      sub = `${o.customer?.nombre_empresa?.trim() || 'Sin cliente'} · ${o.year} › ${refLabel(o)}`;
      action = 'Abrir el pedido';
      go = () => openOrder(o);
    } else if (top.kind === 'folder') {
      const h = top.hit;
      label = 'Carpeta de Pedidos';
      title = `${h.manufacturer.name} (${h.manufacturer.code}) · ${h.year}`;
      sub = h.orders ? plural(h.orders, 'pedido', 'pedidos') : 'Sin pedidos todavía';
      action = 'Abrir en Pedidos';
      go = () => openFolder(h.year, h.manufacturer);
    } else if (top.kind === 'year') {
      const h = top.hit;
      label = 'Año';
      title = String(h.year);
      sub = `${plural(h.orders, 'pedido', 'pedidos')} en ${plural(h.references, 'referencia', 'referencias')}`;
      action = 'Abrir en Pedidos';
      go = () => openYear(h.year);
    } else if (top.kind === 'reference') {
      const h = top.hit;
      label = 'Referencia de pedido';
      title = `${h.manufacturer.name} (${h.manufacturer.code})`;
      sub = `${plural(h.orders, 'pedido', 'pedidos')}${h.years.length ? ` · ${h.years.join(', ')}` : ''}`;
      action = 'Abrir en Referencias';
      go = () => openReference(h.manufacturer);
    } else {
      const h = top.hit;
      label = 'Fabricante';
      title = h.supplier.name;
      sub = h.products ? `${plural(h.products, 'producto', 'productos')} en ${plural(h.orders, 'pedido', 'pedidos')}` : 'Aún sin productos en pedidos';
      action = 'Abrir en Fabricantes';
      go = () => openSupplier(h.supplier);
    }
    return (
      <Pressable
        onPress={go}
        style={({ pressed }) => [s.top, heroFill(colors), pressed && { opacity: 0.92 }, pointer]}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${title}. ${action}`}
        testID="search-top"
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.topLabel, { color: colors.textSecondary }]}>{label}</Text>
          <Text style={[s.topTitle, { color: colors.onHero }, narrow && { fontSize: 22 }]} numberOfLines={2}>{title}</Text>
          <Text style={[s.topSub, { color: colors.textSecondary }]} numberOfLines={2}>{sub}</Text>
        </View>
        <View style={[s.topBtn, { backgroundColor: colors.primaryFill }]}>
          {!narrow && <Text style={[s.topBtnText, { color: colors.onPrimary }]}>{action}</Text>}
          <ArrowRight size={18} color={colors.onPrimary} />
        </View>
      </Pressable>
    );
  };

  const body = () => {
    if (!q) {
      return (
        <View style={[...card, enter(0, 'rise')]} testID="search-intro">
          <Text style={s.cardTitle}>Busca en todo a la vez</Text>
          {[
            'Pedidos: referencia, referencia propia, su nº de pedido, factura, proforma, importe o fecha.',
            'Clientes: empresa, contacto, NIF, email, teléfono, dirección, CP y población, también la de entrega.',
            'Productos y fabricantes, referencias de pedido (ESP, ONS…) y años: «ESP 2026» abre esa carpeta.',
            'Da igual con o sin acentos y mayúsculas; con varias palabras salen los que tienen todas.',
          ].map(line => (
            <View key={line} style={s.bullet}>
              <Text style={s.bulletDot}>•</Text>
              <Text style={s.body}>{line}</Text>
            </View>
          ))}
          {web && width >= 768 && (
            <Text style={[s.meta, { marginTop: 10 }]} testID="search-shortcut-hint">
              Atajo: pulsa {SHORTCUT} desde cualquier pantalla para venir aquí.
            </Text>
          )}
          {examples.length > 0 && (
            <>
              <Text style={[s.meta, { marginTop: 12 }]}>Prueba con:</Text>
              <View style={s.examples} testID="search-examples">
                {examples.map((ex, i) => (
                  <Pressable key={ex} onPress={() => refine(ex)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.example, { backgroundColor: hovered ? colors.primarySoftAlt : colors.primarySoft }, pointer]} accessibilityRole="button" testID={`search-example-${i}`}>
                    <Text style={[s.exampleText, { color: colors.primaryOnTint }]} numberOfLines={1}>{ex}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
      );
    }
    if (isLoading && !orders.length) {
      return <View style={card}><Text style={s.body}>Cargando los datos…</Text></View>;
    }
    if (res.total === 0) {
      return (
        <View style={card} testID="search-empty">
          <Text style={s.cardTitle}>Nada coincide con «{q}»</Text>
          <Text style={s.body}>Prueba con menos palabras o con solo una parte: el CP, el final del teléfono, una palabra del producto o el número del pedido.</Text>
        </View>
      );
    }

    const kinds = KINDS.filter(k => countOf(res, k.key) > 0);
    const side = (['references', 'suppliers', 'years', 'clients', 'products'] as const).map(k => groups[k]);
    return (
      <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 14 }} contentContainerStyle={s.kinds}>
          {[{ key: 'all' as Kind, label: 'Todo', n: res.total }, ...kinds.map(k => ({ key: k.key as Kind, label: k.label, n: countOf(res, k.key) }))].map(k => {
            const on = shownKind === k.key;
            return (
              <Pressable
                key={k.key}
                onPress={() => setKind(k.key)}
                style={[s.kind, on ? { backgroundColor: colors.text, borderColor: colors.text } : { backgroundColor: colors.surface, borderColor: colors.divider }, pointer]}
                accessibilityRole="button"
                aria-selected={on}
                testID={`search-kind-${k.key}`}
              >
                <Text style={[s.kindText, { color: on ? colors.background : colors.text }]}>{k.label}</Text>
                <Text style={[s.kindCount, { color: on ? colors.background : colors.textSecondary }]}>{k.n}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {shownKind === 'all' && res.top && topCard(res.top)}

        {shownKind !== 'all' ? (
          groups[shownKind]
        ) : twoCols && res.orders.length > 0 ? (
          <View style={s.cols}>
            <View style={s.colMain}>{groups.orders}</View>
            <View style={s.colSide}>{side}</View>
          </View>
        ) : (
          <>
            {groups.references}
            {groups.suppliers}
            {groups.years}
            {groups.orders}
            {groups.clients}
            {groups.products}
          </>
        )}
      </>
    );
  };

  const placeholder = narrow ? 'Busca lo que sea' : width < 700 ? 'Pedido, cliente, CP, producto…' : 'Referencia, cliente, CP, población, teléfono, email, NIF, producto, fabricante, año…';

  return (
    <View style={[s.root, { backgroundColor: canvas(colors) }]}>
      <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={[content, { paddingBottom: bottomSpace }]} keyboardShouldPersistTaps="handled">
        <PageHeader title="Buscador" subtitle="Pedidos, clientes, productos, referencias, fabricantes y años" />
        <View style={[s.searchBox, panel(colors, isDark)]}>
          <Search size={20} color={colors.textSecondary} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={v => {
              setQuery(v);
              if (!v.trim()) clearFilters();
            }}
            placeholder={placeholder}
            placeholderTextColor={colors.textTertiary}
            style={[s.input, { color: colors.text }]}
            accessibilityLabel="Buscar en pedidos, clientes, productos, referencias, fabricantes y años"
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            testID="global-search"
          />
          {!!query && (
            <Pressable
              onPress={() => {
                setQuery('');
                setKind('all');
                clearFilters();
                inputRef.current?.focus();
              }}
              {...zona(4, 4)}
              style={[s.clear, pointer]}
              accessibilityRole="button"
              accessibilityLabel="Borrar búsqueda"
              testID="global-search-clear"
            >
              <X size={18} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>
        {body()}
      </ScrollView>
      <SelectSheet
        visible={sheet === 'year'}
        title="Año del pedido"
        options={[{ value: '__all', label: 'Todos los años' }, ...orderYears.map(([y, n]) => ({ value: y, label: y, hint: plural(n, 'pedido', 'pedidos') }))]}
        selected={year || '__all'}
        onSelect={v => setYear(v === '__all' ? '' : v)}
        onClose={() => setSheet(null)}
      />
      <SelectSheet
        visible={sheet === 'status'}
        title="Estado del pedido"
        options={[{ value: '__all', label: 'Todos los estados' }, ...orderStatuses.map(([k, n]) => ({ value: k as string, label: ORDER_STATUS_LABEL[k], hint: plural(n, 'pedido', 'pedidos') }))]}
        selected={status || '__all'}
        onSelect={v => setStatus(v === '__all' ? '' : (v as OrderStatus))}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    root: { flex: 1 },
    searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, height: 56, borderRadius: 20, marginBottom: 16 },
    input: { flex: 1, minWidth: 0, fontSize: 18, height: 54, letterSpacing: -0.2, ...webInputReset },
    clear: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
    card: { borderRadius: 22, padding: 18, marginBottom: 16 },
    // las filas ya traen su aire: abajo queda lo mismo que arriba
    groupCard: { paddingBottom: 8 },
    cardTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700', color: c.text, letterSpacing: -0.44, marginBottom: 6 },
    body: { fontSize: 15, lineHeight: 21, color: c.text, flex: 1 },
    bullet: { flexDirection: 'row', gap: 8, marginTop: 6 },
    bulletDot: { fontSize: 15, lineHeight: 21, color: c.textSecondary },
    examples: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
    example: { paddingHorizontal: 15, minHeight: 44, borderRadius: 999, justifyContent: 'center', maxWidth: '100%' },
    exampleText: { fontSize: 14, fontWeight: '500', letterSpacing: -0.15 },
    // filtros por tipo: las mismas píldoras de 44 px que los filtros de Pedidos
    kinds: { flexDirection: 'row', gap: 8, paddingRight: 8 },
    kind: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 15, height: 44, borderRadius: 999, borderWidth: 1 },
    kindText: { fontSize: 14, fontWeight: '500', letterSpacing: -0.15 },
    kindCount: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
    top: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, paddingVertical: 18, paddingHorizontal: 18, marginBottom: 16 },
    topLabel: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
    topTitle: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.6, marginTop: 2 },
    topSub: { fontSize: 15, lineHeight: 20, marginTop: 2 },
    topBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 44, minWidth: 44, justifyContent: 'center', borderRadius: 999 },
    topBtnText: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
    cols: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
    colMain: { flex: 1.5, minWidth: 0 },
    colSide: { flex: 1, minWidth: 0 },
    // título de cada grupo, como el de los bloques de la ficha: nombre y cuántos hay en gris
    groupHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 8, paddingBottom: 6 },
    // año y estado de los pedidos encontrados: las píldoras de los filtros de Pedidos
    filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    filter: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 44, paddingLeft: 15, paddingRight: 11, borderRadius: 999, borderWidth: 1 },
    filterText: { fontSize: 14, fontWeight: '500', letterSpacing: -0.15 },
    clearFilters: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
    groupTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700', color: c.text, letterSpacing: -0.44 },
    groupCount: { fontSize: 17, fontWeight: '600', color: c.textSecondary, letterSpacing: 0, fontVariant: ['tabular-nums'] },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 12 },
    rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider, borderRadius: 0 },
    rowBody: { flex: 1, minWidth: 0, gap: 3 },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowTopWrap: { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 4, marginVertical: 1 },
    ref: { fontSize: 15, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'], flexShrink: 0 },
    title: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: c.text, letterSpacing: -0.25 },
    titleMain: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, letterSpacing: -0.35 },
    titleSoft: { fontWeight: '400', color: c.textSecondary },
    contact: { fontSize: 14, lineHeight: 19, color: c.textSecondary },
    meta: { fontSize: 13, lineHeight: 18, color: c.textSecondary },
    amount: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: c.text, letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
    snippet: { fontSize: 13, lineHeight: 18, color: c.text },
    snippetLabel: { color: c.textSecondary },
    action: { fontSize: 13, color: c.textSecondary },
    moreBtn: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginTop: 2 },
    moreText: { fontSize: 15, fontWeight: '500', letterSpacing: -0.2, color: c.primary },
  });
}
