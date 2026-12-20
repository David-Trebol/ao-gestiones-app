import React, { useCallback } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useData } from '@/contexts/DataContext';
import FolderTile from '@/components/home/FolderTile';
import EmptyState from '@/components/EmptyState';
import { usePageLayout } from '@/components/Page';
import { AnimatedGridItem, CarpetaCargando, CarpetaError, CarpetaPagina, CarpetasGrid, useCarpetasGrid } from '@/components/home/Carpetas';
import { DESDE, esDesde, hrefDe, useRuta, type Volver } from '@/components/home/Ruta';
import { setPedidosVista } from '@/hooks/usePedidosVista';
import type { Manufacturer } from '@/types';

/** Carpeta de un año (Pedidos › 2026): sus referencias de pedido. Dirección: /pedidos/2026 */
export default function CarpetaAnio() {
  const router = useRouter();
  const params = useLocalSearchParams<{ year: string; desde?: string }>();
  const year = Number(params.year);
  const valido = Number.isInteger(year) && year >= 2000 && year <= 2100;
  const desde = esDesde(params.desde) ? params.desde : undefined;
  const { orders, years, manufacturers, isLoading, loadError, getOrdersByYear, getManufacturersForYear } = useData();
  const { itemWidth } = useCarpetasGrid();
  const { mobile } = usePageLayout();
  const { irA, volverDesde } = useRuta();

  const subir = useCallback(() => {
    setPedidosVista('carpetas');
    irA({});
  }, [irA]);
  const volver: Volver = desde ? { label: DESDE[desde].label, run: () => volverDesde(desde) } : { label: 'Pedidos', run: subir };

  const abrir = useCallback(
    (m: Manufacturer) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push(hrefDe({ year, code: m.code, id: m.id }) as never);
    },
    [router, year],
  );
  // En móvil, «Nuevo» arriba como en Pedidos (en ordenador está en la barra lateral)
  const nuevo = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push('/order-form' as never);
  }, [router]);

  if (isLoading) return <CarpetaCargando />;
  // si algo no cargó, el aviso con «Reintentar» (no una carpeta vacía que quizá no lo está)
  if (loadError && (orders.length === 0 || manufacturers.length === 0 || years.length === 0)) return <CarpetaError message={loadError} />;

  if (!valido || (!years.includes(year) && getOrdersByYear(year).length === 0)) {
    return (
      <CarpetaPagina lugar={{}} titulo="Carpeta no encontrada" volver={{ label: 'Pedidos', run: subir }}>
        <EmptyState title="Esta carpeta no existe" description="Vuelve a Pedidos y elige un año." actionLabel="Ir a Pedidos" onAction={subir} />
      </CarpetaPagina>
    );
  }

  const refs = getManufacturersForYear(year);
  const yearOrders = getOrdersByYear(year);

  return (
    <CarpetaPagina
      lugar={{ year }}
      titulo={String(year)}
      subtitulo={refs.length ? 'Elige una referencia para ver sus pedidos' : undefined}
      volver={volver}
      onNuevo={mobile ? nuevo : undefined}
    >
      {refs.length === 0 ? (
        <EmptyState title={`No hay referencias de pedido en ${year}`} description="Añade una referencia a este año desde «Referencias de pedido»" />
      ) : (
        <CarpetasGrid>
          {refs.map((m, index) => (
            <AnimatedGridItem key={m.id} index={index} width={itemWidth}>
              <FolderTile
                kind="manufacturer"
                title={m.name}
                code={m.code}
                orders={yearOrders.filter(o => o.manufacturer_id === m.id)}
                onPress={() => abrir(m)}
                testID={`manufacturer-folder-${m.code}`}
              />
            </AnimatedGridItem>
          ))}
        </CarpetasGrid>
      )}
    </CarpetaPagina>
  );
}
