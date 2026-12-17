// Errores del servidor siempre en español y sin jerga + etiqueta de versión de Ajustes
import { GENERIC_SERVER_ERROR, describeError, translateServerMessage } from '../../expo/utils/serverErrors';
import { versionLabel } from '../../expo/utils/buildInfo';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};
const starts = (name: string, got: string, exp: string) => {
  const ok = got.startsWith(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (debía empezar por ' + JSON.stringify(exp) + ')'));
};

// Por código de PostgreSQL
eq('duplicado (23505)', describeError({ code: '23505', message: 'duplicate key value violates unique constraint "orders_pkey"' }), 'Ya existe un registro con esos datos (duplicado).');
eq('datos relacionados (23503)', describeError({ code: '23503', message: 'violates foreign key constraint' }), 'No se puede completar: hay datos relacionados que lo impiden.');
eq('sin filas (PGRST116)', describeError({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }), 'No se encontró el registro. Puede que otra persona lo haya eliminado.');

// Por texto, lo que llega en inglés
starts('sin conexión (Failed to fetch)', describeError(new Error('Failed to fetch')), 'Sin conexión con el servidor');
starts('sin conexión (Safari: Load failed)', describeError(new Error('TypeError: Load failed')), 'Sin conexión con el servidor');
starts('sin conexión (función)', describeError({ message: 'FunctionsFetchError: Failed to send a request to the Edge Function' }), 'Sin conexión con el servidor');
eq('sesión caducada', describeError({ message: 'JWT expired' }), 'Tu sesión ha caducado o no tienes permiso. Vuelve a iniciar sesión.');
eq('permiso de la base de datos', describeError({ message: 'permission denied for table orders' }), 'Tu sesión ha caducado o no tienes permiso. Vuelve a iniciar sesión.');
starts('la función devuelve un error (non-2xx)', describeError({ message: 'Edge Function returned a non-2xx status code' }), 'El servidor tiene un problema ahora mismo');
starts('error de base de datos al crear usuario', translateServerMessage('Database error creating new user'), 'El servidor tiene un problema ahora mismo');
eq('usuario repetido', translateServerMessage('A user with this email address has already been registered'), 'Ya existe un usuario con ese email.');
eq('contraseña corta con número', translateServerMessage('Password should be at least 8 characters.'), 'La contraseña debe tener al menos 8 caracteres.');
starts('contraseña filtrada', translateServerMessage('Password is known to be weak and easily guessable, please choose a different one.'), 'Esa contraseña es demasiado común');
eq('email mal escrito', translateServerMessage('Unable to validate email address: invalid format'), 'El email no es válido.');
starts('usuario que no existe', translateServerMessage('User not found'), 'No se encontró ese usuario');
starts('demasiados intentos', translateServerMessage('For security purposes, you can only request this after 45 seconds.'), 'Demasiados intentos seguidos');
starts('archivo demasiado grande', translateServerMessage('The object exceeded the maximum allowed size'), 'El archivo es demasiado grande');
starts('recurso que no existe', translateServerMessage('The resource was not found'), 'No se encontró lo que buscas');
starts('tarda demasiado', translateServerMessage('canceling statement due to statement timeout'), 'El servidor tarda demasiado');

// Lo que ya está en español no se toca
for (const t of ['Email no válido', 'Sesión no válida', 'Falta el usuario', 'Solo un administrador puede borrar varios registros a la vez', 'Solo los usuarios activos pueden editar pedidos', 'La contraseña debe tener al menos 8 caracteres', 'Ya existe un usuario con ese email', 'No puedes quitarte tu propio rol de administrador']) {
  eq(`en español se deja igual: ${t}`, translateServerMessage(t), t);
}

// Lo que no se reconoce y está en inglés: aviso general, nunca texto técnico
eq('inglés desconocido → aviso general', translateServerMessage('Unexpected token < in JSON at position 0'), GENERIC_SERVER_ERROR);
eq('vacío → aviso general', translateServerMessage(''), GENERIC_SERVER_ERROR);
eq('sin error → aviso general', describeError(null), GENERIC_SERVER_ERROR);
eq('aviso general en español', /[áéíóú]/.test(GENERIC_SERVER_ERROR) && !/error|failed/i.test(GENERIC_SERVER_ERROR.replace(/^No se pudo completar la acción/, '')), true);

// Versión de Ajustes (hora de España)
eq('versión en invierno (UTC+1)', versionLabel('2026-12-17T13:32:00Z', '9d98e093044ff801bd65d8d2b45f42bcd40ef726'), 'Versión del 17/12/2026 a las 14:32 · 9d98e09');
eq('versión en verano (UTC+2)', versionLabel('2026-07-01T10:00:00Z', 'abcdef1234'), 'Versión del 01/07/2026 a las 12:00 · abcdef1');
eq('versión sin código del cambio', versionLabel('2026-12-17T13:32:00Z', ''), 'Versión del 17/12/2026 a las 14:32');
eq('versión sin datos (local)', versionLabel(undefined, undefined), 'Versión de desarrollo (sin fecha de publicación)');
eq('versión con fecha inválida', versionLabel('no-es-fecha', 'abc'), 'Versión de desarrollo (sin fecha de publicación)');

console.log(fails ? `${fails} FALLOS` : 'TODO OK');
process.exit(fails ? 1 : 0);
