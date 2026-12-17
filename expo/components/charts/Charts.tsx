import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import type { ThemeColors } from '@/constants/colors';

/**
 * Piezas de la sección Gráficos, hechas con vistas normales (sin librería de gráficos).
 * Reglas (skill dataviz): una sola serie → un solo color; barras finas con el extremo redondeado y la base recta;
 * rejilla en línea fina; cifras en tinta de texto, nunca del color de la barra; cada valor también en la tabla.
 */

/** Azul de las barras: validado para contraste (≥ 3:1) y daltonismo en claro (#2A6FB8 sobre blanco) y oscuro (#338CED sobre #0A2A37) */
export function chartPalette(isDark: boolean) {
  return {
    series: isDark ? '#338CED' : '#2A6FB8',
    /** gris de contexto («Sin fabricante asignado») */
    other: isDark ? '#5E7480' : '#A3AEB4',
    grid: isDark ? 'rgba(158, 193, 211, 0.16)' : 'rgba(0, 42, 57, 0.08)',
    axis: isDark ? 'rgba(158, 193, 211, 0.34)' : 'rgba(0, 42, 57, 0.24)',
  };
}

const web = Platform.OS === 'web';
const tabular: TextStyle = { fontVariant: ['tabular-nums'] };
const group = (n: number) => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const oneDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/** Marcas del eje: enteras hasta 10.000 y abreviadas a partir de ahí («25 mil», «1,2 M») */
export function axisNumber(n: number, top: number): string {
  const sign = n < 0 ? '−' : '';
  const a = Math.abs(n);
  if (Math.abs(top) < 10000) return sign + group(a);
  if (a >= 1e6) return `${sign}${oneDecimal.format(a / 1e6)} M`;
  if (a === 0) return '0';
  return `${sign}${oneDecimal.format(a / 1000)} mil`;
}

function niceScale(lo: number, hi: number) {
  if (lo === hi) hi = lo + 1;
  const raw = (hi - lo) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw) ?? raw;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = min; t <= max + step / 2; t += step) ticks.push(Number(t.toFixed(6)));
  return { min, max, ticks };
}

// ------------------------------------------------------------------ columnas por periodo

export interface ColumnDatum {
  key: string;
  /** etiqueta del eje («nov», «T4 26», «2026») */
  short: string;
  /** nombre completo («noviembre 2026») */
  label: string;
  value: number;
}

const AXIS_W = 52;
const TOP_PAD = 22;
const X_BAND = 26;
// Ancho mínimo por barra: si no caben, el gráfico se desplaza de lado (así ninguna etiqueta se salta)
const MIN_SLOT = 44;
// Ancho máximo por barra: con pocos periodos el gráfico ocupa solo lo que necesita (antes, una barra suelta en un gráfico enorme)
const MAX_SLOT = 120;
// Ancho de hueco a partir del cual cabe la cifra encima de la barra («12.345,67 €»)
const CAP_MIN_SLOT = 84;

