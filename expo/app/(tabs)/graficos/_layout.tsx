import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '@/contexts/ThemeContext';
import { headerOptions } from '@/constants/navigation';

export default function ChartsLayout() {
  const { colors } = useTheme();

  return (
    <Stack screenOptions={headerOptions(colors)}>
      <Stack.Screen name="index" options={{ headerShown: false, title: 'Gráficos' }} />
    </Stack>
  );
}
