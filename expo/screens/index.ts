import type { ComponentType } from 'react';

export type CargarPantalla = () => Promise<{ default: ComponentType }>;

/**
 * Pantallas que se descargan aparte, la primera vez que se abren (25/12/2026): así, al entrar, la app solo baja lo de
 * Pedidos. Los archivos de `app/` son la dirección de cada una; lo que se ve está aquí, en `screens/`.
 * Cada `import()` hace un trozo de código distinto: tiene que ir escrito entero, sin variables.
 */
export const PANTALLAS = {
  ficha: () => import('./order-detail'),
  editor: () => import('./order-form'),
  buscador: () => import('./buscador'),
  fabricantes: () => import('./suppliers'),
  referencias: () => import('./manufacturers'),
  graficos: () => import('./graficos'),
  ajustes: () => import('./settings'),
  papelera: () => import('./papelera'),
  registro: () => import('./registro'),
} satisfies Record<string, CargarPantalla>;
