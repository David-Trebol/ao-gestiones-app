// Importes escritos a mano: coma decimal, punto de miles y lo que se teclea a medias
import { parseLocaleNumber as p, readTypedNumber as r } from '../../expo/utils/numbers';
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

// Campos del editor (17/12/2026): lo que no se entiende sin adivinar no vale, en vez de convertirse en otra cifra
const ok = (v: number | null) => ({ value: v, valid: true });
const no = { value: null, valid: false };
eq('cantidad: entero', r('15', true), ok(15));
eq('cantidad: punto de miles', r('1.500', true), ok(1500));
eq('cantidad: «1,5» no vale (antes 15)', r('1,5', true), no);
eq('cantidad: «1.5» no vale (antes 15)', r('1.5', true), no);
eq('cantidad: «1.50» no vale', r('1.50', true), no);
eq('cantidad: «-3» no vale (antes 3)', r('-3', true), no);
eq('cantidad: vacía', r('', true), ok(null));
eq('importe: «12,3,4» no vale (antes 1234)', r('12,3,4'), no);
eq('importe: «1.2.3» no vale (antes 123)', r('1.2.3'), no);
eq('importe: «1,2.3,4» no vale', r('1,2.3,4'), no);
eq('importe: «--5» no vale', r('--5'), no);
eq('importe: «1-2» no vale', r('1-2'), no);
eq('importe: a medias «1.234.» no vale todavía', r('1.234.'), no);
eq('importe: coma decimal', r('1234,56'), ok(1234.56));
eq('importe: miles y decimales', r('1.234,56'), ok(1234.56));
eq('importe: millones', r('1.234.567'), ok(1234567));
eq('importe: estilo inglés', r('1,234,567'), ok(1234567));
eq('importe: estilo inglés con decimales', r('1,234.56'), ok(1234.56));
eq('importe: punto decimal', r('12.5'), ok(12.5));
eq('importe: un punto con tres cifras es de miles', r('1.234'), ok(1234));
eq('importe: negativo', r('-12,5'), ok(-12.5));
eq('importe: a medias «12,»', r('12,'), ok(12));
eq('importe: espacios y euro', r(' 1 234,50 € '), ok(1234.5));
eq('importe: solo el signo', r('-'), ok(null));
eq('importe: solo la coma', r(','), ok(null));
eq('importe: vacío', r(''), ok(null));

process.exit(fails ? 1 : 0);
