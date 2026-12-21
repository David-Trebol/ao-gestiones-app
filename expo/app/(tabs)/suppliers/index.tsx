import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAbrirDesde } from '@/components/home/Ruta';
import { ChevronDown, ChevronUp, Factory, Mail, MoreHorizontal, Phone, Plus, User, X } from '@/components/icons';
import { PageHeader, usePageLayout } from '@/components/Page';
import Button from '@/components/Button';
import SelectSheet from '@/components/SelectSheet';
import EmptyState from '@/components/EmptyState';
import { IconTile } from '@/components/Tiles';
import { canvas, panel, webInputReset } from '@/constants/theme';
import { enter, fx } from '@/constants/motion';
import { SUPPLIER_EVENT_SHORT, SUPPLIER_EVENT_TINT, SUPPLIER_STEPS, dmy, supplierSteps } from '@/constants/supplierLog';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { useGuardado } from '@/hooks/useGuardado';
import { useJumpTarget } from '@/hooks/useJumpTarget';
import type { ThemeColors } from '@/constants/colors';
import type { OrderItem, Supplier } from '@/types';
import { mailtoUrl, telUrl } from '@/utils/contact';

type Form = { name: string; contact: string; phone: string; email: string; notes: string };
const EMPTY: Form = { name: '', contact: '', phone: '', email: '', notes: '' };

/**
 * Fabricantes: a quién se le compra cada producto. Se crean, editan y borran aquí, y en cada producto
 * del pedido se elige uno y se lleva su registro (pedido, recibido, pagado).
 */
