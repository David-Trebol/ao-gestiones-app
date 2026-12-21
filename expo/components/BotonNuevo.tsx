import React from 'react';
import { useWindowDimensions } from 'react-native';
import { Plus } from '@/components/icons';
import Button from '@/components/Button';

const NOMBRE = { pedido: 'Nuevo pedido', referencia: 'Nueva referencia', fabricante: 'Nuevo fabricante' } as const;

/**
 * Botón de crear, el mismo en todas las pantallas: «Nuevo pedido», «Nueva referencia», «Nuevo fabricante».
 * En el móvil se lee solo «Nuevo» o «Nueva»; el nombre entero lo dice el lector de pantalla.
 * `soloIcono`: solo el «+», en la barra fija de las carpetas.
 */
export default function BotonNuevo({ que, onPress, soloIcono, testID }: { que: keyof typeof NOMBRE; onPress: () => void; soloIcono?: boolean; testID?: string }) {
  const { width } = useWindowDimensions();
  const nombre = NOMBRE[que];
  return (
    <Button
      label={soloIcono ? undefined : width < 600 ? nombre.split(' ')[0] : nombre}
      icon={Plus}
      variant="primary"
      onPress={onPress}
      accessibilityLabel={nombre}
      testID={testID}
    />
  );
}
