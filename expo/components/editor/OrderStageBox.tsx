import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { STATUS_ICONS, statusConfig } from '@/components/StatusBadge';
import { STATUS_TINT } from '@/components/home/OrdersDashboard';
import { stageCountText, stageLabel, type OrderStage } from '@/utils/orderStatus';

/**
 * Estado del pedido en el editor: solo se ve, porque lo dicen sus productos (`utils/orderStatus.ts`).
 * Lo único que se elige aquí es cancelar el pedido o quitar la cancelación.
 */
export default function OrderStageBox({ stage, onToggleCancel }: { stage: OrderStage; onToggleCancel: () => void }) {
  const { colors } = useTheme();
  const cancelled = stage.status === 'cancelled';
  const Icon = STATUS_ICONS[stage.status];
  const tint = cancelled ? '#D70015' : STATUS_TINT[stage.status];
  const text = colors[statusConfig[stage.status].textKey];
  const count = stageCountText(stage);
  return (
    <View style={[s.box, { backgroundColor: colors.fill }]} testID="order-stage-box">
      <View style={s.head}>
        <View style={[s.icon, stage.partial ? { backgroundColor: colors.surface, borderWidth: 2, borderColor: tint } : { backgroundColor: tint }]}>
          <Icon size={16} color={stage.partial ? tint : stage.status === 'processing' ? '#3D2C00' : '#FFFFFF'} strokeWidth={2.6} />
        </View>
        <View style={s.texts}>
          <Text style={[s.label, { color: text }]} testID="order-stage-label">{stageLabel(stage)}</Text>
          {!!count && <Text style={[s.count, { color: colors.textSecondary }]}>{count}</Text>}
        </View>
      </View>
      <Text style={[s.hint, { color: colors.textSecondary }]}>
        {cancelled
          ? 'No cuenta en la facturación. Al quitar la cancelación, vuelve el estado que dicen sus productos.'
          : 'Se calcula solo con el estado de cada producto: se cambia en «Productos», uno a uno o con «Estado de todos».'}
      </Text>
      <Pressable
        onPress={onToggleCancel}
        style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
          s.btn,
          { borderColor: cancelled ? colors.border : colors.errorBorder, backgroundColor: hovered ? (cancelled ? colors.surface : colors.errorBg) : 'transparent' },
        ]}
        accessibilityRole="button"
        testID="order-cancel-toggle"
      >
        <Text style={[s.btnText, { color: cancelled ? colors.text : colors.error }]}>{cancelled ? 'Quitar la cancelación' : 'Cancelar pedido'}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderRadius: 16, padding: 12, gap: 10, marginBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, minWidth: 0 },
  label: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  count: { fontSize: 13, fontWeight: '600', marginTop: 1 },
  hint: { fontSize: 12.5, lineHeight: 17 },
  btn: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1 },
  btnText: { fontSize: 13.5, fontWeight: '700' },
});
