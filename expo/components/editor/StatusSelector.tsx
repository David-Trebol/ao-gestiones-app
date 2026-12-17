import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { STATUS_ICONS } from '@/components/StatusBadge';
import { STATUS_TINT } from '@/components/home/OrdersDashboard';
import type { OrderStatus } from '@/types';

/** Ancho de «Procesando», la etiqueta más larga, por cada píxel de letra (Figtree 600) */
const LONGEST_PER_PX = 5.36;
const PAD = 3;
const GAP = 2;

/**
 * Estado del pedido: un selector agrupado con las 5 opciones del mismo ancho (antes eran botones sueltos
 * que en el móvil quedaban en dos filas desiguales). En una fila si caben con letra de 10,5 px o más;
 * si no (móviles de 320 px), en dos filas (3 + 2) que ocupan todo el ancho.
 */
export default function StatusSelector({ options, selected, onSelect }: { options: { value: OrderStatus; label: string }[]; selected: number; onSelect: (i: number) => void }) {
  const { colors } = useTheme();
  const [w, setW] = useState(0);
  const n = options.length;
  const segW = w > 0 ? (w - PAD * 2 - GAP * (n - 1)) / n : 0;
  const fit = segW > 0 ? Math.floor(((segW - 2) / LONGEST_PER_PX) * 2) / 2 : 11;
  const twoRows = w > 0 && fit < 10.5;
  const wide = !twoRows && segW >= 128; // ordenador: icono y nombre en la misma línea
  const font = twoRows ? 12.5 : Math.min(14, fit);
  const third = (w - PAD * 2 - GAP * 2) / 3;
  const half = (w - PAD * 2 - GAP) / 2;
  return (
    <View
      style={[styles.group, { backgroundColor: colors.fill }]}
      onLayout={e => setW(Math.round(e.nativeEvent.layout.width))}
      accessibilityRole="radiogroup"
      accessibilityLabel="Estado"
      testID="status-selector"
    >
      {options.map((st, i) => {
        const on = selected === i;
        const tint = STATUS_TINT[st.value];
        // Elegido: su color con texto azul oscuro; «Cancelado», rojo oscuro con texto blanco (como los contadores de Pedidos)
        const bg = st.value === 'cancelled' ? '#D70015' : tint;
        const fg = st.value === 'cancelled' ? '#FFFFFF' : colors.onPrimary;
        const Icon = STATUS_ICONS[st.value];
        return (
          <Pressable
            key={st.value}
            onPress={() => onSelect(i)}
            style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
              styles.seg,
              wide && styles.segWide,
              twoRows && { flexGrow: 0, flexBasis: 'auto' as unknown as number, width: i < 3 ? third : half },
              on ? { backgroundColor: bg } : hovered ? { backgroundColor: colors.surface } : null,
              Platform.OS === 'web' && ({ cursor: 'pointer', transitionProperty: 'background-color', transitionDuration: '160ms' } as object),
            ]}
            accessibilityRole="radio"
            aria-checked={on}
            testID={`status-option-${st.value}`}
          >
            <View style={[styles.icon, { backgroundColor: on ? '#FFFFFF' : tint }]}>
              <Icon size={12} color={on ? tint : '#FFFFFF'} strokeWidth={2.6} />
            </View>
            <Text style={[styles.label, { fontSize: font, color: on ? fg : colors.text }]} numberOfLines={1}>
              {st.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', padding: PAD, gap: GAP, borderRadius: 16, marginBottom: 14 },
  seg: { flexGrow: 1, flexBasis: 0, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 56, paddingVertical: 7, paddingHorizontal: 1, borderRadius: 13 },
  segWide: { flexDirection: 'row', gap: 8, minHeight: 46, paddingVertical: 6 },
  icon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  label: { fontWeight: '600', letterSpacing: -0.1 },
});
