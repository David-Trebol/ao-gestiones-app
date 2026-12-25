import React, { useCallback, useEffect, useState, type ComponentType } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Button from '@/components/Button';
import { canvas } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { PANTALLAS, type CargarPantalla } from '@/screens';

/** Pantallas ya descargadas: se pintan al momento, sin pasar por «Cargando…» */
const listas = new Map<CargarPantalla, ComponentType>();

async function traer(cargar: CargarPantalla): Promise<ComponentType> {
  const Pantalla = (await cargar()).default;
  listas.set(cargar, Pantalla);
  return Pantalla;
}

/** Una pantalla de `screens/` que se descarga la primera vez que se abre */
export function diferida(cargar: CargarPantalla): ComponentType {
  return function PantallaDiferida() {
    const [Pantalla, setPantalla] = useState<ComponentType | null>(() => listas.get(cargar) ?? null);
    const [fallo, setFallo] = useState(false);
    const [intento, setIntento] = useState(0);

    useEffect(() => {
      if (Pantalla) return;
      let viva = true;
      setFallo(false);
      traer(cargar).then(
        (p) => { if (viva) setPantalla(() => p); },
        (e) => {
          console.warn('[pantalla] No se pudo descargar:', (e as Error)?.message);
          if (viva) setFallo(true);
        },
      );
      return () => { viva = false; };
    }, [Pantalla, intento]);

    const reintentar = useCallback(() => setIntento((n) => n + 1), []);

    if (Pantalla) return <Pantalla />;
    return fallo ? <NoSePudoAbrir onReintentar={reintentar} /> : <Cargando />;
  };
}

/** El círculo sale solo si tarda: con buena conexión la pantalla llega antes y no parpadea */
function Cargando() {
  const { colors } = useTheme();
  const [tarda, setTarda] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTarda(true), 200);
    return () => clearTimeout(t);
  }, []);
  return (
    <View style={[styles.centro, { backgroundColor: canvas(colors) }]} testID="pantalla-cargando">
      {tarda && <ActivityIndicator size="large" color={colors.primary} accessibilityLabel="Cargando la pantalla" />}
    </View>
  );
}

/** Sin conexión, o la app lleva abierta desde antes de publicar una versión nueva y ese archivo ya no existe */
function NoSePudoAbrir({ onReintentar }: { onReintentar: () => void }) {
  const { colors } = useTheme();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: canvas(colors) }} contentContainerStyle={styles.aviso} testID="pantalla-fallo">
      <Text style={[styles.titulo, { color: colors.text }]} accessibilityRole="header">No se pudo abrir esta pantalla</Text>
      <Text style={[styles.texto, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
        {Platform.OS === 'web'
          ? 'Comprueba la conexión y vuelve a intentarlo. Si sigue igual, recarga la página: puede que haya una versión nueva de la app.'
          : 'Vuelve a intentarlo. Si sigue igual, cierra la app y ábrela otra vez.'}
      </Text>
      <View style={styles.botones}>
        <Button label="Reintentar" variant="primary" onPress={onReintentar} testID="pantalla-reintentar" />
        {Platform.OS === 'web' && <Button label="Recargar la página" onPress={() => window.location.reload()} testID="pantalla-recargar" />}
      </View>
    </ScrollView>
  );
}

/**
 * Con la sesión abierta y la app sin nada que hacer, baja el resto de pantallas una a una. Así abrir una es inmediato
 * y, si se publica una versión nueva con la app abierta, ya no le falta ningún archivo.
 */
export function usePrecargarPantallas() {
  useEffect(() => {
    let sigue = true;
    const bajar = async () => {
      for (const cargar of Object.values(PANTALLAS)) {
        if (!sigue) return;
        // si una falla se deja estar: se volverá a pedir al abrirla
        if (!listas.has(cargar)) await traer(cargar).catch(() => {});
      }
    };
    const t = setTimeout(() => void bajar(), 1500);
    return () => {
      sigue = false;
      clearTimeout(t);
    };
  }, []);
}

const styles = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  aviso: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  titulo: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.45, textAlign: 'center' },
  texto: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 400, marginTop: 8 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 20 },
});