export function ColumnChart({
  data,
  selected,
  onSelect,
  format,
  height = 190,
  testID,
}: {
  data: ColumnDatum[];
  selected: string | null;
  onSelect: (key: string) => void;
  format: (n: number) => string;
  height?: number;
  testID?: string;
}) {
  const { colors, isDark } = useTheme();
  const pal = chartPalette(isDark);
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [w, setW] = useState(0);
  const scrollRef = useRef<ScrollView>(null);

  const values = data.map(d => d.value);
  const { min, max, ticks } = niceScale(Math.min(0, ...values), Math.max(0, ...values));
  const top = Math.max(Math.abs(min), Math.abs(max));
  const y = (v: number) => TOP_PAD + ((max - v) / (max - min || 1)) * height;
  const zeroY = y(0);

  const plotW = Math.max(0, w - AXIS_W);
  const n = data.length;
  const scroll = n * MIN_SLOT > plotW;
  const slot = n ? (scroll ? MIN_SLOT : Math.min(MAX_SLOT, plotW / n)) : 0;
  const innerW = n * slot;
  const barW = Math.min(24, Math.max(10, slot * 0.56));
  const sel = data.find(d => d.key === selected) ? selected : null;
  const fullH = TOP_PAD + height + X_BAND;

  const plot = (
    <View style={{ width: innerW, height: fullH }}>
      {ticks.map(t => (
        <View key={t} pointerEvents="none" style={[s.grid, { top: y(t), backgroundColor: t === 0 ? pal.axis : pal.grid }]} />
      ))}
      {data.map((d, i) => {
        const on = d.key === sel;
        const h = Math.abs(y(d.value) - zeroY);
        const neg = d.value < 0;
        const left = i * slot;
        return (
          <Pressable
            key={d.key}
            onPress={() => onSelect(d.key)}
            onHoverIn={web ? () => onSelect(d.key) : undefined}
            style={[{ position: 'absolute', left, top: 0, width: slot, height: fullH }, web && ({ cursor: 'pointer' } as ViewStyle)]}
            accessibilityRole="button"
            accessibilityLabel={`${d.label}: ${format(d.value)}`}
            aria-selected={on}
            testID={testID ? `${testID}-bar-${d.key}` : undefined}
          >
            {d.value !== 0 && (
              <View
                style={[
                  s.bar,
                  {
                    left: (slot - barW) / 2,
                    width: barW,
                    top: neg ? zeroY : zeroY - Math.max(h, 2),
                    height: Math.max(h, 2),
                    backgroundColor: neg ? colors.error : pal.series,
                    opacity: sel && !on ? 0.45 : 1,
                  },
                  neg ? s.barDown : s.barUp,
                ]}
              />
            )}
            {/* Cifra encima de la barra elegida solo si cabe en su hueco (en móvil, con barras estrechas, se taparía con
                las de al lado); la cifra completa siempre está en la lectura de encima del gráfico. */}
            {on && slot >= CAP_MIN_SLOT && (
              <Text
                style={[s.capLabel, { left: 0, width: slot, top: neg ? zeroY + h + 4 : zeroY - Math.max(h, 2) - 18 }]}
              >
                {format(d.value)}
              </Text>
            )}
            <Text numberOfLines={1} style={[s.xLabel, { top: TOP_PAD + height + 6 }, on && { color: colors.text, fontWeight: '700' }]}>
              {d.short}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View onLayout={e => setW(e.nativeEvent.layout.width)} testID={testID}>
      {w > 0 && (
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: AXIS_W, height: fullH }} pointerEvents="none">
            {ticks.map(t => (
              <Text key={t} numberOfLines={1} style={[s.yLabel, { top: y(t) - 8 }]}>
                {axisNumber(t, top)}
              </Text>
            ))}
          </View>
          {scroll ? (
            <ScrollView
              ref={scrollRef}
              horizontal
              showsHorizontalScrollIndicator
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
              style={{ width: plotW }}
            >
              {plot}
            </ScrollView>
          ) : (
            plot
          )}
        </View>
      )}
      {w > 0 && scroll && (
        <Text style={s.scrollHint} testID={testID ? `${testID}-scroll-hint` : undefined}>
          No caben todos: desliza el gráfico para ver los periodos anteriores.
        </Text>
      )}
    </View>
  );
}

// ------------------------------------------------------------------ barras ordenadas

export interface RankRow {
  key: string;
  name: string;
  /** código o dato corto junto al nombre (ESP, ONS…) */
  tag?: string;
  value: number;
  /** línea de detalle bajo la barra: el resto de cifras de esa fila */
  detail?: string;
  /** en gris de contexto («Sin fabricante asignado») */
  muted?: boolean;
}

export function RankedBars({ rows, format, testID }: { rows: RankRow[]; format: (n: number) => string; testID?: string }) {
  const { colors, isDark } = useTheme();
  const pal = chartPalette(isDark);
  const s = useMemo(() => makeStyles(colors), [colors]);
  const maxAbs = Math.max(0, ...rows.map(r => Math.abs(r.value))) || 1;
  return (
    <View testID={testID}>
      {rows.map((r, i) => {
        const pct = (Math.abs(r.value) / maxAbs) * 100;
        return (
          <View key={r.key} style={[s.rankRow, i > 0 && s.rankSep]} testID={testID ? `${testID}-row-${i}` : undefined}>
            <View style={s.rankHead}>
              <Text style={s.rankName} numberOfLines={2}>
                {r.name}
                {r.tag ? <Text style={s.rankTag}>{`  ${r.tag}`}</Text> : null}
              </Text>
              <Text style={[s.rankValue, r.value < 0 && { color: colors.error }]} numberOfLines={1}>
                {format(r.value)}
              </Text>
            </View>
            <View style={s.rankTrack}>
              {r.value !== 0 && (
                <View style={[s.rankBar, { width: `${Math.max(pct, 1.5)}%`, backgroundColor: r.value < 0 ? colors.error : r.muted ? pal.other : pal.series }]} />
              )}
            </View>
            {!!r.detail && <Text style={s.rankDetail}>{r.detail}</Text>}
          </View>
        );
      })}
    </View>
  );
}

// ------------------------------------------------------------------ tabla

export interface TableColumn<T> {
  key: string;
  title: string;
  width: number;
  /** la primera columna (nombre) va a la izquierda; las cifras, a la derecha */
  text?: boolean;
  render: (row: T) => string;
  tone?: (row: T) => string | undefined;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  total,
  testID,
}: {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** fila final en negrita (totales) */
  total?: T;
  testID?: string;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [w, setW] = useState(0);
  const sum = columns.reduce((a, c) => a + c.width, 0);
  const fits = w >= sum;
  const line = (row: T, strong: boolean, key: string, idx: number) => (
    <View key={key} style={[s.tr, idx > 0 && s.trSep, strong && s.trTotal]}>
      {columns.map((c, i) => (
        <Text
          key={c.key}
          numberOfLines={c.text ? 2 : 1}
          style={[
            s.td,
            { width: c.width },
            i === 0 && fits && { flex: 1, width: undefined, minWidth: c.width },
            c.text ? null : s.tdNum,
            strong && s.tdStrong,
            c.tone ? { color: c.tone(row) ?? colors.text } : null,
          ]}
        >
          {c.render(row)}
        </Text>
      ))}
    </View>
  );
  const body = (
    <View style={fits ? { width: '100%' } : { width: sum }}>
      <View style={[s.tr, s.thRow]}>
        {columns.map((c, i) => (
          <Text key={c.key} numberOfLines={1} style={[s.th, { width: c.width }, i === 0 && fits && { flex: 1, width: undefined, minWidth: c.width }, c.text ? null : s.tdNum]}>
            {c.title}
          </Text>
        ))}
      </View>
      {rows.map((r, i) => line(r, false, rowKey(r), i))}
      {total !== undefined && line(total, true, '__total', rows.length)}
    </View>
  );
  return (
    <View onLayout={e => setW(e.nativeEvent.layout.width)} testID={testID}>
      {fits ? body : <ScrollView horizontal showsHorizontalScrollIndicator>{body}</ScrollView>}
    </View>
  );
}

// ------------------------------------------------------------------ selector segmentado

export function Segmented<K extends string | number>({
  options,
  value,
  onChange,
  testID,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={[s.segment, { backgroundColor: colors.fill }]} accessibilityRole="tablist" testID={testID}>
      {options.map(o => {
        const on = o.key === value;
        return (
          <Pressable
            key={String(o.key)}
            onPress={() => onChange(o.key)}
            style={[s.segBtn, on && [s.segOn, { backgroundColor: colors.surface }], web && ({ cursor: 'pointer' } as ViewStyle)]}
            accessibilityRole="tab"
            aria-selected={on}
            testID={testID ? `${testID}-${o.key}` : undefined}
          >
            <Text style={[s.segText, { color: on ? colors.text : colors.textSecondary }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    grid: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth > 0.5 ? StyleSheet.hairlineWidth : 1 },
    bar: { position: 'absolute' },
    barUp: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
    barDown: { borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
    scrollHint: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
    capLabel: { position: 'absolute', textAlign: 'center', fontSize: 12, fontWeight: '700', color: c.text, ...tabular },
    xLabel: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 11, color: c.textSecondary },
    yLabel: { position: 'absolute', right: 8, left: 0, textAlign: 'right', fontSize: 11, color: c.textSecondary, ...tabular },

    rankRow: { paddingVertical: 10 },
    rankSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider },
    rankHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    rankName: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '600', color: c.text },
    rankTag: { fontSize: 12, fontWeight: '600', color: c.textSecondary },
    rankValue: { fontSize: 14, fontWeight: '800', color: c.text, flexShrink: 0, ...tabular },
    rankTrack: { height: 10, marginTop: 6 },
    rankBar: { height: 10, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
    rankDetail: { marginTop: 6, fontSize: 12, lineHeight: 17, color: c.textSecondary },

    tr: { flexDirection: 'row', alignItems: 'center', minHeight: 38, paddingVertical: 6 },
    trSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider },
    trTotal: { borderTopWidth: 1, borderTopColor: c.divider },
    thRow: { minHeight: 32, borderBottomWidth: 1, borderBottomColor: c.divider },
    th: { fontSize: 11, fontWeight: '700', color: c.textSecondary, textTransform: 'uppercase', letterSpacing: 0.3, paddingHorizontal: 8 },
    td: { fontSize: 13, color: c.text, paddingHorizontal: 8 },
    tdNum: { textAlign: 'right', ...tabular },
    tdStrong: { fontWeight: '800' },

    segment: { flexDirection: 'row', borderRadius: 10, padding: 2, gap: 2, alignSelf: 'flex-start', maxWidth: '100%' },
    segBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexShrink: 1 },
    segOn: { ...(web ? ({ boxShadow: '0 1px 3px rgba(0,0,0,0.12)' } as object) : { elevation: 1 }) },
    segText: { fontSize: 13, fontWeight: '600' },
  });
