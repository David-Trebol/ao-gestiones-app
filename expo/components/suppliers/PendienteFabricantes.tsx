import React, { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { CheckCircle, ChevronRight, CircleDollarSign, PackageCheck } from '@/components/icons';
import EmptyState from '@/components/EmptyState';
import ListaCorta from '@/components/ListaCorta';
import { useAbrirDesde } from '@/components/home/Ruta';
import { usePageLayout } from '@/components/Page';
import { IconTile } from '@/components/Tiles';
import type { ThemeColors } from '@/constants/colors';
import { enter } from '@/constants/motion';
import { dmy } from '@/constants/supplierLog';
import { panel } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { daysUntil } from '@/utils/orderFilters';
import { orderRefLabel } from '@/utils/references';
import type { PendingLine, PendingSummary } from '@/utils/supplierPending';
import { plural } from '@/utils/text';

/** «Pedido el 10/11/2026 · hace 45 días» */
function conHace(texto: string, iso: string): string {
  const d = -(daysUntil(iso) ?? 0);
  const hace = d > 0 ? `hace ${plural(d, 'día')}` : d === 0 ? 'hoy' : '';
  return [`${texto} el ${dmy(iso)}`, hace].filter(Boolean).join(' · ');
}

/**
 * «Pendiente» de Fabricantes: productos sin recibir y sin pagar, de todos los fabricantes a la vez y agrupados por
 * cada uno. Solo enseña lo apuntado en el registro de cada producto; cada fila abre su pedido.
 */
export default function PendienteFabricantes({ data }: { data: PendingSummary }) {
  const abrir = useAbrirDesde('fabricantes');
  const { colors, isDark } = useTheme();
  const { width } = usePageLayout();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const dosCols = width >= 900;

  if (!data.products) {
    return (
      <View style={[s.vacio, panel(colors, isDark)]} testID="pendiente-vacio">
        <EmptyState
          icon={<CheckCircle size={34} color={colors.success} strokeWidth={1.8} />}
          title="No hay nada pendiente"
          description="Aquí salen los productos con fabricante que aún no están apuntados como recibidos o como pagados."
        />
      </View>
    );
  }

  const linea = (tipo: 'recibir' | 'pagar', l: PendingLine, i: number) => {
    const estado =
      tipo === 'recibir'
        ? l.ordered ? conHace('Pedido', l.ordered) : 'Sin pedir todavía'
        : l.owed ? 'Pendiente de pago' : l.received ? conHace('Recibido', l.received) : l.ordered ? 'Pedido, sin recibir' : 'Sin pedir todavía';
    const producto = `${Number(l.item.quantity) || 1}× ${l.item.product_name?.trim() || 'Sin nombre'}`;
    const cliente = l.order.customer?.nombre_empresa?.trim() || 'Sin cliente';
    return (
      <Pressable
        key={i}
        onPress={() => abrir(`/order-detail?orderId=${encodeURIComponent(l.order.id)}`)}
        style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [s.row, i > 0 && s.sep, (hovered || pressed) && { backgroundColor: colors.fill }]}
        accessibilityRole="link"
        accessibilityLabel={`${producto}. ${orderRefLabel(l.order)}, ${cliente}. ${estado}. Abrir el pedido`}
        testID={`pendiente-${tipo}-fila`}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.producto} numberOfLines={2}>{producto}</Text>
          <Text style={s.sub} numberOfLines={2}>{`${orderRefLabel(l.order)} · ${cliente}`}</Text>
          <Text style={[s.sub, tipo === 'pagar' && l.owed && { color: colors.error, fontWeight: '600' }]} numberOfLines={2}>{estado}</Text>
        </View>
        <ChevronRight size={18} color={colors.textTertiary} />
      </Pressable>
    );
  };

  const bloque = (tipo: 'recibir' | 'pagar', titulo: string, total: number, i: number) => (
    <View style={[s.card, panel(colors, isDark), dosCols && s.col, enter(i, 'rise', { base: 60, step: 60 })]} testID={`pendiente-${tipo}`}>
      <View style={s.head}>
        <IconTile Icon={tipo === 'recibir' ? PackageCheck : CircleDollarSign} size={38} />
        <Text style={s.titulo} accessibilityRole="header">
          {titulo}
          <Text style={s.count}>{`\u2002${total}`}</Text>
        </Text>
      </View>
      {total === 0 ? (
        <Text style={[s.sub, { fontSize: 15, lineHeight: 20 }]}>{tipo === 'recibir' ? 'Todo está recibido.' : 'Todo está pagado.'}</Text>
      ) : (
        data.suppliers.map(g => {
          const ls = tipo === 'recibir' ? g.receive : g.pay;
          if (!ls.length) return null;
          return (
            <View key={g.id} testID={`pendiente-${tipo}-${g.id}`}>
              <Text style={s.fabricante} numberOfLines={2}>
                {g.name}
                <Text style={s.countSmall}>{`\u2002${ls.length}`}</Text>
              </Text>
              <View style={s.lines}><ListaCorta filas={ls.map((l, k) => linea(tipo, l, k))} style={s.mas} testID={`pendiente-${tipo}-mas`} /></View>
            </View>
          );
        })
      )}
    </View>
  );

  return (
    <View style={[{ gap: 16 }, dosCols && s.cols]} testID="pendiente-fabricantes">
      {bloque('recibir', 'Sin recibir', data.receive, 0)}
      {bloque('pagar', 'Sin pagar', data.pay, 1)}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    vacio: { borderRadius: 22 },
    cols: { flexDirection: 'row', alignItems: 'flex-start' },
    col: { flex: 1, minWidth: 0 },
    card: { borderRadius: 22, padding: 18, gap: 14 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    titulo: { flex: 1, minWidth: 0, fontSize: 20, lineHeight: 25, fontWeight: '700', letterSpacing: -0.44, color: c.text },
    count: { fontSize: 17, fontWeight: '600', letterSpacing: 0, color: c.textSecondary, fontVariant: ['tabular-nums'] },
    fabricante: { fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.25, color: c.text, marginBottom: 7 },
    countSmall: { fontSize: 14, fontWeight: '600', color: c.textSecondary, fontVariant: ['tabular-nums'] },
    // caja gris por dentro de la tarjeta, como los productos de cada fabricante
    lines: { borderRadius: 14, backgroundColor: c.surfaceAlt, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : {}) },
    mas: { paddingHorizontal: 14 },
    sep: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.divider },
    producto: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: -0.2, color: c.text },
    sub: { fontSize: 13, lineHeight: 18, color: c.textSecondary },
  });
