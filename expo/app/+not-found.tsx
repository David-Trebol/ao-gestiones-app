import { Stack, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SearchX } from '@/components/icons';
import Button from '@/components/Button';
import { IconTile } from '@/components/Tiles';
import { useTheme } from '@/contexts/ThemeContext';
import { canvas, panel } from '@/constants/theme';

/** Dirección que no existe (enlace mal escrito o de una versión antigua): se explica y se ofrece salir */
export default function NotFoundScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  return (
    <View style={[styles.root, { backgroundColor: canvas(colors) }]} testID="not-found">
      <Stack.Screen options={{ title: 'Página no encontrada', headerShown: false }} />
      <View style={[panel(colors, isDark), styles.card]}>
        <IconTile Icon={SearchX} size={60} />
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          Esta página no existe
        </Text>
        <Text style={[styles.text, { color: colors.textSecondary }]}>
          Puede que el enlace esté mal escrito o sea de una versión anterior de la app.
        </Text>
        <View style={styles.actions}>
          <Button label="Ir a Pedidos" variant="primary" onPress={() => router.replace('/')} testID="not-found-home" />
          <Button label="Abrir el Buscador" onPress={() => router.replace('/buscador' as never)} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 440, borderRadius: 22, padding: 28, alignItems: 'center', gap: 12 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', textAlign: 'center', letterSpacing: -0.45, marginTop: 4 },
  text: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 8 },
});
