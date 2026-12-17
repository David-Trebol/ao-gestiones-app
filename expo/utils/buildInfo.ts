/**
 * Versión publicada, para saber qué versión de la app tienes abierta (Ajustes, al final).
 * La compilación de Vercel pone la fecha y el código del cambio (ver `expo/vercel.json`);
 * en una compilación local no existen y se dice así.
 */
export function versionLabel(time: string | undefined = process.env.EXPO_PUBLIC_BUILD_TIME, sha: string | undefined = process.env.EXPO_PUBLIC_BUILD_SHA): string {
  const d = time ? new Date(time) : null;
  if (!d || Number.isNaN(d.getTime())) return 'Versión de desarrollo (sin fecha de publicación)';
  const short = (sha ?? '').trim().slice(0, 7);
  let when: string;
  try {
    // hora de España, que es donde se usa la app
    const parts = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
    const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
    when = `${get('day')}/${get('month')}/${get('year')} a las ${get('hour')}:${get('minute')}`;
  } catch {
    when = d.toISOString().slice(0, 16).replace('T', ' ') + ' (UTC)';
  }
  return `Versión del ${when}${short ? ` · ${short}` : ''}`;
}
