import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

const PRIMERAS = 10;

/** Filas de una lista: las 10 primeras y un botón para ver las demás (así un bloque largo no entierra a los siguientes) */
export default function ListaCorta({ filas, testID, style }: { filas: React.ReactNode[]; testID: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const [todas, setTodas] = useState(false);
  // con una o dos de más no compensa el botón
  const corta = !todas && filas.length > PRIMERAS + 2;
  return (
    <>
      {corta ? filas.slice(0, PRIMERAS) : filas}
      {corta && (
        <Pressable onPress={() => setTodas(true)} style={({ pressed }) => [s.btn, style, pressed && { opacity: 0.6 }]} accessibilityRole="button" testID={testID}>
          <Text style={[s.text, { color: colors.primary }]}>{`Ver los ${filas.length - PRIMERAS} restantes`}</Text>
        </Pressable>
      )}
    </>
  );
}

const s = StyleSheet.create({
  btn: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  text: { fontSize: 15, fontWeight: '500', letterSpacing: -0.2 },
});
