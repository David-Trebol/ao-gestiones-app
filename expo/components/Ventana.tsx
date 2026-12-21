import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { enter } from '@/constants/motion';
import { webInputReset } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { usePageLayout } from '@/components/Page';

interface Props {
  visible: boolean;
  titulo: string;
  subtitulo?: string;
  /** Cierra sin guardar: «Cancelar», Escape o «atrás» */
  onCerrar: () => void;
  /** Texto del botón que guarda: «Crear» si es algo nuevo, «Guardar» si se cambia algo que ya existe */
  accion: string;
  onAccion: () => void;
  ocupado?: boolean;
  testIDAccion?: string;
  /** Lo que ha salido mal: siempre a la vista, justo encima de los botones */
  error?: string;
  testIDError?: string;
  /** Contenido en dos columnas también en pantallas grandes, no solo en el móvil tumbado */
  ancha?: boolean;
  children: React.ReactNode;
}

/** Ventana para crear o cambiar algo (un año, una referencia, un fabricante): título, casillas y «Cancelar» · «Crear» */
export default function Ventana({ visible, titulo, subtitulo, onCerrar, accion, onAccion, ocupado, testIDAccion, error, testIDError, ancha, children }: Props) {
  const { colors } = useTheme();
  // móvil tumbado: más ancha, con menos aire y las casillas de dos en dos, para que quepa entera
  const { short } = usePageLayout();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCerrar}>
      <View style={[styles.fondo, short && { padding: 12 }, { backgroundColor: colors.overlay }]}>
        <View style={[styles.tarjeta, ancha && styles.tarjetaAncha, short && styles.tarjetaBaja, { backgroundColor: colors.surface }, enter(0, 'pop', { duration: 420 })]} accessibilityViewIsModal>
          <Text style={[styles.titulo, { color: colors.text }]} accessibilityRole="header">{titulo}</Text>
          {!!subtitulo && <Text style={[styles.subtitulo, { color: colors.textSecondary }]}>{subtitulo}</Text>}
          {/* con muchas casillas o en el móvil tumbado se desplaza el contenido y los botones siguen a la vista */}
          <ScrollView style={styles.cuerpo} contentContainerStyle={[styles.cuerpoDentro, (short || ancha) && styles.cuerpoFila, ancha && !short && styles.cuerpoAncho]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {!!error && <Text style={[styles.error, short && { marginTop: 10 }, { color: colors.error, backgroundColor: colors.errorBg }]} accessibilityRole="alert" testID={testIDError}>{error}</Text>}
          <View style={[styles.botones, short && { marginTop: 16 }]}>
            <Pressable style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.boton, { backgroundColor: hovered ? colors.surfaceAlt : colors.fill }]} onPress={onCerrar} accessibilityRole="button">
              <Text style={[styles.botonTexto, { color: colors.text }]}>Cancelar</Text>
            </Pressable>
            <Pressable
              style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.boton, { backgroundColor: hovered ? colors.primaryDark : colors.primaryFill, opacity: ocupado ? 0.6 : pressed ? 0.85 : 1 }]}
              onPress={onAccion}
              disabled={ocupado}
              accessibilityRole="button"
              testID={testIDAccion}
            >
              <Text style={[styles.botonTexto, { color: colors.onPrimary }]}>{accion}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Casilla de una ventana, con su nombre encima */
export function Casilla({ etiqueta, style, ref, ...props }: TextInputProps & { etiqueta: string; ref?: React.Ref<TextInput> }) {
  const { colors } = useTheme();
  const { short } = usePageLayout();
  return (
    <View style={[styles.casilla, short && { marginTop: 10, flexGrow: 1, flexBasis: 220 }]}>
      <Text style={[styles.etiqueta, { color: colors.textSecondary }]}>{etiqueta}</Text>
      <TextInput
        ref={ref}
        style={[styles.entrada, { backgroundColor: colors.fill, color: colors.text }, props.multiline && [styles.entradaAlta, short && { height: 48 }], style]}
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel={etiqueta.replace(' *', '')}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  tarjeta: { borderRadius: 22, padding: 24, width: '100%', maxWidth: 460, maxHeight: '100%' },
  tarjetaAncha: { maxWidth: 680 },
  tarjetaBaja: { maxWidth: 640, paddingVertical: 16, paddingHorizontal: 20 },
  titulo: { fontSize: 21, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  subtitulo: { fontSize: 14, lineHeight: 19, marginTop: 4 },
  cuerpo: { flexGrow: 0, flexShrink: 1, marginHorizontal: -4 },
  cuerpoDentro: { paddingHorizontal: 4 },
  cuerpoFila: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  cuerpoAncho: { columnGap: 28 },
  error: { fontSize: 14, lineHeight: 19, fontWeight: '500', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginTop: 16, overflow: 'hidden' },
  casilla: { marginTop: 16, gap: 6 },
  etiqueta: { fontSize: 13, fontWeight: '600' },
  entrada: { borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', ...webInputReset, paddingHorizontal: 14, height: 48, fontSize: 16 },
  entradaAlta: { height: 84, paddingTop: 12, textAlignVertical: 'top' },
  botones: { flexDirection: 'row', gap: 10, marginTop: 24 },
  boton: { flex: 1, minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  botonTexto: { fontSize: 16, fontWeight: '600' },
});
