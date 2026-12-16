import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { ChartColumn, CircleAlert, Euro, Info, Lock, Package, Truck, TrendingUp } from 'lucide-react-native';
import { PageHeader, usePageLayout } from '@/components/Page';
import { ColumnChart, DataTable, RankedBars, Segmented, type RankRow, type TableColumn } from '@/components/charts/Charts';
import { canvas, heroFill, panel } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { formatCurrency as fc } from '@/utils/calculations';
import { buildAnalytics, margin, NO_SUPPLIER, sumFigures, toQuarters, type Bucket, type Figures, type Group } from '@/utils/analytics';
import type { ThemeColors } from '@/constants/colors';

type Measure = 'total' | 'base' | 'profit';
type Grain = 'month' | 'quarter' | 'year';
type Row = Figures & { key: string; name: string; code?: string };

const MEASURES: { key: Measure; label: string }[] = [
  { key: 'total', label: 'Facturado' },
  { key: 'base', label: 'Sin IVA' },
  { key: 'profit', label: 'Beneficio' },
];
const MEASURE_TEXT: Record<Measure, string> = { total: 'Facturado con IVA', base: 'Venta sin IVA', profit: 'Beneficio bruto' };
const pick = (m: Measure, f: Figures) => (m === 'total' ? f.total : m === 'base' ? f.base : f.profit);

