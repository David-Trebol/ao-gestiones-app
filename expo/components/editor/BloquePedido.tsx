import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown } from '@/components/icons';
import ManualRefField from '@/components/ManualRefField';
import SelectSheet from '@/components/SelectSheet';
import { LightColors as StaticColors } from '@/constants/colors';
import { useData } from '@/contexts/DataContext';
import { useTheme } from '@/contexts/ThemeContext';
import type { OrderFormData } from '@/types';
import { manualRefOwner, nextManualRef, orderRefLabel } from '@/utils/references';
import { FormSection, NumberFormField } from './campos';
import { comunes } from './estilos';
import OrderStageBox from './OrderStageBox';
import { etapaDelPedido, type SetFormData } from './valores';

interface Props {
  formData: OrderFormData;
  setFormData: SetFormData;
  /** Id del pedido que se edita (nada en uno nuevo) */
  editingId?: string;
  onToggleCancel: () => void;
  err: (campo: string) => string | undefined;
  /** Lista para elegir la referencia de pedido */
  mfSheetOpen: boolean;
  setMfSheetOpen: (v: boolean) => void;
}

/** Referencia de pedido, año, número propio y estado */
export default function BloquePedido({ formData, setFormData, editingId, onToggleCancel, err, mfSheetOpen, setMfSheetOpen }: Props) {
  const { colors } = useTheme();
  const { orders, manufacturers } = useData();
  const elegida = manufacturers.find(m => m.id === formData.manufacturer_id);
  const refCode = elegida?.code ?? '';
  const refSuggestion = useMemo(() => nextManualRef(orders, refCode, editingId), [orders, refCode, editingId]);
  const refDuplicate = useMemo(() => {
    const o = manualRefOwner(orders, formData.custom_reference, refCode, editingId);
    return o ? `${orderRefLabel(o)} ya existe (pedido de ${o.customer?.nombre_empresa || 'otro cliente'}). Revisa el número antes de guardar.` : null;
  }, [orders, formData.custom_reference, refCode, editingId]);
  return (
    <>
      <FormSection anchor="pedido" title="Pedido" subtitle="Referencia, año y estado">
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
          Referencia de pedido <Text style={{ color: colors.error }}>*</Text>
        </Text>
        {manufacturers.length === 0 ? (
          <Text style={[comunes.help, { color: colors.textSecondary, marginBottom: 14 }]}>No hay referencias de pedido: créalas en «Referencias de pedido».</Text>
        ) : (
          <Pressable
            onPress={() => setMfSheetOpen(true)}
            style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
              styles.selectField,
              { backgroundColor: colors.fill, borderColor: err('manufacturer') ? colors.error : 'transparent' },
              hovered && { opacity: 0.85 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Referencia de pedido: ${elegida ? elegida.name : 'sin elegir'}. Cambiar`}
            testID="manufacturer-select"
          >
            <Text style={[styles.selectText, { color: elegida ? colors.text : colors.textTertiary }]} numberOfLines={1}>
              {elegida ? `${elegida.name} (${elegida.code})` : 'Seleccionar referencia'}
            </Text>
            <ChevronDown size={18} color={colors.textSecondary} />
          </Pressable>
        )}
        {!!err('manufacturer') && <Text style={[styles.errorText, { color: colors.error }]}>{err('manufacturer')}</Text>}

        <View style={[comunes.fieldRow, { flexWrap: 'wrap', columnGap: 12, rowGap: 0 }]}>
          <View style={styles.yearField}>
            <NumberFormField label="Año" required value={formData.year} onChangeValue={(n) => setFormData(prev => ({ ...prev, year: n }))} integer half error={err('year')} />
          </View>
          <ManualRefField
            code={refCode}
            year={formData.year}
            value={formData.custom_reference}
            onChange={(v) => setFormData(prev => ({ ...prev, custom_reference: v }))}
            suggestion={refSuggestion}
            duplicateOf={refDuplicate}
            style={styles.refField}
          />
        </View>
        <Text style={[comunes.help, { color: colors.textSecondary, marginTop: -6, marginBottom: 12 }]}>
          {refCode ? `Vuestra referencia: ${refCode}- y el número. El año va aparte. Si la dejas vacía, se usa la automática (${refCode}-${formData.year}-…).` : 'Elige la referencia de pedido para numerar el pedido.'}
        </Text>

        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Estado</Text>
        <OrderStageBox stage={etapaDelPedido(formData)} onToggleCancel={onToggleCancel} />
      </FormSection>
      <SelectSheet
        visible={mfSheetOpen}
        title="Referencia de pedido"
        options={manufacturers.map(m => ({ value: m.id, label: `${m.name} (${m.code})` }))}
        selected={elegida?.id}
        onSelect={id => setFormData(prev => ({ ...prev, manufacturer_id: id }))}
        onClose={() => setMfSheetOpen(false)}
        searchable={manufacturers.length > 5}
        searchPlaceholder="Buscar por nombre o código"
      />
    </>
  );
}

const styles = StyleSheet.create({
  fieldLabel: { fontSize: 13, fontWeight: '500' as const, color: StaticColors.textSecondary, marginBottom: 8,
  },
  errorText: { fontSize: 12, marginTop: -8, marginBottom: 12 },
  yearField: { flexBasis: 84, flexGrow: 1, minWidth: 84, maxWidth: 160, flexDirection: 'row' },
  refField: { flexGrow: 1, flexBasis: 170, minWidth: 170, marginBottom: 12 },
  selectField: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 10, borderWidth: 1.5, paddingHorizontal: 12, marginBottom: 14 },
  selectText: { flex: 1, minWidth: 0, fontSize: 16, letterSpacing: -0.2 },
});
