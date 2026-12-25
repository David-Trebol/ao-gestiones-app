import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Copy, Trash2 } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { FormSection } from './campos';

interface Props {
  saving: boolean;
  /** Lo que se está haciendo ahora mismo, si se ha pulsado uno de los dos */
  busy: 'duplicate' | 'remove' | null;
  onDuplicate: () => void;
  onRemove: () => void;
}

/** Duplicar y eliminar, al final del editor (20/12/2026: la ficha ya no tiene el menú «…»). Solo en un pedido que ya existe. */
export default function AccionesPedido({ saving, busy, onDuplicate, onRemove }: Props) {
  const { colors } = useTheme();
  return (
    <FormSection title="Duplicar o eliminar" subtitle="«Duplicar» crea una copia como pedido pendiente. «Eliminar» lo manda a la papelera: se recupera desde Ajustes › Papelera de pedidos.">
      <View style={styles.orderActionsRow} testID="order-actions">
        <Pressable
          onPress={onDuplicate}
          disabled={saving || !!busy}
          style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.orderActionBtn, { backgroundColor: colors.fill, opacity: saving || busy === 'remove' ? 0.5 : hovered && !busy ? 0.85 : 1 }, pressed && { transform: [{ scale: 0.97 }] }]}
          accessibilityRole="button"
          accessibilityState={{ busy: busy === 'duplicate', disabled: saving || !!busy }}
          testID="duplicate-order-btn"
        >
          <Copy size={17} color={colors.text} />
          <Text style={[styles.orderActionText, { color: colors.text }]}>{busy === 'duplicate' ? 'Duplicando…' : 'Duplicar pedido'}</Text>
        </Pressable>
        <Pressable
          onPress={onRemove}
          disabled={saving || !!busy}
          style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.orderActionBtn, { backgroundColor: colors.errorBg, opacity: saving || busy === 'duplicate' ? 0.5 : hovered && !busy ? 0.85 : 1 }, pressed && { transform: [{ scale: 0.97 }] }]}
          accessibilityRole="button"
          accessibilityState={{ busy: busy === 'remove', disabled: saving || !!busy }}
          testID="delete-order-btn"
        >
          <Trash2 size={17} color={colors.error} />
          <Text style={[styles.orderActionText, { color: colors.error }]}>{busy === 'remove' ? 'Eliminando…' : 'Eliminar pedido'}</Text>
        </Pressable>
      </View>
    </FormSection>
  );
}

const styles = StyleSheet.create({
  // «Duplicar pedido» y «Eliminar pedido»: uno al lado del otro; en pantallas estrechas, uno debajo del otro
  orderActionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  orderActionBtn: { flexGrow: 1, flexBasis: 200, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, paddingHorizontal: 18, borderRadius: 999, ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'opacity, transform', transitionDuration: '160ms' } as object) : {}) },
  orderActionText: { fontSize: 16, fontWeight: '600' as const, letterSpacing: -0.2 },
});
