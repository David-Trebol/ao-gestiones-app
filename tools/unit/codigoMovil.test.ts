// Código del móvil: cuándo hace falta, limpiar lo que se pega y preparar la clave y el dibujo
import { claveLegible, codigoDe, faltaCodigo, imagenQr, limpiaCodigo, nivelDeSesion } from '../../expo/utils/codigoMovil';
import { describeError } from '../../expo/utils/serverErrors';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (ok ? '' : ' -> ' + JSON.stringify(got) + ' (esperado ' + JSON.stringify(exp) + ')'));
};
const token = (datos: object) => `x.${Buffer.from(JSON.stringify(datos)).toString('base64url')}.firma`;
const activado = [{ id: 'a', status: 'unverified' }, { id: 'b', status: 'verified' }];

eq('nivel con el código puesto', nivelDeSesion(token({ aal: 'aal2' })), 'aal2');
eq('nivel solo con contraseña', nivelDeSesion(token({ aal: 'aal1' })), 'aal1');
eq('nivel con acentos y emoji en la sesión', nivelDeSesion(token({ nombre: 'Ñandú 🚚 ü', aal: 'aal2' })), 'aal2');
eq('sin nivel escrito cuenta como solo contraseña', nivelDeSesion(token({ sub: '1' })), 'aal1');
eq('sesión que no se entiende', [nivelDeSesion('nada'), nivelDeSesion(''), nivelDeSesion(null), nivelDeSesion('a.%%%.b')], ['aal1', 'aal1', 'aal1', 'aal1']);

eq('sin sesión no falta nada', faltaCodigo(null), false);
eq('cuenta sin código', faltaCodigo({ access_token: token({ aal: 'aal1' }), user: { factors: [] } }), false);
eq('cuenta sin la lista de códigos', faltaCodigo({ access_token: token({ aal: 'aal1' }), user: {} }), false);
eq('código a medio activar: no se pide', faltaCodigo({ access_token: token({ aal: 'aal1' }), user: { factors: [activado[0]] } }), false);
eq('código activado y sin poner: falta', faltaCodigo({ access_token: token({ aal: 'aal1' }), user: { factors: activado } }), true);
eq('código activado y puesto: no falta', faltaCodigo({ access_token: token({ aal: 'aal2' }), user: { factors: activado } }), false);
eq('se usa el activado, no el de a medias', codigoDe({ access_token: '', user: { factors: activado } })?.id, 'b');

eq('código pegado con espacio', limpiaCodigo('123 456'), '123456');
eq('código pegado con texto', limpiaCodigo(' Tu código: 123-456. '), '123456');
eq('de más, se corta', limpiaCodigo('12345678'), '123456');
eq('letras fuera', limpiaCodigo('abc'), '');

eq('clave de cuatro en cuatro', claveLegible('JBSWY3DPEHPK3PXPAB'), 'JBSW Y3DP EHPK 3PXP AB');
eq('clave vacía', claveLegible(''), '');
const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#000" d="M0 0"/></svg>';
eq('el dibujo va codificado (con «#»)', imagenQr('data:image/svg+xml;utf-8,' + svg), 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
eq('y también si llega sin cabecera', imagenQr(svg), imagenQr('data:image/svg+xml;utf-8,' + svg));

eq('aviso de código equivocado', describeError({ code: 'mfa_verification_failed', message: 'Invalid TOTP code entered' }), 'El código no es correcto o ya ha caducado. Escribe el que salga ahora en tu app de códigos.');
eq('aviso de falta el código', describeError({ code: 'insufficient_aal', message: 'AAL2 session is required' }), 'Falta el código del móvil. Cierra la sesión y vuelve a entrar.');

console.log(fails ? `${fails} FALLOS` : 'TODO OK');
process.exit(fails ? 1 : 0);
