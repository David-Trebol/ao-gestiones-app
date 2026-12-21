import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '@/contexts/ThemeContext';
import { pilaOptions } from '@/constants/navigation';

// Al abrir la Papelera o el registro por enlace directo (o al recargar), debajo queda Ajustes
export const unstable_settings = { initialRouteName: 'index' };

export default function SettingsLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={pilaOptions(colors)}
    >
      <Stack.Screen name="index" options={{ title: 'Ajustes' }} />
      <Stack.Screen name="papelera" options={{ title: 'Papelera de pedidos' }} />
      <Stack.Screen name="registro" options={{ title: 'Registro de administración' }} />
    </Stack>
  );
}
