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

const iconMap = {
  pending: Clock,
  processing: Loader,
  shipped: Truck,
  delivered: CheckCircle,
  cancelled: XCircle,
};

interface Props {
  status: OrderStatus;
  /** no todos los productos han llegado a ese estado: «Enviado parcialmente» */
  partial?: boolean;
  size?: 'sm' | 'default';
}

const StatusBadge = React.memo(function StatusBadge({ status, partial = false, size = 'default' }: Props) {
  const { colors } = useTheme();
  const config = statusConfig[status] || statusConfig.pending;
  const Icon = iconMap[status] || Clock;
  const isSmall = size === 'sm';
  const bg = colors[config.bgKey];
  const textColor = colors[config.textKey];

  return (
    <View
      style={[
        styles.badge,
        {
          alignSelf: 'flex-start',
          backgroundColor: bg,
          borderColor: textColor,
          // parcialmente: borde discontinuo, para distinguirlo de un vistazo del estado completo
          borderWidth: partial ? 1 : 0,
          borderStyle: partial ? 'dashed' : 'solid',
          paddingHorizontal: (isSmall ? 7 : 11) - (partial ? 1 : 0),
          paddingVertical: (isSmall ? 3 : 5) - (partial ? 1 : 0),
        },
      ]}
      testID={`status-badge-${status}${partial ? '-parcial' : ''}`}
    >
      <Icon size={isSmall ? 10 : 13} color={textColor} />
      <Text
        style={[
          styles.text,
          {
            color: textColor,
            fontSize: isSmall ? 11 : 12,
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
    gap: 4,
    borderRadius: 100,
  },
  text: {
    fontWeight: '600' as const,
    letterSpacing: 0.1,
  },
});
