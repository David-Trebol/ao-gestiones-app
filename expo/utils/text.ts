/** «1 pedido», «2 pedidos»: el número con la palabra en singular o en plural */
export function plural(n: number, singular: string, pluralForm = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}
