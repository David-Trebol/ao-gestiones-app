import type { Order } from '@/types';
import { fold } from '@/utils/search';

/** NIF sin espacios, puntos ni guiones y en mayúsculas; sin el «ES» del NIF intracomunitario español */
export function normalizeNif(v: string | null | undefined): string {
  const t = (v ?? '').toUpperCase().replace(/[\s.\-–/_·]/g, '');
  return /^ES[A-Z0-9]{9}$/.test(t) ? t.slice(2) : t;
}

const DNI = 'TRWAGMYFPDXBNJZSQVHLCKE';
const CIF = 'JABCDEFGHI';

/** ¿El NIF español (DNI, NIE o el de una empresa) tiene bien su letra o número de control? */
export function isValidSpanishNif(v: string): boolean {
  const n = normalizeNif(v);
  if (/^\d{8}[A-Z]$/.test(n)) return DNI[Number(n.slice(0, 8)) % 23] === n[8];
  if (/^[XYZ]\d{7}[A-Z]$/.test(n)) return DNI[Number('XYZ'.indexOf(n[0]) + n.slice(1, 8)) % 23] === n[8];
  // K, L y M: personas sin DNI; mismo cálculo de letra que un DNI con sus siete cifras
  if (/^[KLM]\d{7}[A-Z]$/.test(n)) return DNI[Number(n.slice(1, 8)) % 23] === n[8] || CIF[cifControl(n)] === n[8];
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[A-J0-9]$/.test(n)) {
    const c = cifControl(n);
    const digit = String(c) === n[8];
    const letter = CIF[c] === n[8];
    if (/[ABEH]/.test(n[0])) return digit;
    if (/[NPQRSW]/.test(n[0])) return letter;
    return digit || letter;
  }
  return false;
}

function cifControl(n: string): number {
  let sum = 0;
  for (let i = 1; i <= 7; i++) {
    const d = Number(n[i]);
    if (i % 2) sum += d * 2 > 9 ? d * 2 - 9 : d * 2;
    else sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

/** ¿El país es España? (vacío cuenta como España, que es lo que trae un pedido nuevo) */
const isSpain = (pais: string | null | undefined) => /^(|espana|spain|es|esp)$/.test(fold((pais ?? '').trim()));

/**
 * Aviso si el NIF no parece correcto. Solo avisa. Los de otros países no se comprueban: ni si el país no es España ni si
 * empieza por las letras de otro país («PT501234567», «FR…»).
 */
export function nifWarning(nif: string | null | undefined, pais?: string | null): string | null {
  const n = normalizeNif(nif);
  if (!n || !isSpain(pais) || isValidSpanishNif(n)) return null;
  if (/^[A-Z]{2}/.test(n) && !n.startsWith('ES')) return null;
  return 'El NIF no parece correcto: revisa los números y la letra (no impide guardar).';
}

const nameKey = (s: string | null | undefined) => fold(s ?? '').replace(/[^a-z0-9]/g, '');

/** Otro pedido con este NIF y otro nombre de empresa (el más reciente), o null */
export function nifOtherName(orders: Order[], nif: string, name: string, excludeId?: string): Order | null {
  const n = normalizeNif(nif);
  const me = nameKey(name);
  if (n.length < 5 || !me) return null;
  let best: Order | null = null;
  for (const o of orders) {
    if (o.id === excludeId || normalizeNif(o.customer?.nif) !== n) continue;
    const other = nameKey(o.customer?.nombre_empresa);
    if (!other || other === me) continue;
    if (!best || (o.created_at ?? '') > (best.created_at ?? '')) best = o;
  }
  return best;
}

/** Aviso si el email no parece válido. Admite varios separados por comas o punto y coma. */
export function emailWarning(email: string | null | undefined): string | null {
  const all = (email ?? '').split(/[;,]/).map(x => x.trim()).filter(Boolean);
  if (!all.length) return null;
  const ok = all.every(x => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/.test(x) && !x.includes('..'));
  return ok ? null : 'El email no parece válido (no impide guardar).';
}
