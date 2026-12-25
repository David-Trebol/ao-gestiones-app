import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Copy, History, Lock } from '@/components/icons';
import { useTheme } from '@/contexts/ThemeContext';
import { historyDate } from '@/hooks/useOrderHistory';
import type { OrderHistoryEntry } from '@/types';

function Aviso({ icono: Icono, vivo, testID, children }: { icono: typeof Lock; vivo?: boolean; testID: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.restoreBanner, { backgroundColor: colors.primarySoft, borderColor: colors.primary + '55' }]} accessibilityLiveRegion={vivo ? 'polite' : undefined} testID={testID}>
      <Icono size={20} color={colors.primary} />
      <Text style={[styles.restoreText, { color: colors.text }]}>{children}</Text>
    </View>
  );
}

const Fuerte = ({ children }: { children: React.ReactNode }) => <Text style={{ fontWeight: '700' }}>{children}</Text>;

/** Otra persona ha abierto el pedido mientras se editaba */
export const AvisoOtroEditando = ({ quien }: { quien: string }) => (
  <Aviso icono={Lock} vivo testID="lock-lost-banner">
    <Fuerte>{quien} ha abierto este pedido para editarlo.</Fuerte> Mientras lo tenga abierto no podrás guardar. Tus cambios siguen aquí y no se pierden.
  </Aviso>
);

/** Se ha llegado con «Restaurar» desde el historial (sin versión: ya no está en el historial) */
export const AvisoRestaurar = ({ version }: { version: OrderHistoryEntry | null }) => (
  <Aviso icono={History} vivo testID="restore-banner">
    {version ? (
      <>
        <Fuerte>
          Restaurando el pedido como estaba antes del cambio del {historyDate(version.changed_at)}
          {version.changed_by_name ? ` (${version.changed_by_name})` : ''}.
        </Fuerte>{' '}
        Revisa los datos y pulsa «Guardar»: antes de confirmar verás todo lo que cambia. Si sales sin guardar, el pedido se queda como está.
      </>
    ) : (
      'No se ha encontrado esa versión del historial: el pedido se abre tal como está guardado.'
    )}
  </Aviso>
);

/** «Nuevo pedido para este cliente»: de qué pedido salen los datos */
export const AvisoMismoCliente = ({ referencia }: { referencia: string }) => (
  <Aviso icono={Copy} testID="same-client-banner">
    <Fuerte>Pedido nuevo con los datos del cliente de {referencia}.</Fuerte> Revisa la dirección de entrega y las condiciones, por si en este cambian.
  </Aviso>
);

const styles = StyleSheet.create({
  restoreBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 14 },
  restoreText: { flex: 1, minWidth: 0, fontSize: 14.5, lineHeight: 21 },
});
