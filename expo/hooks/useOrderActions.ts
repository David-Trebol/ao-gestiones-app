import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useData } from '@/contexts/DataContext';
import { showToast } from '@/components/Toast';
import { orderRefLabel } from '@/utils/references';
import type { Order } from '@/types';
import { useRuta } from '@/components/home/Ruta';

/**
 * «Duplicar» y «Eliminar» un pedido. Desde el 20/12/2026 están en el editor (antes, en el menú «…» de la ficha,
 * que ya no existe); los avisos, la copia y el «Deshacer» son los mismos de siempre.
 * `beforeLeave` se llama justo antes de salir del editor tras eliminar (para no preguntar «¿Salir sin guardar?»).
 * `beforeDelete` se llama tras confirmar «Eliminar» y antes de borrar: si devuelve false no se borra (el editor
 * comprueba ahí el bloqueo de edición, como al guardar).
 * `busy` dice qué se está haciendo: mientras tanto no se puede repetir (ni crear dos copias con dos toques).
 */
export function useOrderActions({ beforeLeave, beforeDelete }: { beforeLeave?: () => void; beforeDelete?: () => Promise<boolean> } = {}) {
  const router = useRouter();
  const { cerrarHastaCarpeta } = useRuta();
  const { deleteOrder, restoreDeletedOrder, duplicateOrder } = useData();
  const [busy, setBusy] = useState<'duplicate' | 'remove' | null>(null);
  const busyRef = useRef(false);
  const start = useCallback((what: 'duplicate' | 'remove') => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(what);
    return true;
  }, []);
  const stop = useCallback(() => {
    busyRef.current = false;
    setBusy(null);
  }, []);

  const duplicate = useCallback(
    (order: Order, opts?: { unsaved?: boolean }) => {
      if (busyRef.current) return;
      const note = opts?.unsaved ? '\n\nLa copia sale del pedido tal como está guardado: los cambios que aún no has guardado no pasan a la copia.' : '';
      Alert.alert('Duplicar pedido', `Se creará una copia de ${orderRefLabel(order)} como pedido pendiente, sin nº de factura ni de recibo.${note}`, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Duplicar',
          onPress: async () => {
            if (!start('duplicate')) return;
            try {
              const copy = await duplicateOrder(order.id);
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert('Pedido duplicado', `Se ha creado ${orderRefLabel(copy)}.`, [
                { text: 'Seguir aquí', style: 'cancel' },
                { text: 'Abrir la copia', onPress: () => router.replace(`/order-detail?orderId=${encodeURIComponent(copy.id)}` as never) },
              ]);
            } catch (e) {
              Alert.alert('No se pudo duplicar', (e as Error).message);
            } finally {
              stop();
            }
          },
        },
      ]);
    },
    [duplicateOrder, router, start, stop],
  );

  const remove = useCallback(
    (order: Order, opts?: { unsaved?: boolean }) => {
      if (busyRef.current) return;
      const note = opts?.unsaved ? '\n\nLos cambios que aún no has guardado se pierden.' : '';
      Alert.alert('Eliminar pedido', `Se eliminará ${orderRefLabel(order)} y pasará a la papelera. Podrás recuperarlo cuando quieras desde Ajustes › Papelera de pedidos.${note}`, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            if (!start('remove')) return;
            try {
              if (beforeDelete && !(await beforeDelete())) return;
              const deleted = order; // el pedido tal como estaba, para poder deshacerlo
              await deleteOrder(deleted.id);
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              beforeLeave?.();
              // La ficha de este pedido ya no existe: se vuelve a la carpeta en la que se estaba (o a Pedidos)
              cerrarHastaCarpeta();
              // «Deshacer» durante unos segundos: lo vuelve a crear igual (mismo id, archivos e historial), sin ir a la Papelera
              showToast({
                message: `${orderRefLabel(deleted)} eliminado`,
                actionLabel: 'Deshacer',
                busyLabel: 'Recuperando…',
                duration: 10000,
                testID: 'undo-toast',
                onAction: async () => {
                  try {
                    const { order: back, newReference } = await restoreDeletedOrder(deleted);
                    showToast({
                      message: newReference ? `Recuperado como ${orderRefLabel(back)} (su referencia ya la usaba otro pedido)` : `${orderRefLabel(back)} recuperado`,
                      actionLabel: 'Abrir',
                      duration: 6000,
                      testID: 'undo-done-toast',
                      onAction: () => router.push(`/order-detail?orderId=${encodeURIComponent(back.id)}` as never),
                    });
                  } catch (e) {
                    Alert.alert('No se pudo deshacer', `${(e as Error).message} Puedes recuperarlo desde Ajustes › Papelera de pedidos.`);
                  }
                },
              });
            } catch (e) {
              Alert.alert('No se pudo eliminar', (e as Error).message);
            } finally {
              stop();
            }
          },
        },
      ]);
    },
    [deleteOrder, restoreDeletedOrder, beforeLeave, beforeDelete, cerrarHastaCarpeta, router, start, stop],
  );

  return { duplicate, remove, busy };
}
