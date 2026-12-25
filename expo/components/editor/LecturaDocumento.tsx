import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, ScanLine, X } from '@/components/icons';
import { NATIVE_DRIVER } from '@/constants/animation';
import { LightColors as StaticColors } from '@/constants/colors';
import { useTheme } from '@/contexts/ThemeContext';
import type { Lectura } from './useLectura';

/** Botón grande de un pedido nuevo: «Rellenar desde PDF o foto» */
export function BotonLeerDocumento({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.scanBtn, { backgroundColor: hovered || pressed ? colors.primarySoftAlt : colors.primarySoft }]}
      accessibilityRole="button"
      accessibilityLabel="Rellenar desde PDF o foto"
      testID="scan-document-big"
    >
      <View style={[styles.scanBtnIconWrap, { backgroundColor: colors.primaryFill }]}>
        <ScanLine size={20} color={colors.onPrimary} />
      </View>
      <View style={styles.scanBtnTextWrap}>
        <Text style={[styles.scanBtnTitle, { color: colors.text }]}>Rellenar desde PDF o foto</Text>
        <Text style={[styles.scanBtnSubtitle, { color: colors.textSecondary }]}>Sube la oferta, proforma o factura y se rellena solo. Se lee en tu dispositivo y el archivo se guarda con el pedido.</Text>
      </View>
      <ChevronRight size={18} color={colors.primary} />
    </Pressable>
  );
}

/** Progreso de la lectura, con «Cancelar» */
export function LecturaEnCurso({ scan, onCancel }: { scan: Lectura; onCancel: () => void }) {
  const { colors, isDark } = useTheme();
  const pulseAnim = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(pulseAnim, { toValue: 0.4, duration: 800, useNativeDriver: NATIVE_DRIVER }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);
  return (
    <View style={[styles.extractingBanner, { backgroundColor: isDark ? colors.surface : colors.primaryDark }]} accessibilityLiveRegion="polite">
      <View style={styles.extractingContent}>
        <Animated.View style={[styles.extractingIconWrap, { opacity: pulseAnim }]}>
          <ScanLine size={22} color="#FFFFFF" />
        </Animated.View>
        <View style={styles.extractingTextWrap}>
          <Text style={styles.extractingTitle}>Leyendo documento…</Text>
          <Text style={styles.extractingSubtitle} numberOfLines={1}>{scan.fileName}</Text>
        </View>
        <Pressable onPress={onCancel} style={styles.extractingCancel} accessibilityRole="button" accessibilityLabel="Cancelar lectura">
          <X size={18} color="rgba(255,255,255,0.8)" />
        </Pressable>
      </View>
      <View style={styles.extractingProgress}>
        <ActivityIndicator size="small" color="#FFFFFF" />
        <Text style={styles.extractingProgressText} numberOfLines={2}>{scan.step}</Text>
      </View>
      {typeof scan.fraction === 'number' && (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(Math.min(1, Math.max(0.03, scan.fraction)) * 100)}%` as any }]} />
        </View>
      )}
    </View>
  );
}

/** No se pudo leer: qué ha pasado, «Reintentar» y «Elegir otro archivo» */
export function LecturaFallida({ mensaje, onRetry, onPick, onClose }: { mensaje: string; onRetry?: () => void; onPick: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.scanErrorCard, { backgroundColor: colors.errorBg, borderColor: colors.errorBorder }]} accessibilityLiveRegion="assertive" testID="scan-error">
      <Text style={[styles.scanErrorText, { color: colors.text }]}>{mensaje}</Text>
      <View style={styles.scanErrorActions}>
        {onRetry && (
          <Pressable onPress={onRetry} style={[styles.scanErrorBtn, { backgroundColor: colors.surface }]} accessibilityRole="button">
            <Text style={[styles.scanErrorBtnText, { color: colors.primary }]}>Reintentar</Text>
          </Pressable>
        )}
        <Pressable onPress={onPick} style={[styles.scanErrorBtn, { backgroundColor: colors.surface }]} accessibilityRole="button">
          <Text style={[styles.scanErrorBtnText, { color: colors.primary }]}>Elegir otro archivo</Text>
        </Pressable>
        <Pressable onPress={onClose} style={styles.scanErrorBtn} accessibilityRole="button" accessibilityLabel="Cerrar aviso">
          <Text style={[styles.scanErrorBtnText, { color: colors.textSecondary }]}>Cerrar</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: StaticColors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 0,
    borderColor: StaticColors.primaryLight,
    borderStyle: 'solid',
    gap: 14,
  },
  scanBtnIconWrap: { width: 40, height: 40, borderRadius: 999,
    backgroundColor: StaticColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBtnTextWrap: {
    flex: 1,
  },
  scanBtnTitle: { fontSize: 16, fontWeight: '600' as const,
    color: StaticColors.text,
    marginBottom: 2,
  },
  scanBtnSubtitle: { fontSize: 13,
    color: StaticColors.textSecondary,
  },
  extractingBanner: {
    backgroundColor: StaticColors.primaryDark,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  extractingContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  extractingIconWrap: { width: 40, height: 40, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  extractingTextWrap: {
    flex: 1,
  },
  extractingTitle: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: StaticColors.white,
    marginBottom: 2,
  },
  extractingSubtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.55)',
  },
  extractingProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  extractingProgressText: {
    flex: 1,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '500' as const,
  },
  extractingCancel: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.15)',
    marginTop: 10,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  scanErrorCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 18,
    gap: 10,
  },
  scanErrorText: {
    fontSize: 14,
    lineHeight: 20,
  },
  scanErrorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  scanErrorBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanErrorBtnText: {
    fontSize: 14,
    fontWeight: '600' as const,
  },
});
