import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import Button from '@/components/Button';
import { canvas } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';

/** Enlace de edición a un pedido que no existe */
export default function PedidoNoEncontrado() {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <View style={[styles.missing, { backgroundColor: canvas(colors) }]} testID="order-form-missing">
      <Stack.Screen options={{ title: 'Pedido no encontrado' }} />
      <Text style={[styles.missingTitle, { color: colors.text }]}>Pedido no encontrado</Text>
      <Text style={[styles.missingText, { color: colors.textSecondary }]}>
        Puede que se haya eliminado o que el enlace esté mal. Si se eliminó, puedes recuperarlo en Ajustes › Papelera de pedidos.
      </Text>
      <Button label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ marginTop: 10 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  missingTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  missingText: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 380 },
});
