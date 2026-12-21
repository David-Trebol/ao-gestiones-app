// Registro de administración: cada apunte en palabras y el estado de la revisión de permisos
import { estadoRevision, textoDeApunte, type Apunte } from '../../expo/utils/registro';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (ok ? '' : ' -> ' + JSON.stringify(got) + ' (esperado ' + JSON.stringify(exp) + ')'));
};
const AHORA = Date.parse('2026-12-21T18:00:00Z');
const a = (action: string, detail: Record<string, unknown> | null = {}, at = '2026-12-21T05:30:00Z'): Apunte => ({ id: 1, at, actor_name: 'Ana', action, detail });
const t = (action: string, detail?: Record<string, unknown> | null) => { const x = textoDeApunte(a(action, detail)); return x.detalle ? `${x.titulo} · ${x.detalle}` : x.titulo; };

eq('copia', t('backup'), 'Copia de seguridad descargada');
eq('borrarlo todo', t('delete_all', { orders: 14, manufacturers: 1, years: 4 }), 'Todos los datos eliminados · 14 pedidos, 1 referencia de pedido y 4 años');
eq('código activado y quitado', [t('mfa_on'), t('mfa_off')], ['Código del móvil activado', 'Código del móvil quitado']);
eq('usuario nuevo', t('user_create', { name: 'Laura', role: 'user' }), 'Usuario creado: Laura · Usuario');
eq('rol', t('user_role', { name: 'Nico', from: 'user', to: 'admin' }), 'Rol cambiado: Nico · De Usuario a Administrador');
eq('rol sin saber el de antes', t('user_role', { name: 'Nico', from: null, to: 'admin' }), 'Rol cambiado: Nico · Ahora es Administrador');
eq('cuenta desactivada y activada', [t('user_active', { name: 'Nico', active: false }), t('user_active', { name: 'Nico', active: true })], ['Cuenta desactivada: Nico', 'Cuenta activada: Nico']);
eq('contraseña, email y nombre', [t('user_password', { name: 'Nico' }), t('user_email', { name: 'Nico' }), t('user_name', { name: 'Nico', to: 'Nicolás' })], ['Contraseña cambiada: Nico', 'Email cambiado: Nico', 'Nombre cambiado: Nico · Ahora es Nicolás']);
eq('usuario eliminado', t('user_delete', { name: 'Nico', role: 'user' }), 'Usuario eliminado: Nico');
eq('sin nombre', t('user_delete', {}), 'Usuario eliminado: sin nombre');
eq('revisión con fallos', t('permission_check', { ok: false, fallos: ['Un usuario normal puede hacerse administrador'] }), 'Revisión de permisos: 1 fallo · Un usuario normal puede hacerse administrador');
eq('sin detalle', t('backup', null), 'Copia de seguridad descargada');
eq('un apunte que la app no conoce no se esconde', t('algo_nuevo'), 'algo_nuevo');

eq('revisión bien', estadoRevision(a('permission_check', { ok: true, probadas: 281 }), AHORA), { ok: true, texto: 'Todo en orden: 281 comprobaciones.' });
eq('revisión con fallos', estadoRevision(a('permission_check', { ok: false, fallos: ['x', 'y'] }), AHORA).ok, false);
eq('… y dice cuántos', estadoRevision(a('permission_check', { ok: false, fallos: ['x', 'y'] }), AHORA).texto.includes('2 fallos'), true);
eq('de hace 8 días vale', estadoRevision(a('permission_check', { ok: true, probadas: 1 }, '2026-12-13T18:00:00Z'), AHORA).ok, true);
eq('de hace 10 días ya no', estadoRevision(a('permission_check', { ok: true, probadas: 1 }, '2026-12-11T18:00:00Z'), AHORA).ok, false);
eq('si no hay ninguna', estadoRevision(null, AHORA).ok, false);

console.log(fails ? `${fails} FALLOS` : 'TODO OK');
process.exit(fails ? 1 : 0);
