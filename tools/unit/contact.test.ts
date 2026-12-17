// Enlaces de teléfono y correo de la ficha y de Fabricantes: solo el número o la dirección
import { mailtoUrl, telUrl } from '../../expo/utils/contact';
let fails = 0;
const eq = (name: string, got: unknown, exp: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (esperado ' + JSON.stringify(exp) + ')'));
};

eq('teléfono con espacios', telUrl('+34 912 345 678'), 'tel:+34912345678');
eq('teléfono con texto detrás', telUrl('600 123 123 (oficina)'), 'tel:600123123');
eq('teléfono con extensión', telUrl('91 555 12 34 ext. 22'), 'tel:915551234');
eq('dos teléfonos con barra: el primero', telUrl('91 555 12 34 / 600 11 22 33'), 'tel:915551234');
eq('dos teléfonos con coma: el primero', telUrl('600112233, 600445566'), 'tel:600112233');
eq('teléfono con puntos y guiones', telUrl('600.11.22-33'), 'tel:600112233');
eq('prefijo entre paréntesis', telUrl('(+34) 600 11 22 33'), 'tel:+34600112233');
eq('correo con espacios alrededor', mailtoUrl('  compras@empresa.es '), 'mailto:compras@empresa.es');
eq('correo con espacio dentro', mailtoUrl('compras @empresa.es'), 'mailto:compras@empresa.es');
eq('correo con ?cc= añadido', mailtoUrl('compras@empresa.es?cc=otro@x.es'), 'mailto:compras@empresa.es');
eq('correo con #', mailtoUrl('compras@empresa.es#x'), 'mailto:compras@empresa.es');

console.log(fails ? `${fails} FALLOS` : 'TODO OK');
process.exit(fails ? 1 : 0);
