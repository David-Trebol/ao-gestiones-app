/**
 * Código del móvil: el segundo paso al entrar (21/12/2026). Quien lo activa entra con su contraseña y, además, con el
 * código de 6 cifras que enseña su teléfono. Aquí, lo que no pinta nada; la entrada lo pide en app/login.tsx y se
 * activa en components/CodigoMovil.tsx. El servidor también lo exige: sin él, una sesión no ve ni cambia ningún dato.
 */

type Factor = { id: string; status: string };
type SesionConCodigo = { access_token: string; user?: { factors?: Factor[] | null } | null } | null | undefined;

/** Nivel que lleva escrito la sesión: «aal2» si ya se ha puesto el código; «aal1», solo la contraseña */
export function nivelDeSesion(token: string | null | undefined): 'aal1' | 'aal2' {
  try {
    const datos = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(datos)).aal === 'aal2' ? 'aal2' : 'aal1';
  } catch {
    return 'aal1';
  }
}

/** El código activado en la cuenta, si lo hay (los que se quedaron a medias no cuentan) */
export function codigoDe(session: SesionConCodigo): Factor | null {
  return session?.user?.factors?.find(f => f.status === 'verified') ?? null;
}

/** ¿Se ha entrado con la contraseña y falta el código? */
export function faltaCodigo(session: SesionConCodigo): boolean {
  return !!codigoDe(session) && nivelDeSesion(session?.access_token) !== 'aal2';
}

export const CIFRAS = 6;

/** Solo las cifras, aunque se pegue con espacios («123 456») */
export function limpiaCodigo(texto: string): string {
  return texto.replace(/\D/g, '').slice(0, CIFRAS);
}

/** La clave de cuatro en cuatro, para poder leerla y copiarla a mano */
export function claveLegible(clave: string): string {
  return (clave.match(/.{1,4}/g) ?? []).join(' ');
}

/** Dirección de la imagen del QR: el servidor la da sin codificar y un «#» la cortaría */
export function imagenQr(qr: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.replace(/^data:image\/svg\+xml;utf-?8,/i, ''))}`;
}
