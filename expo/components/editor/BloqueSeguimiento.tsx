import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import DateField from '@/components/DateField';
import { zona } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useTheme } from '@/contexts/ThemeContext';
import type { OrderFormData } from '@/types';
import { formatISODate, todayISO } from '@/utils/orderFilters';
import { FormField, FormSection } from './campos';
import { comunes } from './estilos';
import { etapaDelPedido, type SetFormData } from './valores';

/** Fecha prevista, responsable y siguiente acción */
export default function BloqueSeguimiento({ formData, setFormData }: { formData: OrderFormData; setFormData: SetFormData }) {
  const { colors } = useTheme();
  const { orders } = useData();
  // Responsables: usuarios de la app + nombres ya usados en otros pedidos
  const { users, currentUser } = useAuth();
  const ownerOptions = useMemo(() => {
    const names = new Set<string>();
    if (currentUser?.displayName) names.add(currentUser.displayName);
    users.forEach(u => u.active && u.displayName && names.add(u.displayName));
    orders.forEach(o => o.owner?.trim() && names.add(o.owner.trim()));
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'es'));
  }, [users, currentUser, orders]);
  const stage = etapaDelPedido(formData);
  // abierto: ni cancelado ni entregado del todo (un pedido «Entregado parcialmente» puede ir con retraso)
  const abierto = stage.status !== 'cancelled' && !(stage.status === 'delivered' && !stage.partial);
  const expectedLate = !!formData.expected_date && formData.expected_date < todayISO() && abierto;
  const followList = [
    formData.expected_date && `Previsto ${formatISODate(formData.expected_date)}`,
    formData.owner && formData.owner,
    formData.next_action && formData.next_action,
  ].filter(Boolean) as string[];
  return (
    <FormSection
      anchor="seguimiento"
      title="Seguimiento"
      subtitle="Opcional · sirve para avisar de pedidos retrasados en el inicio"
      collapsible
      startOpen={followList.length > 0}
      summary={followList.length ? followList.join(' · ') : undefined}
    >
      <View style={[comunes.fieldRow, { flexWrap: 'wrap' }]}>
        <DateField
          label="Fecha prevista"
          value={formData.expected_date}
          onChange={d => setFormData(prev => ({ ...prev, expected_date: d }))}
          tone={expectedLate ? 'danger' : 'normal'}
          hint={expectedLate ? `Ya ha pasado (${formatISODate(formData.expected_date)}): aparecerá como retrasado.` : undefined}
        />
        <View style={{ flex: 1, minWidth: 150 }}>
          <FormField label="Responsable" value={formData.owner} onChangeText={v => setFormData(prev => ({ ...prev, owner: v }))} placeholder="Quién lo lleva" autoCapitalize="words" />
        </View>
      </View>
      {ownerOptions.length > 0 && (
        <View style={[styles.chipWrap, { marginTop: -4 }]}>
          {ownerOptions.slice(0, 6).map(n => (
            <Pressable
              key={n}
              onPress={() => setFormData(prev => ({ ...prev, owner: prev.owner === n ? '' : n }))}
              {...zona(4)}
              style={[styles.chipSmall, { backgroundColor: formData.owner === n ? colors.primarySoftAlt : colors.fill }]}
              accessibilityRole="button"
              aria-selected={formData.owner === n}
              accessibilityLabel={`Responsable: ${n}`}
            >
              <Text style={[styles.chipSmallText, { color: formData.owner === n ? colors.primaryOnTint : colors.textSecondary }]}>{n}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <FormField label="Siguiente acción" value={formData.next_action} onChangeText={v => setFormData(prev => ({ ...prev, next_action: v }))} placeholder="Ej.: confirmar fecha de envío con el fabricante" multiline={formData.next_action.length > 50} />
    </FormSection>
  );
}

const styles = StyleSheet.create({
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chipSmall: { minHeight: 36, paddingHorizontal: 13, borderRadius: 999, justifyContent: 'center' },
  chipSmallText: { fontSize: 13, fontWeight: '500' as const },
});
