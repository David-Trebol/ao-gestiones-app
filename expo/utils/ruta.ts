/**
 * Navegación de Pedidos como un explorador de archivos (20/12/2026): Pedidos › 2026 › ESP › ESP-633.
 * Aquí, lo que no pinta nada (direcciones, nombres y tramos); los botones y la barra están en components/home/Ruta.tsx.
 */

/**
 * Un sitio de Pedidos: el inicio ({}), un año ({ year }) o una referencia de un año ({ year, code }).
 * id: el identificador interno de la referencia, para la dirección cuando su código no sirve en ella.
 */
export type Lugar = { year?: number; code?: string; id?: string };

// Un código con «%» o hecho solo de puntos («.», «..») no sirve en una dirección: el navegador lo cambia.
// Entonces la dirección lleva el identificador interno (la carpeta también lo entiende).
const codigoSirve = (code: string) => !code.includes('%') && !/^\.+$/.test(code);

/** Dirección de un sitio: «/», «/pedidos/2026», «/pedidos/2026/ESP» */
export function hrefDe(l: Lugar): string {
  if (l.year == null || !Number.isFinite(l.year)) return '/';
  if (!l.code) return `/pedidos/${l.year}`;
  return `/pedidos/${l.year}/${encodeURIComponent(codigoSirve(l.code) || !l.id ? l.code : l.id)}`;
}

/** Qué sitio de Pedidos es una pantalla de la pila (null si no es el inicio ni una carpeta: ficha, editor…) */
export function lugarDeRuta(r: { name: string; params?: object }): Lugar | null {
  const p = (r.params ?? {}) as Record<string, unknown>;
  if (r.name === 'index') return {};
  if (r.name === 'pedidos/[year]/index') return { year: Number(p.year) };
  if (r.name === 'pedidos/[year]/[ref]') return { year: Number(p.year), code: String(p.ref ?? '') };
  return null;
}

export function mismoLugar(a: Lugar, b: Lugar): boolean {
  if ((a.year ?? null) !== (b.year ?? null)) return false;
  if ((a.code ?? '').toUpperCase() === (b.code ?? '').toUpperCase()) return true;
  // una carpeta cuya dirección lleva el identificador en vez del código
  return (!!a.id && a.id === b.code) || (!!b.id && b.id === a.code);
}

/** Nombre corto de un sitio: «Pedidos», «2026», «ESP» */
export function nombreDe(l: Lugar): string {
  if (l.year == null) return 'Pedidos';
  return l.code || String(l.year);
}

export type Tramo = { label: string; lugar: Lugar };

/** Tramos de la ruta hasta un sitio, incluido: Pedidos, 2026, ESP */
export function tramosDe(l: Lugar): Tramo[] {
  const out: Tramo[] = [{ label: 'Pedidos', lugar: {} }];
  if (l.year != null) out.push({ label: String(l.year), lugar: { year: l.year } });
  if (l.year != null && l.code) out.push({ label: l.code, lugar: { year: l.year, code: l.code, id: l.id } });
  return out;
}

/** Pantallas de otras pestañas desde las que se abre una carpeta o un pedido («?desde=…»): «atrás» vuelve allí */
export const DESDE = {
  buscador: { label: 'Buscador', href: '/buscador', tab: 'buscador' },
  papelera: { label: 'Papelera', href: '/settings/papelera', tab: 'settings' },
  fabricantes: { label: 'Fabricantes', href: '/suppliers', tab: 'suppliers' },
} as const;
export type Desde = keyof typeof DESDE;
export function esDesde(v: unknown): v is Desde {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(DESDE, v);
}
