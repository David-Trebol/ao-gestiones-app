import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  Platform,
  Modal,
  TextInput,
  Switch,
} from 'react-native';
import {
  FolderOpen,
  Building2,
  FileText,
  Trash2,
  KeyRound,
  UserPlus,
  Shield,
  User,
  X,
  Moon,
  Sun,
  Fingerprint,
  ChevronRight,
  Download,
  Euro,
  LogOut,
  RotateCcw,
  ShieldCheck,
  History,
  Smartphone,
} from '@/components/icons';
import { useRouter } from 'expo-router';
import { CompactTitleBar, PageHeader, useCollapsingTitle, usePageLayout } from '@/components/Page';
import Button from '@/components/Button';
import Segmented from '@/components/Segmented';
import { VentanaCodigo, confirmarQuitarCodigo } from '@/components/CodigoMovil';
import { IconTile } from '@/components/Tiles';
import { canvas, panel, pastilla, webInputReset } from '@/constants/theme';
import { enter } from '@/constants/motion';
import { exportOrdersToExcel } from '@/utils/exportExcel';
import { downloadBackup } from '@/utils/backup';
import { useDeletedOrders } from '@/hooks/useDeletedOrders';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { useAuth, AppUser } from '@/contexts/AuthContext';
import { formatCurrency } from '@/utils/calculations';
import { versionLabel } from '@/utils/buildInfo';
import { plural } from '@/utils/text';
import * as Haptics from 'expo-haptics';

/** Lo pedido se ha hecho, pero no ha quedado escrito en el registro de administración */
const SIN_APUNTAR = 'No se ha podido apuntar en el registro de administración.';

/** Lo que hay que escribir para borrar todos los datos */
const DELETE_WORD = 'BORRAR TODO';

