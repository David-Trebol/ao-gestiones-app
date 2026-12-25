// Avisos del NIF y del email (solo avisan) y NIF repetido con otro nombre. Los NIF son inventados.
import { emailWarning, isValidSpanishNif, nifOtherName, nifWarning } from '../../expo/utils/nif';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (ok ? '' : ' -> ' + JSON.stringify(got) + ' (esperado ' + JSON.stringify(exp) + ')'));
};
for (const n of ['12345678Z', '12.345.678-z', 'X1234567L', 'Y1234567X', 'B12345674', 'ES B-12345674', 'P1234567D', 'Q2826000H', 'A58818501']) eq(`correcto: ${n}`, isValidSpanishNif(n), true);
for (const n of ['12345678A', 'B12345678', 'B1234567', 'P12345674', 'A5881850A', '1234@5678Z', 'X1234567A', '1234', 'HOLA', '']) eq(`incorrecto: ${n || '(vacío)'}`, isValidSpanishNif(n), false);
eq('vacío: sin aviso', nifWarning('  ', 'España'), null);
eq('mal en España: avisa', !!nifWarning('B12345678', 'España'), true);
eq('país vacío cuenta como España', !!nifWarning('B12345678', ''), true);
eq('de otro país: no se comprueba', nifWarning('501234567', 'Portugal'), null);
eq('con letras de otro país: no se comprueba', nifWarning('PT501234567', 'España'), null);

const o = (id: string, nombre_empresa: string, nif: string, created_at = '2026-01-01') => ({ id, created_at, customer: { nombre_empresa, nif } });
const list = [o('1', 'Talleres Ruiz S.L.', 'B-12345674'), o('2', 'Ruiz e Hijos', 'ESB12345674', '2026-05-01'), o('3', '', 'B12345674', '2026-09-01'), o('4', 'Otro', '12345678Z')] as never;
eq('mismo NIF y otro nombre: el más reciente', nifOtherName(list, 'b12345674', 'Bombas Norte')?.id, '2');
eq('el propio pedido no cuenta', nifOtherName(list, 'B12345674', 'Talleres Ruiz SL', '2'), null);
eq('mayúsculas, acentos y puntos del nombre dan igual', nifOtherName([o('1', 'Talleres Ruíz, S.L.', 'B12345674')] as never, 'B12345674', 'TALLERES RUIZ SL'), null);
eq('sin nombre todavía: sin aviso', nifOtherName(list, 'B12345674', ''), null);
eq('sin NIF: sin aviso', nifOtherName(list, '', 'Talleres'), null);

for (const e of ['', 'a@b.es', 'compras+1@sub.empresa.com', 'a@b.es; c@d.com', 'a@b.es,']) eq(`email bien: «${e}»`, emailWarning(e), null);
for (const e of ['a@b', 'a@@b.es', 'ab.es', 'a@b..es', 'a@b.es; c', 'a b@c.es', 'a@b.e']) eq(`email mal: «${e}»`, !!emailWarning(e), true);
if (fails) process.exit(1);
