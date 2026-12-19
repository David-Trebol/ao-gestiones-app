import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { RotateCcw } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import type { ThemeColors } from '@/constants/colors';
import { formatDate } from '@/utils/calculations';
import { historyDate, type HistoryItem } from '@/hooks/useOrderHistory';

/** Versiones que se ven al abrir la ficha (el resto con «Ver cambios anteriores») */
const FIRST = 6;
/** Cambios que se ven de cada versión (el resto con «y N cambios más») */
const LINES = 5;

interface Props {
  items: HistoryItem[];
  createdAt: string;
  loading: boolean;
  error?: string | null;
  /** Abre el editor con el pedido como estaba antes de ese cambio (no guarda nada por sí solo) */
  onRestore: (item: HistoryItem) => void;
}

/** Historial de cambios del pedido: quién, cuándo y qué cambió, con «Restaurar» en cada versión */
export default function HistoryList({ items, createdAt, loading, error, onRestore }: Props) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  if (loading) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="small" color={colors.textSecondary} />
      </View>
    );
  }
  if (error) return <Text style={s.muted}>No se pudo cargar el historial: {error}</Text>;

  const shown = all ? items : items.slice(0, FIRST);
  return (
    <View style={s.list} testID="history-list">
      {items.length === 0 && (
        <Text style={s.muted}>
          Aún no hay cambios guardados. Cada vez que alguien guarde este pedido se apuntará aquí quién y cuándo, y se podrá volver a como estaba.
        </Text>
      )}
      {shown.map((h, k) => {
        const id = String(h.entry.id);
        const lines = open[id] ? h.lines : h.lines.slice(0, LINES);
        const more = h.lines.length - lines.length;
        const when = historyDate(h.entry.changed_at);
        return (
          <View key={id} style={s.entry} testID={`history-entry-${k}`}>
            <View style={s.body}>
              <View style={s.head}>
                <Text style={s.when}>{when}</Text>
                <Text style={s.who}>{h.entry.changed_by_name || 'Usuario sin nombre'}</Text>
              </View>
              {h.lines.length === 0 ? (
                <Text style={s.muted}>Sin cambios en los datos que se ven en la ficha.</Text>
              ) : (
                lines.map((l, j) => (
                  <View key={j} style={s.change} testID={`history-line-${k}-${j}`}>
                    <Text style={s.changeLabel}>{l.section === 'Pedido' || l.section === 'Total' ? l.label : `${l.section} · ${l.label}`}</Text>
                    <Text style={s.changeValue}>
                      <Text style={[s.before, l.before === '—' && { textDecorationLine: 'none' }]}>{l.before}</Text>
                      <Text style={s.arrow}>{'  →  '}</Text>
                      <Text style={s.after}>{l.after}</Text>
                    </Text>
                  </View>
                ))
              )}
              {more > 0 && (
                <Pressable onPress={() => setOpen(m => ({ ...m, [id]: true }))} style={s.moreBtn} accessibilityRole="button" testID={`history-more-${k}`}>
                  <Text style={[s.moreText, { color: colors.primary }]}>y {more} {more === 1 ? 'cambio más' : 'cambios más'}</Text>
                </Pressable>
              )}
            </View>
            <Pressable
              onPress={() => onRestore(h)}
              style={({ pressed }) => [s.restore, pressed && { opacity: 0.65 }]}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Restaurar el pedido como estaba antes del cambio del ${when}`}
              testID={`history-restore-${k}`}
            >
              <RotateCcw size={15} color={colors.primary} strokeWidth={2.4} />
              <Text style={[s.restoreText, { color: colors.primary }]}>Restaurar</Text>
            </Pressable>
          </View>
        );
      })}
      {!all && items.length > FIRST && (
        <Pressable onPress={() => setAll(true)} style={s.moreBtn} accessibilityRole="button" testID="history-all">
          <Text style={[s.moreText, { color: colors.primary }]}>Ver {items.length - FIRST} {items.length - FIRST === 1 ? 'cambio anterior' : 'cambios anteriores'}</Text>
        </Pressable>
      )}
      <Text style={[s.muted, { paddingTop: 2 }]}>Pedido creado el {formatDate(createdAt)}</Text>
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    center: { paddingVertical: 16, alignItems: 'center' },
    list: { gap: 10, paddingTop: 14 },
    muted: { fontSize: 13, color: c.textSecondary, lineHeight: 19 },
    entry: {
      flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end',
      columnGap: 12, rowGap: 2, paddingVertical: 12, paddingHorizontal: 14,
      borderRadius: 14, backgroundColor: c.surfaceAlt,
    },
    body: { flexGrow: 1, flexShrink: 1, flexBasis: 205, minWidth: 0, gap: 2 },
    head: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
    when: { fontSize: 13, color: c.textSecondary, fontVariant: ['tabular-nums'], maxWidth: '100%' },
    who: { fontSize: 13, color: c.textSecondary, maxWidth: '100%' },
    restore: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, maxWidth: '100%' },
    restoreText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
    change: { gap: 2 },
    changeLabel: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: c.text },
    changeValue: { fontSize: 14, lineHeight: 20, color: c.text },
    before: { color: c.textSecondary, textDecorationLine: 'line-through' },
    arrow: { color: c.textTertiary },
    after: { color: c.text, fontWeight: '700' },
    moreBtn: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    moreText: { fontSize: 13.5, fontWeight: '700' },
  });
}
