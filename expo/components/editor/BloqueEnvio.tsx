import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Plus, Trash2 } from '@/components/icons';
import { LightColors as StaticColors } from '@/constants/colors';
import { zona } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import type { OrderFormData } from '@/types';
import { calculateShippingTotals, formatCurrency } from '@/utils/calculations';
import { FieldGrid, FormField, FormSection, NumberFormField } from './campos';
import { comunes } from './estilos';
import type { Lineas } from './useLineas';
import type { SetFormData } from './valores';

/** Gastos de envío (con su IVA) y envío extra (importe fijo) */
export default function BloqueEnvio({ formData, setFormData, lineas }: { formData: OrderFormData; setFormData: SetFormData; lineas: Lineas }) {
  const { colors } = useTheme();
  return (
    <FormSection
      anchor="envio"
      title="Envío"
      subtitle="«Gastos de envío» son líneas de portes con su IVA. «Envío extra» es un importe fijo que se suma tal cual al total, sin añadirle IVA."
      action={
        <Pressable {...zona(5)} style={[comunes.addBtn, { backgroundColor: colors.primarySoft }]} onPress={lineas.addShippingItem} accessibilityRole="button" accessibilityLabel="Añadir gasto de envío">
          <Plus size={14} color={colors.primary} />
          <Text style={[comunes.addBtnText, { color: colors.primaryOnTint }]}>Añadir gasto</Text>
        </Pressable>
      }
    >
      {formData.shipping_items.length === 0 && <Text style={[styles.emptyText, { color: colors.textTertiary }]}>Sin gastos de envío</Text>}
      {formData.shipping_items.map((sh, index) => {
        const st = calculateShippingTotals(sh);
        return (
          <View key={index} style={[comunes.itemCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <View style={comunes.itemHeader}>
              <Text style={[comunes.itemTitle, { color: colors.textSecondary }]}>Gasto de envío {index + 1}</Text>
              <Pressable onPress={() => lineas.removeShippingItem(index)} {...zona(7, 7)} style={[comunes.deleteBtn, { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar gasto de envío ${index + 1}`}>
                <Trash2 size={14} color={colors.error} />
              </Pressable>
            </View>
            <FormField label="Descripción" value={sh.description} onChangeText={(v) => lineas.updateShippingItem(index, 'description', v)} placeholder="Ej.: Transporte urgente" />
            <FieldGrid style={comunes.fieldGrid}>
              <NumberFormField label="Cantidad" value={sh.quantity} onChangeValue={(n) => lineas.updateShippingItem(index, 'quantity', n)} integer emptyValue={1} grid />
              <NumberFormField label="Coste unit. (sin IVA)" value={sh.costo_unitario} onChangeValue={(n) => lineas.updateShippingItem(index, 'costo_unitario', n)} grid />
              <NumberFormField label="IVA %" value={sh.vat_percentage} onChangeValue={(n) => lineas.updateShippingItem(index, 'vat_percentage', n)} grid />
            </FieldGrid>
            <View style={[comunes.calcRow, { borderTopColor: colors.divider }]}>
              <Text style={[comunes.calcTag, { color: colors.textSecondary, backgroundColor: colors.fill }]}>Calculado</Text>
              <Text style={[comunes.calcText, { color: colors.textSecondary }]}>Con IVA <Text style={{ color: colors.text, fontWeight: '600' }}>{formatCurrency(st.valor_con_iva)}</Text></Text>
            </View>
          </View>
        );
      })}
      <View style={[comunes.fieldRow, { marginTop: 8 }]}>
        <NumberFormField label="Envío extra (€, importe fijo)" value={formData.shipping_cost} onChangeValue={(n) => setFormData(prev => ({ ...prev, shipping_cost: n }))} half />
        <View style={{ flex: 1 }} />
      </View>
    </FormSection>
  );
}

const styles = StyleSheet.create({
  emptyText: {
    fontSize: 14,
    color: StaticColors.textTertiary,
    fontStyle: 'italic' as const,
    textAlign: 'center' as const,
    paddingVertical: 16,
  },
});
