/**
 * Lectura de importes y cantidades escritos a mano, sin perder cifras.
 *
 * - Coma decimal, como en España: «1234,56» → 1234,56
 * - Punto de miles: «1.234,56» → 1234,56 · «12.345» → 12345 · «1.234.567» → 1234567
 * - También al estilo inglés: «1,234.56» → 1234,56
 * - Un solo punto con 1, 2 o más de 3 cifras detrás es decimal: «12.5» → 12,5 · «0.125» → 0,125
 * - Un solo punto con exactamente 3 cifras detrás es de miles (como lo entiende Excel en español): «1.234» → 1234
 * - Mientras se escribe («12,» · «0.» · «-») devuelve lo que vale hasta ahora o null, para no cortar lo tecleado.
 *
 * Antes se cambiaba solo la primera coma por un punto, y «1.234,56» se guardaba como 1,234.
 */
export function parseLocaleNumber(text: string, integer?: boolean): number | null {
  let s = String(text ?? '').replace(/[\s  €]/g, '');
  if (integer) s = s.replace(/[^0-9-]/g, '');
  const negative = s.startsWith('-');
  s = s.replace(/-/g, '');
  if (!/[0-9]/.test(s)) return null;

  if (!integer) {
    const commas = (s.match(/,/g) || []).length;
    const dots = (s.match(/\./g) || []).length;
    if (commas && dots) {
      // El último separador es el decimal; el otro, de miles
      const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
      s = s.split(dec === ',' ? '.' : ',').join('');
      const i = s.lastIndexOf(dec);
      s = s.slice(0, i).split(dec).join('') + '.' + s.slice(i + 1);
    } else if (commas === 1) {
      s = s.replace(',', '.');
    } else if (commas > 1) {
      s = s.split(',').join('');
    } else if (dots > 1) {
      s = s.split('.').join('');
    } else if (dots === 1) {
      const [whole, frac] = s.split('.');
      if (frac.length === 3 && /^[1-9][0-9]{0,2}$/.test(whole)) s = whole + frac;
    }
  }

  const n = integer ? parseInt(s, 10) : parseFloat(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

/**
 * Lo que se escribe en un campo de número del editor: { value, valid }.
 * - valid: false si no se entiende sin adivinar («12,3,4», «1.2.3», «1,2.3,4») o, en un campo de números enteros
 *   (Cantidad, Año), si lleva decimales o signo menos («1,5», «1.5», «-3»). Lo de miles sí vale: «1.500» → 1500.
 * - Vacío, solo el signo («-») o solo un separador: valid y value null (aún no hay número).
 * Antes «12,3,4» se guardaba como 1234 y «1,5» en Cantidad como 15, sin avisar.
 */
export function readTypedNumber(text: string, integer?: boolean): { value: number | null; valid: boolean } {
  const s = String(text ?? '').replace(/[\s\u00a0\u202f€]/g, '');
  if (integer) {
    if (s === '') return { value: null, valid: true };
    if (/^\d+$/.test(s) || /^\d{1,3}(\.\d{3})+$/.test(s)) return { value: parseInt(s.replace(/\./g, ''), 10), valid: true };
    return { value: null, valid: false };
  }
  if (/^-?[.,]?$/.test(s)) return { value: null, valid: true };
  const body = s.replace(/^-/, '');
  const ok =
    /^\d*[.,]?\d*$/.test(body) || // un separador como mucho: 1234 · 1234,56 · 12.5 · 1.234 · ,5 · 12,
    /^\d{1,3}(\.\d{3})+(,\d*)?$/.test(body) || // punto de miles: 1.234.567 · 1.234,56
    /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(body); // estilo inglés: 1,234,567 · 1,234.56
  return ok ? { value: parseLocaleNumber(s), valid: true } : { value: null, valid: false };
}
