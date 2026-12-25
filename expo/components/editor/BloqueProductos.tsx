import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, Plus, Trash2 } from '@/components/icons';
import SelectSheet from '@/components/SelectSheet';
import { ITEM_STATUS_HINT, ITEM_STATUS_LABEL, ITEM_STATUS_ORDER, itemStatusOf } from '@/constants/itemStatus';
import { zona } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import type { ItemStatus, OrderFormItem } from '@/types';
import { calculateItemTotals, formatCurrency } from '@/utils/calculations';
import { plural } from '@/utils/text';
import { FieldGrid, FormField, FormSection, NumberFormField } from './campos';
import { comunes } from './estilos';
import ItemTrackingEditor from './ItemTrackingEditor';
import type { Lineas } from './useLineas';

interface Props {
  items: OrderFormItem[];
  lineas: Lineas;
  /** Tabla editable (pantallas muy anchas); si no, una tarjeta por producto */
  productTable: boolean;
  /** Hay sitio para poner el seguimiento de cada producto en dos columnas */
  cardWide: boolean;
  /** Móvil muy estrecho: «Todos» en vez de «Estado de todos» */
  tiny: boolean;
  err: (campo: string) => string | undefined;
  /** Hoja «Estado de todos»: el mismo estado para todos los productos a la vez */
  itemsSheet: boolean;
  setItemsSheet: (v: boolean) => void;
}

