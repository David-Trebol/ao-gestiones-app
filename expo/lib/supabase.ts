import './urlPolyfill';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, isAuthSessionMissingError } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { faltaCodigo } from '@/utils/codigoMovil';
import { describeError } from '@/utils/serverErrors';

/**
 * Proyecto Supabase "AO Gestiones".
 * La clave publicable es pública por diseño: la seguridad la ponen las políticas RLS
 * (solo usuarios con sesión iniciada pueden leer o escribir).
 * Se pueden sobrescribir con EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_KEY.
 */
export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://ixsosbtieclihoizmszq.supabase.co';
export const SUPABASE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_XDt9hPcoewsLq39A7RRgzA_c8p3-JLW';

const isServer = Platform.OS === 'web' && typeof window === 'undefined';

/**
 * En el navegador, nada de lo que llega de Supabase (pedidos, PDF, fotos) se guarda en su caché del disco:
 * se pide siempre al servidor y solo vive en memoria mientras la página está abierta.
 */
const noStoreFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' });

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    // En web usa localStorage (por defecto; solo guarda la sesión); en iOS/Android, AsyncStorage
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    autoRefreshToken: !isServer,
    persistSession: !isServer,
    detectSessionInUrl: Platform.OS === 'web',
  },
  ...(Platform.OS === 'web' && !isServer ? { global: { fetch: noStoreFetch } } : {}),
});

/**
 * Se ha llegado desde el correo de «contraseña olvidada». La librería lo avisa una sola vez, nada más leer la dirección,
 * y en un móvil lento eso pasa antes de que la app esté lista para escucharlo: entraría sin pedir la contraseña nueva.
 * Por eso se apunta aquí desde el primer momento, y la app lo mira al empezar a escuchar.
 */
let recuperando = false;
if (!isServer) {
  supabase.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') recuperando = true;
    else if (event === 'SIGNED_OUT' || event === 'USER_UPDATED') recuperando = false;
  });
}
export const vieneARecuperar = () => recuperando;

/**
 * A una sesión que ya no vale (cerrada desde otro dispositivo, o a la que le falta el código del móvil) el servidor no le
 * da error: le contesta «cero filas». Aquí se pregunta si sigue viva; si no lo está, la librería la cierra y la app
 * vuelve a la entrada. Si solo le falta el código, se renueva y la entrada lo pide. Si no se puede saber (sin conexión),
 * lanza el error: una lista vacía parecería que no hay pedidos.
 */
export async function comprobarSesion(): Promise<void> {
  const { data, error } = await supabase.auth.getUser();
  if (isAuthSessionMissingError(error)) return;
  if (error) throw new Error(describeError(error));
  const { data: actual } = await supabase.auth.getSession();
  if (!actual.session || !faltaCodigo({ access_token: actual.session.access_token, user: data.user })) return;
  const { error: e2 } = await supabase.auth.refreshSession();
  if (e2) throw new Error(describeError(e2));
}

/** De quién es la sesión ahora mismo: puede cambiar desde otra pestaña mientras algo largo está en marcha */
export async function duenoDeLaSesion(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/** Apunta en el registro de administración lo que la app hace por su cuenta. Devuelve si se pudo apuntar */
export async function apuntarEnRegistro(accion: 'backup' | 'mfa_on' | 'mfa_off'): Promise<boolean> {
  const { error } = await supabase.rpc('log_admin_action', { p_action: accion });
  return !error;
}

/** Convierte un error de Supabase en un mensaje legible en español (ver `utils/serverErrors.ts`) */
export { describeError, translateServerMessage } from '@/utils/serverErrors';
