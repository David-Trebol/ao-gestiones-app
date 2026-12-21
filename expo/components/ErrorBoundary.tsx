import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AlertTriangle, ChevronDown, RotateCcw } from '@/components/icons';
import { DarkColors, LightColors } from '@/constants/colors';
import { cardShadow } from '@/constants/theme';
import { THEME_STORAGE_KEY } from '@/contexts/ThemeContext';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: '' };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary] Caught error:', error);
    console.error('[ErrorBoundary] Component stack:', errorInfo.componentStack);
    this.setState({ errorInfo: errorInfo.componentStack || '' });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: '' });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return <ErrorScreen title={this.props.fallbackTitle} error={this.state.error} stack={this.state.errorInfo} onReset={this.handleReset} />;
  }
}

/** Modo claro u oscuro guardado, sin `useTheme`: esta pantalla también sale cuando falla lo que hay por encima del tema */
function useStoredDark(): boolean {
  const [dark, setDark] = useState(() => {
    try {
      return Platform.OS === 'web' && localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (Platform.OS === 'web') return;
    AsyncStorage.getItem(THEME_STORAGE_KEY).then(v => setDark(v === 'dark')).catch(() => {});
  }, []);
  return dark;
}

function ErrorScreen({ title, error, stack, onReset }: { title?: string; error: Error | null; stack: string; onReset: () => void }) {
  const isDark = useStoredDark();
  const colors = isDark ? DarkColors : LightColors;
  const [open, setOpen] = useState(false);
  // el mensaje y dónde falló: lo que hace falta para arreglarlo si se manda una captura
  const detail = [error?.message, stack.trim().split('\n').slice(0, 8).map(l => l.trim()).join('\n')].filter(Boolean).join('\n\n');
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.card, { backgroundColor: colors.surface }, cardShadow(isDark)]} accessibilityRole="alert" testID="error-boundary">
        <View style={[styles.iconWrap, { backgroundColor: colors.warningBg }]}>
          <AlertTriangle size={30} color={colors.warning} strokeWidth={2} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{title || 'Algo salió mal'}</Text>
        <Text style={[styles.message, { color: colors.textSecondary }]}>
          Ha ocurrido un error inesperado. Puedes intentar recargar esta sección.
        </Text>
        <Pressable
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.resetBtn, { backgroundColor: pressed || hovered ? colors.primaryDark : colors.primaryFill }]}
          onPress={onReset}
          accessibilityRole="button"
          testID="error-boundary-reset"
        >
          <RotateCcw size={17} color={colors.onPrimary} strokeWidth={2.2} />
          <Text style={[styles.resetBtnText, { color: colors.onPrimary }]}>Reintentar</Text>
        </Pressable>
        {!!detail && (
          <>
            <Pressable onPress={() => setOpen(v => !v)} style={styles.detailBtn} accessibilityRole="button" aria-expanded={open} testID="error-boundary-details">
              <Text style={[styles.detailBtnText, { color: colors.primary }]}>{open ? 'Ocultar los detalles técnicos' : 'Ver los detalles técnicos'}</Text>
              <View style={open && { transform: [{ rotate: '180deg' }] }}>
                <ChevronDown size={16} color={colors.primary} />
              </View>
            </Pressable>
            {open && (
              <ScrollView style={[styles.detailBox, { backgroundColor: colors.fill }]} contentContainerStyle={styles.detailBody}>
                <Text style={[styles.detail, { color: colors.text }]} selectable testID="error-boundary-detail">{detail}</Text>
              </ScrollView>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, maxHeight: '100%', borderRadius: 22, paddingTop: 28, paddingHorizontal: 22, paddingBottom: 14, alignItems: 'center' },
  iconWrap: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  title: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.45, textAlign: 'center', marginBottom: 6 },
  message: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 20 },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    alignSelf: 'stretch',
    borderRadius: 999,
    paddingHorizontal: 24,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}),
  },
  resetBtnText: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  detailBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, marginTop: 6, paddingHorizontal: 8, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}) },
  detailBtnText: { fontSize: 15, fontWeight: '500' },
  detailBox: { alignSelf: 'stretch', flexGrow: 0, flexShrink: 1, maxHeight: 180, borderRadius: 14, marginTop: 2, marginBottom: 8 },
  detailBody: { padding: 12 },
  detail: { fontSize: 12, lineHeight: 17, fontFamily: Platform.select({ web: 'ui-monospace, SFMono-Regular, Menlo, monospace', default: undefined }) },
});
