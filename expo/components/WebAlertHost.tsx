import React, { useEffect, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View, type AlertButton } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';

/**
 * En el navegador, Alert.alert de React Native no hace nada.
 * Este componente lo sustituye por un diálogo propio (con varios botones, cancelar y destructivo),
 * así las confirmaciones de borrar, duplicar, salir, errores, etc. funcionan igual que en el móvil.
 */

type PendingAlert = { id: number; title: string; message?: string; buttons: AlertButton[] };

let queue: PendingAlert[] = [];
let listener: ((q: PendingAlert[]) => void) | null = null;
let nextId = 1;

function emit() {
  listener?.([...queue]);
}

if (Platform.OS === 'web') {
  (Alert as unknown as { alert: typeof Alert.alert }).alert = (title, message, buttons) => {
    queue.push({
      id: nextId++,
      title: title ?? '',
      message: message ?? undefined,
      buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }],
    });
    emit();
  };
}

export default function WebAlertHost() {
  const { colors } = useTheme();
  const { currentUser } = useAuth();
  const conSesion = !!currentUser;
  const [items, setItems] = useState<PendingAlert[]>([]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    listener = setItems;
    setItems([...queue]);
    return () => {
      listener = null;
    };
  }, []);

  // Al cerrarse la sesión no queda en pantalla ningún aviso suyo: uno de ellos enseña la clave del código del móvil
  useEffect(() => {
    if (conSesion) return;
    queue = [];
    emit();
  }, [conSesion]);

  if (Platform.OS !== 'web' || items.length === 0) return null;
  const current = items[0];

  const close = (button?: AlertButton) => {
    queue = queue.filter(a => a.id !== current.id);
    emit();
    // Se ejecuta después de cerrar, para que un nuevo Alert dentro del onPress se muestre bien
    if (button?.onPress) setTimeout(() => button.onPress?.(), 0);
  };

  const cancelButton = current.buttons.find(b => b.style === 'cancel');
  const stacked = current.buttons.length > 2;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => close(cancelButton)}>
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay ?? 'rgba(0,0,0,0.45)' }]} onPress={() => cancelButton && close(cancelButton)}>
        <Pressable style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={() => {}} accessibilityRole="alert" testID="web-alert">
          <Text style={[styles.title, { color: colors.text }]}>{current.title}</Text>
          {!!current.message && <Text style={[styles.message, { color: colors.textSecondary }]}>{current.message}</Text>}
          <View style={[styles.actions, stacked && styles.actionsStacked]}>
            {current.buttons.map((b, i) => {
              const isCancel = b.style === 'cancel';
              const isDestructive = b.style === 'destructive';
              const isPrimary = !isCancel && !isDestructive && (current.buttons.length === 1 || i === current.buttons.length - 1 || stacked);
              return (
                <Pressable
                  key={`${b.text}-${i}`}
                  onPress={() => close(b)}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.button,
                    !stacked && styles.buttonFlex,
                    isCancel && { backgroundColor: colors.fill },
                    isDestructive && { backgroundColor: '#D70015' },
                    isPrimary && { backgroundColor: colors.primaryFill },
                    !isCancel && !isDestructive && !isPrimary && { backgroundColor: colors.fill },
                    pressed && { opacity: 0.8 },
                  ]}
                  testID={`web-alert-btn-${b.text}`}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      // Texto que se lee bien sobre cada fondo (el rojo es el mismo en claro y en oscuro: 5,4:1 con el blanco)
                      { color: isCancel ? colors.text : isPrimary ? colors.onPrimary : isDestructive ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {b.text ?? 'OK'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' } as any) : {}) },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 22,
    borderWidth: 0,
    padding: 22,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  title: { fontSize: 18, fontWeight: '600', marginBottom: 6, letterSpacing: -0.3 },
  message: { fontSize: 15, lineHeight: 21, marginBottom: 4, letterSpacing: -0.15 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  actionsStacked: { flexDirection: 'column' },
  button: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  buttonFlex: { flex: 1 },
  buttonText: { fontSize: 16, fontWeight: '600', letterSpacing: -0.2 },
});
