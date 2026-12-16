import { Redirect, useLocalSearchParams } from 'expo-router';

// Dirección antigua: ahora todo se busca en la pestaña «Buscador»
export default function SearchRedirect() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  return <Redirect href={(typeof q === 'string' && q ? `/buscador?q=${encodeURIComponent(q)}` : '/buscador') as never} />;
}
