import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextInputProps } from 'react-native';
import { useAbrirDesde } from '@/components/home/Ruta';
import { ChevronDown, ChevronUp, Factory, Mail, MoreHorizontal, Phone, User } from '@/components/icons';
import { CompactTitleBar, PageHeader, useCollapsingTitle, usePageLayout, useRejilla } from '@/components/Page';
import BotonNuevo from '@/components/BotonNuevo';
import Ventana, { Casilla } from '@/components/Ventana';
import SelectSheet from '@/components/SelectSheet';
import EmptyState from '@/components/EmptyState';
import Segmented from '@/components/Segmented';
import PendienteFabricantes from '@/components/suppliers/PendienteFabricantes';
import { IconTile } from '@/components/Tiles';
import { canvas, panel } from '@/constants/theme';
import { enter, fx } from '@/constants/motion';
import { SUPPLIER_EVENT_SHORT, SUPPLIER_EVENT_TINT, SUPPLIER_STEPS, dmy, supplierSteps } from '@/constants/supplierLog';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import { useGuardado } from '@/hooks/useGuardado';
import { useJumpTarget } from '@/hooks/useJumpTarget';
import type { ThemeColors } from '@/constants/colors';
import type { OrderItem, Supplier } from '@/types';
import { mailtoUrl, telUrl } from '@/utils/contact';
import { isToPay, isToReceive, supplierPending } from '@/utils/supplierPending';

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
  const { content, bottomSpace } = usePageLayout();
  const { shown: compactShown, scrollProps } = useCollapsingTitle();
  const { cols, gap, itemWidth } = useRejilla();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [menuFor, setMenuFor] = useState<Supplier | null>(null);
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const { busy, abrir, guardar } = useGuardado();
  const [open, setOpen] = useState<string | null>(null);
  // «Todos» (una tarjeta por fabricante) o «Pendiente» (lo que falta por recibir y por pagar de todos a la vez)
  const [vista, setVista] = useState<'todos' | 'pendiente'>('todos');
  // Desde el Buscador: «?id=<fabricante>» lo despliega, lo resalta y lo trae a la vista
  const flash = useJumpTarget(
    useCallback((id: string) => `supplier-card-${id}`, []),
    useCallback((id: string) => suppliers.some(x => x.id === id), [suppliers]),
    suppliersLoaded,
  );
  useEffect(() => {
    if (!flash) return;
    setVista('todos');
    setOpen(flash);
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

  const pendiente = useMemo(() => supplierPending(orders, new Map(suppliers.map(x => [x.id, x.name]))), [orders, suppliers]);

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

  // fila de la rejilla en la que está la tarjeta abierta
  const openRow = open ? Math.floor(suppliers.findIndex(x => x.id === open) / cols) : -1;

  const renderCard = (x: Supplier, i: number) => {
    const ls = lines.get(x.id) ?? [];
    const steps = ls.map(l => supplierSteps(l.item));
    const toReceive = ls.filter(l => isToReceive(l.item)).length;
    const toPay = ls.filter(l => isToPay(l.item)).length;
    const expanded = open === x.id;
    // las vecinas de una tarjeta abierta no se estiran con ella
    const mateOpen = cols > 1 && !expanded && openRow === Math.floor(i / cols);
    return (
      <View
        key={x.id}
        style={[s.card, panel(colors, isDark), { width: itemWidth }, mateOpen && { alignSelf: 'flex-start' }, enter(i, 'rise', { base: 120, step: 45 }), flash === x.id && { borderColor: colors.primary, borderWidth: 2 }]}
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

  const casilla = (key: keyof Form, etiqueta: string, placeholder: string, extra: TextInputProps = {}) => (
    <Casilla
      etiqueta={etiqueta}
      value={form[key]}
      onChangeText={v => setForm(f => ({ ...f, [key]: v }))}
      placeholder={placeholder}
      testID={`supplier-${key}-input`}
      returnKeyType={extra.multiline ? undefined : 'done'}
      onSubmitEditing={extra.multiline ? undefined : () => void save()}
      {...extra}
    />
  );

  return (
    <View style={[s.root, { backgroundColor: canvas(colors) }]}>
      <CompactTitleBar title="Fabricantes" shown={compactShown} />
      <ScrollView {...scrollProps} style={{ flex: 1, width: '100%' }} contentContainerStyle={[content, { paddingBottom: bottomSpace }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <PageHeader
          title="Fabricantes"
          subtitle={`${suppliers.length} fabricante${suppliers.length !== 1 ? 's' : ''} · a quién se le compra cada producto`}
          actions={<BotonNuevo que="fabricante" onPress={openNew} testID="create-supplier-btn" />}
        />
        {suppliers.length === 0 ? (
          <View style={[s.empty, panel(colors, isDark)]}>
            <EmptyState
              icon={<Factory size={34} color={colors.textTertiary} strokeWidth={1.6} />}
              title="Aún no hay fabricantes"
              description="Guarda aquí a quién le compras los productos. Después, en cada pedido eliges el fabricante de cada producto y apuntas cuándo se le pidió, cuándo llegó y cuándo se le pagó."
              actionLabel="Nuevo fabricante"
              crear
              onAction={openNew}
            />
          </View>
        ) : (
          <>
            <View style={s.vistas}>
              <Segmented
                options={[{ key: 'todos', label: 'Todos' }, { key: 'pendiente', label: pendiente.products ? `Pendiente (${pendiente.products})` : 'Pendiente' }]}
                value={vista}
                onChange={setVista}
                testID="suppliers-vista"
              />
            </View>
            {vista === 'todos' ? <View style={[s.grid, { gap }]}>{suppliers.map(renderCard)}</View> : <PendienteFabricantes data={pendiente} />}
          </>
        )}
      </ScrollView>

      <SelectSheet
        visible={!!menuFor}
        title={menuFor?.name ?? ''}
        options={[{ value: 'edit', label: 'Editar datos' }, { value: 'delete', label: 'Eliminar fabricante', destructive: true }]}
        onSelect={v => { const x = menuFor; if (!x) return; if (v === 'edit') openEdit(x); else remove(x); }}
        onClose={() => setMenuFor(null)}
      />

      <Ventana
        visible={editing !== null}
        titulo={editing === 'new' ? 'Nuevo fabricante' : 'Editar fabricante'}
        onCerrar={() => setEditing(null)}
        accion={editing === 'new' ? 'Crear' : 'Guardar'}
        onAccion={() => void save()}
        ocupado={busy}
        testIDAccion="supplier-save-btn"
      >
        {casilla('name', 'Nombre *', 'Ej.: Suministros Pérez', { autoFocus: true })}
        {casilla('contact', 'Persona de contacto', 'Ej.: Pepe Pérez')}
        {casilla('phone', 'Teléfono', 'Ej.: 600 123 456', { keyboardType: 'phone-pad' })}
        {casilla('email', 'Email', 'Ej.: pedidos@proveedor.es', { keyboardType: 'email-address', autoCapitalize: 'none' })}
        {casilla('notes', 'Notas', 'Condiciones, forma de pago, plazos…', { multiline: true })}
      </Ventana>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, alignItems: 'center' },
    vistas: { marginBottom: 16 },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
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
  });
