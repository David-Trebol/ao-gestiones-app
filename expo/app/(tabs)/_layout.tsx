import React, { useEffect, useRef } from 'react';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { Platform, useWindowDimensions } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { sceneBackground } from '@/constants/theme';
import { usePrecargarPantallas } from '@/components/PantallaDiferida';
import AppNav, { NAV_SIDE_MIN } from '@/components/AppNav';
import { FOCUS_SEARCH_EVENT } from '@/constants/navigation';

/**
 * Atajo Ctrl + K (Cmd + K en Mac) desde cualquier pantalla: abre el Buscador con el cursor en su campo.
 * Si ya estás en el Buscador, solo lleva el cursor al campo (y selecciona lo escrito).
 */
function useSearchShortcut() {
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== 'k' && e.code !== 'KeyK') return;
      // con una ventana de aviso abierta no se cambia de pantalla por debajo
      if (document.querySelector('[data-testid="web-alert"]')) return;
      e.preventDefault();
      if (!pathRef.current.startsWith('/buscador')) router.navigate('/buscador' as never);
      setTimeout(() => window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT)), 120);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);
}

export default function TabLayout() {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const side = width >= NAV_SIDE_MIN;
  useSearchShortcut();
  usePrecargarPantallas();

  return (
    <Tabs
      tabBar={props => <AppNav {...props} />}
      // Cada cambio de pestaña es un paso más del historial (antes algunos lo sustituían): así «atrás» del navegador
      // y «‹ Buscador» de un pedido abierto desde el Buscador vuelven a la pestaña de antes (20/12/2026)
      backBehavior="fullHistory"
      screenOptions={{
        headerShown: false,
        tabBarPosition: side ? 'left' : 'bottom',
        sceneStyle: sceneBackground(colors),
      }}
    >
      <Tabs.Screen name="(home)" options={{ title: 'Pedidos' }} />
      <Tabs.Screen name="manufacturers" options={{ title: 'Referencias de pedido' }} />
      <Tabs.Screen name="suppliers" options={{ title: 'Fabricantes' }} />
      <Tabs.Screen name="graficos" options={{ title: 'Gráficos' }} />
      <Tabs.Screen name="settings" options={{ title: 'Ajustes' }} />
      <Tabs.Screen name="buscador" options={{ title: 'Buscador' }} />
      {/* Dirección antigua de la búsqueda: lleva al Buscador */}
      <Tabs.Screen name="search" options={{ href: null, title: 'Buscar' }} />
    </Tabs>
  );
}
