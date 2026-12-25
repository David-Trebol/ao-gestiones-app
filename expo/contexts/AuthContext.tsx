import { useState, useEffect, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import createContextHook from '@nkzw/create-context-hook';
import { Platform, Alert } from 'react-native';
import { isAuthSessionMissingError, type Session } from '@supabase/supabase-js';
import { supabase, apuntarEnRegistro, describeError, translateServerMessage, vieneARecuperar } from '@/lib/supabase';
import { clearActivity, lastActivityAnywhere, markActivity, trackActivity } from '@/utils/activity';
import { codigoDe, faltaCodigo, imagenQr } from '@/utils/codigoMovil';

/** Sin usar la app durante este tiempo, se cierra la sesión (por si se queda abierta en un ordenador compartido) */
const IDLE_LOGOUT_MS = 8 * 60 * 60 * 1000;

/**
 * Autenticación con Supabase Auth (email + contraseña).
 * - Las contraseñas las guarda Supabase cifradas; la app nunca las almacena.
 * - El perfil (nombre, rol, activo) está en la tabla public.profiles.
 * - La gestión de usuarios (crear/editar/borrar) pasa por la función segura "admin-users".
 * - Quien activa el código del móvil lo escribe después de la contraseña: hasta entonces `codigoPendiente` y no se entra.
 * - En móvil, la biometría funciona como bloqueo de la app sobre una sesión ya iniciada.
 */

export interface AppUser {
  id: string;
  /** Email con el que inicia sesión */
  username: string;
  email: string;
  displayName: string;
  role: 'admin' | 'user';
  active: boolean;
  created_at: string;
}

type Result = { success: boolean; error?: string; /** Se ha hecho, pero no se ha podido apuntar en el registro de administración */ sinApuntar?: boolean };

/** Lo que hace falta para añadir el código a la app del teléfono: con la cámara (QR), con el enlace o a mano (clave) */
export type CodigoNuevo = { id: string; clave: string; enlace: string; qr: string };

const BIOMETRIC_KEY = '@ao_biometric_enabled';

function mapProfile(row: any): AppUser {
  return {
    id: row.id,
    username: row.email ?? '',
    email: row.email ?? '',
    displayName: row.display_name || (row.email ?? '').split('@')[0],
    role: row.role === 'admin' ? 'admin' : 'user',
    active: !!row.active,
    created_at: row.created_at,
  };
}

async function callAdminUsers(payload: Record<string, unknown>): Promise<Result> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body: payload });
  if (error) {
    // Intenta leer el mensaje devuelto por la función
    let message = describeError(error);
    try {
      const ctx = (error as any).context;
      if (ctx && typeof ctx.json === 'function') {
        const body = await ctx.json();
        if (body?.error) message = translateServerMessage(String(body.error));
      }
    } catch {
      // se queda con el mensaje genérico
    }
    return { success: false, error: message };
  }
  if (data?.error) return { success: false, error: translateServerMessage(String(data.error)) };
  return { success: true, sinApuntar: data?.logged === false };
}

