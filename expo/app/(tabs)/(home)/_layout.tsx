import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '@/contexts/ThemeContext';
import { pilaOptions } from '@/constants/navigation';

// Al abrir un pedido o una carpeta por enlace directo (o al recargar), debajo queda Pedidos
export const unstable_settings = { initialRouteName: 'index' };

export default function HomeLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={pilaOptions(colors)}>
      <Stack.Screen name="index" options={{ title: 'Pedidos' }} />
      {/* Carpetas como en un explorador de archivos: /pedidos/2026 y /pedidos/2026/ESP (20/12/2026) */}
      <Stack.Screen name="pedidos/[year]/index" options={{ title: 'Pedidos' }} />
      <Stack.Screen name="pedidos/[year]/[ref]" options={{ title: 'Pedidos' }} />
      <Stack.Screen name="order-detail" options={{ title: 'Pedido' }} />
      <Stack.Screen name="order-form" options={{ title: 'Nuevo pedido' }} />
    </Stack>
  );
}
