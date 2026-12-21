import React, { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { panel } from '@/constants/theme';
import { enter } from '@/constants/motion';

type IconType = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/**
 * Icono sobre un cuadrado gris, como los de la ficha (rediseño, paso 3d). El color queda para los estados, los botones
 * y los enlaces; `danger` (rojo) es solo para lo que borra datos.
 */
export function IconTile({ Icon, size = 40, danger }: { Icon: IconType; size?: number; danger?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: Math.round(size * 0.3), backgroundColor: danger ? colors.errorBg : colors.fill }]}>
      <Icon size={Math.round(size * 0.48)} color={danger ? colors.error : colors.text} strokeWidth={2} />
    </View>
  );
}

/** Código de una referencia de pedido (ESP, ONS…) en un cuadrado gris: el mismo en Pedidos, Referencias y el Buscador */
export function CodeTile({ code, size = 52 }: { code: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, styles.code, { minWidth: size, height: size, borderRadius: Math.round(size * 0.29), backgroundColor: colors.fill }]}>
      <Text style={[styles.codeText, { color: colors.text, fontSize: size >= 52 ? 15 : size >= 44 ? 13 : 12 }]} numberOfLines={1}>
        {code.slice(0, 4)}
      </Text>
    </View>
  );
}

interface StatProps {
  Icon: IconType;
  label: string;
  value: string;
  /** Aclaración debajo de la cifra */
  sub?: string;
  /** Color de la cifra cuando avisa de algo (p. ej. pérdidas) */
  tone?: string;
  /** Más baja: en el móvil, de dos en dos */
  compact?: boolean;
  /** Puesto en la fila, para que entren una detrás de otra */
  index?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Cifra clave: icono gris junto a la etiqueta y la cifra grande debajo, como las de la ficha del pedido.
 * Un importe largo encoge en vez de cortarse («123.456,78 €» a 320 px).
 */
export function StatTile({ Icon, label, value, sub, tone, compact, index = 0, style, testID }: StatProps) {
  const { colors, isDark } = useTheme();
  const [w, setW] = useState(0);
  const max = compact ? 20 : 27;
  const inner = w - (compact ? 28 : 36);
  const fontSize = w > 0 ? Math.max(13, Math.min(max, Math.floor(inner / (value.length * 0.62)))) : max;
  return (
    <View
      style={[styles.stat, compact && styles.statCompact, panel(colors, isDark), enter(index, 'rise', { base: 80, step: 60 }), style]}
      onLayout={e => setW(e.nativeEvent.layout.width)}
      testID={testID}
    >
      <View style={styles.statHead}>
        <Icon size={compact ? 14 : 16} color={colors.textSecondary} strokeWidth={2.2} />
        <Text style={[styles.statLabel, { color: colors.textSecondary }, compact && { fontSize: 12 }]} numberOfLines={2}>{label}</Text>
      </View>
      <Text
        style={[styles.statValue, compact && styles.statValueCompact, { color: tone ?? colors.text, fontSize }]}
        numberOfLines={1}
        testID={testID ? `${testID}-value` : undefined}
      >
        {value}
      </Text>
      {!!sub && <Text style={[styles.statSub, { color: colors.textSecondary }, compact && { fontSize: 12 }]} numberOfLines={2}>{sub}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  code: { paddingHorizontal: 5 },
  codeText: { fontWeight: '700', letterSpacing: 0.3 },
  stat: { flexGrow: 1, flexBasis: 0, minWidth: 0, borderRadius: 20, paddingVertical: 16, paddingHorizontal: 18 },
  statCompact: { borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14 },
  statHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statLabel: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  statValue: { marginTop: 9, fontSize: 27, lineHeight: 32, fontWeight: '700', letterSpacing: -0.7, fontVariant: ['tabular-nums'] },
  statValueCompact: { marginTop: 6, lineHeight: 25, letterSpacing: -0.5 },
  statSub: { marginTop: 4, fontSize: 13 },
});
