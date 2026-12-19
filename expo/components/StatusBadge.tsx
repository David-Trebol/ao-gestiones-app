import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Clock, Loader, Truck, CheckCircle, XCircle } from 'lucide-react-native';
import type { Order, OrderStatus } from '@/types';
import { useTheme } from '@/contexts/ThemeContext';
import { orderStage } from '@/utils/orderStatus';

interface StatusConfig {
  label: string;
  shortLabel: string;
  bgKey: 'statusPendingBg' | 'statusProcessingBg' | 'statusShippedBg' | 'statusDeliveredBg' | 'statusCancelledBg';
  textKey: 'statusPendingText' | 'statusProcessingText' | 'statusShippedText' | 'statusDeliveredText' | 'statusCancelledText';
}

export const STATUS_ICONS = {
  pending: Clock,
  processing: Loader,
  shipped: Truck,
  delivered: CheckCircle,
  cancelled: XCircle,
} as const;

/** Nombre completo de cada estado (nunca abreviado) */
export const STATUS_ORDER: OrderStatus[] = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

export const statusConfig: Record<OrderStatus, StatusConfig> = {
  pending: {
    label: 'Pendiente',
    shortLabel: 'Pend.',
    bgKey: 'statusPendingBg',
    textKey: 'statusPendingText',
  },
  processing: {
    label: 'Procesando',
    shortLabel: 'Proc.',
    bgKey: 'statusProcessingBg',
    textKey: 'statusProcessingText',
  },
  shipped: {
    label: 'Enviado',
    shortLabel: 'Env.',
    bgKey: 'statusShippedBg',
    textKey: 'statusShippedText',
  },
  delivered: {
    label: 'Entregado',
    shortLabel: 'Entreg.',
    bgKey: 'statusDeliveredBg',
    textKey: 'statusDeliveredText',
  },
  cancelled: {
    label: 'Cancelado',
    shortLabel: 'Canc.',
    bgKey: 'statusCancelledBg',
    textKey: 'statusCancelledText',
  },
};

interface Props {
  status: OrderStatus;
  /** no todos los productos han llegado a ese estado: «Enviado parcialmente» */
  partial?: boolean;
  /** `lg`: la de la cabecera de la ficha en ordenador, encima del total */
  size?: 'sm' | 'default' | 'lg';
}

/** Punto de color de cada estado (el mismo de los contadores de la lista y de las píldoras) */
export const STATUS_DOT: Record<OrderStatus, { light: string; dark: string }> = {
  pending: { light: '#FF9500', dark: '#FF9F0A' },
  processing: { light: '#F2B705', dark: '#FFCC00' },
  shipped: { light: '#0EA5E9', dark: '#38BDF8' },
  delivered: { light: '#22A447', dark: '#30D158' },
  cancelled: { light: '#FF3B30', dark: '#FF453A' },
};

/**
 * Píldora de estado (rediseño): punto de color y nombre sobre su tinte. «… parcialmente» lleva además un borde
 * discontinuo del color del estado, para distinguirlo de un vistazo del estado completo.
 */
const StatusBadge = React.memo(function StatusBadge({ status, partial = false, size = 'default' }: Props) {
  const { colors, isDark } = useTheme();
  const config = statusConfig[status] || statusConfig.pending;
  const isSmall = size === 'sm';
  const isLarge = size === 'lg';
  const bg = colors[config.bgKey];
  const textColor = colors[config.textKey];
  const dot = (STATUS_DOT[status] || STATUS_DOT.pending)[isDark ? 'dark' : 'light'];
  const border = partial ? 1.5 : 0;

  return (
    <View
      style={[
        styles.badge,
        {
          alignSelf: 'flex-start',
          backgroundColor: bg,
          borderColor: dot,
          borderWidth: border,
          borderStyle: partial ? 'dashed' : 'solid',
          gap: isSmall ? 6 : isLarge ? 8 : 7,
          paddingLeft: (isSmall ? 9 : isLarge ? 13 : 11) - border,
          paddingRight: (isSmall ? 10 : isLarge ? 15 : 12) - border,
          minHeight: isSmall ? 24 : isLarge ? 34 : 28,
        },
      ]}
      testID={`status-badge-${status}${partial ? '-parcial' : ''}`}
    >
      <View style={{ width: isSmall ? 7 : isLarge ? 9 : 8, height: isSmall ? 7 : isLarge ? 9 : 8, borderRadius: 5, backgroundColor: dot }} />
      <Text
        style={[
          styles.text,
          {
            color: textColor,
            fontSize: isSmall ? 12.5 : isLarge ? 15 : 13.5,
          },
        ]}
      >
        {config.label}
        {partial ? ' parcialmente' : ''}
      </Text>
    </View>
  );
});

export default StatusBadge;

/** Estado de un pedido guardado, calculado con sus productos («Entregado parcialmente»…) */
export const OrderStatusBadge = React.memo(function OrderStatusBadge({ order, size }: { order: Pick<Order, 'status' | 'items'>; size?: 'sm' | 'default' }) {
  const st = orderStage(order);
  return <StatusBadge status={st.status} partial={st.partial} size={size} />;
});

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 100,
  },
  text: {
    fontWeight: '600' as const,
    letterSpacing: -0.05,
  },
});