const pct = new Intl.NumberFormat('es-ES', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const qty = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const web = Platform.OS === 'web';
const TOP_PRODUCTS = 10;

/** Resto de cifras de una fila, sin repetir la que ya enseña la barra */
function detailFor(f: Figures, m: Measure, opts: { orders?: boolean; units?: boolean } = {}) {
  const parts: string[] = [];
  if (opts.orders !== false) parts.push(plural(f.orders, 'pedido', 'pedidos'));
  if (opts.units) parts.push(`${qty.format(f.units)} ${f.units === 1 ? 'ud.' : 'uds.'}`);
  if (m !== 'total') parts.push(`con IVA ${fc(f.total)}`);
  if (m !== 'base') parts.push(`sin IVA ${fc(f.base)}`);
  if (f.costedBase > 0) {
    parts.push(`coste ${fc(f.cost)}`);
    if (m !== 'profit') parts.push(`beneficio ${fc(f.profit)}`);
    const mg = margin(f);
    if (mg !== null) parts.push(`margen ${pct.format(mg)}`);
  }
  if (f.uncostedLines > 0) parts.push(f.costedBase > 0 ? `${fc(f.uncostedBase)} sin coste apuntado` : 'sin coste apuntado');
  return parts.join(' · ');
}

/**
 * Gráficos (solo administradores): lo facturado —solo pedidos entregados— a lo largo del tiempo, por referencia de
 * pedido (ESP, ONS…), por fabricante de cada producto y por producto, con coste, beneficio y margen.
 */
export default function ChartsScreen() {
  const { colors, isDark } = useTheme();
  const { isAdmin } = useAuth();
  const { orders, manufacturers, suppliers } = useData();
  const { width, content, bottomSpace } = usePageLayout();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const wide = width >= 1024;
  const narrow = width < 400;

  const [year, setYear] = useState<number | 'all'>('all');
  const [measure, setMeasure] = useState<Measure>('total');
  const [grain, setGrain] = useState<Grain>('month');
  const [picked, setPicked] = useState<string | null>(null);
  const [tables, setTables] = useState<Record<string, boolean>>({});
  const [allProducts, setAllProducts] = useState(false);

  const years = useMemo(() => [...new Set(orders.map(o => o.year))].sort((a, b) => b - a), [orders]);
  const names = useMemo(() => new Map(manufacturers.map(m => [m.id, { name: m.name, code: m.code }])), [manufacturers]);
  const supNames = useMemo(() => new Map(suppliers.map(x => [x.id, x.name])), [suppliers]);
  const a = useMemo(() => buildAnalytics(orders, year, names, supNames), [orders, year, names, supNames]);
  const inv = a.invoiced;
  const noCost = inv.costedBase === 0;
  const profitBlocked = measure === 'profit' && noCost;

  const effGrain: Grain = grain === 'year' && year !== 'all' ? 'month' : grain;
  const buckets: Bucket[] = effGrain === 'month' ? a.byMonth : effGrain === 'quarter' ? toQuarters(a.byMonth) : a.byYear;
  const lastWithData = [...buckets].reverse().find(b => b.orders > 0)?.key ?? buckets[buckets.length - 1]?.key ?? null;
  const selKey = buckets.some(b => b.key === picked) ? picked : lastWithData;
  const selBucket = buckets.find(b => b.key === selKey);

  const toggle = (k: string) => setTables(t => ({ ...t, [k]: !t[k] }));
  const sortBy = <T extends Figures>(list: T[]) => [...list].sort((x, y) => pick(measure, y) - pick(measure, x) || y.total - x.total);

  const refRows: RankRow[] = sortBy(a.byReference).map(g => ({ key: g.key, name: g.name, tag: g.code, value: pick(measure, g), detail: detailFor(g, measure) }));
  const supRows: RankRow[] = sortBy(a.bySupplier).map(g => ({
    key: g.key,
    name: g.name,
    value: pick(measure, g),
    muted: g.name === NO_SUPPLIER,
    detail: detailFor(g, measure, { units: true }),
  }));
  const products = sortBy(a.byProduct);
  const prodRows: RankRow[] = (allProducts ? products : products.slice(0, TOP_PRODUCTS)).map(g => ({
    key: g.key,
    name: g.name,
    value: pick(measure, g),
    detail: detailFor(g, measure, { units: true }),
  }));

  const columns = (first: string, opts: { shipping?: boolean; units?: boolean } = {}): TableColumn<Row>[] => {
    const cols: TableColumn<Row>[] = [{ key: 'name', title: first, width: 190, text: true, render: r => (r.code ? `${r.name} (${r.code})` : r.name) }];
    cols.push({ key: 'orders', title: 'Pedidos', width: 76, render: r => String(r.orders) });
    if (opts.units) cols.push({ key: 'units', title: 'Uds.', width: 70, render: r => qty.format(r.units) });
    cols.push({ key: 'base', title: 'Sin IVA', width: 116, render: r => fc(r.base) });
    cols.push({ key: 'vat', title: 'IVA', width: 104, render: r => fc(r.vat) });
    if (opts.shipping) cols.push({ key: 'ship', title: 'Envíos', width: 104, render: r => fc(r.shipping) });
    cols.push({ key: 'total', title: opts.shipping ? 'Facturado' : 'Con IVA', width: 120, render: r => fc(r.total) });
    cols.push({ key: 'cost', title: 'Coste', width: 116, render: r => (r.costedBase > 0 ? fc(r.cost) : '—') });
    cols.push({
      key: 'profit',
      title: 'Beneficio',
      width: 116,
      render: r => (r.costedBase > 0 ? fc(r.profit) : '—'),
      tone: r => (r.costedBase > 0 && r.profit < 0 ? colors.error : undefined),
    });
    cols.push({ key: 'margin', title: 'Margen', width: 84, render: r => { const m = margin(r); return m === null ? '—' : pct.format(m); } });
    return cols;
  };
  const totalRow = (list: Figures[]): Row => ({ ...sumFigures(list), orders: inv.orders, key: 'total', name: 'Total' });
  const asRows = (list: Group[]): Row[] => list.map(g => ({ ...g }));

  const tableToggle = (k: string, label: string) => (
    <Pressable onPress={() => toggle(k)} style={[s.toggle, web && ({ cursor: 'pointer' } as ViewStyle)]} accessibilityRole="button" testID={`table-toggle-${k}`}>
      <Text style={s.toggleText}>{tables[k] ? 'Ocultar la tabla' : label}</Text>
    </Pressable>
  );

  const profitNote = (
    <View style={s.note}>
      <CircleAlert size={16} color={colors.textSecondary} />
      <Text style={s.noteText}>Ningún producto entregado tiene apuntado su coste, así que todavía no se puede calcular el beneficio.</Text>
    </View>
  );

  const tile = (Icon: typeof Euro, label: string, value: string, sub: string, testID: string, tone?: string) => (
    <View style={[s.tile, panel(colors, isDark)]} testID={testID}>
      <View style={s.tileIcon}><Icon size={16} color={colors.primary} /></View>
      <Text style={s.tileLabel} numberOfLines={1}>{label}</Text>
      <Text style={[s.tileValue, narrow && { fontSize: 18 }, tone ? { color: tone } : null]} numberOfLines={1} testID={`${testID}-value`}>{value}</Text>
      <Text style={s.tileSub} numberOfLines={2}>{sub}</Text>
    </View>
  );

  const mg = margin(inv);
  const periodText = year === 'all' ? 'Desde el primer pedido' : `Pedidos de ${year}`;
  const card = [s.card, panel(colors, isDark)];

  const body = () => {
    if (!isAdmin) {
      return (
        <View style={card} testID="charts-no-access">
          <View style={s.cardHeadRow}><Lock size={18} color={colors.textSecondary} /><Text style={s.cardTitle}>Solo para administradores</Text></View>
          <Text style={s.body}>Los gráficos de facturación solo los pueden ver los administradores.</Text>
        </View>
      );
    }
    return (
      <>
        <View style={s.filters}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, maxWidth: '100%' }}>
            <Segmented
              options={[{ key: 'all' as const, label: 'Todo' }, ...years.map(y => ({ key: y, label: String(y) }))]}
              value={year}
              onChange={v => setYear(v)}
              testID="charts-year"
            />
          </ScrollView>
          <Segmented options={MEASURES} value={measure} onChange={setMeasure} testID="charts-measure" />
        </View>

        {inv.orders === 0 ? (
          <View style={card} testID="charts-empty">
            <Text style={s.cardTitle}>Todavía no hay nada facturado{year === 'all' ? '' : ` en ${year}`}</Text>
            <Text style={s.body}>Aquí cuenta lo entregado: cuando un pedido pase a «Entregado», aparecerá lo facturado, por mes, por referencia de pedido y por fabricante.</Text>
          </View>
        ) : (
          <>
            {/* Cifras: una sola tarjeta naranja (lo facturado) y cuatro de apoyo */}
            <View style={[s.kpis, wide && s.kpisWide]}>
              <View style={[s.hero, heroFill(colors), wide && { flex: 1 }]} testID="kpi-facturado">
                <View style={s.heroTop}>
                  <ChartColumn size={18} color={colors.onPrimary} />
                  <Text style={s.heroLabel}>Facturado con IVA</Text>
                </View>
                <Text style={[s.heroValue, narrow && { fontSize: 32, lineHeight: 38 }]} numberOfLines={1} adjustsFontSizeToFit testID="kpi-facturado-value">{fc(inv.total)}</Text>
                <Text style={s.heroSub}>
                  {plural(inv.orders, 'pedido entregado', 'pedidos entregados')} · ticket medio {fc(inv.total / inv.orders)}
                </Text>
                <Text style={s.heroPeriod}>{periodText}</Text>
              </View>
              <View style={[s.tiles, wide && { flex: 1.45 }]}>
                {tile(Euro, 'Venta sin IVA', fc(inv.base), width < 360 ? `+ IVA ${fc(inv.vat)}` : `+ IVA de los productos ${fc(inv.vat)}`, 'kpi-base')}
                {tile(Truck, 'Envíos', fc(inv.shipping), 'Con su IVA, más los importes fijos', 'kpi-envios')}
                {tile(Package, 'Coste de los productos', noCost ? '—' : fc(inv.cost), noCost ? 'Sin costes apuntados' : 'Lo que nos cuestan', 'kpi-coste')}
                {tile(
                  TrendingUp,
                  'Beneficio bruto',
                  noCost ? '—' : fc(inv.profit),
                  mg === null ? 'Sin costes apuntados' : `Margen ${pct.format(mg)}`,
                  'kpi-beneficio',
                  !noCost && inv.profit < 0 ? colors.error : undefined,
                )}
              </View>
            </View>

            {inv.uncostedLines > 0 && (
              <View style={[s.notice, panel(colors, isDark)]} testID="charts-cost-notice">
                <CircleAlert size={18} color={colors.warning} />
                <Text style={s.noticeText}>
                  {noCost
                    ? 'Ningún producto entregado tiene apuntado su coste: el beneficio y el margen saldrán cuando se apunte el coste de cada producto en el pedido.'
                    : `${plural(inv.uncostedLines, 'producto entregado no tiene', 'productos entregados no tienen')} apuntado su coste (${fc(inv.uncostedBase)} de venta sin IVA): no cuenta${inv.uncostedLines === 1 ? '' : 'n'} ni en el coste ni en el beneficio.`}
                </Text>
              </View>
            )}

            {/* Evolución en el tiempo */}
            <View style={card} testID="chart-evolution">
              <View style={s.cardHead}>
                <View style={{ flex: 1, minWidth: 200 }}>
                  <Text style={s.cardTitle}>Evolución</Text>
                  <Text style={s.cardSub}>
                    {MEASURE_TEXT[measure]} por {effGrain === 'month' ? 'mes' : effGrain === 'quarter' ? 'trimestre' : 'año'}.{' '}
                    {effGrain === 'year' ? 'Año del pedido (el de su referencia).' : 'Mes de alta del pedido en la app (aún no hay fecha de factura).'}
                  </Text>
                </View>
                <Segmented
                  options={[
                    { key: 'month' as const, label: 'Meses' },
                    { key: 'quarter' as const, label: 'Trimestres' },
                    ...(year === 'all' ? [{ key: 'year' as const, label: 'Años' }] : []),
                  ]}
                  value={effGrain}
                  onChange={setGrain}
                  testID="charts-grain"
                />
              </View>
              {profitBlocked ? (
                profitNote
              ) : (
                <>
                  {selBucket && (
                    <View style={s.readout} testID="chart-readout">
                      <Text style={s.readValue}>{fc(pick(measure, selBucket))}</Text>
                      <Text style={s.readLabel}>{MEASURE_TEXT[measure]} · {selBucket.label}</Text>
                      <Text style={s.readMeta}>{selBucket.orders ? detailFor(selBucket, measure) : 'Sin pedidos entregados'}</Text>
                    </View>
                  )}
                  <ColumnChart
                    data={buckets.map((b, i) => ({
                      key: b.key,
                      // en meses, el primero y cada enero llevan el año («nov 26», «ene 27»)
                      short: effGrain === 'month' && (i === 0 || b.key.endsWith('-01')) ? `${b.short} ${b.key.slice(2, 4)}` : b.short,
                      label: b.label,
                      value: pick(measure, b),
                    }))}
                    selected={selKey}
                    onSelect={setPicked}
                    format={fc}
                    height={wide ? 220 : 180}
                    testID="evolution"
                  />
                  <Text style={s.hint}>{web && width >= 768 ? 'Pasa el ratón por una barra para ver sus cifras.' : 'Toca una barra para ver sus cifras.'}</Text>
                </>
              )}
              {tableToggle('periods', 'Ver la tabla por periodo')}
              {tables.periods && (
                <DataTable
                  columns={columns('Periodo', { shipping: true })}
                  rows={buckets.filter(b => b.orders > 0).map(b => ({ ...b, name: b.label }))}
                  rowKey={r => r.key}
                  total={totalRow(buckets)}
                  testID="table-periods"
                />
              )}
            </View>

            {/* Por referencia de pedido y por fabricante */}
            <View style={[s.grid, wide && s.gridWide]}>
              <View style={[...card, wide && s.gridCell]} testID="chart-refs">
                <Text style={s.cardTitle}>Por referencia de pedido</Text>
                <Text style={s.cardSub}>El pedido entero: productos, IVA y envíos. De más a menos {MEASURE_TEXT[measure].toLowerCase()}.</Text>
                {profitBlocked ? profitNote : <RankedBars rows={refRows} format={fc} testID="refs" />}
                {tableToggle('refs', 'Ver la tabla')}
                {tables.refs && <DataTable columns={columns('Referencia', { shipping: true })} rows={asRows(a.byReference)} rowKey={r => r.key} total={totalRow(a.byReference)} testID="table-refs" />}
              </View>
              <View style={[...card, wide && s.gridCell]} testID="chart-suppliers">
                <Text style={s.cardTitle}>Por fabricante</Text>
                <Text style={s.cardSub}>Lo vendido de los productos de cada fabricante (los envíos no son de ninguno).</Text>
                {profitBlocked ? profitNote : <RankedBars rows={supRows} format={fc} testID="suppliers" />}
                {tableToggle('suppliers', 'Ver la tabla')}
                {tables.suppliers && <DataTable columns={columns('Fabricante', { units: true })} rows={asRows(a.bySupplier)} rowKey={r => r.key} total={totalRow(a.bySupplier)} testID="table-suppliers" />}
              </View>
            </View>

            {/* Productos */}
            <View style={card} testID="chart-products">
              <Text style={s.cardTitle}>Productos</Text>
              <Text style={s.cardSub}>
                {products.length > TOP_PRODUCTS && !allProducts ? `Los ${TOP_PRODUCTS} primeros de ${products.length}` : plural(products.length, 'producto', 'productos')}, de más a menos {MEASURE_TEXT[measure].toLowerCase()}. Mismo nombre = mismo producto.
              </Text>
              {profitBlocked ? profitNote : <RankedBars rows={prodRows} format={fc} testID="products" />}
              {products.length > TOP_PRODUCTS && (
                <Pressable onPress={() => setAllProducts(v => !v)} style={[s.toggle, web && ({ cursor: 'pointer' } as ViewStyle)]} accessibilityRole="button" testID="products-all-toggle">
                  <Text style={s.toggleText}>{allProducts ? `Ver solo los ${TOP_PRODUCTS} primeros` : `Ver los ${products.length} productos`}</Text>
                </Pressable>
              )}
              {tableToggle('products', 'Ver la tabla')}
              {tables.products && <DataTable columns={columns('Producto', { units: true })} rows={asRows(products)} rowKey={r => r.key} total={totalRow(products)} testID="table-products" />}
            </View>
          </>
        )}

        {/* Lo que aún no está facturado */}
        <View style={card} testID="charts-in-progress">
          <Text style={s.cardTitle}>Aún sin facturar</Text>
          <Text style={s.body}>
            {a.inProgress.orders === 0 ? (
              'No hay pedidos en curso.'
            ) : (
              <>
                {plural(a.inProgress.orders, 'pedido en curso', 'pedidos en curso')} (pendientes, procesando o enviados):{' '}
                <Text style={s.strong}>{fc(a.inProgress.total)}</Text> con IVA
                {a.inProgress.costedBase > 0 ? ` · beneficio previsto ${fc(a.inProgress.profit)}` : ''}. Cuentan como facturado cuando pasen a «Entregado».
              </>
            )}
          </Text>
          {a.cancelled > 0 && <Text style={[s.body, s.muted]}>{plural(a.cancelled, 'pedido cancelado', 'pedidos cancelados')}: no cuenta{a.cancelled === 1 ? '' : 'n'}.</Text>}
        </View>

        {/* Cómo se calcula */}
        <View style={card} testID="charts-help">
          <View style={s.cardHeadRow}><Info size={18} color={colors.textSecondary} /><Text style={s.cardTitle}>Cómo se calcula</Text></View>
          {[
            'Cuenta como facturado solo lo entregado: los pedidos en estado «Entregado».',
            'Los importes son los mismos que en la ficha de cada pedido: productos sin IVA, su IVA y los envíos con su IVA.',
            'El mes es el de alta del pedido en la app, porque todavía no hay fecha de factura. El filtro de año usa el año del pedido (el de su referencia).',
            'Coste = coste unitario × cantidad. Beneficio bruto = venta sin IVA − coste, solo de los productos con el coste apuntado. Margen = beneficio ÷ venta sin IVA de esos productos.',
            'Por fabricante y por producto se cuentan los productos sin los envíos, porque los envíos no son de ningún fabricante.',
          ].map(t => (
            <View key={t} style={s.bullet}>
              <Text style={s.bulletDot}>•</Text>
              <Text style={[s.body, { flex: 1, marginTop: 0 }]}>{t}</Text>
            </View>
          ))}
        </View>
      </>
    );
  };

  return (
    <View style={[s.root, { backgroundColor: canvas(colors) }]}>
      <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={[content, { paddingBottom: bottomSpace }]}>
        <PageHeader title="Gráficos" subtitle="Lo facturado (pedidos entregados): por mes, referencia de pedido, fabricante y producto" />
        {body()}
      </ScrollView>
    </View>
  );
}

