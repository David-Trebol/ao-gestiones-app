import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NAV_FULL_MIN, NAV_SIDE_MIN, NAV_WIDTH_COMPACT, NAV_WIDTH_FULL } from '@/components/AppNav';
import { NATIVE_DRIVER, motion } from '@/constants/animation';
import { useTheme } from '@/contexts/ThemeContext';

/**
 * Aviso breve que aparece abajo unos segundos, con un botón opcional (p. ej. «Deshacer» al eliminar un pedido).
 * Se llama desde cualquier sitio con `showToast({ … })`; solo hay uno a la vez (el nuevo sustituye al anterior).
 * Sigue visible aunque cambie la pantalla (por ejemplo, al volver a la lista tras eliminar).
 */
export type ToastOptions = {
  message: string;
  /** Texto del botón (p. ej. «Deshacer») */
  actionLabel?: string;
  /** Lo que hace el botón; mientras tarda, el botón dice `busyLabel` y el aviso no se cierra solo */
  onAction?: () => void | Promise<void>;
  busyLabel?: string;
  /** Milisegundos en pantalla (por defecto 8000) */
  duration?: number;
  testID?: string;
};
type ToastItem = ToastOptions & { id: number };

const DEFAULT_MS = 8000;
const AFTER_HOVER_MS = 3000;

let current: ToastItem | null = null;
let listener: ((t: ToastItem | null) => void) | null = null;
let nextId = 1;

export function showToast(opts: ToastOptions) {
  current = { ...opts, id: nextId++ };
  listener?.(current);
}

export function hideToast() {
  current = null;
  listener?.(null);
}

export default function ToastHost() {
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [item, setItem] = useState<ToastItem | null>(current);
  const [busy, setBusy] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(12)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    listener = setItem;
    setItem(current);
    return () => {
      listener = null;
    };
  }, []);

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  /** Se oculta con un fundido corto; si mientras tanto salió otro aviso, no lo toca */
  const dismiss = useCallback(
    (id: number) => {
      clearTimer();
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: motion.fast, easing: motion.easeIn, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(lift, { toValue: 8, duration: motion.fast, easing: motion.easeIn, useNativeDriver: NATIVE_DRIVER }),
      ]).start(() => {
        if (current?.id === id) hideToast();
      });
    },
    [clearTimer, lift, opacity],
  );

  const arm = useCallback(
    (id: number, ms: number) => {
      clearTimer();
      timer.current = setTimeout(() => {
        if (!busyRef.current) dismiss(id);
      }, ms);
    },
    [clearTimer, dismiss],
  );

  // Cada aviso nuevo entra con un fundido corto y arranca su cuenta atrás
  const id = item?.id;
  const ms = item?.duration;
  useEffect(() => {
    if (id == null) return undefined;
    busyRef.current = false;
    setBusy(false);
    opacity.setValue(0);
    lift.setValue(12);
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: motion.base, easing: motion.easeOut, useNativeDriver: NATIVE_DRIVER }),
      Animated.timing(lift, { toValue: 0, duration: motion.base, easing: motion.easeOut, useNativeDriver: NATIVE_DRIVER }),
    ]).start();
    arm(id, ms ?? DEFAULT_MS);
    return clearTimer;
  }, [id, ms, arm, clearTimer, lift, opacity]);

  if (!item) return null;

  const side = width >= NAV_SIDE_MIN;
  const navWidth = width >= NAV_FULL_MIN ? NAV_WIDTH_FULL : side ? NAV_WIDTH_COMPACT : 0;
  // en el móvil, justo encima de la barra inferior flotante (64 px de barra + su margen)
  const bottom = side ? 24 : 64 + Math.max(insets.bottom, 12) + 12;
  const bg = isDark ? colors.surfaceElevated : '#002A39';
  const fg = isDark ? colors.text : '#FFFFFF';
  const web = Platform.OS === 'web';

  const run = async () => {
    if (busyRef.current || !item.onAction) return;
    busyRef.current = true;
    setBusy(true);
    clearTimer();
    try {
      await item.onAction();
    } finally {
      busyRef.current = false;
      // si la acción mostró otro aviso, ese sigue; si no, este se despide
      if (current?.id === item.id) dismiss(item.id);
    }
  };

  return (
    <View pointerEvents="box-none" style={[styles.layer, { left: navWidth, bottom }]}>
      <Animated.View style={{ opacity, transform: [{ translateY: lift }], width: '100%', maxWidth: 440 }}>
        <View
          // con el ratón encima el aviso no se cierra; al quitarlo, se cierra a los pocos segundos
          {...(web
            ? ({
                onMouseEnter: () => clearTimer(),
                onMouseLeave: () => {
                  if (!busyRef.current) arm(item.id, AFTER_HOVER_MS);
                },
              } as object)
            : {})}
          role="status"
          aria-live="polite"
          testID={item.testID ?? 'toast'}
          style={[styles.toast, { backgroundColor: bg, borderColor: isDark ? colors.border : 'transparent' }, web && ({ boxShadow: '0 10px 30px rgba(0,0,0,0.28)' } as object)]}
        >
          <Text style={[styles.message, { color: fg }]} testID="toast-message">
            {item.message}
          </Text>
          {!!item.actionLabel && (
            <Pressable
              onPress={() => void run()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ busy, disabled: busy }}
              testID="toast-action"
              style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }, web && ({ cursor: busy ? 'default' : 'pointer' } as object)]}
            >
              <Text style={styles.actionText}>{busy ? item.busyLabel ?? 'Un momento…' : item.actionLabel}</Text>
            </Pressable>
          )}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', right: 0, alignItems: 'center', paddingHorizontal: 16, zIndex: 1000 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    paddingVertical: 6,
    paddingLeft: 18,
    paddingRight: 8,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
  },
  message: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '500', letterSpacing: -0.15 },
  // naranja de la marca sobre azul petróleo: 6,3:1
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 15, fontWeight: '700', color: '#FF8718', letterSpacing: -0.1 },
});
