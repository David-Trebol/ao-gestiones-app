import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { describeError, supabase } from '@/lib/supabase';
import type { Apunte } from '@/utils/registro';

const DE_CADA_VEZ = 50;
const COLUMNAS = 'id, at, actor_name, action, detail';

// Las revisiones de permisos que salen bien no van en la lista: se cuentan aparte, en una línea
const EN_LISTA = 'action.neq.permission_check,detail->>ok.neq.true';

/** Registro de administración, lo más reciente primero y de 50 en 50 (el servidor solo se lo enseña a los administradores) */
export function useAdminLog(enabled: boolean) {
  const paginas = useInfiniteQuery({
    queryKey: ['admin_log', 'lista'],
    enabled,
    staleTime: 0,
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }) => {
      let q = supabase.from('admin_log').select(COLUMNAS).or(EN_LISTA).order('id', { ascending: false }).limit(DE_CADA_VEZ);
      if (pageParam !== null) q = q.lt('id', pageParam);
      const { data, error } = await q;
      if (error) throw new Error(describeError(error));
      return (data ?? []) as Apunte[];
    },
    getNextPageParam: ultima => (ultima.length === DE_CADA_VEZ ? ultima[ultima.length - 1].id : undefined),
  });

  const revision = useQuery({
    queryKey: ['admin_log', 'revision'],
    enabled,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('admin_log').select(COLUMNAS).eq('action', 'permission_check').order('id', { ascending: false }).limit(1);
      if (error) throw new Error(describeError(error));
      return ((data ?? [])[0] ?? null) as Apunte | null;
    },
  });

  return { paginas, revision };
}
