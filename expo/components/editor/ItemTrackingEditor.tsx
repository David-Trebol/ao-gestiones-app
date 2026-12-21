import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { ChevronDown, Factory, Plus, Trash2, X } from '@/components/icons';
import SelectSheet from '@/components/SelectSheet';
import DateField from '@/components/DateField';
import { zona } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useData } from '@/contexts/DataContext';
import type { ThemeColors } from '@/constants/colors';
import { ITEM_STATUS_HINT, ITEM_STATUS_LABEL, ITEM_STATUS_ORDER, itemStatusOf, itemTone } from '@/constants/itemStatus';
import {
  SUPPLIER_EVENT_ICON,
  SUPPLIER_EVENT_LABEL,
  SUPPLIER_EVENT_ORDER,
  SUPPLIER_EVENT_SHORT,
  SUPPLIER_EVENT_TINT,
  SUPPLIER_PENDING_TINT,
  SUPPLIER_STEPS,
  dmy,
  isPaymentPending,
  sortedLog,
  supplierInk,
  supplierSteps,
} from '@/constants/supplierLog';
import type { ItemStatus, OrderFormItem, SupplierEventType } from '@/types';
import { generateId } from '@/utils/calculations';
import { todayISO } from '@/utils/orderFilters';

export type TrackingPatch = Partial<Pick<OrderFormItem, 'item_status' | 'supplier_id' | 'supplier_name' | 'supplier_log'>>;

interface Props {
  item: OrderFormItem;
  index: number;
  onChange: (patch: TrackingPatch) => void;
  /** Con sitio de sobra: estado y fabricante a la izquierda, registro a la derecha */
  wide?: boolean;
}

const NONE = '__none__';
const NEW = '__new__';

/**
 * Seguimiento de un producto dentro del editor: estado, fabricante y registro con el fabricante.
 * Todo se cambia en el formulario y se guarda junto con el resto del pedido al pulsar «Guardar».
 */
