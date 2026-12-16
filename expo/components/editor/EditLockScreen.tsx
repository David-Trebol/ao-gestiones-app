import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Lock } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { canvas, cardShadow } from '@/constants/theme';
import type { EditLock } from '@/hooks/useOrderEditLock';

/** «a las 10:42» si es de hoy; si no, «el 15/12 a las 10:42» */
function sinceText(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  const hour = `${p(d.getHours())}:${p(d.getMinutes())}`;
  const today = new Date();
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return sameDay ? ` desde las ${hour}` : ` desde el ${p(d.getDate())}/${p(d.getMonth() + 1)} a las ${hour}`;
}

/**
 * Antes de abrir el editor de un pedido: se comprueba que nadie más lo está editando.
 * Si otra persona lo tiene abierto, se explica quién y desde cuándo; la pantalla vuelve a mirar sola
 * cada pocos segundos y abre el editor en cuanto queda libre.
 */
export default function EditLockScreen({ lock, onRetry }: { lock: EditLock; onRetry: () => void }) {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={[styles.wrap, { backgroundColor: canvas(colors), paddingTop: insets.top + 32 }]}>
      <Stack.Screen options={{ title: 'Editar pedido', headerShown: false }} />
      {lock.status === 'taken' ? (
        <View style={[styles.card, { backgroundColor: colors.surface }, cardShadow(isDark)]} accessibilityLiveRegion="polite" testID="edit-locked">
          <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
            <Lock size={22} color={colors.primary} />
          </View>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {lock.holder} está editando este pedido
          </Text>
          <Text style={[styles.text, { color: colors.textSecondary }]}>
            Lo tiene abierto{sinceText(lock.since)}. Para que nadie pise los cambios de otro, un pedido solo lo puede editar una persona a la vez.
            Cuando termine, el editor se abrirá aquí solo.
          </Text>
          <View style={styles.actions}>
            <Pressable
              onPress={goBack}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.btn, { backgroundColor: hovered ? colors.surfaceAlt : colors.fill }]}
              accessibilityRole="button"
              testID="edit-locked-back"
            >
              <Text style={[styles.btnText, { color: colors.text }]}>Volver</Text>
            </Pressable>
            <Pressable
              onPress={onRetry}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.btn, { backgroundColor: hovered ? colors.primarySoftAlt : colors.primarySoft }]}
              accessibilityRole="button"
              testID="edit-locked-retry"
            >
              <Text style={[styles.btnText, { color: colors.primary }]}>Comprobar ahora</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.center} testID="edit-lock-checking">
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.text, { color: colors.textSecondary }]}>Abriendo el pedido…</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 16, alignItems: 'center' },
  card: { width: '100%', maxWidth: 520, borderRadius: 18, padding: 22, gap: 10 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  text: { fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  btn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
  btnText: { fontSize: 15, fontWeight: '600' },
  center: { paddingTop: 80, alignItems: 'center', gap: 12 },
});
