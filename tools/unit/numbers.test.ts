// Importes escritos a mano: coma decimal, punto de miles y lo que se teclea a medias
import { parseLocaleNumber as p } from '../../expo/utils/numbers';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};

eq('coma decimal', p('1234,56'), 1234.56);
eq('punto de miles y coma decimal', p('1.234,56'), 1234.56);
eq('miles y millones', p('1.234.567,89'), 1234567.89);
eq('punto de miles sin decimales', p('12.345'), 12345);
eq('un punto con tres cifras: miles', p('1.234'), 1234);
eq('varios puntos: miles', p('1.234.567'), 1234567);
eq('estilo inglés', p('1,234.56'), 1234.56);
eq('varias comas: miles', p('1,234,567'), 1234567);
eq('punto decimal con una cifra', p('12.5'), 12.5);
eq('punto decimal con dos cifras', p('12.50'), 12.5);
eq('cero coma con punto', p('0.125'), 0.125);
eq('cuatro decimales con punto', p('1.2345'), 1.2345);
eq('espacios y euro', p(' 1 234,50 € '), 1234.5);
eq('espacio fino de miles', p('12 345,6'), 12345.6);
eq('negativo', p('-12,5'), -12.5);
eq('a medias: coma al final', p('12,'), 12);
eq('a medias: punto al final', p('0.'), 0);
eq('a medias: solo signo', p('-'), null);
eq('vacío', p(''), null);
eq('solo separador', p(','), null);
eq('entero con punto de miles', p('1.000', true), 1000);
eq('entero', p('25', true), 25);

process.exit(fails ? 1 : 0);
