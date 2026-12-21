/**
 * Errores del servidor (Supabase) en español claro y sin jerga.
 * - Los que ya vienen en español (los de nuestras funciones y reglas de la base de datos) se dejan tal cual.
 * - Los que llegan en inglés se traducen; si no se reconocen, se cambian por un aviso general (el texto técnico
 *   original solo va a la consola del navegador, para quien tenga que revisarlo).
 */

export const GENERIC_SERVER_ERROR = 'No se pudo completar la acción en el servidor. Inténtalo de nuevo y, si sigue fallando, avisa a un administrador.';

/** Códigos de PostgreSQL, PostgREST y Supabase Auth más habituales */
const BY_CODE: Record<string, string> = {
  '23505': 'Ya existe un registro con esos datos (duplicado).',
  '23503': 'No se puede completar: hay datos relacionados que lo impiden.',
  '23502': 'Falta un dato obligatorio.',
  '23514': 'Un dato no cumple las reglas permitidas.',
  '22001': 'Un texto es demasiado largo.',
  '22P02': 'Hay un dato con un formato que no se puede guardar.',
  '42501': 'No tienes permiso para hacer esto.',
  '57014': 'El servidor tarda demasiado en responder. Inténtalo de nuevo.',
  '40001': 'Otra persona está cambiando lo mismo a la vez. Inténtalo de nuevo.',
  '40P01': 'Otra persona está cambiando lo mismo a la vez. Inténtalo de nuevo.',
  PGRST116: 'No se encontró el registro. Puede que otra persona lo haya eliminado.',
  // Código del móvil (segundo paso al entrar)
  mfa_verification_failed: 'El código no es correcto o ya ha caducado. Escribe el que salga ahora en tu app de códigos.',
  mfa_challenge_expired: 'El código no es correcto o ya ha caducado. Escribe el que salga ahora en tu app de códigos.',
  mfa_ip_address_mismatch: 'La conexión ha cambiado mientras se comprobaba el código. Inténtalo otra vez.',
  mfa_factor_not_found: 'Esta clave ya no vale: se ha preparado otra después. Cierra esta ventana y empieza de nuevo.',
  mfa_factor_name_conflict: 'Hay otra activación a medias. Cierra esta ventana y vuelve a intentarlo.',
  insufficient_aal: 'Falta el código del móvil. Cierra la sesión y vuelve a entrar.',
  mfa_totp_enroll_not_enabled: 'El código del móvil está desactivado en el servidor.',
  mfa_totp_verify_not_enabled: 'El código del móvil está desactivado en el servidor.',
};

const NO_CONNECTION = 'Sin conexión con el servidor. Revisa tu conexión a internet e inténtalo de nuevo.';
const SESSION = 'Tu sesión ha caducado o no tienes permiso. Vuelve a iniciar sesión.';

/** En orden: la primera que coincide gana, así que lo específico va antes que lo general */
const KNOWN: [RegExp, string | ((m: RegExpMatchArray) => string)][] = [
  [/Failed to fetch|Load failed|Network request failed|NetworkError|Failed to send a request to the Edge Function|fetch failed/i, NO_CONNECTION],
  [/JWT|session|not authenticated|permission denied|row-level security/i, SESSION],
  [/already (been )?registered|already exists|user already|email (is )?(already )?(taken|in use)/i, 'Ya existe un usuario con ese email.'],
  [/at least (\d+) characters/i, m => `La contraseña debe tener al menos ${m[1]} caracteres.`],
  [/password.*(too short|short)/i, 'La contraseña es demasiado corta.'],
  [/weak|easily guessable|pwned|compromised|data breach|leaked/i, 'Esa contraseña es demasiado común o ha aparecido en filtraciones. Elige otra.'],
  [/same as (the )?(old|current)|different from the old/i, 'La nueva contraseña debe ser distinta de la anterior.'],
  [/invalid.*email|email.*invalid|unable to validate email/i, 'El email no es válido.'],
  [/invalid login credentials|invalid credentials/i, 'Email o contraseña incorrectos.'],
  [/email not confirmed/i, 'Confirma tu email antes de entrar.'],
  [/banned|user is deactivated/i, 'Esta cuenta está desactivada.'],
  [/signups? (not allowed|are disabled|disabled)/i, 'El alta de cuentas está desactivada: las cuentas las crea un administrador.'],
  [/user (was )?not found|no user found|user does not exist/i, 'No se encontró ese usuario. Puede que otra persona lo haya eliminado.'],
  [/rate limit|too many requests|security purposes|\b429\b/i, 'Demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.'],
  [/payload too large|maximum allowed size|file size|too large/i, 'El archivo es demasiado grande (máximo 25 MB).'],
  [/mime type|content type|unsupported media/i, 'Ese tipo de archivo no se puede subir. Solo PDF e imágenes.'],
  [/not found/i, 'No se encontró lo que buscas. Puede que otra persona lo haya eliminado.'],
  [/timeout|timed out|statement timeout|canceling statement/i, 'El servidor tarda demasiado en responder. Inténtalo de nuevo.'],
  [/forbidden|not allowed|unauthorized|not authorized|insufficient|access denied|\b40[13]\b/i, 'No tienes permiso para hacer esto.'],
  [/non-2xx|internal server error|database error|unexpected_failure|something went wrong|service unavailable|bad gateway|gateway time|\b50[0234]\b/i, 'El servidor tiene un problema ahora mismo. Inténtalo de nuevo en unos minutos.'],
];

/** ¿El texto ya está en español? (acentos, ñ o palabras muy comunes que casi no existen en inglés) */
export function looksSpanish(text: string): boolean {
  if (/[áéíóúñü¿¡]/i.test(text)) return true;
  return /\b(el|la|los|las|del|un|una|unos|unas|que|ya|puede|pueden|debe|tu|tus|su|sus|para|con|por|se|es|hay|falta|solo|este|esta|ese|esa|ningún)\b/i.test(text);
}

/** Texto de un error del servidor, siempre en español */
export function translateServerMessage(message: string | null | undefined, code?: string): string {
  if (code && BY_CODE[code]) return BY_CODE[code];
  const text = String(message ?? '').trim();
  if (!text) return GENERIC_SERVER_ERROR;
  for (const [re, es] of KNOWN) {
    const m = text.match(re);
    if (m) return typeof es === 'function' ? es(m) : es;
  }
  if (looksSpanish(text)) return text;
  if (typeof console !== 'undefined') console.warn('[servidor]', text);
  return GENERIC_SERVER_ERROR;
}

/** Convierte un error de Supabase (o cualquier error) en un mensaje legible en español */
export function describeError(error: unknown): string {
  const e = error as { message?: string; code?: string } | null;
  return translateServerMessage(e?.message ?? (error == null ? '' : String(error)), e?.code);
}
