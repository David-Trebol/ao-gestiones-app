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
  const { colors, isDark } = useTheme();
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
    <View testID="history-list">
      {items.length === 0 && (
        <Text style={[s.muted, { marginBottom: 12 }]}>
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
            <View style={s.rail}>
              <View style={[s.dot, { backgroundColor: k === 0 ? colors.primary : colors.textTertiary }]} />
              <View style={[s.line, { backgroundColor: colors.divider }]} />
            </View>
            <View style={s.body}>
              <View style={s.head}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.when}>{when}</Text>
                  <Text style={s.who} numberOfLines={1}>{h.entry.changed_by_name || 'Usuario sin nombre'}</Text>
                </View>
                <Pressable
                  onPress={() => onRestore(h)}
                  style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [s.restore, { backgroundColor: hovered || pressed ? colors.primarySoftAlt : colors.primarySoft }]}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`Restaurar el pedido como estaba antes del cambio del ${when}`}
                  testID={`history-restore-${k}`}
                >
                  <RotateCcw size={14} color={colors.primary} strokeWidth={2.4} />
                  <Text style={[s.restoreText, { color: colors.primary }]}>Restaurar</Text>
                </Pressable>
              </View>
              {h.lines.length === 0 ? (
                <Text style={s.muted}>Sin cambios en los datos que se ven en la ficha.</Text>
              ) : (
                lines.map((l, j) => (
                  <View key={j} style={[s.change, { backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,42,57,0.035)' }]} testID={`history-line-${k}-${j}`}>
                    <Text style={s.changeLabel} numberOfLines={2}>{l.section === 'Pedido' || l.section === 'Total' ? l.label : `${l.section} · ${l.label}`}</Text>
                    <Text style={s.changeValue} numberOfLines={4}>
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
          </View>
        );
      })}
      {!all && items.length > FIRST && (
        <Pressable onPress={() => setAll(true)} style={[s.moreBtn, { marginLeft: 26, marginBottom: 10 }]} accessibilityRole="button" testID="history-all">
          <Text style={[s.moreText, { color: colors.primary }]}>Ver {items.length - FIRST} {items.length - FIRST === 1 ? 'cambio anterior' : 'cambios anteriores'}</Text>
        </Pressable>
      )}
      <View style={s.entry}>
        <View style={s.rail}>
          <View style={[s.dot, { backgroundColor: colors.border }]} />
        </View>
        <Text style={[s.muted, { paddingTop: 1 }]}>Pedido creado el {formatDate(createdAt)}</Text>
      </View>
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    center: { paddingVertical: 16, alignItems: 'center' },
    muted: { fontSize: 13.5, color: c.textSecondary, lineHeight: 19 },
    entry: { flexDirection: 'row', gap: 12 },
    rail: { width: 14, alignItems: 'center' },
    dot: { width: 12, height: 12, borderRadius: 6, marginTop: 4 },
    line: { flex: 1, width: 2, marginTop: 4, marginBottom: -2, borderRadius: 1 },
    body: { flex: 1, minWidth: 0, gap: 6, paddingBottom: 18 },
    head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    when: { fontSize: 14.5, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    who: { fontSize: 13, color: c.textSecondary, marginTop: 1 },
    restore: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, paddingHorizontal: 11, borderRadius: 999 },
    restoreText: { fontSize: 13.5, fontWeight: '700' },
    change: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, gap: 2 },
    changeLabel: { fontSize: 12.5, fontWeight: '700', color: c.textSecondary },
    changeValue: { fontSize: 14, lineHeight: 20, color: c.text },
    before: { color: c.textSecondary, textDecorationLine: 'line-through' },
    arrow: { color: c.textTertiary },
    after: { color: c.text, fontWeight: '700' },
    moreBtn: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
    moreText: { fontSize: 13.5, fontWeight: '700' },
  });
}