export const [AuthProvider, useAuth] = createContextHook(() => {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  // La última sesión se cerró por llevar 8 horas sin usarse (se avisa en la pantalla de entrada)
  const [idleLoggedOut, setIdleLoggedOut] = useState(false);
  // La sesión se cerró porque la cuenta está desactivada. Se guarda aquí y no en la pantalla de entrada,
  // que se vuelve a montar al cerrarse la sesión y perdería el aviso
  const [inactiveLoggedOut, setInactiveLoggedOut] = useState(false);

  // Sesión inicial + cambios de sesión
  useEffect(() => {
    let mounted = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      setSession(data.session);
      if (Platform.OS !== 'web' && data.session) {
        const bio = await AsyncStorage.getItem(BIOMETRIC_KEY);
        if (bio === 'true') setLocked(true);
      }
      setSessionLoading(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      // La librería no le pasa al tiempo real la sesión que ya lleva el código: con la de antes no llegarían los cambios de otros
      if (event === 'MFA_CHALLENGE_VERIFIED' && newSession) void supabase.realtime.setAuth(newSession.access_token);
      if (event === 'SIGNED_OUT') {
        setPasswordRecovery(false);
        queryClient.clear();
      }
    });
    // Desde el correo de «contraseña olvidada», si el aviso llegó antes que esto
    if (vieneARecuperar()) setPasswordRecovery(true);
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

  // Biometría (solo iOS/Android)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    (async () => {
      try {
        const LocalAuth = await import('expo-local-authentication');
        const hasHardware = await LocalAuth.hasHardwareAsync();
        const enrolled = await LocalAuth.isEnrolledAsync();
        setBiometricAvailable(hasHardware && enrolled);
        setBiometricEnabled((await AsyncStorage.getItem(BIOMETRIC_KEY)) === 'true');
      } catch {
        setBiometricAvailable(false);
      }
    })();
  }, []);

  const userId = session?.user?.id ?? null;
  // Con el código del móvil activado, la contraseña no basta: hasta escribirlo la sesión está a medias y no se lee nada
  const codigoPendiente = faltaCodigo(session);
  const codigoActivado = !!codigoDe(session);

  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId && !codigoPendiente,
    // La librería de Supabase ya reintenta sola las lecturas fallidas: sin reintentos aquí, si no hay conexión
    // el aviso «No se pudo comprobar tu cuenta» sale en unos segundos y no en medio minuto
    retry: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId!).maybeSingle();
      if (error) throw new Error(describeError(error));
      return data ? mapProfile(data) : null;
    },
  });

  const currentUser = profileQuery.data ?? null;
  const isAdmin = currentUser?.role === 'admin' && currentUser.active;

  const usersQuery = useQuery({
    queryKey: ['users'],
    enabled: !!userId && !codigoPendiente && !!currentUser?.active,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: true });
      if (error) throw new Error(describeError(error));
      return (data ?? []).map(mapProfile);
    },
  });

  // Una cuenta desactivada (o sin perfil) no entra en la app. Si el perfil no se puede leer
  // (sin conexión, Supabase en pausa) NO se cierra la sesión: se ofrece reintentar.
  const accountInactive = !!session && !codigoPendiente && profileQuery.isSuccess && (!currentUser || !currentUser.active);
  const profileError = !!session && !codigoPendiente && !currentUser && profileQuery.isError ? (profileQuery.error as Error).message : null;
  const profileChecking = profileQuery.isFetching;
  const { refetch: refetchProfile } = profileQuery;
  const retryProfile = useCallback(() => void refetchProfile(), [refetchProfile]);
  useEffect(() => {
    if (accountInactive && !passwordRecovery) {
      setInactiveLoggedOut(true);
      void supabase.auth.signOut();
    }
  }, [accountInactive, passwordRecovery]);

  const isAuthenticated = !!session && !codigoPendiente && !!currentUser?.active && !locked && !passwordRecovery;
  const authLoading = sessionLoading || (!!session && profileQuery.isLoading);

  const login = useCallback(async (email: string, password: string): Promise<Result> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) return { success: false, error: 'Introduce email y contraseña' };
    // El uso cuenta desde aquí: con la marca de ayer, la sesión se cerraría por inactividad nada más abrirla
    markActivity(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    if (error) {
      if (/invalid login credentials/i.test(error.message)) return { success: false, error: 'Email o contraseña incorrectos' };
      if (/banned/i.test(error.message)) return { success: false, error: 'Esta cuenta está desactivada' };
      if (/email not confirmed/i.test(error.message)) return { success: false, error: 'Confirma tu email antes de entrar' };
      return { success: false, error: describeError(error) };
    }
    if (faltaCodigo(data.session)) {
      // La pantalla de entrada pide ahora el código del móvil; la cuenta se comprueba después
      setLocked(false);
      setIdleLoggedOut(false);
      setInactiveLoggedOut(false);
      return { success: true };
    }
    const { data: profile, error: profileError } = await supabase.from('profiles').select('active').eq('id', data.user.id).maybeSingle();
    if (profileError) {
      // No se pudo comprobar la cuenta (p. ej. sin conexión): no se dice que está desactivada
      await supabase.auth.signOut();
      return { success: false, error: describeError(profileError) };
    }
    if (!profile?.active) {
      setInactiveLoggedOut(true);
      await supabase.auth.signOut();
      return { success: false, error: 'Esta cuenta está desactivada. Pide acceso a un administrador.' };
    }
    setLocked(false);
    setIdleLoggedOut(false);
    setInactiveLoggedOut(false);
    return { success: true };
  }, []);

  // ---------- Código del móvil (segundo paso al entrar) ----------

  /** Al entrar: comprueba el código de 6 cifras */
  const verificarCodigo = useCallback(async (codigo: string): Promise<Result> => {
    const activado = codigoDe(session);
    if (!activado) return { success: false, error: 'Vuelve a entrar con tu email y tu contraseña.' };
    markActivity(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: activado.id, code: codigo });
    if (!error) return { success: true };
    if (error.code === 'mfa_factor_not_found') {
      // Se lo han quitado mientras tanto (por ejemplo, por haber perdido el teléfono): ya no hace falta
      const { error: e2 } = await supabase.auth.refreshSession();
      return e2 ? { success: false, error: describeError(e2) } : { success: true };
    }
    // La sesión a medias ya no existe: se vuelve a empezar
    if (isAuthSessionMissingError(error)) await supabase.auth.signOut({ scope: 'local' });
    return { success: false, error: describeError(error) };
  }, [session]);

  /** Dejarlo a medias y entrar con otra cuenta. Solo cierra esta sesión, no las que ya estén abiertas en otros sitios */
  const cancelarCodigo = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  /** Desde Ajustes: prepara un código nuevo. No cambia nada hasta confirmarlo con `activarCodigo` */
  const prepararCodigo = useCallback(async (): Promise<Result & { datos?: CodigoNuevo }> => {
    const { data: hay, error: e1 } = await supabase.auth.mfa.listFactors();
    if (e1) return { success: false, error: describeError(e1) };
    if (hay.all.some(f => f.status === 'verified')) {
      // Se activó en otro dispositivo y aquí no se sabía: con la sesión al día, la app pide el código
      await supabase.auth.refreshSession();
      return { success: false, error: 'El código del móvil ya está activado en tu cuenta.' };
    }
    // Los intentos anteriores sin terminar estorban: no puede haber dos con el mismo nombre
    for (const f of hay.all) {
      const { error: e2 } = await supabase.auth.mfa.unenroll({ factorId: f.id });
      if (e2 && e2.code !== 'mfa_factor_not_found') return { success: false, error: describeError(e2) };
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'AO Gestiones', friendlyName: 'Código del móvil' });
    if (error) return { success: false, error: describeError(error) };
    return { success: true, datos: { id: data.id, clave: data.totp.secret, enlace: data.totp.uri, qr: imagenQr(data.totp.qr_code) } };
  }, []);

  const descartarCodigo = useCallback(async (id: string) => {
    await supabase.auth.mfa.unenroll({ factorId: id });
  }, []);

  const activarCodigo = useCallback(async (id: string, codigo: string): Promise<Result> => {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code: codigo });
    if (error) return { success: false, error: describeError(error) };
    // Se renueva la sesión para que la app sepa que ya está activado
    await supabase.auth.refreshSession();
    return { success: true, sinApuntar: isAdmin ? !(await apuntarEnRegistro('mfa_on')) : false };
  }, [isAdmin]);

  const quitarCodigo = useCallback(async (): Promise<Result> => {
    const activado = codigoDe(session);
    if (activado) {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: activado.id });
      // si ya no estaba (quitado en otro dispositivo), es lo que se quería
      if (error && error.code !== 'mfa_factor_not_found') return { success: false, error: describeError(error) };
    }
    await supabase.auth.refreshSession();
    return { success: true, sinApuntar: isAdmin ? !(await apuntarEnRegistro('mfa_off')) : false };
  }, [session, isAdmin]);

  /** Envía el email para crear/restablecer la contraseña */
  const requestPasswordReset = useCallback(async (email: string): Promise<Result> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return { success: false, error: 'Escribe tu email' };
    const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
    if (error) {
      if (/rate limit|security purposes/i.test(error.message)) {
        return { success: false, error: 'Has pedido demasiados correos seguidos. Espera unos minutos.' };
      }
      return { success: false, error: describeError(error) };
    }
    return { success: true };
  }, []);

  /** Cambia la contraseña del usuario con sesión (o tras abrir el enlace de recuperación) */
  const updatePassword = useCallback(async (newPassword: string): Promise<Result> => {
    if (newPassword.length < 8) return { success: false, error: 'La contraseña debe tener al menos 8 caracteres' };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      if (/different from the old/i.test(error.message)) return { success: false, error: 'La nueva contraseña debe ser distinta de la anterior' };
      return { success: false, error: describeError(error) };
    }
    markActivity(true);
    setPasswordRecovery(false);
    return { success: true };
  }, []);

  const loginWithBiometric = useCallback(async (): Promise<Result> => {
    if (Platform.OS === 'web') return { success: false, error: 'Biometría no disponible en web' };
    if (!biometricAvailable || !biometricEnabled) return { success: false, error: 'Autenticación biométrica no configurada' };
    if (!session) return { success: false, error: 'Inicia sesión con tu email la primera vez' };
    try {
      const LocalAuth = await import('expo-local-authentication');
      const result = await LocalAuth.authenticateAsync({
        promptMessage: 'Accede a Flow',
        cancelLabel: 'Cancelar',
        fallbackLabel: 'Usar contraseña',
        disableDeviceFallback: false,
      });
      if (!result.success) return { success: false, error: 'Autenticación biométrica cancelada' };
      setLocked(false);
      return { success: true };
    } catch (e) {
      return { success: false, error: describeError(e) };
    }
  }, [biometricAvailable, biometricEnabled, session]);

  const toggleBiometric = useCallback(async () => {
    if (Platform.OS === 'web') return false;
    if (!biometricAvailable) {
      Alert.alert('No disponible', 'Tu dispositivo no tiene autenticación biométrica configurada.');
      return false;
    }
    const newValue = !biometricEnabled;
    await AsyncStorage.setItem(BIOMETRIC_KEY, String(newValue));
    setBiometricEnabled(newValue);
    return newValue;
  }, [biometricAvailable, biometricEnabled]);

  const logout = useCallback(async () => {
    setLocked(false);
    await supabase.auth.signOut();
    queryClient.clear();
  }, [queryClient]);

  // En la web: cerrar la sesión tras 8 horas sin usar la app (en cualquier pestaña), también si se abre al día siguiente
  useEffect(() => {
    if (!isAuthenticated || Platform.OS !== 'web') return;
    const stop = trackActivity();
    if (lastActivityAnywhere() === null) markActivity(true);
    const check = () => {
      const last = lastActivityAnywhere();
      if (last !== null && Date.now() - last > IDLE_LOGOUT_MS) {
        clearActivity();
        setIdleLoggedOut(true);
        void logout();
      }
    };
    check();
    const timer = setInterval(check, 60_000);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [isAuthenticated, logout]);

  // ---------- Gestión de usuarios (solo admin) ----------

  const refreshUsers = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['users'] });
    await queryClient.invalidateQueries({ queryKey: ['profile'] });
  }, [queryClient]);

  const addUser = useCallback(async (email: string, password: string, displayName: string, role: 'admin' | 'user'): Promise<Result> => {
    const r = await callAdminUsers({ action: 'create', email, password, display_name: displayName, role });
    if (r.success) await refreshUsers();
    return r;
  }, [refreshUsers]);

  const updateUser = useCallback(async (
    id: string,
    updates: { email?: string; password?: string; displayName?: string; role?: 'admin' | 'user'; active?: boolean },
  ): Promise<Result> => {
    const r = await callAdminUsers({
      action: 'update',
      id,
      email: updates.email,
      password: updates.password || undefined,
      display_name: updates.displayName,
      role: updates.role,
      active: updates.active,
    });
    if (r.success) await refreshUsers();
    return r;
  }, [refreshUsers]);

  const deleteUser = useCallback(async (id: string): Promise<Result> => {
    const r = await callAdminUsers({ action: 'delete', id });
    if (r.success) await refreshUsers();
    return r;
  }, [refreshUsers]);

  /** Cambia el propio nombre visible (cualquier usuario) */
  const updateOwnDisplayName = useCallback(async (displayName: string): Promise<Result> => {
    if (!userId) return { success: false, error: 'No hay sesión' };
    const { error } = await supabase.from('profiles').update({ display_name: displayName.trim() }).eq('id', userId);
    if (error) return { success: false, error: describeError(error) };
    await refreshUsers();
    return { success: true };
  }, [userId, refreshUsers]);

  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);

  return {
    session,
    currentUser,
    users,
    isAdmin,
    isAuthenticated,
    authLoading,
    profileError,
    profileChecking,
    retryProfile,
    locked,
    passwordRecovery,
    codigoPendiente,
    codigoActivado,
    verificarCodigo,
    cancelarCodigo,
    prepararCodigo,
    descartarCodigo,
    activarCodigo,
    quitarCodigo,
    login,
    requestPasswordReset,
    updatePassword,
    loginWithBiometric,
    biometricEnabled,
    biometricAvailable,
    toggleBiometric,
    logout,
    idleLoggedOut,
    inactiveLoggedOut,
    addUser,
    updateUser,
    deleteUser,
    updateOwnDisplayName,
  };
});