const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1 },
    filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 16 },

    kpis: { gap: 12, marginBottom: 16 },
    kpisWide: { flexDirection: 'row', alignItems: 'stretch' },
    hero: { borderRadius: 26, padding: 22, justifyContent: 'center', minHeight: 180 },
    heroTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    heroLabel: { fontSize: 15, fontWeight: '700', color: c.onPrimary },
    heroValue: { fontSize: 44, lineHeight: 52, fontWeight: '800', color: c.onPrimary, marginTop: 8, letterSpacing: -1 },
    heroSub: { fontSize: 14, fontWeight: '600', color: c.onPrimary, marginTop: 4 },
    heroPeriod: { fontSize: 13, color: c.onPrimary, opacity: 0.8, marginTop: 2 },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    tile: { flexBasis: '45%', flexGrow: 1, minWidth: 0, borderRadius: 18, padding: 14 },
    tileIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
    tileLabel: { fontSize: 13, fontWeight: '600', color: c.textSecondary },
    tileValue: { fontSize: 22, fontWeight: '800', color: c.text, marginTop: 2, ...tabular },
    tileSub: { fontSize: 12, color: c.textSecondary, marginTop: 2 },

    notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 18, padding: 14, marginBottom: 16 },
    noticeText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.text },

    card: { borderRadius: 22, padding: 18, marginBottom: 16 },
    cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12, marginBottom: 6 },
    cardHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    cardTitle: { fontSize: 18, fontWeight: '800', color: c.text, letterSpacing: -0.3 },
    cardSub: { fontSize: 13, lineHeight: 18, color: c.textSecondary, marginTop: 2, marginBottom: 6 },
    grid: {},
    gridWide: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
    gridCell: { flex: 1, minWidth: 0 },

    readout: { marginTop: 8, marginBottom: 4 },
    readValue: { fontSize: 24, fontWeight: '800', color: c.text, ...tabular },
    readLabel: { fontSize: 13, fontWeight: '600', color: c.textSecondary, marginTop: 1 },
    readMeta: { fontSize: 12, lineHeight: 17, color: c.textSecondary, marginTop: 4 },
    hint: { fontSize: 12, color: c.textTertiary, marginTop: 4 },

    note: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 12 },
    noteText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.textSecondary },

    toggle: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', marginTop: 6 },
    toggleText: { fontSize: 14, fontWeight: '700', color: c.primary },

    body: { fontSize: 14, lineHeight: 21, color: c.text, marginTop: 6 },
    strong: { fontWeight: '800', ...tabular },
    muted: { color: c.textSecondary },
    bullet: { flexDirection: 'row', gap: 8, marginTop: 8 },
    bulletDot: { fontSize: 14, lineHeight: 21, color: c.textSecondary },
  });
