import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import EmptyState from '@/components/EmptyState';
import { OrderCards, OrderTable } from '@/components/home/OrdersDashboard';
import { CarpetaCargando, CarpetaError, CarpetaPagina, useCarpetasGrid } from '@/components/home/Carpetas';
import { DESDE, esDesde, useRuta, type Volver } from '@/components/home/Ruta';
import { setPedidosVista } from '@/hooks/usePedidosVista';
import { sortByReferenceDesc } from '@/utils/references';
import { plural } from '@/utils/text';
import type { Order } from '@/types';

/** Carpeta de una referencia en un año (Pedidos › 2026 › ESP): sus pedidos, la referencia más alta arriba. Dirección: /pedidos/2026/ESP */
export default function CarpetaReferencia() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ year: string; ref: string; desde?: string }>();
  const year = Number(params.year);
  const code = String(params.ref ?? '');
  const desde = esDesde(params.desde) ? params.desde : undefined;
  const { orders, years, manufacturers, isLoading, loadError, getOrdersByYear, getManufacturersForYear, getOrdersByManufacturerAndYear } = useData();
  const { useTable, twoCols } = useCarpetasGrid();
  const { irA, volverDesde } = useRuta();

  // el código de la dirección (ESP); si no, el identificador interno
  const m = useMemo(
    () => manufacturers.find(x => x.code.toUpperCase() === code.toUpperCase()) ?? manufacturers.find(x => x.id === code),
    [manufacturers, code],
  );
  const valido = Number.isInteger(year) && year >= 2000 && year <= 2100;
  // el año existe y la referencia tiene carpeta en él (está activa ese año o tiene pedidos), como en la carpeta del año
  const anioExiste = useMemo(() => valido && (years.includes(year) || getOrdersByYear(year).length > 0), [valido, years, year, getOrdersByYear]);
  const enAnio = useMemo(() => !!m && anioExiste && getManufacturersForYear(year).some(x => x.id === m.id), [m, anioExiste, year, getManufacturersForYear]);
  const lista = useMemo(() => (m && enAnio ? sortByReferenceDesc(getOrdersByManufacturerAndYear(m.id, year)) : []), [m, enAnio, year, getOrdersByManufacturerAndYear]);
  // Una carpeta puede tener cientos de pedidos: se pintan de 50 en 50 para que la pantalla vaya fluida
  const [shown, setShown] = useState(50);
  useEffect(() => setShown(50), [m?.id, year]);

  const subirAPedidos = useCallback(() => {
    setPedidosVista('carpetas');
    irA({});
  }, [irA]);
  const volver: Volver = desde
    ? { label: DESDE[desde].label, run: () => volverDesde(desde) }
    : anioExiste
      ? { label: String(year), run: () => irA({ year }) }
      : { label: 'Pedidos', run: subirAPedidos };

  const abrirPedido = useCallback(
    (o: Order) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push(`/order-detail?orderId=${encodeURIComponent(o.id)}` as never);
    },
    [router],
  );
  const nuevo = useCallback(() => {
    if (!m || !enAnio) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push(`/order-form?manufacturerId=${encodeURIComponent(m.id)}&year=${year}` as never);
  }, [m, enAnio, router, year]);

  if (isLoading) return <CarpetaCargando />;
  // si algo no cargó, el aviso con «Reintentar» (no «no encontrada» ni una carpeta vacía)
  if (loadError && (orders.length === 0 || manufacturers.length === 0 || years.length === 0)) return <CarpetaError message={loadError} />;

  if (!anioExiste) {
    return (
      <CarpetaPagina lugar={{}} titulo="Carpeta no encontrada" volver={volver}>
        <EmptyState title="Este año no existe" description="Vuelve a Pedidos y elige un año." actionLabel="Ir a Pedidos" onAction={subirAPedidos} />
      </CarpetaPagina>
    );
  }
  if (!m || !enAnio) {
    return (
      <CarpetaPagina lugar={{ year }} titulo="Carpeta no encontrada" volver={volver}>
        <EmptyState
          title={m ? `«${m.code}» no está en ${year}` : `No hay ninguna referencia «${code}»`}
          description={`Vuelve a ${year} y elige una referencia.`}
          actionLabel={`Ir a ${year}`}
          onAction={() => irA({ year })}
        />
      </CarpetaPagina>
    );
  }

  return (
    <CarpetaPagina lugar={{ year, code: m.code, id: m.id }} titulo={m.name} subtitulo={`${plural(lista.length, 'pedido')} en ${year}`} volver={volver} onNuevo={nuevo}>
      {lista.length === 0 ? (
        <EmptyState title="No hay pedidos" description="No se encontraron pedidos con esta referencia" actionLabel="Nuevo pedido" crear onAction={nuevo} />
      ) : (
        <>
          {useTable ? (
            <OrderTable orders={lista.slice(0, shown)} onOpen={abrirPedido} />
          ) : (
            <OrderCards orders={lista.slice(0, shown)} onOpen={abrirPedido} twoCols={twoCols} />
          )}
          {lista.length > shown && (
            <Pressable onPress={() => setShown(n => n + 50)} style={({ pressed }) => [st.moreBtn, { opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button" testID="folder-more">
              <Text style={[st.moreText, { color: colors.primaryOnTint }]}>
                Mostrar más ({shown} de {lista.length})
              </Text>
            </Pressable>
          )}
        </>
      )}
    </CarpetaPagina>
  );
}

const st = StyleSheet.create({
  moreBtn: { alignSelf: 'center', marginTop: 12, minHeight: 44, paddingHorizontal: 18, justifyContent: 'center' },
  moreText: { fontSize: 14, fontWeight: '600' },
});
