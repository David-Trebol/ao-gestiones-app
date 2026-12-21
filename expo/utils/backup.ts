import { Platform } from 'react-native';
import { apuntarEnRegistro, duenoDeLaSesion, supabase } from '@/lib/supabase';
import { fetchAllRows } from '@/contexts/DataContext';

/**
 * Copia de seguridad completa (solo administradores): todas las tablas de la base de datos en un archivo JSON,
 * con el historial de cambios y los pedidos borrados. Sirve para recuperarlo todo si algo saliera mal.
 * Los archivos adjuntos (PDF, fotos) no van dentro: siguen guardados en el servidor y la copia lleva su lista.
 */
const TABLES: { name: string; order: string[]; select?: string }[] = [
  { name: 'orders', order: ['created_at', 'id'] },
  { name: 'manufacturers', order: ['name', 'id'] },
  { name: 'suppliers', order: ['name', 'id'] },
  { name: 'years', order: ['year'] },
  { name: 'order_history', order: ['changed_at', 'id'] },
  // Usuarios: solo nombre, rol y si está activo (sin correos ni contraseñas)
  { name: 'profiles', order: ['id'], select: 'id, display_name, role, active' },
  // Registro de administración: lleva nombres, pero ningún correo
  { name: 'admin_log', order: ['id'] },
];

async function readTable(t: (typeof TABLES)[number]): Promise<unknown[]> {
  return fetchAllRows<unknown>((from, to) => {
    let q = supabase.from(t.name).select(t.select ?? '*');
    for (const col of t.order) q = q.order(col, { ascending: true });
    return q.range(from, to);
  });
}

export interface BackupResult {
  fileName: string;
  counts: Record<string, number>;
  /** Si quedó apuntada en el registro de administración */
  apuntada: boolean;
}

/** Descarga la copia en el navegador. Lanza un Error (en español) si no se pudo leer algo: entonces no se descarga nada. */
export async function downloadBackup(): Promise<BackupResult> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    throw new Error('La copia de seguridad se descarga desde la web, en el ordenador.');
  }
  const quien = await duenoDeLaSesion();
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t.name] = await readTable(t);
  // Sin sesión, o con la de otra persona, el servidor no da error: contesta con menos filas y la copia saldría incompleta
  if (!quien || (await duenoDeLaSesion()) !== quien) throw new Error('La sesión ha cambiado mientras se hacía la copia. Vuelve a intentarlo.');
  const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));

  const now = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}`;
  const fileName = `ao-gestiones-copia-seguridad-${stamp}.json`;
  const payload = {
    aplicacion: 'AO Gestiones · Libro de pedidos',
    formato: 1,
    creada: now.toISOString(),
    nota: 'Copia completa de la base de datos: pedidos, referencias de pedido, fabricantes, años, historial de cambios (con los pedidos borrados), usuarios (sin correos) y registro de administración. Los archivos adjuntos siguen en el servidor. Contiene datos de clientes e importes: guárdala en un sitio seguro.',
    totales: counts,
    tablas: data,
  };

  const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { fileName, counts, apuntada: await apuntarEnRegistro('backup') };
}
