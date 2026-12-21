import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '@/contexts/ThemeContext';
import { pilaOptions } from '@/constants/navigation';

export default function ManufacturersLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={pilaOptions(colors)}
    >
      <Stack.Screen name="index" options={{ title: 'Referencias de pedido' }} />
    </Stack>
  );
}
