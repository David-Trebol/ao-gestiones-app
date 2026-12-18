import React, { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Copy } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { cardShadow } from '@/constants/theme';
import { enter, fx } from '@/constants/motion';
import { STATUS_DOT, STATUS_ORDER, statusConfig } from '@/components/StatusBadge';
import { formatCurrency, formatDate } from '@/utils/calculations';
import type { Order } from '@/types';
import { orderStage } from '@/utils/orderStatus';

interface Props {
  /** «year»: el año en grande; «manufacturer»: código en un cuadrado gris y el nombre */
  kind: 'year' | 'manufacturer';
  title: string;
  code?: string;
  orders: Order[];
  /** Dato extra para años (p. ej. «3 fabricantes») */
  extraLabel?: string;
  extraValue?: string;
  onPress: () => void;
  onDuplicate?: () => void;
  testID?: string;
}

/**
 * Carpeta de la vista «Por año y referencia»: muestra de un vistazo cuántos pedidos hay, cómo se reparten por estado
 * (barra con el color de cada estado) y el importe sin cancelados. «Duplicar» va encima, en la esquina.
 */
export default function FolderTile({ kind, title, code, orders, extraLabel, extraValue, onPress, onDuplicate, testID }: Props) {
  const { colors, isDark } = useTheme();
  const stats = useMemo(() => {
    const counts = Object.fromEntries(STATUS_ORDER.map(s => [s, 0])) as Record<(typeof STATUS_ORDER)[number], number>;
    let amount = 0;
    let last = '';
    for (const o of orders) {
      counts[orderStage(o).status] += 1;
      if (o.status !== 'cancelled') amount += o.total_with_vat;
      if (o.created_at > last) last = o.created_at;
    }
    return { counts, amount, last };
  }, [orders]);
  const n = orders.length;
  const web = Platform.OS === 'web';
  const tone = isDark ? 'dark' : 'light';

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${title}${code && kind === 'manufacturer' ? `, código ${code}` : ''}, ${n} pedido${n === 1 ? '' : 's'}, importe ${formatCurrency(stats.amount)}`}
        style={({ pressed }: { pressed: boolean; hovered?: boolean }) => [
          styles.card,
          { backgroundColor: colors.surface },
          cardShadow(isDark),
          pressed && { transform: [{ scale: 0.98 }] },
          web && ({ cursor: 'pointer' } as ViewStyle),
        ]}
        {...fx('lift')}
      >
        {kind === 'year' ? (
          <Text style={[styles.year, { color: colors.text }, onDuplicate && { paddingRight: 44 }]} accessibilityRole="header">
            {title}
          </Text>
        ) : (
          <View style={[styles.mfHead, onDuplicate && { paddingRight: 44 }]}>
            <View style={[styles.codeTile, { backgroundColor: colors.fill }]}>
              <Text style={[styles.codeText, { color: colors.text }]} numberOfLines={1}>
                {(code || title).slice(0, 4)}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.mfName, { color: colors.text }]} numberOfLines={2} accessibilityRole="header">
                {title}
              </Text>
              {!!code && <Text style={[styles.small, { color: colors.textSecondary }]}>Código {code}</Text>}
            </View>
          </View>
        )}

        {/* Reparto por estado: una barra con el color de cada estado y la cifra de cada uno con pedidos */}
        <View style={[styles.bar, { backgroundColor: colors.fill }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {n > 0 &&
            STATUS_ORDER.filter(s => stats.counts[s] > 0).map(s => (
              <View key={s} style={[{ flex: stats.counts[s], backgroundColor: STATUS_DOT[s][tone] }, enter(0, 'grow', { base: 200 })]} />
            ))}
        </View>
        <View style={styles.legend}>
          {n === 0 ? (
            <Text style={[styles.small, { color: colors.textSecondary }]}>Sin pedidos todavía</Text>
          ) : (
            STATUS_ORDER.filter(s => stats.counts[s] > 0).map(s => (
              <View key={s} style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: STATUS_DOT[s][tone] }]} />
                <Text style={[styles.small, { color: colors.textSecondary }]}>
                  {stats.counts[s]} {statusConfig[s].label.toLowerCase()}
                </Text>
              </View>
            ))
          )}
        </View>

        <View style={[styles.stats, { borderTopColor: colors.divider }]}>
          <View style={[styles.stat, { width: 64 }]}>
            <Text style={[styles.statValue, { color: colors.text }]}>{n}</Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Pedidos</Text>
          </View>
          <View style={[styles.stat, { flex: 1 }]}>
            <Text style={[styles.statValue, { color: colors.text }]} numberOfLines={1}>
              {extraValue ?? (stats.last ? formatDate(stats.last) : '—')}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{extraLabel ?? 'Último pedido'}</Text>
          </View>
          <View style={[styles.stat, { flexShrink: 0, maxWidth: '55%', alignItems: 'flex-end' }]}>
            <Text style={[styles.statValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatCurrency(stats.amount)}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Importe</Text>
          </View>
        </View>
      </Pressable>
      {onDuplicate && (
        <Pressable
          onPress={onDuplicate}
          accessibilityRole="button"
          accessibilityLabel={`Duplicar ${title}`}
          style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
            styles.dup,
            { top: kind === 'year' ? 18 : 12, backgroundColor: hovered || pressed ? colors.fill : isDark ? 'rgba(118,118,128,0.14)' : 'rgba(118,118,128,0.07)' },
            pressed && { transform: [{ scale: 0.94 }] },
            web && ({ cursor: 'pointer', transitionProperty: 'background-color, transform', transitionDuration: '200ms' } as ViewStyle),
          ]}
        >
          <Copy size={18} color={colors.text} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', flex: 1 },
  card: { flex: 1, borderRadius: 22, padding: 20, gap: 12 },
  year: { fontSize: 40, lineHeight: 44, fontWeight: '700', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  mfHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  codeTile: { minWidth: 52, height: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  codeText: { fontSize: 15, fontWeight: '700', letterSpacing: 0.3 },
  mfName: { fontSize: 18, lineHeight: 22, fontWeight: '600', letterSpacing: -0.35 },
  dup: { position: 'absolute', right: 12, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', gap: 3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, minHeight: 18 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  small: { fontSize: 13 },
  // columnas fijas (Pedidos 64 px, la del medio flexible, Importe a la derecha): mismas posiciones en todas las tarjetas
  stats: { flexDirection: 'row', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, marginTop: 'auto' },
  stat: { minWidth: 0, gap: 2 },
  statLabel: { fontSize: 13 },
  statValue: { fontSize: 16, lineHeight: 19, fontWeight: '600', letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
});
