import React, { useMemo } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ArrowRight, ClipboardCheck, X } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import type { ThemeColors } from '@/constants/colors';
import type { ChangeLine } from '@/utils/orderDiff';

interface Props {
  visible: boolean;
  changes: ChangeLine[];
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Antes de guardar: lista de lo que cambia (antes → ahora). Nada se guarda hasta confirmar. */
export default function ChangesReview({ visible, changes, saving, onCancel, onConfirm }: Props) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const wide = width >= 640;
  const groups = useMemo(() => {
    const m = new Map<string, ChangeLine[]>();
    for (const c of changes) m.set(c.section, [...(m.get(c.section) ?? []), c]);
    return [...m.entries()];
  }, [changes]);
  const none = changes.length === 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[s.overlay, { backgroundColor: colors.overlay }, Platform.OS === 'web' && s.blur, !wide && { justifyContent: 'flex-end' }]}>
        <View style={[s.sheet, { backgroundColor: colors.surface, borderColor: colors.border, maxHeight: height * (wide ? 0.86 : 0.92) }, wide ? s.sheetWide : s.sheetMobile]} accessibilityViewIsModal testID="changes-review">
          <View style={s.head}>
            <View style={[s.icon, { backgroundColor: colors.primaryFill }]}><ClipboardCheck size={18} color={colors.onPrimary} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} accessibilityRole="header">{none ? 'No hay cambios' : 'Revisa los cambios'}</Text>
              <Text style={s.sub}>
                {none ? 'No has cambiado nada de este pedido.' : `${changes.length} cambio${changes.length === 1 ? '' : 's'}. No se guarda nada hasta que pulses «Guardar cambios».`}
              </Text>
            </View>
            <Pressable onPress={onCancel} style={s.close} accessibilityRole="button" accessibilityLabel="Cerrar"><X size={20} color={colors.textSecondary} /></Pressable>
          </View>
          {!none && (
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: 14, paddingBottom: 4 }}>
              {groups.map(([section, lines]) => (
                <View key={section} style={{ gap: 6 }}>
                  <Text style={s.section}>{section}</Text>
                  {lines.map((c, i) => (
                    <View key={i} style={[s.line, { borderColor: colors.border }]} testID="change-line">
                      <Text style={s.label}>{c.label}</Text>
                      <View style={[s.values, !wide && { flexDirection: 'column', alignItems: 'flex-start', gap: 2 }]}>
                        <Text style={[s.before, { color: colors.textSecondary }]} numberOfLines={3}>{c.before}</Text>
                        {wide && <ArrowRight size={14} color={colors.textTertiary} />}
                        <Text style={[s.after, { color: colors.text }]} numberOfLines={3}>{!wide ? `→ ${c.after}` : c.after}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ))}
            </ScrollView>
          )}
          <View style={[s.footer, { borderTopColor: colors.divider }]}>
            <Pressable onPress={onCancel} disabled={saving} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.btn, { backgroundColor: hovered ? colors.fill : colors.background }]} accessibilityRole="button" testID="changes-back">
              <Text style={[s.btnText, { color: colors.text }]}>{none ? 'Cerrar' : 'Seguir editando'}</Text>
            </Pressable>
            {!none && (
              <Pressable onPress={onConfirm} disabled={saving} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.btn, { flexGrow: 1, backgroundColor: hovered ? colors.primaryDark : colors.primaryFill, opacity: saving ? 0.6 : 1 }]} accessibilityRole="button" aria-busy={saving} testID="changes-confirm">
                {saving && <ActivityIndicator size="small" color={colors.onPrimary} />}
                <Text style={[s.btnText, { color: colors.onPrimary }]}>{saving ? 'Guardando…' : 'Guardar cambios'}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    overlay: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    blur: { backdropFilter: 'blur(6px) saturate(140%)', WebkitBackdropFilter: 'blur(6px) saturate(140%)' } as object,
    sheet: { borderWidth: 1, padding: 18, gap: 14 },
    sheetWide: { width: '92%', maxWidth: 720, borderRadius: 20 },
    sheetMobile: { width: '100%', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 24 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 20, fontWeight: '700', color: c.text, letterSpacing: -0.3 },
    sub: { fontSize: 13.5, color: c.textSecondary, lineHeight: 18, marginTop: 2 },
    close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    section: { fontSize: 13, fontWeight: '800', color: c.textSecondary, textTransform: 'uppercase', letterSpacing: 0.4 },
    line: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, gap: 3 },
    label: { fontSize: 13, fontWeight: '700', color: c.text },
    values: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    before: { fontSize: 14, textDecorationLine: 'line-through', flexShrink: 1 },
    after: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
    footer: { flexDirection: 'row', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, flexWrap: 'wrap' },
    btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 18, borderRadius: 12 },
    btnText: { fontSize: 16, fontWeight: '700' },
  });
}
