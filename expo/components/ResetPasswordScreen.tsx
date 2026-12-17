import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { KeyRound } from 'lucide-react-native';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { canvas, panel, webInputReset } from '@/constants/theme';
import Button from '@/components/Button';

/** Pantalla que aparece al abrir el enlace del email «crear/restablecer contraseña» (con los colores de la app) */
export default function ResetPasswordScreen() {
  const { updatePassword, logout } = useAuth();
  const { colors, isDark } = useTheme();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSave = async () => {
    if (loading) return;
    setError('');
    if (password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    if (password !== confirm) return setError('Las contraseñas no coinciden.');
    setLoading(true);
    const r = await updatePassword(password);
    setLoading(false);
    if (!r.success) setError(r.error || 'No se pudo guardar la contraseña.');
  };

  const inputStyle = [styles.input, { backgroundColor: colors.fill, borderColor: colors.border, color: colors.text }];
  return (
    <View style={[styles.container, { backgroundColor: canvas(colors) }]}>
      <View style={[panel(colors, isDark), styles.card]}>
        <View style={[styles.iconWrap, { backgroundColor: colors.primarySoft }]}>
          <KeyRound size={22} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Crea tu nueva contraseña</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Mínimo 8 caracteres. La usarás para entrar en AO Gestiones.</Text>
        {error !== '' && (
          <Text style={[styles.error, { color: colors.error, backgroundColor: `${colors.error}14` }]} accessibilityRole="alert">
            {error}
          </Text>
        )}
        <Text style={[styles.label, { color: colors.textSecondary }]}>Nueva contraseña</Text>
        <TextInput
          style={inputStyle}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder="Nueva contraseña"
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel="Nueva contraseña"
          testID="reset-password"
        />
        <Text style={[styles.label, { color: colors.textSecondary }]}>Repite la contraseña</Text>
        <TextInput
          style={inputStyle}
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder="Repite la contraseña"
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel="Repite la contraseña"
          onSubmitEditing={() => void handleSave()}
          testID="reset-password-confirm"
        />
        <Button
          label={loading ? 'Guardando…' : 'Guardar contraseña'}
          variant="primary"
          busy={loading}
          onPress={() => void handleSave()}
          testID="reset-save"
          style={styles.save}
        />
        <Button label="Cancelar" variant="ghost" onPress={() => void logout()} style={styles.cancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, borderRadius: 22, padding: 24 },
  iconWrap: { width: 46, height: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  title: { fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 16 },
  error: { borderRadius: 10, padding: 10, marginBottom: 12, fontSize: 14, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 6 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, ...webInputReset },
  save: { marginTop: 18, alignSelf: 'stretch' },
  cancel: { marginTop: 6, alignSelf: 'stretch' },
});