export default function SuppliersScreen() {
  const abrirDesdeFabricantes = useAbrirDesde('fabricantes');
  const { suppliers, orders, addSupplier, updateSupplier, deleteSupplier, suppliersLoaded } = useData();
  const { colors, isDark } = useTheme();
  const { width, content, bottomSpace } = usePageLayout();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const grid = width >= 1024;
  const [menuFor, setMenuFor] = useState<Supplier | null>(null);
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const { busy, abrir, guardar } = useGuardado();
  const [open, setOpen] = useState<string | null>(null);
  // Desde el Buscador: «?id=<fabricante>» lo despliega, lo resalta y lo trae a la vista
  const flash = useJumpTarget(
    useCallback((id: string) => `supplier-card-${id}`, []),
    useCallback((id: string) => suppliers.some(x => x.id === id), [suppliers]),
    suppliersLoaded,
  );
  useEffect(() => {
    if (flash) setOpen(flash);
  }, [flash]);

  /** Productos de los pedidos (no cancelados) de cada fabricante */
  const lines = useMemo(() => {
    const m = new Map<string, { orderId: string; ref: string; client: string; item: OrderItem }[]>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      for (const it of o.items) {
        if (!it.supplier_id) continue;
        const arr = m.get(it.supplier_id) ?? [];
        arr.push({ orderId: o.id, ref: o.reference_number, client: o.customer?.nombre_empresa || 'Sin cliente', item: it });
        m.set(it.supplier_id, arr);
      }
    }
    return m;
  }, [orders]);

  const openNew = () => { abrir(); setForm(EMPTY); setEditing('new'); };
  const openEdit = (x: Supplier) => {
    abrir();
    setForm({ name: x.name, contact: x.contact ?? '', phone: x.phone ?? '', email: x.email ?? '', notes: x.notes ?? '' });
    setEditing(x);
  };
  const save = async () => {
    if (!form.name.trim()) { Alert.alert('Falta el nombre', 'Escribe el nombre del fabricante.'); return; }
    const fields = { name: form.name, contact: form.contact.trim() || null, phone: form.phone.trim() || null, email: form.email.trim() || null, notes: form.notes.trim() || null };
    await guardar(
      async () => {
        if (editing === 'new') await addSupplier(fields);
        else if (editing) await updateSupplier(editing.id, fields);
      },
      () => setEditing(null),
      e => Alert.alert('No se pudo guardar', e.message),
    );
  };
  const remove = (x: Supplier) => {
    const n = lines.get(x.id)?.length ?? 0;
    Alert.alert(
      '¿Eliminar fabricante?',
      n > 0 ? `«${x.name}» está en ${n} producto${n !== 1 ? 's' : ''}. Esos productos conservan el nombre y su registro.` : `Se eliminará «${x.name}».`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: () => void deleteSupplier(x.id).catch(e => Alert.alert('No se pudo eliminar', (e as Error).message)) },
      ],
    );
  };

  /** Cifra al pie de la tarjeta; si queda algo pendiente, un punto con el color de ese paso */
  const stat = (label: string, value: number, dot?: string) => (
    <View style={s.stat}>
      <Text style={s.statValue}>{value}</Text>
      <View style={s.statLabelRow}>
        {!!dot && value > 0 && <View style={[s.statDot, { backgroundColor: dot }]} />}
        <Text style={s.statLabel} numberOfLines={2}>{label}</Text>
      </View>
    </View>
  );

  const renderCard = (x: Supplier, i: number) => {
    const ls = lines.get(x.id) ?? [];
    const steps = ls.map(l => supplierSteps(l.item));
    const toReceive = steps.filter(st => !st.received).length;
    const toPay = steps.filter(st => !st.paid).length;
    const expanded = open === x.id;
    // en dos columnas, la vecina de una tarjeta abierta no se estira con ella
    const mateOpen = grid && !!open && suppliers[i ^ 1]?.id === open;
    return (
      <View
        key={x.id}
        style={[s.card, panel(colors, isDark), grid && { width: '49%' as unknown as number }, mateOpen && { alignSelf: 'flex-start' }, enter(i, 'rise', { base: 120, step: 45 }), flash === x.id && { borderColor: colors.primary, borderWidth: 2 }]}
        testID={`supplier-card-${x.id}`}
      >
        <View style={s.cardTop}>
          <IconTile Icon={Factory} size={44} />
          <Text style={s.name} numberOfLines={3}>{x.name}</Text>
          <Pressable onPress={() => setMenuFor(x)} style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [s.menuBtn, (hovered || pressed) && { backgroundColor: colors.fill }]} accessibilityRole="button" accessibilityLabel={`Opciones de ${x.name}`} testID={`supplier-menu-${x.id}`}>
            <MoreHorizontal size={20} color={colors.textSecondary} />
          </Pressable>
        </View>
        {(!!x.contact || !!x.phone || !!x.email) && (
          <View style={[s.contact, { marginTop: x.contact ? -8 : -12, marginBottom: x.phone || x.email ? -12 : -8 }]}>
            {!!x.contact && <View style={s.line}><User size={15} color={colors.textSecondary} /><Text style={s.sub} numberOfLines={1}>{x.contact}</Text></View>}
            {!!x.phone && (
              <Pressable style={[s.line, s.lineLink]} onPress={() => void Linking.openURL(telUrl(x.phone!))} accessibilityRole="link">
                <Phone size={15} color={colors.textSecondary} /><Text style={[s.sub, s.link]} numberOfLines={1}>{x.phone}</Text>
              </Pressable>
            )}
            {!!x.email && (
              <Pressable style={[s.line, s.lineLink]} onPress={() => void Linking.openURL(mailtoUrl(x.email!))} accessibilityRole="link">
                <Mail size={15} color={colors.textSecondary} /><Text style={[s.sub, s.link]} numberOfLines={1}>{x.email}</Text>
              </Pressable>
            )}
          </View>
        )}
        {!!x.notes && <Text style={s.notes} numberOfLines={3}>{x.notes}</Text>}
        <View style={s.stats}>
          {stat('Productos', ls.length)}
          {stat('Por recibir', toReceive, SUPPLIER_EVENT_TINT.received)}
          {stat('Por pagar', toPay, SUPPLIER_EVENT_TINT.paid)}
        </View>
        {ls.length > 0 && (
          <Pressable onPress={() => setOpen(expanded ? null : x.id)} style={s.toggle} accessibilityRole="button" testID={`supplier-toggle-${x.id}`}>
            <Text style={s.toggleText}>{expanded ? 'Ocultar productos' : 'Ver productos y registro'}</Text>
            {expanded ? <ChevronUp size={16} color={colors.primary} /> : <ChevronDown size={16} color={colors.primary} />}
          </Pressable>
        )}
        {expanded && (
          <View style={s.lines}>
            {ls.map((l, k) => {
              const st = steps[k]!;
              return (
                <Pressable key={k} onPress={() => abrirDesdeFabricantes(`/order-detail?orderId=${encodeURIComponent(l.orderId)}`)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.lineRow, k > 0 && s.sep, hovered && { backgroundColor: colors.fill }]} accessibilityRole="link" {...fx('tint')}>
                  <Text style={s.lineTitle} numberOfLines={1}>{`${l.item.quantity}× ${l.item.product_name || 'Sin nombre'}`}</Text>
                  <Text style={s.lineSub} numberOfLines={2}>{`${l.ref} · ${l.client}`}</Text>
                  <View style={s.steps}>
                    {SUPPLIER_STEPS.map(t => (
                      <View key={t} style={[s.step, st[t] ? { backgroundColor: SUPPLIER_EVENT_TINT[t] + '22', borderColor: SUPPLIER_EVENT_TINT[t] + '66' } : { borderColor: colors.border }]}>
                        <View style={[s.stepDot, { backgroundColor: st[t] ? SUPPLIER_EVENT_TINT[t] : colors.border }]} />
                        <Text style={[s.stepText, { color: st[t] ? colors.text : colors.textTertiary }]} numberOfLines={1}>
                          {st[t] ? `${SUPPLIER_EVENT_SHORT[t]} ${dmy(st[t]!).slice(0, 5)}` : `Sin ${SUPPLIER_EVENT_SHORT[t].toLowerCase()}`}
                        </Text>
                      </View>
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  const input = (key: keyof Form, label: string, placeholder: string, extra: object = {}) => (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={[s.input, key === 'notes' && { height: 84, paddingTop: 12, textAlignVertical: 'top' }]}
        value={form[key]}
        onChangeText={v => setForm(f => ({ ...f, [key]: v }))}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        testID={`supplier-${key}-input`}
        returnKeyType={key === 'notes' ? undefined : 'done'}
        onSubmitEditing={key === 'notes' ? undefined : () => void save()}
        {...extra}
      />
    </View>
  );

  return (
    <View style={[s.root, { backgroundColor: canvas(colors) }]}>
      <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={[content, { paddingBottom: bottomSpace }]} keyboardShouldPersistTaps="handled">
        <PageHeader
          title="Fabricantes"
          subtitle={`${suppliers.length} fabricante${suppliers.length !== 1 ? 's' : ''} · a quién se le compra cada producto`}
          actions={<Button label="Añadir" icon={Plus} variant="primary" onPress={openNew} accessibilityLabel="Añadir fabricante" testID="create-supplier-btn" />}
        />
        {suppliers.length === 0 ? (
          <View style={[s.empty, panel(colors, isDark)]}>
            <EmptyState
              icon={<Factory size={34} color={colors.textTertiary} strokeWidth={1.6} />}
              title="Aún no hay fabricantes"
              description="Añade a quién le compras los productos. Después, en cada pedido eliges el fabricante de cada producto y apuntas cuándo se le pidió, cuándo llegó y cuándo se le pagó."
              actionLabel="Añadir fabricante"
              onAction={openNew}
            />
          </View>
        ) : (
          <View style={[s.list, grid && s.grid]}>{suppliers.map(renderCard)}</View>
        )}
      </ScrollView>

      <SelectSheet
        visible={!!menuFor}
        title={menuFor?.name ?? ''}
        options={[{ value: 'edit', label: 'Editar datos' }, { value: 'delete', label: 'Eliminar fabricante', destructive: true }]}
        onSelect={v => { const x = menuFor; if (!x) return; if (v === 'edit') openEdit(x); else remove(x); }}
        onClose={() => setMenuFor(null)}
      />

      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={[s.overlay, { backgroundColor: colors.overlay }]}>
          <View style={[s.modal, { backgroundColor: colors.surface }, enter(0, 'pop', { duration: 420 })]} accessibilityViewIsModal>
            <View style={s.modalHead}>
              <Text style={s.modalTitle} accessibilityRole="header">{editing === 'new' ? 'Añadir fabricante' : 'Editar fabricante'}</Text>
              <Pressable onPress={() => setEditing(null)} style={s.menuBtn} accessibilityRole="button" accessibilityLabel="Cerrar"><X size={20} color={colors.textSecondary} /></Pressable>
            </View>
            {/* en el móvil tumbado se desplazan los campos y los botones siguen a la vista */}
            <ScrollView style={s.modalScroll} contentContainerStyle={s.modalScrollBody} keyboardShouldPersistTaps="handled">
              {input('name', 'Nombre *', 'Ej.: Suministros Pérez', { autoFocus: true })}
              {input('contact', 'Persona de contacto', 'Ej.: Pepe Pérez')}
              {input('phone', 'Teléfono', 'Ej.: 600 123 456', { keyboardType: 'phone-pad' })}
              {input('email', 'Email', 'Ej.: pedidos@proveedor.es', { keyboardType: 'email-address', autoCapitalize: 'none' })}
              {input('notes', 'Notas', 'Condiciones, forma de pago, plazos…', { multiline: true })}
            </ScrollView>
            <View style={s.actions}>
              <Pressable style={[s.btn, { backgroundColor: colors.fill }]} onPress={() => setEditing(null)} accessibilityRole="button"><Text style={[s.btnText, { color: colors.text }]}>Cancelar</Text></Pressable>
              <Pressable style={[s.btn, { backgroundColor: colors.primaryFill, opacity: busy ? 0.6 : 1 }]} onPress={() => void save()} disabled={busy} accessibilityRole="button" testID="supplier-save-btn">
                <Text style={[s.btnText, { color: colors.onPrimary }]}>{editing === 'new' ? 'Añadir' : 'Guardar'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, alignItems: 'center' },
    list: { gap: 14 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
    card: { borderRadius: 22, padding: 18, gap: 14 },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginRight: -8 },
    name: { flex: 1, minWidth: 0, fontSize: 18, lineHeight: 22, fontWeight: '600', letterSpacing: -0.35, color: c.text },
    menuBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    // teléfono y email: 44 px de alto cada uno, para no llamar cuando se quería escribir (los márgenes descuentan lo que sobra)
    contact: {},
    line: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0, minHeight: 36 },
    lineLink: { minHeight: 44, alignSelf: 'flex-start', maxWidth: '100%' },
    sub: { fontSize: 15, lineHeight: 20, color: c.text, flexShrink: 1 },
    link: { color: c.primary },
    notes: { fontSize: 14, lineHeight: 19, color: c.textSecondary },
    stats: { flexDirection: 'row', marginTop: 'auto', borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.divider, paddingTop: 12, gap: 8 },
    stat: { flex: 1, minWidth: 0, gap: 2 },
    statValue: { fontSize: 20, lineHeight: 24, fontWeight: '700', letterSpacing: -0.4, color: c.text, fontVariant: ['tabular-nums'] },
    statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    statDot: { width: 8, height: 8, borderRadius: 4 },
    statLabel: { fontSize: 13, color: c.textSecondary, flexShrink: 1 },
    toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 44, marginVertical: -8, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}) },
    toggleText: { fontSize: 15, fontWeight: '500', letterSpacing: -0.2, color: c.primary },
    // productos: caja gris por dentro de la tarjeta, como los productos de un pedido en la lista
    lines: { borderRadius: 14, backgroundColor: c.surfaceAlt, overflow: 'hidden' },
    lineRow: { paddingHorizontal: 14, paddingVertical: 12, gap: 3 },
    sep: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.divider },
    lineTitle: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.text, letterSpacing: -0.2 },
    lineSub: { fontSize: 13, lineHeight: 18, color: c.textSecondary },
    steps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 5 },
    step: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, minHeight: 24, borderRadius: 999, borderWidth: 1 },
    stepDot: { width: 7, height: 7, borderRadius: 4 },
    stepText: { fontSize: 12, fontWeight: '600' },
    empty: { borderRadius: 22 },
    overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
    modal: { width: '100%', maxWidth: 480, maxHeight: '100%', borderRadius: 22, padding: 22 },
    modalScroll: { flexGrow: 0, flexShrink: 1, marginHorizontal: -4 },
    modalScrollBody: { paddingHorizontal: 4 },
    modalHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginRight: -10, marginTop: -8 },
    modalTitle: { flex: 1, fontSize: 21, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4, color: c.text },
    field: { marginTop: 14, gap: 6 },
    label: { fontSize: 13, fontWeight: '600', color: c.textSecondary },
    input: { borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: c.fill, color: c.text, paddingHorizontal: 14, height: 46, fontSize: 16, ...webInputReset },
    actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
    btn: { flex: 1, minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
    btnText: { fontSize: 16, fontWeight: '600' },
  });