export default function ItemTrackingEditor({ item, index, onChange, wide }: Props) {
  const { colors, isDark } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const { suppliers, addSupplier } = useData();
  // Móvil muy estrecho: fecha corta en los recuadros (20/11/26) para que se lea entera
  const narrow = useWindowDimensions().width < 380;
  const stepDay = (d: string) => (narrow ? dmy(d).replace(/\/\d{2}(\d{2})$/, '/$1') : dmy(d));
  const steps = supplierSteps(item);
  const nextStep = SUPPLIER_STEPS.find(t => !steps[t]) ?? 'other';
  const log = sortedLog(item.supplier_log);
  const payPend = isPaymentPending(item);
  const ist = itemStatusOf(item);

  const [sheet, setSheet] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<SupplierEventType>(nextStep);
  const [date, setDate] = useState<string | null>(todayISO());
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setStatus = (st: ItemStatus) => onChange({ item_status: st === 'none' ? undefined : st });

  const pickSupplier = (v: string) => {
    setMsg(null);
    if (v === NEW) {
      setNewName('');
      return;
    }
    if (v === NONE) {
      onChange({ supplier_id: undefined, supplier_name: undefined });
      return;
    }
    const sup = suppliers.find(x => x.id === v);
    if (sup) onChange({ supplier_id: sup.id, supplier_name: sup.name });
  };

  const createSupplier = async () => {
    const name = (newName ?? '').trim();
    if (!name) {
      setMsg('Escribe el nombre del fabricante.');
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const created = await addSupplier({ name, contact: null, phone: null, email: null, notes: null });
      onChange({ supplier_id: created.id, supplier_name: created.name });
      setNewName(null);
    } catch (e) {
      setMsg(`No se pudo añadir el fabricante: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const openAdd = () => {
    setType(nextStep);
    setDate(todayISO());
    setNote('');
    setMsg(null);
    setAdding(true);
  };

  const addEntry = () => {
    if (!date) {
      setMsg('Elige la fecha del apunte.');
      return;
    }
    if (type === 'other' && !note.trim()) {
      setMsg('Escribe en la nota qué se ha hecho.');
      return;
    }
    const entry = { id: generateId(), type, date, ...(note.trim() ? { note: note.trim() } : {}), created_at: new Date().toISOString() };
    onChange({ supplier_log: [...(item.supplier_log ?? []), entry] });
    setAdding(false);
    setMsg(null);
  };

  const removeEntry = (id: string) => onChange({ supplier_log: (item.supplier_log ?? []).filter(e => e.id !== id) });

  // ---- Estado del producto
  const statusBlock = (
    <View style={s.block}>
      <Text style={s.label}>Estado del producto</Text>
      <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel={`Estado del producto ${index + 1}`}>
        {ITEM_STATUS_ORDER.map(st => {
          const on = ist === st;
          const tone = itemTone(st, colors, isDark);
          return (
            <Pressable
              key={st}
              onPress={() => setStatus(st)}
              {...zona(5)}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
                s.chip,
                on ? { backgroundColor: tone.bg, borderColor: tone.dot } : { backgroundColor: hovered ? colors.fill : colors.surface, borderColor: colors.border },
              ]}
              accessibilityRole="radio"
              aria-selected={on}
              accessibilityHint={ITEM_STATUS_HINT[st]}
              testID={`edit-item-status-${index}-${st}`}
            >
              <View style={[s.dot, { backgroundColor: tone.dot }]} />
              <Text style={[s.chipText, { color: on ? tone.text : colors.text }, on && { fontWeight: '700' }]}>{ITEM_STATUS_LABEL[st]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  // ---- Fabricante
  const supplierBlock = (
    <View style={s.block}>
      <Text style={s.label}>Fabricante</Text>
      {newName !== null ? (
        <View style={s.row}>
          <TextInput
            style={[s.input, { flex: 1, minWidth: 160 }]}
            value={newName}
            onChangeText={setNewName}
            placeholder="Nombre del fabricante nuevo"
            placeholderTextColor={colors.textTertiary}
            autoFocus
            onSubmitEditing={() => void createSupplier()}
            accessibilityLabel="Nombre del fabricante nuevo"
            testID={`edit-item-newsupplier-input-${index}`}
          />
          <Pressable style={[s.smallBtn, { backgroundColor: colors.primaryFill, opacity: busy ? 0.6 : 1 }]} onPress={() => void createSupplier()} disabled={busy} accessibilityRole="button" testID={`edit-item-newsupplier-save-${index}`}>
            <Text style={[s.smallBtnText, { color: colors.onPrimary }]}>Añadir</Text>
          </Pressable>
          <Pressable style={[s.smallBtn, { backgroundColor: colors.fill }]} onPress={() => setNewName(null)} accessibilityRole="button">
            <Text style={[s.smallBtnText, { color: colors.text }]}>Cancelar</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => setSheet(true)}
          style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.select, { borderColor: hovered ? colors.textTertiary : colors.border }]}
          accessibilityRole="button"
          accessibilityLabel={item.supplier_name ? `Fabricante: ${item.supplier_name}. Cambiar` : 'Elegir fabricante'}
          testID={`edit-item-supplier-${index}`}
        >
          {/* icono gris, como en la ficha (rediseño): el color queda para los estados y los botones */}
          <View style={[s.selIcon, { backgroundColor: colors.surface }]}>
            <Factory size={15} color={item.supplier_name ? colors.text : colors.textSecondary} />
          </View>
          <Text style={[s.selText, { color: item.supplier_name ? colors.text : colors.textSecondary }]} numberOfLines={1}>
            {item.supplier_name || 'Sin fabricante · elegir'}
          </Text>
          <ChevronDown size={17} color={colors.textSecondary} />
        </Pressable>
      )}
    </View>
  );

  // ---- Registro con el fabricante: los tres trámites y todos los apuntes a la vista
  const logBlock = (
    <View style={[s.block, wide && { flex: 1.3, minWidth: 0 }]}>
      <View style={s.logHead}>
        <Text style={[s.label, { flex: 1 }]}>{log.length ? `Registro con el fabricante (${log.length})` : 'Registro con el fabricante'}</Text>
        {!adding && (
          <Pressable onPress={openAdd} {...zona(4)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.addLink, hovered && { backgroundColor: colors.fill }]} accessibilityRole="button" testID={`edit-item-log-add-${index}`}>
            <Plus size={14} color={colors.primary} />
            <Text style={[s.addLinkText, { color: colors.primary }]}>Añadir apunte</Text>
          </Pressable>
        )}
      </View>
      <View style={s.steps}>
        {SUPPLIER_STEPS.map(t => {
          const d = steps[t];
          const pp = t === 'paid' && payPend;
          const due = !!item.supplier_name && !d && t === nextStep;
          const c = pp ? SUPPLIER_EVENT_TINT.payment_pending : d ? SUPPLIER_EVENT_TINT[t] : due ? SUPPLIER_PENDING_TINT : null;
          return (
            <View key={t} style={[s.step, c ? { backgroundColor: c + (d ? (isDark ? '33' : '1F') : '17'), borderColor: c + '8C' } : { borderColor: colors.border, borderStyle: 'dashed' }]}>
              <Text style={[s.stepLabel, { color: c ? colors.text : colors.textSecondary }]} numberOfLines={1}>{SUPPLIER_EVENT_SHORT[t]}</Text>
              <Text style={[s.stepDate, { color: pp ? (isDark ? '#FF8E9C' : '#C2283E') : d ? colors.text : due ? (isDark ? '#FFD54A' : '#7A5800') : colors.textTertiary }]} numberOfLines={2}>
                {pp ? 'Pago pendiente' : d ? stepDay(d) : due ? 'Toca ahora' : '—'}
              </Text>
            </View>
          );
        })}
      </View>
      {log.map((e, k) => {
        const Icon = SUPPLIER_EVENT_ICON[e.type];
        const tint = SUPPLIER_EVENT_TINT[e.type];
        const ink = supplierInk(e.type, isDark);
        return (
          <View key={e.id} style={[s.entry, { borderColor: tint + '4D', backgroundColor: tint + (isDark ? '1A' : '0D') }]} testID={`edit-item-log-${index}-${k}`}>
            <View style={[s.entryIcon, { backgroundColor: tint + (isDark ? '33' : '26') }]}><Icon size={13} color={ink} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.entryTitle}>
                {SUPPLIER_EVENT_LABEL[e.type]} <Text style={{ color: ink, fontWeight: '700' }}>· {dmy(e.date)}</Text>
              </Text>
              {!!e.note && <Text style={s.entryNote}>{e.note}</Text>}
            </View>
            <Pressable onPress={() => removeEntry(e.id)} {...zona(4, 4)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.iconBtn, hovered && { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar apunte «${SUPPLIER_EVENT_LABEL[e.type]}» del ${dmy(e.date)}`} testID={`edit-item-log-del-${index}-${k}`}>
              <Trash2 size={15} color={colors.error} />
            </Pressable>
          </View>
        );
      })}
      {adding && (
        <View style={[s.addBox, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`edit-item-log-form-${index}`}>
          <View style={s.chips}>
            {SUPPLIER_EVENT_ORDER.map(t => {
              const on = type === t;
              const Icon = SUPPLIER_EVENT_ICON[t];
              const ink = supplierInk(t, isDark);
              return (
                <Pressable key={t} onPress={() => setType(t)} {...zona(5)} style={[s.chip, on ? { backgroundColor: SUPPLIER_EVENT_TINT[t] + (isDark ? '33' : '26'), borderColor: SUPPLIER_EVENT_TINT[t] } : { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="radio" aria-selected={on} testID={`edit-item-log-type-${index}-${t}`}>
                  <Icon size={13} color={ink} />
                  <Text style={[s.chipText, { color: on ? ink : colors.text }]}>{SUPPLIER_EVENT_LABEL[t]}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={s.row}>
            <View style={{ flexGrow: 1, flexBasis: 200, minWidth: 180 }}><DateField label="Fecha" value={date} onChange={setDate} /></View>
            <TextInput
              style={[s.input, { flexGrow: 2, flexBasis: 220, minWidth: 160, alignSelf: 'flex-end', minHeight: 47, marginBottom: 12 }]}
              value={note}
              onChangeText={setNote}
              placeholder={type === 'other' ? 'Qué se ha hecho' : 'Nota (opcional): nº de pedido, importe…'}
              placeholderTextColor={colors.textTertiary}
              accessibilityLabel="Nota del apunte"
              testID={`edit-item-log-note-${index}`}
            />
          </View>
          <View style={s.row}>
            <Pressable style={[s.smallBtn, { backgroundColor: colors.primaryFill }]} onPress={addEntry} accessibilityRole="button" testID={`edit-item-log-save-${index}`}>
              <Plus size={15} color={colors.onPrimary} />
              <Text style={[s.smallBtnText, { color: colors.onPrimary }]}>{`Apuntar «${SUPPLIER_EVENT_LABEL[type]}»`}</Text>
            </Pressable>
            <Pressable style={[s.smallBtn, { backgroundColor: colors.fill }]} onPress={() => { setAdding(false); setMsg(null); }} accessibilityRole="button">
              <X size={15} color={colors.text} />
              <Text style={[s.smallBtnText, { color: colors.text }]}>Cancelar</Text>
            </Pressable>
          </View>
        </View>
      )}
      {!log.length && !adding && <Text style={s.muted}>Sin apuntes. Apunta cuándo se pidió al fabricante, cuándo llegó y cuándo se le pagó.</Text>}
    </View>
  );

  return (
    <View style={[s.wrap, { borderTopColor: colors.divider }]} testID={`edit-item-tracking-${index}`}>
      {wide ? (
        <View style={s.cols}>
          <View style={{ flex: 1, minWidth: 0, gap: 12 }}>{statusBlock}{supplierBlock}</View>
          {logBlock}
        </View>
      ) : (
        <>
          {statusBlock}
          {supplierBlock}
          {logBlock}
        </>
      )}
      {!!msg && <Text style={[s.msg, { color: colors.error }]} accessibilityRole="alert">{msg}</Text>}
      <SelectSheet
        visible={sheet}
        title="Fabricante del producto"
        options={[
          { value: NONE, label: 'Sin fabricante' },
          ...suppliers.map(x => ({ value: x.id, label: x.name, hint: [x.contact, x.phone].filter(Boolean).join(' · ') || undefined })),
          { value: NEW, label: '+ Nuevo fabricante…' },
        ]}
        selected={item.supplier_id || (item.supplier_name ? undefined : NONE)}
        onSelect={pickSupplier}
        onClose={() => setSheet(false)}
        searchable={suppliers.length > 6}
        searchPlaceholder="Buscar fabricante"
      />
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    wrap: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 4, paddingTop: 12, paddingBottom: 4, gap: 12 },
    cols: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
    block: { gap: 8 },
    label: { fontSize: 13, fontWeight: '700', color: c.textSecondary, letterSpacing: -0.1 },
    // 36 px de alto y 8 entre filas: con la zona de toque, 44
    chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1 },
    chipText: { fontSize: 13.5, fontWeight: '600' },
    dot: { width: 9, height: 9, borderRadius: 5 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
    select: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, backgroundColor: c.fill },
    selIcon: { width: 26, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
    selText: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '600' },
    // 16 px: con menos, el iPhone amplía la página al escribir
    input: { minHeight: 44, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: c.text, backgroundColor: c.fill },
    smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: 10 },
    smallBtnText: { fontSize: 14, fontWeight: '700' },
    logHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    addLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 8, borderRadius: 8 },
    addLinkText: { fontSize: 14, fontWeight: '700' },
    steps: { flexDirection: 'row', gap: 6 },
    step: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 7 },
    stepLabel: { fontSize: 12.5, fontWeight: '700' },
    stepDate: { fontSize: 12.5, fontWeight: '600', marginTop: 1 },
    entry: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 10, paddingVertical: 7, paddingLeft: 8, paddingRight: 4 },
    entryIcon: { width: 24, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    entryTitle: { fontSize: 14, fontWeight: '600', color: c.text },
    entryNote: { fontSize: 13, color: c.textSecondary, marginTop: 1 },
    iconBtn: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    addBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 10 },
    muted: { fontSize: 13, color: c.textSecondary, lineHeight: 18 },
    msg: { fontSize: 13, fontWeight: '600' },
  });
}
