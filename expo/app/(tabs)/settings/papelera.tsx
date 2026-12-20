import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAbrirDesde } from '@/components/home/Ruta';
import { RotateCcw, Trash2 } from '@/components/icons';
import { usePageLayout } from '@/components/Page';
import { TintChip } from '@/components/AppNav';
import { SystemTint } from '@/constants/colors';
import { canvas, cardShadow } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { useDeletedOrders, type DeletedOrder } from '@/hooks/useDeletedOrders';
import { historyDate } from '@/hooks/useOrderHistory';
import { formatCurrency } from '@/utils/calculations';
import { orderRefLabel } from '@/utils/references';

/**
 * Papelera de pedidos: los pedidos borrados, con todos sus datos, para recuperarlos.
 * Al recuperar, el pedido vuelve a la lista tal y como estaba al borrarlo (mismo id, archivos e historial).
 */
export default function TrashScreen() {
  const { colors, isDark } = useTheme();
  const abrirDesdePapelera = useAbrirDesde('papelera');
  const { orders, restoreDeletedOrder } = useData();
  const { content, bottomSpace, pad } = usePageLayout();
  const liveIds = useMemo(() => new Set(orders.map(o => o.id)), [orders]);
  const { items, isPending, isError, error, refetch } = useDeletedOrders(liveIds);
  const [busy, setBusy] = useState<string | null>(null);

  const restore = useCallback((d: DeletedOrder) => {
    const label = orderRefLabel(d.order);
    Alert.alert(`¿Recuperar el pedido ${label}?`, 'Vuelve a la lista de pedidos tal y como estaba al eliminarlo, con sus archivos y su historial de cambios.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Recuperar',
        onPress: async () => {
          setBusy(d.order.id);
          try {
            const { order, newReference } = await restoreDeletedOrder(d.order);
            const note = newReference
              ? `Su referencia ${d.order.reference_number} ya la usaba otro pedido, así que ahora es ${order.reference_number}.`
              : 'Ya está otra vez en la lista de pedidos.';
            Alert.alert('Pedido recuperado', note, [
              { text: 'Seguir aquí', style: 'cancel' },
              { text: 'Ver el pedido', onPress: () => abrirDesdePapelera(`/order-detail?orderId=${encodeURIComponent(order.id)}`) },
            ]);
          } catch (e) {
            Alert.alert('No se pudo recuperar', (e as Error).message);
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }, [restoreDeletedOrder, abrirDesdePapelera]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: canvas(colors) }} contentContainerStyle={[content, { paddingTop: pad, paddingBottom: bottomSpace }]}>
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        Cuando se elimina un pedido, se guarda aquí con todos sus datos. Al recuperarlo vuelve a la lista tal y como estaba, con sus archivos y su historial de cambios.
      </Text>

      {isPending ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : isError ? (
        <View style={[styles.card, { backgroundColor: colors.surface }, cardShadow(isDark)]}>
          <Text style={[styles.title, { color: colors.text }]}>No se pudo abrir la papelera</Text>
          <Text style={[styles.detail, { color: colors.textSecondary }]}>{(error as Error)?.message}</Text>
          <Pressable onPress={() => void refetch()} style={[styles.btn, { backgroundColor: colors.primarySoft, alignSelf: 'flex-start', marginTop: 12 }]} accessibilityRole="button">
            <Text style={[styles.btnText, { color: colors.primary }]}>Reintentar</Text>
          </Pressable>
        </View>
      ) : items.length === 0 ? (
        <View style={[styles.card, styles.empty, { backgroundColor: colors.surface }, cardShadow(isDark)]} testID="trash-empty">
          <TintChip Icon={Trash2} tint={SystemTint.gray} size={36} />
          <Text style={[styles.title, { color: colors.text, textAlign: 'center' }]}>La papelera está vacía</Text>
          <Text style={[styles.detail, { color: colors.textSecondary, textAlign: 'center' }]}>Cuando se elimine un pedido, aparecerá aquí para poder recuperarlo.</Text>
        </View>
      ) : (
        <View style={[styles.list, { backgroundColor: colors.surface }, cardShadow(isDark)]}>
          {items.map((d, i) => {
            const o = d.order;
            const working = busy === o.id;
            return (
              <View key={d.historyId} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]} testID={`trash-row-${o.id}`}>
                <View style={styles.rowText}>
                  <View style={styles.rowTop}>
                    <Text style={[styles.ref, { color: colors.text }]} numberOfLines={1}>{orderRefLabel(o)}</Text>
                    <Text style={[styles.amount, { color: colors.text }]}>{formatCurrency(o.total_with_vat)}</Text>
                  </View>
                  <Text style={[styles.company, { color: colors.text }]} numberOfLines={1}>{o.customer?.nombre_empresa?.trim() || 'Sin empresa'}</Text>
                  <Text style={[styles.detail, { color: colors.textSecondary }]}>
                    Eliminado el {historyDate(d.deletedAt)}{d.deletedBy ? ` por ${d.deletedBy}` : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => restore(d)}
                  disabled={!!busy}
                  style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.btn, { backgroundColor: hovered ? colors.primarySoftAlt : colors.primarySoft, opacity: busy && !working ? 0.5 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Recuperar el pedido ${orderRefLabel(o)}`}
                  testID={`trash-restore-${o.id}`}
                >
                  {working ? <ActivityIndicator size="small" color={colors.primary} /> : <RotateCcw size={16} color={colors.primary} />}
                  <Text style={[styles.btnText, { color: colors.primary }]}>{working ? 'Recuperando…' : 'Recuperar'}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
      {items.length > 0 && (
        <Text style={[styles.footer, { color: colors.textSecondary }]}>
          {items.length === 1 ? '1 pedido eliminado.' : `${items.length} pedidos eliminados.`} Los pedidos no se borran nunca de la papelera.
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 14, lineHeight: 20, marginBottom: 16, maxWidth: 720 },
  center: { paddingVertical: 48, alignItems: 'center' },
  card: { borderRadius: 14, padding: 18, gap: 6 },
  empty: { alignItems: 'center', paddingVertical: 32 },
  list: { borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, flexWrap: 'wrap' },
  rowText: { flex: 1, minWidth: 200, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: 10, justifyContent: 'space-between' },
  ref: { fontSize: 16, fontWeight: '700', letterSpacing: -0.2, flexShrink: 1 },
  amount: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  company: { fontSize: 14 },
  title: { fontSize: 17, fontWeight: '700' },
  detail: { fontSize: 13, lineHeight: 18 },
  footer: { fontSize: 13, lineHeight: 18, marginTop: 8, paddingHorizontal: 4 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: 12, justifyContent: 'center' },
  btnText: { fontSize: 15, fontWeight: '600' },
});
