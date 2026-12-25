import React from 'react';
import type { Customer } from '@/types';
import { FieldGrid, FormField, FormSection } from './campos';
import { comunes } from './estilos';

/** Oferta, factura, recibo y condiciones de entrega y de pago */
export function BloqueDocumentos({ customer, updateCustomer }: { customer: Customer; updateCustomer: (field: keyof Customer, value: string) => void }) {
  const docsList = [
    customer.numero_referencia_pedido && `Pedido ${customer.numero_referencia_pedido}`,
    customer.oferta_proforma && `Oferta ${customer.oferta_proforma}`,
    customer.numero_factura && `Factura ${customer.numero_factura}`,
    customer.numero_recibo && `Recibo ${customer.numero_recibo}`,
    customer.condiciones_entrega && 'Condiciones de entrega',
    customer.condiciones_pago && 'Condiciones de pago',
  ].filter(Boolean) as string[];
  const docsHaveData = docsList.length > 0;
  const docsSummary = docsHaveData ? docsList.join(' · ') : undefined;

  return (
    <FormSection
      anchor="documentos"
      title="Documentos y condiciones"
      subtitle="Opcional"
      collapsible
      startOpen={docsHaveData}
      summary={docsSummary}
    >
      <FormField label="Oferta / proforma" value={customer.oferta_proforma} onChangeText={(v) => updateCustomer('oferta_proforma', v)} />
      <FieldGrid style={comunes.fieldRow}>
        <FormField label="Nº factura" value={customer.numero_factura} onChangeText={(v) => updateCustomer('numero_factura', v)} half />
        <FormField label="Nº recibo / albarán" value={customer.numero_recibo} onChangeText={(v) => updateCustomer('numero_recibo', v)} half />
      </FieldGrid>
      <FormField label="Condiciones de entrega" value={customer.condiciones_entrega} onChangeText={(v) => updateCustomer('condiciones_entrega', v)} multiline placeholder="Ej.: 3-4 semanas, portes pagados" />
      <FormField label="Condiciones de pago" value={customer.condiciones_pago} onChangeText={(v) => updateCustomer('condiciones_pago', v)} multiline placeholder="Ej.: transferencia a 30 días" />
    </FormSection>
  );
}

/** Notas: texto libre del pedido; el Buscador también busca aquí (p. ej. la referencia de otro pedido relacionado) */
export function BloqueNotas({ notes, onChange }: { notes?: string; onChange: (v: string) => void }) {
  return (
    <FormSection anchor="notas" title="Notas" subtitle="Opcional · lo que haga falta saber del pedido. El Buscador también busca aquí: si apuntas la referencia de otro pedido, al buscarla salen los dos.">
      <FormField label="Notas del pedido" value={notes ?? ''} onChangeText={onChange} placeholder="Ej.: se sirve junto con el pedido ESP-2026-0012" multiline lines={5} testID="notes-input" />
    </FormSection>
  );
}