export default function SettingsScreen() {
  const { orders, manufacturers, years, deleteAllData } = useData();
  const { currentUser, users, isAdmin, logout, addUser, updateUser, deleteUser, biometricEnabled, biometricAvailable, toggleBiometric, requestPasswordReset, codigoActivado, quitarCodigo } = useAuth();
  const { colors, isDark, themeMode, setTheme } = useTheme();
  // Mientras se descarga la copia todavía se puede cancelar; en cuanto se pide el borrado, ya no
  const [deleting, setDeleting] = useState<'copia' | 'borrado' | null>(null);
  const deletePhase = useRef<'copia' | 'cancelado' | 'borrado' | null>(null);
  const [savingUser, setSavingUser] = useState(false);
  const { content, bottomSpace, width } = usePageLayout();
  // Ordenador: dos columnas (Apariencia, Cuenta y Datos | Resumen y Usuarios)
  const twoCols = width >= 1024;
  const { shown: compactShown, scrollProps } = useCollapsingTitle();

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formDisplayName, setFormDisplayName] = useState('');
  const [formRole, setFormRole] = useState<'admin' | 'user'>('user');
  const [formActive, setFormActive] = useState(true);

  const totalOrders = orders.length;
  const totalManufacturers = manufacturers.length;
  const totalYears = years.length;
  // Facturación: sin los pedidos cancelados (decisión del propietario, 16/11/2026)
  const totalAmount = orders.filter(o => o.status !== 'cancelled').reduce((sum, o) => sum + o.total_with_vat, 0);
  const cancelledCount = orders.filter(o => o.status === 'cancelled').length;


  const [codigoOpen, setCodigoOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [exporting, setExporting] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const router = useRouter();
  const liveIds = React.useMemo(() => new Set(orders.map(o => o.id)), [orders]);
  const trash = useDeletedOrders(liveIds);
  const deleteReady = deleteConfirm.trim() === DELETE_WORD;
  const deleteWrong = !!deleteConfirm && !DELETE_WORD.startsWith(deleteConfirm.trim());

  /** Copia de seguridad completa (JSON con todas las tablas y el historial): solo administradores */
  const handleBackup = useCallback(async () => {
    if (backingUp) return;
    setBackingUp(true);
    try {
      const { fileName, counts, apuntada } = await downloadBackup();
      Alert.alert('Copia de seguridad descargada', `${fileName}\n\n${plural(counts.orders ?? 0, 'pedido')}, ${plural(counts.order_history ?? 0, 'cambio', 'cambios')} del historial, ${plural(counts.manufacturers ?? 0, 'referencia de pedido', 'referencias de pedido')} y ${plural(counts.suppliers ?? 0, 'fabricante')}. Guárdala en un sitio seguro: lleva datos de clientes e importes.${apuntada ? '' : `\n\n${SIN_APUNTAR}`}`);
    } catch (e) {
      Alert.alert('No se pudo hacer la copia', (e as Error).message);
    } finally {
      setBackingUp(false);
    }
  }, [backingUp]);

  /** Copia completa en Excel (hojas Pedidos, Líneas, Envíos y Fabricantes) */
  const handleExportAll = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const name = await exportOrdersToExcel(orders, manufacturers, 'copia-completa');
      Alert.alert('Copia descargada', `${name} · ${orders.length} pedido${orders.length === 1 ? '' : 's'}.`);
    } catch (e) {
      Alert.alert('No se pudo descargar la copia', (e as Error).message);
    } finally {
      setExporting(false);
    }
  }, [exporting, orders, manufacturers]);

  const openDeleteAll = useCallback(() => {
    setDeleteConfirm('');
    setDeleteOpen(true);
  }, []);

  const closeDeleteAll = useCallback(() => {
    if (deletePhase.current === 'borrado') return;
    if (deletePhase.current === 'copia') deletePhase.current = 'cancelado';
    setDeleteOpen(false);
  }, []);

  const confirmDeleteAll = useCallback(async () => {
    if (!deleteReady || deletePhase.current || !currentUser) return;
    const cancelado = () => deletePhase.current === 'cancelado';
    try {
      deletePhase.current = 'copia';
      setDeleting('copia');
      // Primero la copia de seguridad completa: si no se puede descargar, no se borra nada
      try {
        await downloadBackup();
      } catch (e) {
        Alert.alert('No se ha borrado nada', `No se pudo descargar antes la copia de seguridad: ${(e as Error).message}`);
        return;
      }
      if (cancelado()) {
        Alert.alert('No se ha borrado nada', 'Lo has cancelado a tiempo. La copia de seguridad sí se ha descargado.');
        return;
      }
      deletePhase.current = 'borrado';
      setDeleting('borrado');
      await deleteAllData(currentUser.id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setDeleteOpen(false);
      Alert.alert('Datos eliminados', 'Se ha descargado una copia de seguridad completa. Los pedidos borrados se pueden recuperar uno a uno desde Ajustes › Papelera de pedidos.');
    } catch (e) {
      Alert.alert('No se pudo eliminar', (e as Error).message);
    } finally {
      deletePhase.current = null;
      setDeleting(null);
    }
  }, [deleteReady, currentUser, deleteAllData]);

  const handleChangePassword = useCallback(() => {
    if (!currentUser?.email) return;
    Alert.alert(
      'Cambiar contraseña',
      `Te enviaremos un email a ${currentUser.email} con un enlace para elegir una contraseña nueva.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Enviar email',
          onPress: async () => {
            const r = await requestPasswordReset(currentUser.email);
            if (r.success) Alert.alert('Email enviado', 'Revisa tu bandeja de entrada (y la carpeta de spam).');
            else Alert.alert('No se pudo enviar', r.error || 'Inténtalo más tarde');
          },
        },
      ]
    );
  }, [currentUser, requestPasswordReset]);

  const handleLogout = useCallback(() => {
    Alert.alert(
      'Cerrar sesión',
      '¿Quieres salir de AO Gestiones?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Salir',
          style: 'destructive',
          onPress: () => {
            void logout();
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]
    );
  }, [logout]);

  const openCreateUser = useCallback(() => {
    setEditingUser(null);
    setFormUsername('');
    setFormPassword('');
    setFormDisplayName('');
    setFormRole('user');
    setFormActive(true);
    setUserModalOpen(true);
  }, []);

  const openEditUser = useCallback((user: AppUser) => {
    setEditingUser(user);
    setFormUsername(user.email);
    setFormPassword('');
    setFormDisplayName(user.displayName);
    setFormRole(user.role);
    setFormActive(user.active);
    setUserModalOpen(true);
  }, []);

  const handleSaveUser = useCallback(async () => {
    const email = formUsername.trim().toLowerCase();
    if (!email || !formDisplayName.trim()) {
      Alert.alert('Falta un dato', 'Escribe el email y el nombre.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      Alert.alert('Email no válido', 'Revisa que esté bien escrito (por ejemplo, nombre@empresa.es).');
      return;
    }
    if (formPassword && formPassword.length < 8) {
      Alert.alert('Contraseña demasiado corta', 'La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    setSavingUser(true);
    try {
      if (editingUser) {
        const result = await updateUser(editingUser.id, {
          email: email !== editingUser.email ? email : undefined,
          password: formPassword || undefined,
          displayName: formDisplayName.trim(),
          role: formRole,
          active: formActive,
        });
        if (!result.success) {
          Alert.alert('No se pudo guardar el usuario', result.error || 'Inténtalo de nuevo.');
          return;
        }
        if (result.sinApuntar) Alert.alert('Usuario guardado', SIN_APUNTAR);
      } else {
        if (!formPassword) {
          Alert.alert('Falta la contraseña', 'Escribe una contraseña de al menos 8 caracteres.');
          return;
        }
        const result = await addUser(email, formPassword, formDisplayName.trim(), formRole);
        if (!result.success) {
          Alert.alert('No se pudo crear el usuario', result.error || 'Inténtalo de nuevo.');
          return;
        }
        if (result.sinApuntar) Alert.alert('Usuario creado', SIN_APUNTAR);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setUserModalOpen(false);
    } finally {
      setSavingUser(false);
    }
  }, [editingUser, formUsername, formPassword, formDisplayName, formRole, formActive, addUser, updateUser]);

  const handleDeleteUser = useCallback((user: AppUser) => {
    Alert.alert(
      '¿Eliminar usuario?',
      `Se eliminará "${user.displayName}" permanentemente.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            const result = await deleteUser(user.id);
            if (!result.success) {
              Alert.alert('No se pudo eliminar el usuario', result.error || 'Inténtalo de nuevo.');
            } else {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              if (result.sinApuntar) Alert.alert('Usuario eliminado', SIN_APUNTAR);
            }
          },
        },
      ]
    );
  }, [deleteUser]);

  const handleToggleBiometric = useCallback(async () => {
    await toggleBiometric();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [toggleBiometric]);

  const handleSetTheme = useCallback((mode: 'light' | 'dark') => {
    void setTheme(mode);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [setTheme]);


  const chevron = <ChevronRight size={18} color={colors.textTertiary} />;
  const row = (opts: { icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>; title: string; detail?: string; value?: string; onPress?: () => void; destructive?: boolean; testID?: string; first?: boolean; disabled?: boolean; trailing?: React.ReactNode }) => {
    const body = (
      <>
        <IconTile Icon={opts.icon} danger={opts.destructive} />
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: opts.destructive ? colors.error : colors.text }]}>{opts.title}</Text>
          {!!opts.detail && <Text style={[styles.rowDetail, { color: colors.textSecondary }]}>{opts.detail}</Text>}
        </View>
        {!!opts.value && <Text style={[styles.rowValue, { color: colors.textSecondary }]}>{opts.value}</Text>}
        {opts.trailing}
        {opts.onPress && !opts.trailing && chevron}
      </>
    );
    const style = [styles.row, !opts.first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }];
    return opts.onPress ? (
      <Pressable
        onPress={opts.onPress}
        disabled={opts.disabled}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [...style, (pressed || hovered) && { backgroundColor: colors.fill }, opts.disabled && { opacity: 0.5 }]}
        accessibilityRole="button"
        testID={opts.testID}
      >
        {body}
      </Pressable>
    ) : (
      <View style={style} testID={opts.testID}>{body}</View>
    );
  };
  /** Interruptor azul con el botón blanco; en la web hay que decirlo aparte, o sale verde azulado */
  const switchColors = (on: boolean) => ({
    trackColor: { false: colors.border, true: colors.primaryFill },
    thumbColor: on || !isDark ? '#FFFFFF' : colors.textTertiary,
    ...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as object) : {}),
  });

  /** Bloque de Ajustes: tarjeta con el título dentro, como los de la ficha y el editor */
  let groupN = 0;
  const group = (title: string, children: React.ReactNode, footer?: string) => (
    <View style={[styles.groupCard, panel(colors, isDark), enter(++groupN, 'rise', { base: 60, step: 60 })]}>
      <Text style={[styles.groupTitle, { color: colors.text }]} accessibilityRole="header">{title}</Text>
      {children}
      {!!footer && <Text style={[styles.groupFooter, { color: colors.textSecondary }]}>{footer}</Text>}
    </View>
  );

  /** Cifra del resumen: icono gris junto a la etiqueta y el número debajo, como las cifras de la ficha */
  const stat = (label: string, value: string, Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>, big?: boolean) => (
    <View style={[styles.stat, width < 480 && styles.statNarrow, big && [styles.statBig, { borderTopColor: colors.divider }]]}>
      <View style={styles.statTop}>
        <Icon size={15} color={colors.textSecondary} strokeWidth={2.2} />
        <Text style={[styles.statLabel, { color: colors.textSecondary }]} numberOfLines={1}>{label}</Text>
      </View>
      <Text style={[styles.statValue, big && styles.statValueBig, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );

  const profileCard = (
    <View style={[styles.profileCard, panel(colors, isDark), width < 560 && styles.profileCardStacked, enter(0, 'rise')]}>
      <View style={styles.profileLeft}>
        <View style={[styles.profileAvatar, { backgroundColor: colors.fill }]}>
          <Text style={[styles.profileInitial, { color: colors.text }]}>{(currentUser?.displayName || currentUser?.email || '?').slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>{currentUser?.displayName}</Text>
          {!!currentUser?.email && <Text style={[styles.profileMeta, { color: colors.textSecondary }]} numberOfLines={1}>{currentUser.email}</Text>}
          <View style={[styles.rolePill, { backgroundColor: colors.fill }]}>
            {isAdmin ? <Shield size={13} color={colors.textSecondary} /> : <User size={13} color={colors.textSecondary} />}
            <Text style={[styles.rolePillText, { color: colors.text }]}>{isAdmin ? 'Administrador' : 'Usuario'}</Text>
          </View>
        </View>
      </View>
      <Button label="Cerrar sesión" icon={LogOut} onPress={handleLogout} testID="logout-btn" />
    </View>
  );

  const resumen = group(
    'Resumen',
    <View style={styles.statGrid}>
      {stat('Pedidos', String(totalOrders), FileText)}
      {stat('Referencias', String(totalManufacturers), Building2)}
      {stat('Años', String(totalYears), FolderOpen)}
      {stat('Facturación total', formatCurrency(totalAmount), Euro, true)}
    </View>,
    `Suma del total con IVA de los pedidos que no están cancelados${cancelledCount ? ` (no cuenta ${cancelledCount} cancelado${cancelledCount === 1 ? '' : 's'})` : ''}.`,
  );

  const apariencia = group(
    'Apariencia',
    <>
      <View style={styles.row}>
        <IconTile Icon={isDark ? Moon : Sun} />
        <Text style={[styles.rowTitle, styles.rowText, { color: colors.text }]}>Tema</Text>
        <Segmented
          options={[{ key: 'light' as const, label: 'Claro' }, { key: 'dark' as const, label: 'Oscuro' }]}
          value={themeMode === 'dark' ? 'dark' : 'light'}
          onChange={handleSetTheme}
          testID="theme"
        />
      </View>
      {Platform.OS !== 'web' && biometricAvailable && row({
        icon: Fingerprint, title: 'Acceso con huella', detail: 'Desbloquea la app con tu huella digital',
        trailing: <Switch value={biometricEnabled} onValueChange={handleToggleBiometric} accessibilityLabel="Acceso con huella" {...switchColors(biometricEnabled)} />,
      })}
    </>,
  );

  const usuarios = isAdmin
    ? group(
        'Usuarios',
        <>
          {users.map((user, i) => (
            <Pressable
              key={user.id}
              onPress={() => openEditUser(user)}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }, (pressed || hovered) && { backgroundColor: colors.fill }]}
              accessibilityRole="button"
              accessibilityLabel={`Editar ${user.displayName}`}
              testID={`user-row-${user.id}`}
            >
              <View style={[styles.userAvatar, { backgroundColor: colors.fill }]}>
                <Text style={[styles.userInitial, { color: colors.text }]}>{(user.displayName || user.email || '?').slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>{user.displayName}</Text>
                <Text style={[styles.rowDetail, { color: colors.textSecondary }]} numberOfLines={2}>
                  {user.email} · {user.role === 'admin' ? 'Administrador' : 'Usuario'}{user.active ? '' : ' · Inactivo'}
                </Text>
              </View>
              {user.id !== currentUser?.id && (
                <Pressable onPress={() => handleDeleteUser(user)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.iconBtn, hovered && { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Eliminar ${user.displayName}`}>
                  <Trash2 size={17} color={colors.error} />
                </Pressable>
              )}
              {chevron}
            </Pressable>
          ))}
          <Pressable
            onPress={openCreateUser}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.row, users.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }, (pressed || hovered) && { backgroundColor: colors.primarySoft }]}
            accessibilityRole="button"
            testID="add-user-btn"
          >
            <View style={[styles.userAvatar, { backgroundColor: colors.primarySoft }]}>
              <UserPlus size={19} color={colors.primary} />
            </View>
            <Text style={[styles.rowTitle, styles.rowText, { color: colors.primaryOnTint }]}>Nuevo usuario</Text>
          </Pressable>
        </>,
      )
    : null;

  const cuenta = group(
    'Cuenta',
    <>
      {row({ icon: KeyRound, title: 'Cambiar mi contraseña', detail: 'Te enviamos un enlace seguro por email', onPress: handleChangePassword, testID: 'change-password-btn', first: true })}
      {/* para los administradores, que son quienes pueden borrar y gestionar usuarios; quien ya lo tenga puede quitarlo */}
      {(isAdmin || codigoActivado) && row({
        icon: Smartphone,
        title: 'Código del móvil',
        detail: codigoActivado ? 'Activado: para entrar se pide también el código de tu teléfono' : 'Sin activar. Con él, una contraseña robada no basta para entrar',
        onPress: () => (codigoActivado ? confirmarQuitarCodigo(quitarCodigo) : setCodigoOpen(true)),
        testID: 'codigo-btn',
      })}
    </>,
  );

  const datos = group(
    'Datos',
    <>
      {Platform.OS === 'web' && row({ icon: Download, title: 'Descargar en Excel', detail: 'Pedidos, líneas, envíos y fabricantes, para consultar o imprimir', onPress: () => void handleExportAll(), testID: 'export-all-btn', first: true, disabled: exporting || orders.length === 0 })}
      {Platform.OS !== 'web' && <Text style={[styles.rowDetail, { color: colors.textSecondary, paddingHorizontal: 18, paddingBottom: 14 }]}>El Excel y la copia de seguridad se descargan desde la web en el ordenador.</Text>}
      {isAdmin && Platform.OS === 'web' && row({ icon: ShieldCheck, title: backingUp ? 'Preparando la copia…' : 'Copia de seguridad', detail: 'Todos los datos y el historial de cambios en un archivo, para poder recuperarlo todo', onPress: () => void handleBackup(), testID: 'backup-btn', disabled: backingUp })}
      {row({ icon: RotateCcw, title: 'Papelera de pedidos', detail: trash.isPending ? 'Pedidos eliminados, para recuperarlos' : trash.items.length === 0 ? 'Vacía' : `${trash.items.length} pedido${trash.items.length === 1 ? '' : 's'} eliminado${trash.items.length === 1 ? '' : 's'}: se pueden recuperar`, onPress: () => router.push('/settings/papelera' as never), testID: 'trash-btn' })}
      {isAdmin && row({ icon: History, title: 'Registro de administración', detail: 'Copias, usuarios y borrados: quién hizo qué y cuándo', onPress: () => router.push('/settings/registro' as never), testID: 'registro-btn' })}
    </>,
    isAdmin ? undefined : 'Solo los administradores pueden borrar datos o gestionar usuarios.',
  );

  // Separado del resto y al final de la pantalla, para no pulsarlo por error
  const peligro = isAdmin
    ? group(
        'Zona peligrosa',
        row({ icon: Trash2, title: 'Eliminar todos los datos', detail: 'Borra pedidos, referencias de pedido y años para todos los usuarios', onPress: openDeleteAll, destructive: true, testID: 'delete-all-btn', first: true, disabled: !!deleting }),
        'Antes de borrar se descarga una copia de seguridad completa. Los pedidos quedan en la Papelera.',
      )
    : null;

  return (
    <View style={[styles.outerContainer, { backgroundColor: canvas(colors) }]}>
      <CompactTitleBar title="Ajustes" shown={compactShown} />
      <ScrollView {...scrollProps} style={styles.container} contentContainerStyle={[content, styles.content, { paddingBottom: bottomSpace }]} showsVerticalScrollIndicator={false}>
        <PageHeader title="Ajustes" />
        {profileCard}
        {twoCols ? (
          <View style={styles.cols}>
            <View style={styles.colLeft}>
              {apariencia}
              {cuenta}
              {datos}
              {peligro}
            </View>
            <View style={styles.colRight}>
              {resumen}
              {usuarios}
            </View>
          </View>
        ) : (
          <>
            {resumen}
            {apariencia}
            {usuarios}
            {cuenta}
            {datos}
            {peligro}
          </>
        )}
        {/* qué versión de la app tienes abierta (fecha de la publicación y código del cambio) */}
        <Text style={[styles.versionText, { color: colors.textSecondary }]} selectable testID="app-version">
          {versionLabel()}
        </Text>
      </ScrollView>

      <VentanaCodigo visible={codigoOpen} onCerrar={() => setCodigoOpen(false)} />

      <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={closeDeleteAll}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }, enter(0, 'pop', { duration: 420 })]} accessibilityViewIsModal>
            <View style={styles.modalTitleRow}>
              <IconTile Icon={Trash2} danger />
              <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">Eliminar todos los datos</Text>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollBody} keyboardShouldPersistTaps="handled">
              <Text style={[styles.deleteText, { color: colors.text }]}>
                Se borrarán {orders.length} pedidos, {manufacturers.length} referencias de pedido y {years.length} años para todos los usuarios.
              </Text>
              <Text style={[styles.deleteText, { color: colors.textSecondary, marginTop: -4 }]}>
                {Platform.OS === 'web'
                  ? 'Antes de borrar se descargará una copia de seguridad completa en este ordenador. Si no se puede descargar, no se borra nada. Los pedidos quedarán en la Papelera para recuperarlos uno a uno.'
                  : 'Solo se puede hacer desde la web en el ordenador, porque antes hay que descargar la copia de seguridad.'}
              </Text>
              <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Escribe {DELETE_WORD} para confirmar</Text>
              <TextInput
                style={[styles.modalInput, { backgroundColor: colors.fill, borderColor: deleteWrong ? colors.error : 'transparent', color: colors.text }]}
                {...({ 'aria-invalid': deleteWrong } as object)}
                value={deleteConfirm}
                onChangeText={t => setDeleteConfirm(t.toUpperCase())}
                placeholder={DELETE_WORD}
                placeholderTextColor={colors.textTertiary}
                autoCapitalize="characters"
                autoCorrect={false}
                accessibilityLabel={`Escribe ${DELETE_WORD} para confirmar`}
                testID="delete-confirm-input"
              />
            </ScrollView>
            {/* En móvil, uno encima de otro (con «Cancelar» abajo): en fila, «Copiar y eliminar todo» no cabía y se cortaba */}
            <View style={[styles.modalActions, width < 480 && styles.modalActionsStacked]}>
              <Pressable onPress={closeDeleteAll} disabled={deleting === 'borrado'} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.modalBtn, width < 480 && styles.modalBtnStacked, { backgroundColor: hovered ? colors.surfaceAlt : colors.fill, opacity: deleting === 'borrado' ? 0.4 : 1 }]} accessibilityRole="button" testID="delete-cancel-btn">
                <Text style={[styles.modalBtnText, { color: colors.text }]}>Cancelar</Text>
              </Pressable>
              <Pressable
                onPress={() => void confirmDeleteAll()}
                disabled={!deleteReady || !!deleting || Platform.OS !== 'web'}
                style={[styles.modalBtn, width < 480 && styles.modalBtnStacked, { backgroundColor: '#D70015', opacity: deleteReady && !deleting && Platform.OS === 'web' ? 1 : 0.4 }]}
                accessibilityRole="button"
                aria-disabled={!deleteReady || !!deleting || Platform.OS !== 'web'}
                testID="delete-confirm-btn"
              >
                <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>{deleting === 'copia' ? 'Copiando…' : deleting ? 'Eliminando…' : 'Copiar y eliminar todo'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={userModalOpen} transparent animationType="fade" onRequestClose={() => setUserModalOpen(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }, enter(0, 'pop', { duration: 420 })]} accessibilityViewIsModal>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">{editingUser ? 'Editar usuario' : 'Nuevo usuario'}</Text>
              <Pressable onPress={() => setUserModalOpen(false)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.iconBtn, hovered && { backgroundColor: colors.fill }]} accessibilityRole="button" accessibilityLabel="Cerrar">
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            {/* en el móvil tumbado se desplazan los campos y los botones siguen a la vista */}
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollBody} keyboardShouldPersistTaps="handled">
              <View style={styles.modalField}>
                <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Email *</Text>
                <TextInput
                  style={[styles.modalInput, { backgroundColor: colors.fill, borderColor: 'transparent', color: colors.text }]}
                  value={formUsername}
                  onChangeText={setFormUsername}
                  placeholder="persona@empresa.com"
                  placeholderTextColor={colors.textTertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  testID="user-form-username"
                />
              </View>

              <View style={styles.modalField}>
                <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>{editingUser ? 'Nueva contraseña (vacío = no cambiar)' : 'Contraseña * (mínimo 8 caracteres)'}</Text>
                <TextInput
                  style={[styles.modalInput, { backgroundColor: colors.fill, borderColor: 'transparent', color: colors.text }]}
                  value={formPassword}
                  onChangeText={setFormPassword}
                  placeholder={editingUser ? '••••••' : 'Contraseña'}
                  placeholderTextColor={colors.textTertiary}
                  secureTextEntry
                  autoCapitalize="none"
                  testID="user-form-password"
                />
              </View>

              <View style={styles.modalField}>
                <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Nombre visible *</Text>
                <TextInput
                  style={[styles.modalInput, { backgroundColor: colors.fill, borderColor: 'transparent', color: colors.text }]}
                  value={formDisplayName}
                  onChangeText={setFormDisplayName}
                  placeholder="Nombre completo"
                  placeholderTextColor={colors.textTertiary}
                  testID="user-form-displayname"
                />
              </View>

              <View style={styles.modalField}>
                <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Rol</Text>
                <View style={[styles.roleSelector, { backgroundColor: colors.fill }]}>
                  <Pressable
                    style={[styles.roleOption, formRole === 'admin' && pastilla(isDark)]}
                    onPress={() => setFormRole('admin')}
                    accessibilityRole="radio"
                    aria-selected={formRole === 'admin'}
                  >
                    {width >= 360 && <Shield size={15} color={formRole === 'admin' ? colors.text : colors.textSecondary} />}
                    <Text style={[styles.roleOptionText, { color: colors.text }, formRole === 'admin' && { fontWeight: '600' }]}>Administrador</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.roleOption, formRole === 'user' && pastilla(isDark)]}
                    onPress={() => setFormRole('user')}
                    accessibilityRole="radio"
                    aria-selected={formRole === 'user'}
                  >
                    {width >= 360 && <User size={15} color={formRole === 'user' ? colors.text : colors.textSecondary} />}
                    <Text style={[styles.roleOptionText, { color: colors.text }, formRole === 'user' && { fontWeight: '600' }]}>Usuario</Text>
                  </Pressable>
                </View>
              </View>

              {editingUser && (
                <View style={styles.switchRow}>
                  <Text style={[styles.switchLabel, { color: colors.text }]}>Cuenta activa</Text>
                  <Switch
                    value={formActive}
                    onValueChange={setFormActive}
                  accessibilityLabel="Cuenta activa"
                    {...switchColors(formActive)}
                  />
                </View>
              )}
            </ScrollView>

            {/* a 320 px «Guardar cambios» no cabe al lado de «Cancelar»: uno encima de otro, como al borrar los datos */}
            <View style={[styles.modalActions, width < 375 && styles.modalActionsStacked]}>
              <Pressable style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.modalBtn, width < 375 && styles.modalBtnStacked, { backgroundColor: hovered ? colors.surfaceAlt : colors.fill }]} onPress={() => setUserModalOpen(false)} accessibilityRole="button">
                <Text style={[styles.modalBtnText, { color: colors.text }]}>Cancelar</Text>
              </Pressable>
              <Pressable style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.modalBtn, width < 375 && styles.modalBtnStacked, { backgroundColor: hovered ? colors.primaryDark : colors.primaryFill, opacity: savingUser ? 0.6 : 1 }]} onPress={handleSaveUser} disabled={savingUser} accessibilityRole="button" testID="user-form-save">
                <Text style={[styles.modalBtnText, { color: colors.onPrimary }]}>{savingUser ? 'Guardando…' : editingUser ? 'Guardar cambios' : 'Crear usuario'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  content: {
    paddingBottom: 40,
  },
  cols: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  colLeft: { flex: 1, minWidth: 0 },
  colRight: { flex: 1, minWidth: 0 },
  profileCard: { borderRadius: 22, padding: 18, marginBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 16 },
  profileCardStacked: { flexDirection: 'column', alignItems: 'stretch' },
  profileLeft: { flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1, minWidth: 0 },
  profileAvatar: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  profileInitial: { fontSize: 25, fontWeight: '600' as const },
  profileName: { fontSize: 21, lineHeight: 26, fontWeight: '700' as const, letterSpacing: -0.45 },
  profileMeta: { fontSize: 14, lineHeight: 19 },
  rolePill: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 10, minHeight: 24, borderRadius: 999, marginTop: 7 },
  rolePillText: { fontSize: 13, fontWeight: '600' as const },
  versionText: { fontSize: 13, lineHeight: 18, textAlign: 'center' as const, marginTop: 8 },
  // resumen: pedidos, referencias y años en una fila de tres; la facturación ocupa la fila entera
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 18, paddingTop: 4, columnGap: 14 },
  stat: { flexGrow: 1, flexBasis: '27%' as unknown as number, minWidth: 0, paddingBottom: 14 },
  // en el móvil, cada cifra ocupa lo que mide su etiqueta: así «Referencias» no se corta
  statNarrow: { flexBasis: 'auto', marginRight: -4 },
  statBig: { flexBasis: '100%' as unknown as number, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, paddingBottom: 10, marginRight: 0 },
  statTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statLabel: { fontSize: 13, fontWeight: '600' as const, flexShrink: 1 },
  statValue: { marginTop: 5, fontSize: 27, lineHeight: 32, fontWeight: '700' as const, letterSpacing: -0.7, fontVariant: ['tabular-nums'] },
  statValueBig: { fontSize: 32, lineHeight: 38, letterSpacing: -1 },
  userInitial: { fontSize: 16, fontWeight: '600' as const },
  modalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14, flexShrink: 1 },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: { borderRadius: 22, padding: 24, width: '100%' as any, maxWidth: 440, maxHeight: '100%' as any },
  modalScroll: { flexGrow: 0, flexShrink: 1, marginHorizontal: -4 },
  modalScrollBody: { paddingHorizontal: 4 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    marginTop: -6,
    marginRight: -10,
  },
  modalTitle: { fontSize: 21, lineHeight: 26, fontWeight: '700' as const, letterSpacing: -0.4, flexShrink: 1 },
  modalField: {
    marginBottom: 16,
  },
  modalLabel: { fontSize: 13, fontWeight: '600' as const, marginBottom: 6 },
  modalInput: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, ...webInputReset, },
  // los dos roles, como el selector de Pedidos: el elegido en una pastilla clara
  roleSelector: { flexDirection: 'row', borderRadius: 14, padding: 3 },
  roleOption: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 11, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}) },
  roleOptionText: { fontSize: 14, fontWeight: '500' as const, letterSpacing: -0.15 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    marginBottom: 8,
  },
  switchLabel: { fontSize: 16, fontWeight: '500' as const, letterSpacing: -0.25 },
  // botones de las ventanas: ocupan todo el ancho y cada uno crece según su texto; en estrecho, uno encima de otro
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  modalActionsStacked: { flexDirection: 'column-reverse' },
  modalBtn: { flexGrow: 1, minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  modalBtnStacked: { flexGrow: 0, alignSelf: 'stretch' },
  modalBtnText: { fontSize: 16, fontWeight: '600' as const, letterSpacing: -0.2, textAlign: 'center' },
  groupCard: { borderRadius: 22, overflow: 'hidden', marginBottom: 16, paddingBottom: 6 },
  groupTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700' as const, letterSpacing: -0.44, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 },
  groupFooter: { fontSize: 13, lineHeight: 18, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 18, paddingVertical: 10 },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '500' as const, letterSpacing: -0.25 },
  rowDetail: { fontSize: 13, lineHeight: 18, marginTop: 1 },
  rowValue: { fontSize: 16, fontVariant: ['tabular-nums'] },
  userAvatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 15, lineHeight: 21, marginBottom: 16 },
});
