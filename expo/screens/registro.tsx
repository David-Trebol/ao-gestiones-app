import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CabeceraDetalle, RutaFija, useRuta, type Volver } from '@/components/home/Ruta';
import { AlertTriangle, Download, History, KeyRound, Lock, Mail, Shield, ShieldCheck, Smartphone, Trash2, User, UserPlus } from '@/components/icons';
import { useCollapsingTitle, usePageLayout } from '@/components/Page';
import Button from '@/components/Button';
import EmptyState from '@/components/EmptyState';
import { IconTile } from '@/components/Tiles';
import { canvas, panel } from '@/constants/theme';
import { enter } from '@/constants/motion';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useAdminLog } from '@/hooks/useAdminLog';
import { historyDate } from '@/hooks/useOrderHistory';
import { estadoRevision, textoDeApunte, type Dibujo } from '@/utils/registro';

const ICONOS: Record<Dibujo, typeof History> = {
  copia: Download,
  borrado: Trash2,
  codigo: Smartphone,
  alta: UserPlus,
  rol: Shield,
  cuenta: User,
  clave: KeyRound,
  email: Mail,
  revision: AlertTriangle,
  otro: History,
};

/**
 * Registro de administración: quién descargó una copia, borró datos o cambió usuarios, y cuándo. Solo se puede leer.
 * Arriba, cómo salió la última revisión de permisos que el servidor se hace a sí mismo cada lunes.
 */
export default function RegistroScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { anterior, atras } = useRuta();
  const { content, bottomSpace, mobile } = usePageLayout();
  const { shown, scrollProps } = useCollapsingTitle(84);
  const volver: Volver = { label: 'Ajustes', run: () => (anterior() ? atras() : router.replace('/settings')) };
  const { paginas, revision } = useAdminLog(isAdmin);
  const apuntes = useMemo(() => (paginas.data?.pages ?? []).flat(), [paginas.data]);
  const estado = revision.isError ? { ok: false, texto: `No se ha podido leer la última revisión. ${(revision.error as Error).message}` } : estadoRevision(revision.data ?? null);

  return (
    <View style={{ flex: 1, backgroundColor: canvas(colors) }}>
      <RutaFija shown={shown} volver={volver} actual="Registro de administración" />
      <ScrollView {...scrollProps} style={{ flex: 1 }} contentContainerStyle={[content, { paddingBottom: bottomSpace }]} showsVerticalScrollIndicator={false}>
        <CabeceraDetalle
          volver={volver}
          titulo="Registro de administración"
          subtitulo={isAdmin ? 'Copias de seguridad, cambios de usuarios y borrados: quién lo hizo y cuándo. No se puede cambiar ni borrar.' : undefined}
          testID="registro"
        />

        {!isAdmin ? (
          <View style={[styles.tarjeta, panel(colors, isDark)]} testID="registro-sin-permiso">
            <EmptyState icon={<Lock size={32} color={colors.textTertiary} strokeWidth={1.6} />} title="Solo para administradores" description="Aquí queda escrito lo que hacen los administradores." />
          </View>
        ) : paginas.isPending ? (
          <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
        ) : paginas.isError && !apuntes.length ? (
          <View style={[styles.tarjeta, styles.aviso, panel(colors, isDark)]}>
            <Text style={[styles.titulo, { color: colors.text }]}>No se pudo abrir el registro</Text>
            <Text style={[styles.detalle, { color: colors.textSecondary }]}>{(paginas.error as Error).message}</Text>
            <Button label="Reintentar" onPress={() => void paginas.refetch()} style={styles.boton} />
          </View>
        ) : (
          <>
            {!revision.isPending && (
              <View style={[styles.tarjeta, styles.fila, panel(colors, isDark), enter(0, 'rise')]} testID="registro-revision">
                <IconTile Icon={estado.ok ? ShieldCheck : AlertTriangle} danger={!estado.ok} />
                <View style={styles.texto}>
                  <Text style={[styles.titulo, { color: colors.text }]}>Permisos del servidor</Text>
                  <Text style={[styles.detalle, { color: estado.ok ? colors.textSecondary : colors.error }]}>
                    {estado.texto}{revision.data ? ` ${historyDate(revision.data.at)}` : ''}
                  </Text>
                  <Text style={[styles.detalle, { color: colors.textSecondary }]}>Cada lunes, el servidor se hace pasar por un usuario normal y comprueba que no puede hacer nada de administrador.</Text>
                </View>
              </View>
            )}

            {apuntes.length === 0 ? (
              <View style={[styles.tarjeta, panel(colors, isDark), enter(1, 'rise')]} testID="registro-vacio">
                <EmptyState icon={<History size={32} color={colors.textTertiary} strokeWidth={1.6} />} title="Todavía no hay nada" description="Cuando un administrador descargue una copia, cambie un usuario o borre datos, quedará escrito aquí." />
              </View>
            ) : (
              <View style={[styles.tarjeta, panel(colors, isDark), enter(1, 'rise')]} testID="registro-lista">
                {apuntes.map((a, i) => {
                  const t = textoDeApunte(a);
                  // en pantalla ancha, quién y cuándo van en su columna, a la derecha
                  const quien = <Text style={[styles.detalle, !mobile && styles.quien, { color: colors.textSecondary }]}>{a.actor_name ? `${a.actor_name} · ` : ''}{historyDate(a.at)}</Text>;
                  return (
                    <View key={a.id} style={[styles.fila, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]} testID={`registro-${a.id}`}>
                      <IconTile Icon={ICONOS[t.dibujo]} danger={t.grave} />
                      <View style={styles.texto}>
                        <Text style={[styles.titulo, { color: colors.text }]}>{t.titulo}</Text>
                        {!!t.detalle && <Text style={[styles.detalle, { color: colors.text }]}>{t.detalle}</Text>}
                        {mobile && quien}
                      </View>
                      {!mobile && quien}
                    </View>
                  );
                })}
              </View>
            )}

            {paginas.isFetchNextPageError && (
              <Text style={[styles.detalle, { color: colors.error }]} accessibilityRole="alert" testID="registro-error-mas">No se ha podido cargar más. {(paginas.error as Error).message}</Text>
            )}
            {paginas.hasNextPage && (
              <Button label={paginas.isFetchingNextPage ? 'Cargando…' : 'Ver más'} busy={paginas.isFetchingNextPage} onPress={() => void paginas.fetchNextPage()} style={styles.boton} testID="registro-mas" />
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: 48, alignItems: 'center' },
  tarjeta: { borderRadius: 22, overflow: 'hidden', marginBottom: 16 },
  aviso: { padding: 18, gap: 6 },
  fila: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 18, paddingVertical: 14 },
  texto: { flex: 1, minWidth: 0, gap: 2 },
  titulo: { fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.25 },
  detalle: { fontSize: 14, lineHeight: 19 },
  quien: { flexShrink: 0, maxWidth: '45%', textAlign: 'right', lineHeight: 21, fontVariant: ['tabular-nums'] },
  boton: { alignSelf: 'flex-start', marginTop: 6 },
});
