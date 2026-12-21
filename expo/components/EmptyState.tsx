import React from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { Package, Plus } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { radius, type } from '@/constants/theme';
import { usePageLayout } from '@/components/Page';

interface Props {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  /** La acción crea algo: el botón lleva el «+» */
  crear?: boolean;
  onAction?: () => void;
}

/** Pantalla o tarjeta sin nada que enseñar: qué es, una sola explicación y, si la hay, qué hacer */
export default React.memo(function EmptyState({ icon, title, description, actionLabel, crear, onAction }: Props) {
  const { colors } = useTheme();
  const { short } = usePageLayout();
  return (
    // en el móvil tumbado, menos aire: a 390 px de alto el texto no se veía entero
    <View style={[styles.container, short && { paddingVertical: 24 }]}>
      <View style={[styles.iconWrap, { backgroundColor: colors.fill }, short && { width: 60, height: 60, marginBottom: 12 }]}>
        {icon || <Package size={36} color={colors.textTertiary} strokeWidth={1.5} />}
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>{description}</Text>
      {actionLabel && onAction ? (
        <Pressable
          style={({ pressed }) => [styles.button, { backgroundColor: colors.primaryFill, opacity: pressed ? 0.8 : 1 }]}
          onPress={onAction}
          accessibilityRole="button"
        >
          {crear && <Plus size={17} color={colors.onPrimary} strokeWidth={2.5} />}
          <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
    paddingHorizontal: 36,
  },
  iconWrap: {
    width: 76,
    height: 76,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    ...type.title2,
    marginBottom: 8,
    textAlign: 'center' as const,
  },
  description: {
    ...type.callout,
    textAlign: 'center' as const,
    maxWidth: 360,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 28,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '600' as const,
    fontSize: 16,
    letterSpacing: -0.2,
  },
});
