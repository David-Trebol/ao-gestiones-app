import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LightColors as StaticColors } from '@/constants/colors';
import { panel } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { formatCurrency } from '@/utils/calculations';
import { formFieldStyles } from './campos';
import { comunes } from './estilos';
import type { totalesDelPedido } from './valores';

/** Total del pedido por partes. En ordenador lleva debajo el botón de guardar (`children`). */
export default function ResumenTotal({ totals, shippingCost, children }: { totals: ReturnType<typeof totalesDelPedido>; shippingCost: number; children?: React.ReactNode }) {
  const { colors, isDark } = useTheme();
  return (
    <View style={[styles.totalsCard, panel(colors, isDark)]}>
      <View style={styles.totalsHead}>
        <Text style={[formFieldStyles.sectionTitle, { color: colors.text, flex: 1 }]} accessibilityRole="header">Resumen</Text>
        <Text style={[comunes.calcTag, { color: colors.textSecondary, backgroundColor: colors.fill }]}>Calculado</Text>
      </View>
      <View style={styles.totalRow}>
        <Text style={[styles.totalsLabel, { color: colors.textSecondary }]}>Productos (sin IVA)</Text>
        <Text style={[styles.totalsValue, { color: colors.text }]}>{formatCurrency(totals.totalExVat)}</Text>
      </View>
      <View style={styles.totalRow}>
        <Text style={[styles.totalsLabel, { color: colors.textSecondary }]}>IVA de los productos</Text>
        <Text style={[styles.totalsValue, { color: colors.text }]}>{formatCurrency(totals.totalVat)}</Text>
      </View>
      <View style={styles.totalRow}>
        <Text style={[styles.totalsLabel, { color: colors.textSecondary }]}>Gastos de envío (con IVA)</Text>
        <Text style={[styles.totalsValue, { color: colors.text }]}>{formatCurrency(totals.shippingTotal)}</Text>
      </View>
      <View style={styles.totalRow}>
        <Text style={[styles.totalsLabel, { color: colors.textSecondary }]}>Envío extra</Text>
        <Text style={[styles.totalsValue, { color: colors.text }]}>{formatCurrency(shippingCost)}</Text>
      </View>
      <View style={[styles.grandRow, { backgroundColor: colors.fill }]}>
        <Text style={[styles.grandTotalLabel, { color: colors.text }]}>Total</Text>
        <Text style={[styles.grandTotalValue, { color: colors.text }]}>{formatCurrency(totals.grandTotal)}</Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  totalsCard: {
    backgroundColor: StaticColors.surface,
    borderRadius: 22,
    padding: 18,
    paddingTop: 14,
    marginBottom: 16,
    borderWidth: 0,
    borderColor: StaticColors.borderLight,
    shadowColor: StaticColors.cardShadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 16,
    elevation: 2,
  },
  totalsHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30, marginBottom: 6 },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  totalsLabel: { fontSize: 15,
    color: StaticColors.textSecondary,
    fontWeight: '500' as const,
  },
  totalsValue: { fontSize: 16, fontWeight: '500' as const, fontVariant: ['tabular-nums'],
    color: StaticColors.text,
  },
  grandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginTop: 6 },
  grandTotalLabel: {
    fontSize: 17,
    fontWeight: '700' as const,
    color: StaticColors.text,
  },
  grandTotalValue: { fontSize: 28, fontWeight: '700' as const, color: StaticColors.primary, letterSpacing: -0.8, fontVariant: ['tabular-nums'],
  },
});
