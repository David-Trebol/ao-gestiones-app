import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { pastilla, zona } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';

const web = Platform.OS === 'web';

/** Selector de una fila (como en iOS): la opción elegida va en una pastilla clara sobre gris. Mismas medidas que el de Pedidos. */
export default function Segmented<K extends string | number>({
  options,
  value,
  onChange,
  testID,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  testID?: string;
}) {
  const { colors, isDark } = useTheme();
  return (
    <View style={[styles.track, { backgroundColor: colors.fill }]} accessibilityRole="tablist" testID={testID}>
      {options.map(o => {
        const on = o.key === value;
        return (
          <Pressable
            key={String(o.key)}
            onPress={() => onChange(o.key)}
            style={[styles.btn, on && pastilla(isDark)]}
            {...zona(3)}
            accessibilityRole="tab"
            aria-selected={on}
            testID={testID ? `${testID}-${o.key}` : undefined}
          >
            <Text style={[styles.text, { color: colors.text }, on && { fontWeight: '600' }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 12, padding: 3 },
  btn: {
    flexShrink: 1,
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer', transitionProperty: 'background-color', transitionDuration: '200ms' } as ViewStyle) : {}),
  },
  text: { fontSize: 14, fontWeight: '500', letterSpacing: -0.15 },
});
