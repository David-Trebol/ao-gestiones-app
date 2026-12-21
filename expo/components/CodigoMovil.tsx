import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Copy, Smartphone } from '@/components/icons';
import { usePageLayout } from '@/components/Page';
import Ventana, { Casilla } from '@/components/Ventana';
import { useAuth, type CodigoNuevo } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useGuardado } from '@/hooks/useGuardado';
import { CIFRAS, claveLegible, limpiaCodigo } from '@/utils/codigoMovil';

const SIN_APUNTAR = '\n\nNo se ha podido apuntar en el registro de administración.';

/** Copia la clave al portapapeles. `false` si el navegador no deja */
async function copiarClave(clave: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(clave);
    return true;
  } catch {
    return false;
  }
}

/** Al terminar se enseña otra vez la clave: con el código escrito la ventana se cierra sola y ya no se puede volver a ver */
function avisarActivado(clave: string, sinApuntar?: boolean) {
  Alert.alert(
    'Código del móvil activado',
    `Desde ahora, para entrar te pediremos también el código de tu teléfono, en este y en los demás dispositivos.${sinApuntar ? SIN_APUNTAR : ''}\n\nGuarda esta clave en un sitio seguro. Si pierdes el teléfono, es lo que te deja tener los códigos en otro, y no se puede volver a ver:\n\n${claveLegible(clave)}`,
    // «Hecho» no lleva estilo de cancelar a propósito: así tocar fuera no cierra el aviso sin haber guardado la clave
    [
      { text: 'Hecho' },
      {
        text: 'Copiar clave',
        onPress: async () => {
          if (await copiarClave(clave)) Alert.alert('Clave copiada', 'Pégala ahora en un sitio seguro, como tu gestor de contraseñas.');
          else Alert.alert('No se pudo copiar', `Apúntala a mano:\n\n${claveLegible(clave)}`);
        },
      },
    ],
  );
}

/**
 * Ventana para activar el código del móvil: añadir AO Gestiones a la app de códigos (con la cámara en el ordenador, con un
 * botón en el propio teléfono, o con la clave a mano) y confirmarlo con el primer código. Hasta entonces no cambia nada.
 */
export function VentanaCodigo({ visible, onCerrar }: { visible: boolean; onCerrar: () => void }) {
  const { colors } = useTheme();
  const { prepararCodigo, descartarCodigo, activarCodigo } = useAuth();
  const { mobile, short } = usePageLayout();
  // En el propio teléfono no se puede apuntar la cámara a la pantalla: se abre la app de códigos con un enlace
  const telefono = mobile || short;
  const enFila = short || !telefono;
  const { busy, abrir, guardar } = useGuardado();
  const [datos, setDatos] = useState<CodigoNuevo | null>(null);
  const [error, setError] = useState('');
  const [codigo, setCodigo] = useState('');
  const [copiada, setCopiada] = useState(false);
  const entrada = useRef<TextInput>(null);

  // Cada vez que se abre empieza de cero, antes de pintar nada: si no, asomaría un instante la clave anterior, que ya no vale
  const [abierta, setAbierta] = useState(false);
  if (visible !== abierta) {
    setAbierta(visible);
    if (visible) {
      setDatos(null);
      setError('');
      setCodigo('');
      setCopiada(false);
    }
  }

  useEffect(() => {
    if (!visible) return;
    let vigente = true;
    abrir();
    void prepararCodigo().then(r => {
      if (!vigente) {
        // se cerró la ventana antes de que llegara: no se deja a medias
        if (r.datos) void descartarCodigo(r.datos.id);
        return;
      }
      if (r.datos) setDatos(r.datos);
      else setError(r.error || 'No se pudo preparar el código.');
    });
    return () => {
      vigente = false;
    };
  }, [visible, abrir, prepararCodigo, descartarCodigo]);

  const cerrar = () => {
    // mientras se comprueba no se cierra: se quitaría justo lo que se está activando
    if (busy) return;
    if (datos) void descartarCodigo(datos.id);
    onCerrar();
  };

  const activar = (valor = codigo) => {
    if (!datos) return;
    if (valor.length < CIFRAS) {
      setError(`Escribe las ${CIFRAS} cifras que enseña tu app de códigos.`);
      entrada.current?.focus();
      return;
    }
    setError('');
    void guardar(
      async () => {
        const r = await activarCodigo(datos.id, valor);
        if (!r.success) throw new Error(r.error);
        return r;
      },
      r => {
        onCerrar();
        avisarActivado(datos.clave, r.sinApuntar);
      },
      e => {
        setError(e.message);
        setCodigo('');
        entrada.current?.focus();
      },
    );
  };

  const copiar = async () => {
    if (!datos) return;
    if (await copiarClave(datos.clave)) setCopiada(true);
    else setError('No se pudo copiar. Mantén pulsada la clave para seleccionarla.');
  };

  const clave = !!datos && (
    <View style={[styles.clave, { backgroundColor: colors.fill }]}>
      <View style={styles.claveTexto}>
        <Text style={[styles.pequeno, { color: colors.textSecondary }]}>Clave (guárdala también en un sitio seguro)</Text>
        <Text style={[styles.claveValor, { color: colors.text }]} selectable testID="codigo-clave">{claveLegible(datos.clave)}</Text>
      </View>
      <Pressable onPress={() => void copiar()} style={styles.copiar} accessibilityRole="button" accessibilityLabel={copiada ? 'Clave copiada' : 'Copiar la clave'} testID="codigo-copiar">
        {copiada ? <Check size={16} color={colors.success} strokeWidth={2.4} /> : <Copy size={16} color={colors.primary} strokeWidth={2.2} />}
        <Text style={[styles.copiarTexto, { color: copiada ? colors.success : colors.primary }]}>{copiada ? 'Copiada' : 'Copiar'}</Text>
      </Pressable>
    </View>
  );

  return (
    <Ventana
      visible={visible}
      titulo="Código del móvil"
      subtitulo="Para entrar hará falta tu contraseña y, además, un código que solo sale en tu teléfono."
      onCerrar={cerrar}
      accion={busy ? 'Activando…' : 'Activar'}
      onAccion={() => activar()}
      ocupado={busy || !datos}
      testIDAccion="codigo-activar"
      error={error}
      testIDError="codigo-error"
      ancha={!telefono}
    >
      {datos ? (
        <>
          <View style={[styles.paso, enFila && styles.pasoAncho]}>
            <Text style={[styles.pasoTitulo, { color: colors.text }]}>1. Añádelo a tu app de códigos</Text>
            <Text style={[styles.texto, { color: colors.textSecondary }]}>
              {telefono
                ? 'Sirve la app Contraseñas del iPhone, Google Authenticator o cualquier otra de códigos.'
                : 'En el teléfono, abre la app Contraseñas del iPhone, Google Authenticator u otra de códigos, y apunta con la cámara a este dibujo.'}
            </Text>
            {telefono ? (
              // en la web, enlace de verdad: así el teléfono lo abre en la app de códigos
              <Pressable
                {...(Platform.OS === 'web' ? ({ href: datos.enlace } as object) : { onPress: () => void Linking.openURL(datos.enlace).catch(() => setError('No se encontró ninguna app de códigos. Añade la clave a mano.')) })}
                style={[styles.abrir, { backgroundColor: colors.primarySoft }]}
                accessibilityRole="link"
                testID="codigo-enlace"
              >
                <Smartphone size={18} color={colors.primaryOnTint} strokeWidth={2.2} />
                <Text style={[styles.abrirTexto, { color: colors.primaryOnTint }]}>Abrir app de códigos</Text>
              </Pressable>
            ) : (
              <View style={styles.qrCaja}>
                <Image source={{ uri: datos.qr }} style={styles.qr} resizeMode="contain" accessibilityLabel="Dibujo para la cámara de la app de códigos" testID="codigo-qr" />
              </View>
            )}
            {clave}
          </View>
          <View style={[styles.paso, enFila && styles.pasoAncho]}>
            <Text style={[styles.pasoTitulo, { color: colors.text }]}>2. Escribe el código que te enseña</Text>
            <Casilla
              ref={entrada}
              etiqueta={`Código de ${CIFRAS} cifras`}
              value={codigo}
              onChangeText={t => { const c = limpiaCodigo(t); setCodigo(c); setError(''); if (c.length === CIFRAS) activar(c); }}
              inputMode="numeric"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              returnKeyType="go"
              onSubmitEditing={() => activar()}
              style={styles.codigo}
              testID="codigo-casilla"
            />
          </View>
        </>
      ) : error ? null : (
        <View style={styles.cargando}><ActivityIndicator color={colors.primary} /></View>
      )}
    </Ventana>
  );
}

