import { plural } from '@/utils/text';

/**
 * Registro de administración (21/12/2026): quién hizo qué y cuándo. Lo escribe el servidor; aquí se pone en palabras.
 * Un apunte que esta versión de la app no conozca se enseña con su nombre interno, no se esconde.
 */
export type Apunte = {
  id: number;
  at: string;
  actor_name: string;
  action: string;
  detail: Record<string, unknown> | null;
};

export type Dibujo = 'copia' | 'borrado' | 'codigo' | 'alta' | 'rol' | 'cuenta' | 'clave' | 'email' | 'revision' | 'otro';
export type TextoApunte = { titulo: string; detalle?: string; dibujo: Dibujo; grave?: boolean };

const rol = (v: unknown) => (v === 'admin' ? 'Administrador' : 'Usuario');
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

export function textoDeApunte(a: Apunte): TextoApunte {
  const d = a.detail ?? {};
  const n = (clave: string) => Number(d[clave] ?? 0);
  const quien = String(d.name ?? '').trim() || 'sin nombre';
  switch (a.action) {
    case 'backup':
      return { titulo: 'Copia de seguridad descargada', dibujo: 'copia' };
    case 'delete_all':
      return {
        titulo: 'Todos los datos eliminados',
        detalle: `${plural(n('orders'), 'pedido')}, ${plural(n('manufacturers'), 'referencia de pedido', 'referencias de pedido')} y ${plural(n('years'), 'año')}`,
        dibujo: 'borrado',
        grave: true,
      };
    case 'mfa_on':
      return { titulo: 'Código del móvil activado', dibujo: 'codigo' };
    case 'mfa_off':
      return { titulo: 'Código del móvil quitado', dibujo: 'codigo' };
    case 'user_create':
      return { titulo: `Usuario creado: ${quien}`, detalle: rol(d.role), dibujo: 'alta' };
    case 'user_role':
      return { titulo: `Rol cambiado: ${quien}`, detalle: d.from ? `De ${rol(d.from)} a ${rol(d.to)}` : `Ahora es ${rol(d.to)}`, dibujo: 'rol' };
    case 'user_active':
      return { titulo: `Cuenta ${d.active ? 'activada' : 'desactivada'}: ${quien}`, dibujo: 'cuenta' };
    case 'user_password':
      return { titulo: `Contraseña cambiada: ${quien}`, dibujo: 'clave' };
    case 'user_email':
      return { titulo: `Email cambiado: ${quien}`, dibujo: 'email' };
    case 'user_name':
      return { titulo: `Nombre cambiado: ${quien}`, detalle: d.to ? `Ahora es ${String(d.to)}` : undefined, dibujo: 'cuenta' };
    case 'user_delete':
      return { titulo: `Usuario eliminado: ${quien}`, dibujo: 'borrado' };
    case 'permission_check': {
      const fallos = lista(d.fallos);
      return { titulo: `Revisión de permisos: ${plural(fallos.length, 'fallo')}`, detalle: fallos.join('\n') || undefined, dibujo: 'revision', grave: true };
    }
    default:
      return { titulo: a.action, dibujo: 'otro' };
  }
}

const DIA_MS = 24 * 60 * 60 * 1000;

/** Cómo salió la última revisión de permisos. Se hace cada lunes: con más de 9 días, algo la ha parado */
export function estadoRevision(a: Apunte | null, ahora = Date.now()): { ok: boolean; texto: string } {
  if (!a) return { ok: false, texto: 'Todavía no se ha hecho ninguna revisión de permisos.' };
  if (a.detail?.ok !== true) return { ok: false, texto: `La última revisión encontró ${plural(lista(a.detail?.fallos).length, 'fallo')}. Avisa a quien lleva la aplicación.` };
  if (ahora - Date.parse(a.at) > 9 * DIA_MS) return { ok: false, texto: 'Hace más de 9 días que no se revisan los permisos. Avisa a quien lleva la aplicación.' };
  return { ok: true, texto: `Todo en orden: ${plural(Number(a.detail?.probadas ?? 0), 'comprobación', 'comprobaciones')}.` };
}
