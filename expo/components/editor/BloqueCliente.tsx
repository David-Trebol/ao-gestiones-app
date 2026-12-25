import React, { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, Truck } from '@/components/icons';
import { usePageLayout } from '@/components/Page';
import { useData } from '@/contexts/DataContext';
import { useTheme } from '@/contexts/ThemeContext';
import { DELIVERY_KEYS, type Customer, type Order, type OrderFormData } from '@/types';
import { emailWarning, nifOtherName, nifWarning } from '@/utils/nif';
import { orderRefLabel } from '@/utils/references';
import { FieldGrid, FormField, FormSection } from './campos';
import { comunes } from './estilos';
import type { SetFormData } from './valores';

interface Props {
  formData: OrderFormData;
  setFormData: SetFormData;
  updateCustomer: (field: keyof Customer, value: string) => void;
  /** Id del pedido que se edita (nada en uno nuevo) */
  editingId?: string;
  /** La dirección de entrega es distinta de la de facturación */
  showDelivery: boolean;
  setShowDelivery: (v: boolean) => void;
  /** «Se han completado N campos…», al elegir un cliente de pedidos anteriores */
  autofillNote: string | null;
  setAutofillNote: (v: string | null) => void;
}

/** Datos del cliente, en el mismo orden que la hoja de Excel del propietario, y dirección de entrega */
export default function BloqueCliente({ formData, setFormData, updateCustomer, editingId, showDelivery, setShowDelivery, autofillNote, setAutofillNote }: Props) {
  const { colors } = useTheme();
  const { width } = usePageLayout();
  const { orders } = useData();

  // Avisos del NIF y del email: nunca impiden guardar. Mientras se escribe no salen (a medias siempre estaría mal), solo al pasar a otra casilla
  const [escribiendo, setEscribiendo] = useState<'nif' | 'email' | null>(null);
  const { nif, pais, email, nombre_empresa: empresa } = formData.customer;
  const warnings = useMemo(() => {
    const w: { nif?: string; email?: string } = {};
    if (escribiendo !== 'email') w.email = emailWarning(email) ?? undefined;
    if (escribiendo !== 'nif') {
      const otro = nifOtherName(orders, nif, empresa, editingId);
      w.nif = [nifWarning(nif, pais), otro && `Este NIF ya está en ${orderRefLabel(otro)} con otro nombre: «${otro.customer.nombre_empresa.trim()}».`].filter(Boolean).join(' ') || undefined;
    }
    return w;
  }, [escribiendo, nif, pais, email, empresa, orders, editingId]);

  // Autocompletar cliente con pedidos anteriores
  const [empresaFocused, setEmpresaFocused] = useState(false);
  const customerSuggestions = useMemo(() => {
    const q = formData.customer.nombre_empresa.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set<string>();
    return [...orders]
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      .filter(o => o.id !== editingId && o.customer?.nombre_empresa && o.customer.nombre_empresa.toLowerCase().includes(q) && o.customer.nombre_empresa.toLowerCase() !== q)
      .filter(o => {
        const k = `${o.customer.nombre_empresa.toLowerCase()}|${o.customer.nif}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 5);
  }, [orders, formData.customer.nombre_empresa, editingId]);

  const pickCustomer = useCallback((o: Order) => {
    const keys: (keyof Customer)[] = ['contacto', 'departamento', 'direccion_1', 'direccion_2', 'codigo_postal', 'provincia', 'pais', 'telefono_1', 'telefono_2', 'email', 'nif', ...DELIVERY_KEYS];
    let n = 0;
    setFormData(prev => {
      const c = { ...prev.customer, nombre_empresa: o.customer.nombre_empresa };
      for (const k of keys) {
        const empty = !c[k]?.trim() || (k === 'pais' && c[k] === 'España' && !prev.customer.direccion_1);
        if (empty && o.customer[k]?.trim() && c[k] !== o.customer[k]) {
          c[k] = o.customer[k] as string;
          n++;
        }
      }
      return { ...prev, customer: c };
    });
    if (DELIVERY_KEYS.some(k => !!o.customer[k]?.trim())) setShowDelivery(true);
    setEmpresaFocused(false);
    setTimeout(() => setAutofillNote(n ? `Se han completado ${n} campos vacíos con los datos del pedido ${o.reference_number}. Los que ya tenías no se han cambiado.` : `Cliente elegido. No había campos vacíos que completar.`), 0);
  }, [setFormData, setShowDelivery, setAutofillNote]);

  /** Activar o quitar la dirección de entrega aparte (al quitarla se vacían sus campos) */
  const toggleDelivery = useCallback(() => {
    if (showDelivery) {
      setFormData(prev => {
        const c = { ...prev.customer };
        DELIVERY_KEYS.forEach(k => {
          delete c[k];
        });
        return { ...prev, customer: c };
      });
    }
    setShowDelivery(!showDelivery);
  }, [showDelivery, setFormData, setShowDelivery]);

  return (
    <FormSection anchor="cliente" title="Cliente" subtitle="Escribe el nombre para reutilizar un cliente de pedidos anteriores">
      <View style={{ zIndex: 10 }}>
        <FormField
          label="Empresa"
          value={formData.customer.nombre_empresa}
          onChangeText={(v) => {
            updateCustomer('nombre_empresa', v);
            setAutofillNote(null);
            setEmpresaFocused(true);
          }}
          onFocus={() => setEmpresaFocused(true)}
          onBlur={() => setTimeout(() => setEmpresaFocused(false), 200)}
          testID="customer-empresa"
          autoComplete="organization"
        />
        {empresaFocused && customerSuggestions.length > 0 && (
          <View style={[styles.suggestions, width < 768 && styles.suggestionsInline, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="menu">
            <Text style={[styles.suggestTitle, { color: colors.textSecondary }]}>Clientes de pedidos anteriores</Text>
            {customerSuggestions.map(o => (
              <Pressable
                key={o.id}
                onPress={() => pickCustomer(o)}
                style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [styles.suggestion, { borderTopColor: colors.divider }, (hovered || pressed) && { backgroundColor: colors.fill }]}
                accessibilityRole="menuitem"
              >
                <Text style={[styles.suggestName, { color: colors.text }]}>{o.customer.nombre_empresa}</Text>
                <Text style={[comunes.help, { color: colors.textSecondary }]} numberOfLines={1}>
                  {[o.customer.nif, o.customer.contacto, o.customer.provincia].filter(Boolean).join(' · ') || o.reference_number}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
      {!!autofillNote && <Text style={[styles.note, { color: colors.success, backgroundColor: colors.successBg }]}>{autofillNote}</Text>}
      <FieldGrid style={comunes.fieldGrid}>
        <FormField label="Contacto" value={formData.customer.contacto} onChangeText={(v) => updateCustomer('contacto', v)} grid autoComplete="name" />
        <FormField label="Departamento" value={formData.customer.departamento} onChangeText={(v) => updateCustomer('departamento', v)} grid />
        <FormField label="Nº pedido del cliente" value={formData.customer.numero_referencia_pedido} onChangeText={(v) => updateCustomer('numero_referencia_pedido', v)} grid />
        <FormField label="Dirección de facturación" value={formData.customer.direccion_1} onChangeText={(v) => updateCustomer('direccion_1', v)} placeholder="Calle y número" autoComplete="street-address" grid />
        <FormField label="Dirección (2)" value={formData.customer.direccion_2} onChangeText={(v) => updateCustomer('direccion_2', v)} placeholder="Piso, nave, población…" grid />
        <FormField label="Código postal" value={formData.customer.codigo_postal} onChangeText={(v) => updateCustomer('codigo_postal', v)} keyboardType="number-pad" autoComplete="postal-code" grid />
        <FormField label="Provincia" value={formData.customer.provincia} onChangeText={(v) => updateCustomer('provincia', v)} grid />
        <FormField label="País" value={formData.customer.pais} onChangeText={(v) => updateCustomer('pais', v)} autoComplete="country" grid />
        <FormField label="NIF / CIF" value={formData.customer.nif} onChangeText={(v) => updateCustomer('nif', v.toUpperCase())} autoCapitalize="characters" onFocus={() => setEscribiendo('nif')} onBlur={() => setEscribiendo(null)} hint={warnings.nif} testID="customer-nif" grid />
        <FormField label="Teléfono" value={formData.customer.telefono_1} onChangeText={(v) => updateCustomer('telefono_1', v)} keyboardType="phone-pad" autoComplete="tel" grid />
        <FormField label="Teléfono 2" value={formData.customer.telefono_2} onChangeText={(v) => updateCustomer('telefono_2', v)} keyboardType="phone-pad" grid />
        <FormField label="Email" value={formData.customer.email} onChangeText={(v) => updateCustomer('email', v.trim())} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onFocus={() => setEscribiendo('email')} onBlur={() => setEscribiendo(null)} hint={warnings.email} testID="customer-email" grid />
      </FieldGrid>
      {/* Dirección de entrega: solo si es distinta de la de facturación */}
      <Pressable
        onPress={toggleDelivery}
        style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.checkRow, showDelivery && { marginBottom: 0 }, { borderColor: showDelivery ? colors.primary : colors.border, backgroundColor: hovered ? colors.fill : 'transparent' }]}
        accessibilityRole="checkbox"
        aria-checked={showDelivery}
        testID="delivery-toggle"
      >
        <View style={[styles.checkBox, showDelivery ? { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill } : { borderColor: colors.textTertiary }]}>
          {showDelivery && <Check size={15} color={colors.onPrimary} strokeWidth={3} />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[comunes.checkTitle, { color: colors.text }]}>Se entrega en otra dirección</Text>
          <Text style={[comunes.help, { color: colors.textSecondary }]}>
            {showDelivery ? 'Si la quitas, se borran estos datos de entrega.' : 'Si no la marcas, se entrega en la dirección de facturación.'}
          </Text>
        </View>
      </Pressable>
      {showDelivery && (
        <View style={[styles.deliveryBox, { borderColor: colors.border, backgroundColor: colors.background }]} testID="delivery-fields">
          <View style={styles.deliveryHead}>
            <Truck size={16} color={colors.textSecondary} />
            <Text style={[comunes.checkTitle, { color: colors.text }]}>Dirección de entrega</Text>
          </View>
          <FieldGrid style={comunes.fieldGrid}>
            <FormField label="Empresa o destinatario" value={formData.customer.entrega_nombre ?? ''} onChangeText={(v) => updateCustomer('entrega_nombre', v)} placeholder={formData.customer.nombre_empresa || 'Quién recibe'} grid testID="delivery-name" />
            <FormField label="Persona que recibe" value={formData.customer.entrega_contacto ?? ''} onChangeText={(v) => updateCustomer('entrega_contacto', v)} grid />
            <FormField label="Teléfono de entrega" value={formData.customer.entrega_telefono ?? ''} onChangeText={(v) => updateCustomer('entrega_telefono', v)} keyboardType="phone-pad" grid />
            <FormField label="Dirección de entrega" value={formData.customer.entrega_direccion_1 ?? ''} onChangeText={(v) => updateCustomer('entrega_direccion_1', v)} placeholder="Calle y número" grid testID="delivery-address" />
            <FormField label="Dirección de entrega (2)" value={formData.customer.entrega_direccion_2 ?? ''} onChangeText={(v) => updateCustomer('entrega_direccion_2', v)} placeholder="Piso, nave, población…" grid />
            <FormField label="Código postal" value={formData.customer.entrega_codigo_postal ?? ''} onChangeText={(v) => updateCustomer('entrega_codigo_postal', v)} keyboardType="number-pad" grid />
            <FormField label="Provincia" value={formData.customer.entrega_provincia ?? ''} onChangeText={(v) => updateCustomer('entrega_provincia', v)} grid />
            <FormField label="País" value={formData.customer.entrega_pais ?? ''} onChangeText={(v) => updateCustomer('entrega_pais', v)} grid />
          </FieldGrid>
        </View>
      )}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  // En móvil la lista va en el flujo (empuja el formulario): flotando quedaba tapada por la barra de guardar
  suggestionsInline: { position: 'relative', top: 0, marginTop: -4, marginBottom: 12 },
  suggestions: { position: 'absolute', top: 72, left: 0, right: 0, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', zIndex: 20, ...(Platform.OS === 'web' ? ({ boxShadow: '0 8px 28px rgba(0,0,0,0.14)' } as object) : { elevation: 6 }) },
  suggestTitle: { fontSize: 12, fontWeight: '600' as const, textTransform: 'uppercase', letterSpacing: 0.3, paddingHorizontal: 12, paddingVertical: 8 },
  suggestion: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  suggestName: { fontSize: 15, fontWeight: '500' as const },
  note: { fontSize: 13, lineHeight: 18, padding: 10, borderRadius: 10, marginBottom: 12, overflow: 'hidden' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginTop: 4, marginBottom: 12, minHeight: 52 },
  checkBox: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  deliveryBox: { borderWidth: 1, borderRadius: 14, padding: 12, marginTop: 10, marginBottom: 12, gap: 8 },
  deliveryHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
});
