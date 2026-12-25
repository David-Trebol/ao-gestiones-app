import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle, ChevronRight, User } from '@/components/icons';
import EmptyState from '@/components/EmptyState';
import ListaCorta from '@/components/ListaCorta';
import { usePageLayout } from '@/components/Page';
import { OrderStatusBadge } from '@/components/StatusBadge';
import type { ThemeColors } from '@/constants/colors';
import { enter } from '@/constants/motion';
import { dmy } from '@/constants/supplierLog';
import { panel } from '@/constants/theme';
import { useData } from '@/contexts/DataContext';
import { useTheme } from '@/contexts/ThemeContext';
import type { Order } from '@/types';
import { DIAS_PROXIMOS, cuandoTexto, queTocaHoy, type FilaFecha, type FilaPago } from '@/utils/hoy';
import { formatISODate } from '@/utils/orderFilters';
import { orderRefLabel } from '@/utils/references';
import { plural } from '@/utils/text';

const FECHA_LARGA = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/**
 * «Hoy»: lo que toca hacer, de un vistazo. Pedidos con retraso, para hoy y para los próximos días, siguientes acciones
 * y pagos pendientes a fabricantes. Cada fila abre su pedido.
 */
export default function HoyVista() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { width } = usePageLayout();
  const { orders } = useData();
  const s = useMemo(() => makeStyles(colors), [colors]);
  // si se deja abierta y cambia el día, las cuentas también
  const [dia, setDia] = useState(() => new Date().toDateString());
  useEffect(() => {
    const id = setInterval(() => setDia(new Date().toDateString()), 60_000);
    return () => clearInterval(id);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const t = useMemo(() => queTocaHoy(orders), [orders, dia]);
  const fecha = FECHA_LARGA.format(new Date());
  const dosCols = width >= 1100;
  const abrir = (o: Order) => router.push(`/order-detail?orderId=${encodeURIComponent(o.id)}` as never);

  const cliente = (o: Order) => o.customer?.nombre_empresa?.trim() || 'Sin cliente';

  const fila = (key: string, o: Order, i: number, derecha: React.ReactNode, lineas: React.ReactNode, etiqueta: string) => (
    <Pressable
      key={key}
      onPress={() => abrir(o)}
      style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [s.row, i > 0 && s.rowSep, (hovered || pressed) && { backgroundColor: colors.fill }]}
      accessibilityRole="button"
      accessibilityLabel={`${cliente(o)}, ${orderRefLabel(o)}. ${etiqueta}. Abrir el pedido`}
      testID={`hoy-${key}`}
    >
      <View style={s.rowBody}>
        <View style={s.rowTop}>
          <Text style={s.client} numberOfLines={2}>{cliente(o)}</Text>
          {derecha}
        </View>
        <View style={s.refRow}>
          <Text style={s.ref} numberOfLines={1}>{orderRefLabel(o)}</Text>
          <OrderStatusBadge order={o} size="sm" />
        </View>
        {lineas}
      </View>
      <ChevronRight size={18} color={colors.textTertiary} />
    </Pressable>
  );

  const filaFecha = (grupo: string) => (x: FilaFecha, i: number) => {
    const o = x.order;
    const accion = o.next_action?.trim();
    const quien = o.owner?.trim();
    const tarde = x.dias !== null && x.dias < 0;
    const cuando = x.dias === null ? '' : cuandoTexto(x.dias);
    return fila(
      `${grupo}-${o.id}`,
      o,
      i,
      x.dias !== null && (
        <View style={[s.pill, { backgroundColor: tarde ? colors.errorBg : x.dias === 0 ? colors.warningBg : colors.fill }]}>
          <Text style={[s.pillText, { color: tarde ? colors.error : x.dias === 0 ? colors.warning : colors.text }]}>{cuando}</Text>
        </View>
      ),
      <>
        {!!accion && (
          <View style={s.line}>
            <View style={s.lineIcon}><ArrowRight size={15} color={colors.textSecondary} strokeWidth={2.2} /></View>
            <Text style={s.action} numberOfLines={3}>{accion}</Text>
          </View>
        )}
        {(!!quien || !!o.expected_date) && (
          <View style={s.line}>
            {!!quien && <View style={s.lineIcon}><User size={14} color={colors.textSecondary} strokeWidth={2.2} /></View>}
            <Text style={s.meta} numberOfLines={1}>{[quien, o.expected_date && `Previsto ${formatISODate(o.expected_date)}`].filter(Boolean).join(' · ')}</Text>
          </View>
        )}
      </>,
      [cuando, accion].filter(Boolean).join('. '),
    );
  };

  const filaPago = (x: FilaPago, i: number) =>
    fila(
      `pago-${x.order.id}-${i}`,
      x.order,
      i,
      null,
      <>
        <Text style={s.action} numberOfLines={2}>{`${Number(x.item.quantity) || 1}× ${x.item.product_name?.trim() || 'Producto sin nombre'}`}</Text>
        <Text style={s.meta} numberOfLines={2}>
          {[x.item.supplier_name?.trim(), x.desde && `pendiente desde el ${dmy(x.desde)}`].filter(Boolean).join(' · ')}
        </Text>
        {!!x.nota && <Text style={s.meta} numberOfLines={2}>{x.nota}</Text>}
      </>,
      `Pago pendiente${x.item.supplier_name ? ` a ${x.item.supplier_name}` : ''}`,
    );

  let n = 0;
  const bloque = (id: string, titulo: string, sub: string, filas: React.ReactNode[], rojo?: boolean) =>
    filas.length > 0 && (
      <View key={id} style={[s.card, panel(colors, isDark), enter(n++, 'rise', { base: 60, step: 60 })]} testID={`hoy-bloque-${id}`}>
        <Text style={s.cardTitle} accessibilityRole="header">
          {titulo}
          <Text style={[s.count, rojo && { color: colors.error }]}>{`\u2002${filas.length}`}</Text>
        </Text>
        {!!sub && <Text style={s.cardSub}>{sub}</Text>}
        <View style={s.rows}><ListaCorta filas={filas} testID={`hoy-mas-${id}`} /></View>
      </View>
    );

  const fechas = [
    bloque('retrasados', 'Con retraso', 'Su fecha prevista ya ha pasado', t.retrasados.map(filaFecha('retraso')), true),
    bloque('hoy', 'Para hoy', '', t.hoy.map(filaFecha('hoy'))),
    bloque('proximos', `Próximos ${DIAS_PROXIMOS} días`, '', t.proximos.map(filaFecha('proximo'))),
  ].filter(Boolean);
  const resto = [
    bloque('acciones', 'Próximas acciones', 'De pedidos sin fecha prevista o con fecha más adelante', t.acciones.map(filaFecha('accion'))),
    bloque('pagos', 'Pagos pendientes a fabricantes', '', t.pagos.map(filaPago)),
  ].filter(Boolean);

  return (
    <View testID="hoy-vista">
      <Text style={s.fecha}>{fecha.charAt(0).toUpperCase() + fecha.slice(1)}</Text>
      {t.total === 0 ? (
        <View style={[s.card, panel(colors, isDark), { paddingVertical: 0 }]} testID="hoy-vacio">
          <EmptyState
            icon={<CheckCircle size={34} color={colors.success} strokeWidth={1.8} />}
            title="No hay nada pendiente"
            description="Aquí salen los pedidos con fecha prevista cercana o pasada, los que tienen una siguiente acción y los pagos pendientes a fabricantes. Se apuntan en «Seguimiento» y en los productos de cada pedido."
          />
        </View>
      ) : (
        <>
          <Text style={s.resumen} testID="hoy-resumen">
            {[
              t.retrasados.length > 0 && `${plural(t.retrasados.length, 'pedido')} con retraso`,
              t.hoy.length > 0 && `${t.hoy.length} para hoy`,
              t.proximos.length > 0 && `${t.proximos.length} en los próximos ${DIAS_PROXIMOS} días`,
              t.acciones.length > 0 && plural(t.acciones.length, 'acción', 'acciones'),
              t.pagos.length > 0 && plural(t.pagos.length, 'pago pendiente', 'pagos pendientes'),
            ].filter(Boolean).join(' · ')}
          </Text>
          {dosCols && fechas.length > 0 && resto.length > 0 ? (
            <View style={s.cols}>
              <View style={s.col}>{fechas}</View>
              <View style={s.col}>{resto}</View>
            </View>
          ) : (
            <View style={{ gap: 16 }}>{fechas}{resto}</View>
          )}
        </>
      )}
    </View>
  );
}

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : {};

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    fecha: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.5, color: c.text },
    resumen: { fontSize: 15, lineHeight: 20, color: c.textSecondary, marginTop: 3, marginBottom: 16 },
    cols: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
    col: { flex: 1, minWidth: 0, gap: 16 },
    card: { borderRadius: 22, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 8, marginTop: 0 },
    cardTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700', letterSpacing: -0.44, color: c.text },
    count: { fontSize: 17, fontWeight: '600', letterSpacing: 0, color: c.textSecondary, fontVariant: ['tabular-nums'] },
    cardSub: { fontSize: 14, lineHeight: 19, color: c.textSecondary, marginTop: 1 },
    rows: { marginTop: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 12, ...pointer },
    rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider, borderRadius: 0 },
    rowBody: { flex: 1, minWidth: 0, gap: 4 },
    rowTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', columnGap: 10, rowGap: 4 },
    client: { flexShrink: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.35, color: c.text },
    pill: { minHeight: 24, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 999, flexShrink: 0 },
    pillText: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
    refRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 9, rowGap: 4 },
    ref: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.reference, fontVariant: ['tabular-nums'], flexShrink: 1 },
    line: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    lineIcon: { height: 20, justifyContent: 'center' },
    action: { flexShrink: 1, fontSize: 15, lineHeight: 20, color: c.text, letterSpacing: -0.15 },
    meta: { flexShrink: 1, fontSize: 13, lineHeight: 20, color: c.textSecondary },
  });
