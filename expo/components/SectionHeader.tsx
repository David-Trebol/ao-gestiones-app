import React from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { Plus } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { radius } from '@/constants/theme';

interface Props {
  title: string;
  subtitle?: string;
  /** Botón gris (acción secundaria, p. ej. «Añadir año») en vez de azul */
  secondary?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

/** Título grande de sección (tipo "large title" de iOS) + botón pill opcional */
export default React.memo(function SectionHeader({ title, subtitle, actionLabel, onAction, secondary }: Props) {
  const { colors, isDark } = useTheme();
  return (
    <View style={styles.container}>
      <View style={styles.textContainer}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text> : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable
          style={({ pressed, hovered }: any) => [
            styles.actionButton,
            secondary
              ? { backgroundColor: hovered || pressed ? (isDark ? 'rgba(118,118,128,0.32)' : 'rgba(118,118,128,0.18)') : colors.fill }
              : { backgroundColor: hovered || pressed ? colors.primaryDark : colors.primaryFill },
            pressed && { transform: [{ scale: 0.96 }] },
          ]}
          onPress={onAction}
          accessibilityRole="button"
        >
          <Plus size={16} color={secondary ? colors.text : colors.onPrimary} strokeWidth={2.3} />
          <Text style={[styles.actionText, { color: secondary ? colors.text : colors.onPrimary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
    columnGap: 16,
    rowGap: 10,
  },
  textContainer: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '700' as const,
    letterSpacing: -0.65,
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', transitionProperty: 'background-color, transform', transitionDuration: '200ms' } as any) : {}),
  },
  actionText: {
    fontWeight: '600' as const,
    fontSize: 14,
    letterSpacing: -0.15,
  },
});