/** Productos: tabla editable en pantallas anchas, tarjetas en móvil */
export default function BloqueProductos({ items, lineas, productTable, cardWide, tiny, err, itemsSheet, setItemsSheet }: Props) {
  const { colors } = useTheme();
  const { numWarn, setNumWarn } = lineas;
  const rowWarn = (i: number) => (m: string | null, campo: string) => setNumWarn(w => {
    const k = `${i}|${campo}`;
    if ((w[k] ?? null) === m) return w;
    const n = { ...w };
    if (m) n[k] = m; else delete n[k];
    return n;
  });
  const rowWarnings = (i: number) => Object.keys(numWarn).filter(k => k.startsWith(`${i}|`)).map(k => numWarn[k]);
  return (
    <>
      <FormSection
        anchor="productos"
        title="Productos"
        count={items.length}
        subtitle="Pon el precio de venta unitario o el importe de la línea. Si rellenas los dos, se usa el importe de la línea."
        flush={productTable}
        action={
          <View style={styles.actionsRow}>
            {items.length > 1 && (
              <Pressable {...zona(6)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [comunes.addBtn, { backgroundColor: hovered ? colors.fill : colors.surface, borderWidth: 1, borderColor: colors.border }]} onPress={() => setItemsSheet(true)} accessibilityRole="button" accessibilityLabel="Cambiar el estado de todos los productos" testID="edit-items-status-all">
                <Text style={[comunes.addBtnText, { color: colors.text }]}>{tiny ? 'Todos' : 'Estado de todos'}</Text>
                <ChevronDown size={14} color={colors.text} />
              </Pressable>
            )}
              <Pressable {...zona(5)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [comunes.addBtn, { backgroundColor: hovered ? colors.primarySoftAlt : colors.primarySoft }]} onPress={lineas.addItem} accessibilityRole="button" accessibilityLabel="Añadir producto" testID="add-item-btn">
                <Plus size={14} color={colors.primary} />
                <Text style={[comunes.addBtnText, { color: colors.primaryOnTint }]}>Añadir producto</Text>
              </Pressable>
          </View>
        }
      >
        {productTable ? (
          <View>
            <View style={[styles.tRow, styles.tHead, { borderBottomColor: colors.divider }]}>
              <Text style={[styles.tTh, styles.tQty, { color: colors.textSecondary }]}>Cant.</Text>
              <Text style={[styles.tTh, styles.tName, { color: colors.textSecondary }]}>Equipo y referencia</Text>
              <Text style={[styles.tTh, styles.tMoney, { color: colors.textSecondary }]}>Precio venta ud.</Text>
              <Text style={[styles.tTh, styles.tMoney, { color: colors.textSecondary }]}>Importe antes de dto.</Text>
              <Text style={[styles.tTh, styles.tPct, { color: colors.textSecondary }]}>Dto. %</Text>
              <Text style={[styles.tTh, styles.tPct, { color: colors.textSecondary }]}>IVA %</Text>
              <Text style={[styles.tTh, styles.tMoney, { color: colors.textSecondary }]}>Coste ud.</Text>
              <Text style={[styles.tTh, styles.tCalc, { color: colors.textSecondary }]}>Calculado</Text>
              <View style={styles.tDel} />
            </View>
            {items.map((item, index) => {
              const calc = calculateItemTotals(item);
              return (
                <View key={index} style={index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }} testID={`item-row-${index}`}>
                <View style={styles.tRow}>
                  <View style={styles.tQty}>
                    <NumberFormField bare onWarn={rowWarn(index)} align="center" label="Cantidad" required value={item.quantity} onChangeValue={(n) => lineas.updateItem(index, 'quantity', n)} integer emptyValue={1} error={err(`item_qty_${index}`)} />
                  </View>
                  <View style={styles.tName}>
                    <FormField bare label="Producto" required value={item.product_name} onChangeText={(v) => lineas.updateItem(index, 'product_name', v)} testID={`product-name-${index}`} error={err(`item_name_${index}`)} placeholder="Equipo, modelo y referencia" multiline={item.product_name.length > 50} />
                    {!!err(`item_name_${index}`) && <Text style={[styles.tErr, { color: colors.error }]}>{err(`item_name_${index}`)}</Text>}
                  </View>
                  <View style={styles.tMoney}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="Precio venta unit. (sin IVA)" value={item.tpv_unitario} onChangeValue={(n) => lineas.updateItem(index, 'tpv_unitario', n)} /></View>
                  <View style={styles.tMoney}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="Importe línea antes de dto." value={item.total_sin_iva} onChangeValue={(n) => lineas.updateItem(index, 'total_sin_iva', n)} /></View>
                  <View style={styles.tPct}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="Descuento %" value={item.descuento_porcentaje} onChangeValue={(n) => lineas.updateItem(index, 'descuento_porcentaje', Math.min(100, Math.max(0, n)))} /></View>
                  <View style={styles.tPct}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="IVA %" value={item.vat_percentage} onChangeValue={(n) => lineas.updateItem(index, 'vat_percentage', n)} /></View>
                  <View style={styles.tMoney}><NumberFormField bare onWarn={rowWarn(index)} align="right" label="Coste unitario (fabricante)" value={item.costo_unitario} onChangeValue={(n) => lineas.updateItem(index, 'costo_unitario', n)} /></View>
                  <View style={styles.tCalc} accessibilityLabel={`Calculado: ${formatCurrency(calc.valor_sin_iva)} sin IVA, ${formatCurrency(calc.valor_con_iva)} con IVA`}>
                    <Text style={[styles.tCalcMain, { color: colors.text }]} numberOfLines={1}>{formatCurrency(calc.valor_sin_iva)}</Text>
                    <Text style={[styles.tCalcSub, { color: colors.textSecondary }]} numberOfLines={1}>con IVA {formatCurrency(calc.valor_con_iva)}</Text>
                    {item.costo_unitario > 0 && (
                      <Text style={[styles.tCalcSub, { color: calc.beneficio_bruto >= 0 ? colors.success : colors.error, fontWeight: '600' }]} numberOfLines={1}>
                        benef. {formatCurrency(calc.beneficio_bruto)}
                      </Text>
                    )}
                  </View>
                  <View style={styles.tDel}>
                    {items.length > 1 && (
                      <Pressable onPress={() => lineas.removeItem(index)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.tDelBtn, hovered && { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar línea ${index + 1}`}>
                        <Trash2 size={16} color={colors.error} />
                      </Pressable>
                    )}
                  </View>
                </View>
                {rowWarnings(index).length > 0 && (
                  <View style={styles.tWarn} testID={`num-warn-${index}`} accessibilityLiveRegion="polite">
                    {rowWarnings(index).map(m => <Text key={m} style={[styles.tErr, { color: colors.error }]}>{m}</Text>)}
                  </View>
                )}
                <View style={styles.tSub}>
                  <ItemTrackingEditor wide item={item} index={index} onChange={(p) => lineas.updateItemTracking(index, p)} />
                </View>
                </View>
              );
            })}
          </View>
        ) : (
          <>
            {items.map((item, index) => {
              const calc = calculateItemTotals(item);
              return (
                <View key={index} style={[comunes.itemCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <View style={comunes.itemHeader}>
                    <Text style={[comunes.itemTitle, { color: colors.textSecondary }]}>Línea {index + 1}</Text>
                    {items.length > 1 && (
                      <Pressable onPress={() => lineas.removeItem(index)} {...zona(7, 7)} style={[comunes.deleteBtn, { backgroundColor: colors.errorBg }]} accessibilityRole="button" accessibilityLabel={`Quitar línea ${index + 1}`}>
                        <Trash2 size={14} color={colors.error} />
                      </Pressable>
                    )}
                  </View>
                  <FormField label="Producto" required value={item.product_name} onChangeText={(v) => lineas.updateItem(index, 'product_name', v)} testID={`product-name-${index}`} error={err(`item_name_${index}`)} multiline={item.product_name.length > 60} />
                  <FieldGrid style={comunes.fieldGrid}>
                    <NumberFormField label="Cantidad" required value={item.quantity} onChangeValue={(n) => lineas.updateItem(index, 'quantity', n)} integer emptyValue={1} grid error={err(`item_qty_${index}`)} />
                    <NumberFormField label="Precio venta unit. (sin IVA)" value={item.tpv_unitario} onChangeValue={(n) => lineas.updateItem(index, 'tpv_unitario', n)} grid />
                    <NumberFormField label="Importe línea antes de dto." value={item.total_sin_iva} onChangeValue={(n) => lineas.updateItem(index, 'total_sin_iva', n)} grid />
                    <NumberFormField label="Descuento %" value={item.descuento_porcentaje} onChangeValue={(n) => lineas.updateItem(index, 'descuento_porcentaje', Math.min(100, Math.max(0, n)))} grid />
                    <NumberFormField label="IVA %" value={item.vat_percentage} onChangeValue={(n) => lineas.updateItem(index, 'vat_percentage', n)} grid />
                    <NumberFormField label="Coste unitario (fabricante)" value={item.costo_unitario} onChangeValue={(n) => lineas.updateItem(index, 'costo_unitario', n)} grid />
                  </FieldGrid>
                  <View style={[comunes.calcRow, { borderTopColor: colors.divider }]} accessibilityLabel={`Calculado: ${formatCurrency(calc.valor_sin_iva)} sin IVA`}>
                    <Text style={[comunes.calcTag, { color: colors.textSecondary, backgroundColor: colors.fill }]}>Calculado</Text>
                    <Text style={[comunes.calcText, { color: colors.textSecondary }]}>Neto sin IVA <Text style={{ color: colors.text, fontWeight: '600' }}>{formatCurrency(calc.valor_sin_iva)}</Text></Text>
                    <Text style={[comunes.calcText, { color: colors.textSecondary }]}>Con IVA <Text style={{ color: colors.text, fontWeight: '600' }}>{formatCurrency(calc.valor_con_iva)}</Text></Text>
                    {item.costo_unitario > 0 && (
                      <Text style={[comunes.calcText, { color: colors.textSecondary }]}>
                        Beneficio <Text style={{ color: calc.beneficio_bruto >= 0 ? colors.success : colors.error, fontWeight: '600' }}>{formatCurrency(calc.beneficio_bruto)}</Text>
                      </Text>
                    )}
                  </View>
                  <ItemTrackingEditor wide={cardWide} item={item} index={index} onChange={(p) => lineas.updateItemTracking(index, p)} />
                </View>
              );
            })}
          </>
        )}
      </FormSection>
      <SelectSheet
        visible={itemsSheet}
        title={items.length === 1 ? 'Estado del producto' : `Estado de los ${plural(items.length, 'producto')}`}
        options={ITEM_STATUS_ORDER.map(v => ({ value: v, label: ITEM_STATUS_LABEL[v], hint: ITEM_STATUS_HINT[v] }))}
        selected={items.length > 0 && items.every(x => itemStatusOf(x) === itemStatusOf(items[0]!)) ? itemStatusOf(items[0]!) : undefined}
        onSelect={v => lineas.setAllItemsStatus(v as ItemStatus)}
        onClose={() => setItemsSheet(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  tSub: { paddingHorizontal: 12, paddingBottom: 12 },
  tRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  tHead: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, alignItems: 'flex-end' },
  tTh: { fontSize: 12, fontWeight: '600' as const },
  tQty: { width: 64 },
  tName: { flex: 1, minWidth: 180 },
  tMoney: { width: 104, textAlign: 'right' },
  tPct: { width: 64, textAlign: 'right' },
  tCalc: { width: 132, alignItems: 'flex-end', paddingTop: 4 },
  tCalcMain: { fontSize: 15, fontWeight: '700' as const, fontVariant: ['tabular-nums'] },
  tCalcSub: { fontSize: 12, fontVariant: ['tabular-nums'] },
  tDel: { width: 44, alignItems: 'center' },
  tDelBtn: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tErr: { fontSize: 12, marginTop: 2 },
  tWarn: { paddingHorizontal: 12, marginTop: -4, marginBottom: 8 },
});