/** Quitar el código, tras confirmarlo. `alTerminar` recibe lo que haya que decir */
export function confirmarQuitarCodigo(quitarCodigo: () => Promise<{ success: boolean; error?: string; sinApuntar?: boolean }>) {
  Alert.alert(
    '¿Quitar el código del móvil?',
    'Para entrar bastará con tu contraseña. Si has cambiado de teléfono, quítalo y actívalo otra vez con el nuevo.',
    [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: async () => {
          const r = await quitarCodigo();
          if (r.success) Alert.alert('Código del móvil quitado', `Para entrar basta con tu contraseña.${r.sinApuntar ? SIN_APUNTAR : ''}`);
          else Alert.alert('No se pudo quitar', r.error || 'Inténtalo de nuevo.');
        },
      },
    ],
  );
}

const styles = StyleSheet.create({
  paso: { marginTop: 18, gap: 8 },
  pasoAncho: { flex: 1, minWidth: 0 },
  pasoTitulo: { fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.25 },
  texto: { fontSize: 14, lineHeight: 19 },
  pequeno: { fontSize: 12, lineHeight: 16 },
  // siempre blanca, también en oscuro: la cámara necesita el dibujo negro sobre blanco y con margen
  qrCaja: { alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: 14, padding: 12, marginVertical: 4 },
  qr: { width: 176, height: 176 },
  clave: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingLeft: 14, paddingRight: 4, paddingVertical: 8 },
  claveTexto: { flex: 1, minWidth: 0, gap: 2 },
  claveValor: { fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: 0.4, fontVariant: ['tabular-nums'] },
  copiar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 44, minWidth: 44, paddingHorizontal: 10, borderRadius: 12 },
  copiarTexto: { fontSize: 14, fontWeight: '600' },
  abrir: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 999, paddingHorizontal: 16 },
  abrirTexto: { fontSize: 16, fontWeight: '600', letterSpacing: -0.2 },
  codigo: { fontSize: 22, fontWeight: '600', letterSpacing: 6, textAlign: 'center', fontVariant: ['tabular-nums'] },
  cargando: { paddingVertical: 40, alignItems: 'center', flexGrow: 1 },
});
