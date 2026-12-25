import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { ChevronDown, ChevronUp } from '@/components/icons';
import { LightColors as StaticColors } from '@/constants/colors';
import { panel, webInputReset } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { readTypedNumber } from '@/utils/numbers';
import type { EditSection } from '@/utils/orderForm';

/** Parte del editor a la que se llega desde un «Editar» de la ficha (se abre, se enseña y se resalta un momento) */
export const SectionFocus = createContext<string | null>(null);

/** Separación entre la etiqueta y su casilla (`formFieldStyles.label`) */
const LABEL_GAP = 6;
type LabelCell = { y: number; h: number };
const LabelAlign = createContext<{ minFor: (id: string) => number; report: (id: string, cell: LabelCell | null) => void } | null>(null);

/**
 * Rejilla de casillas: en cada fila, todas las etiquetas ocupan lo que la más alta, así las casillas quedan a la misma
 * altura aunque una etiqueta parta en dos líneas. Los avisos que salen bajo una casilla no mueven a las de al lado.
 */
export function FieldGrid({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [cells, setCells] = useState<Record<string, LabelCell>>({});
  const report = useCallback((id: string, cell: LabelCell | null) => {
    setCells((prev) => {
      const old = prev[id];
      if (!cell) {
        if (!old) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      }
      if (old && Math.abs(old.y - cell.y) < 1 && Math.abs(old.h - cell.h) < 1) return prev;
      return { ...prev, [id]: cell };
    });
  }, []);
  const value = useMemo(
    () => ({
      report,
      minFor: (id: string) => {
        const me = cells[id];
        if (!me) return 0;
        let max = 0;
        for (const c of Object.values(cells)) if (Math.abs(c.y - me.y) < 2) max = Math.max(max, c.h);
        return max;
      },
    }),
    [cells, report],
  );
  return (
    <LabelAlign.Provider value={value}>
      <View style={style}>{children}</View>
    </LabelAlign.Provider>
  );
}
interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'number-pad' | 'decimal-pad' | 'email-address' | 'phone-pad';
  multiline?: boolean;
  testID?: string;
  half?: boolean;
  third?: boolean;
  grid?: boolean;
  required?: boolean;
  error?: string;
  hint?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoComplete?: React.ComponentProps<typeof TextInput>['autoComplete'];
  /** Sin etiqueta visible (dentro de una tabla): la etiqueta sigue siendo el nombre accesible */
  bare?: boolean;
  /** Alineación del texto (los importes en tabla van a la derecha) */
  align?: 'left' | 'right' | 'center';
  /** Líneas a la vista en un campo de varias líneas (3 si no se dice) */
  lines?: number;
}

export function FormField({ label, value, onChangeText, placeholder, keyboardType, multiline, testID, half, third, grid, required, error, hint, onFocus, onBlur, autoCapitalize, autoComplete, bare, align, lines }: FormFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.error : focused ? colors.primary : 'transparent';
  // dentro de una rejilla (FieldGrid): la etiqueta ocupa lo que la más alta de su fila
  const labelGrid = useContext(LabelAlign);
  const report = labelGrid?.report;
  const alignId = useId();
  const joins = !!labelGrid && !bare && !!(half || third || grid);
  const cell = useRef<LabelCell>({ y: -1, h: -1 });
  const send = () => {
    if (joins && cell.current.y >= 0 && cell.current.h >= 0) report?.(alignId, { ...cell.current });
  };
  useEffect(() => () => report?.(alignId, null), [report, alignId]);
  // en la web se mide también antes de pintar: onLayout llega un fotograma tarde y las casillas saltarían al aparecer
  const boxRef = useRef<View>(null);
  const labelRef = useRef<Text>(null);
  useLayoutEffect(() => {
    if (!joins || Platform.OS !== 'web') return;
    const box = boxRef.current as unknown as HTMLElement | null;
    const lab = labelRef.current as unknown as HTMLElement | null;
    if (!box || !lab || typeof box.offsetTop !== 'number' || typeof lab.offsetHeight !== 'number') return;
    cell.current = { y: box.offsetTop, h: lab.offsetHeight };
    send();
    // solo al aparecer o si cambia la etiqueta; lo demás llega por onLayout
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joins, label]);
  const labelMin = joins && labelGrid ? labelGrid.minFor(alignId) : 0;
  return (
    <View
      ref={boxRef}
      style={[formFieldStyles.container, half && formFieldStyles.halfContainer, third && formFieldStyles.thirdContainer, grid && formFieldStyles.gridContainer, bare && formFieldStyles.bareContainer]}
      onLayout={joins ? (e) => { cell.current.y = e.nativeEvent.layout.y; send(); } : undefined}
    >
      {!bare && (
        <View style={labelMin > 0 ? { minHeight: labelMin + LABEL_GAP, justifyContent: 'flex-end' } : undefined}>
          <Text
            ref={labelRef}
            style={[formFieldStyles.label, { color: error ? colors.error : colors.textSecondary }]}
            onLayout={joins ? (e) => { cell.current.h = e.nativeEvent.layout.height; send(); } : undefined}
          >
            {label}
            {required ? <Text style={{ color: colors.error }}> *</Text> : null}
          </Text>
        </View>
      )}
      <TextInput
        style={[formFieldStyles.input, { backgroundColor: colors.fill, borderColor, color: colors.text }, multiline && formFieldStyles.multiline, multiline && !!lines && { minHeight: lines * 22 + 22 }, bare && formFieldStyles.bareInput, align && { textAlign: align }]}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        keyboardType={keyboardType}
        inputMode={keyboardType === 'decimal-pad' ? 'decimal' : keyboardType === 'number-pad' || keyboardType === 'numeric' ? 'numeric' : keyboardType === 'email-address' ? 'email' : keyboardType === 'phone-pad' ? 'tel' : undefined}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        multiline={multiline}
        numberOfLines={multiline ? lines ?? 3 : 1}
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint={error || hint}
        aria-invalid={!!error}
        aria-required={required}
      />
      {!!error && !bare && <Text style={[formFieldStyles.message, { color: colors.error }]}>{error}</Text>}
      {!error && !!hint && <Text style={[formFieldStyles.message, { color: colors.warning }]}>{hint}</Text>}
    </View>
  );
}

/**
 * Sección agrupada del formulario. Con `collapsible`, en móvil se puede plegar (empieza plegada salvo `startOpen`)
 * y muestra `summary` mientras está cerrada; en tablet y ordenador siempre está abierta.
 */
export function FormSection({ title, count, subtitle, action, children, collapsible, startOpen, summary, flush, anchor }: { anchor?: EditSection; title: string; count?: number; subtitle?: string; action?: React.ReactNode; children: React.ReactNode; collapsible?: boolean; startOpen?: boolean; summary?: string; flush?: boolean }) {
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const canCollapse = !!collapsible && width < 768;
  const [open, setOpen] = useState(!!startOpen);
  // Al editar, los datos llegan después del primer render: abrir si los hay (salvo que el usuario ya la haya tocado)
  const touched = useRef(false);
  useEffect(() => {
    if (startOpen && !touched.current) setOpen(true);
  }, [startOpen]);
  // Llegada desde «Editar» de la ficha: se abre, se desplaza hasta ella y se resalta un momento
  const focusKey = useContext(SectionFocus);
  const focus = !!anchor && focusKey === anchor;
  const wrapRef = useRef<View>(null);
  const [glow, setGlow] = useState(false);
  useEffect(() => {
    if (!focus) return;
    touched.current = true;
    setOpen(true);
    setGlow(true);
    const t1 = setTimeout(() => {
      const node = wrapRef.current as unknown as { scrollIntoView?: (o: object) => void } | null;
      node?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    }, 150);
    const t2 = setTimeout(() => setGlow(false), 2400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [focus]);
  const isOpen = !canCollapse || open;
  // Como los bloques de la ficha (rediseño): el título va dentro de la tarjeta, con su número en gris; la explicación,
  // debajo y a lo ancho; los botones de la sección, a la derecha del título (debajo si no caben)
  return (
    <View
      ref={wrapRef}
      style={[
        formFieldStyles.sectionCard,
        panel(colors, isDark),
        glow && (Platform.OS === 'web' ? ({ boxShadow: `0 0 0 3px ${colors.primary}`, transition: 'box-shadow 0.4s ease' } as object) : { borderWidth: 2, borderColor: colors.primary }),
      ]}
      testID={anchor ? `section-${anchor}` : undefined}
    >
      <View style={formFieldStyles.sectionHead}>
        <View style={formFieldStyles.sectionTitleRow}>
          <Text style={[formFieldStyles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
            {title}
            {count !== undefined && <Text style={[formFieldStyles.sectionCount, { color: colors.textSecondary }]}>{`\u2002${count}`}</Text>}
          </Text>
        </View>
        {isOpen && action}
      </View>
      {!!subtitle && isOpen && <Text style={[formFieldStyles.sectionSub, { color: colors.textSecondary }]}>{subtitle}</Text>}
      <View style={[formFieldStyles.sectionBody, flush && isOpen && formFieldStyles.sectionBodyFlush, !isOpen && { paddingTop: 0 }]} testID={glow ? 'section-focused' : undefined}>
        {canCollapse && (
          <Pressable
            onPress={() => { touched.current = true; setOpen(!open); }}
            style={({ pressed }) => [formFieldStyles.collapseRow, flush && isOpen && { paddingHorizontal: 18 }, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            aria-expanded={isOpen}
            accessibilityLabel={`${isOpen ? 'Plegar' : 'Desplegar'} ${title.toLowerCase()}`}
            testID={`section-toggle-${title}`}
          >
            <Text style={[formFieldStyles.collapseText, { color: isOpen ? colors.textSecondary : colors.text }]} numberOfLines={1}>
              {isOpen ? 'Plegar' : summary || 'Sin datos · toca para rellenar'}
            </Text>
            {isOpen ? <ChevronUp size={18} color={colors.textSecondary} /> : <ChevronDown size={18} color={colors.textSecondary} />}
          </Pressable>
        )}
        {isOpen && children}
      </View>
    </View>
  );
}

interface NumberFormFieldProps {
  label: string;
  value: number;
  onChangeValue: (n: number) => void;
  integer?: boolean;
  emptyValue?: number;
  half?: boolean;
  third?: boolean;
  grid?: boolean;
  required?: boolean;
  error?: string;
  bare?: boolean;
  align?: 'left' | 'right' | 'center';
  /** Dónde avisar si lo escrito no vale (en la tabla ancha, debajo de la línea); si no, debajo del campo */
  onWarn?: (msg: string | null, label: string) => void;
}

function formatForInput(n: number): string {
  return Number.isFinite(n) ? String(n).replace('.', ',') : '';
}

export function NumberFormField({ label, value, onChangeValue, integer, emptyValue = 0, half, third, grid, required, error, bare, align, onWarn }: NumberFormFieldProps) {
  const [text, setText] = useState<string>(formatForInput(value));
  const [warn, setWarnState] = useState<string | null>(null);
  const setWarn = (m: string | null) => { setWarnState(m); onWarn?.(m, label); };
  useEffect(() => {
    // Si el número cambia desde fuera (otra línea, el lector de documentos…), el aviso ya no viene a cuento
    if (warn) setWarn(null);
    const r = readTypedNumber(text, integer);
    if (!r.valid || (r.value ?? emptyValue) !== value) setText(formatForInput(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // Lo que no vale («1,5» en Cantidad, «12,3,4» en un precio) no llega al pedido: al salir del campo se avisa
  // y se deja el último número bueno. Antes se quitaban comas y signos sin decir nada (1,5 → 15).
  const handleChange = (v: string) => {
    const allowed = v.replace(/[^0-9.,-]/g, '');
    setText(allowed);
    const r = readTypedNumber(allowed, integer);
    if (!r.valid) return;
    if (warn) setWarn(null);
    onChangeValue(r.value ?? emptyValue);
  };
  // Al salir del campo, si se escribió con puntos (miles o decimal inglés), se muestra tal y como se va a guardar:
  // «1.234» → «1234», «1.234,56» → «1234,56», «12.5» → «12,5». Lo escrito solo con coma se deja igual («120,50»).
  const handleBlur = () => {
    const r = readTypedNumber(text, integer);
    if (!r.valid) {
      const kept = formatForInput(value) || 'vacío';
      const campo = label.replace(/[.\s]+$/, '');
      setWarn(integer
        ? `«${text}» no vale en ${campo}: solo números enteros, sin decimales ni signo menos. Se queda ${kept}.`
        : `«${text}» no es un número válido en ${campo}. Usa la coma para los decimales (1234,56). Se queda ${kept}.`);
      setText(formatForInput(value));
      return;
    }
    if (!text.includes('.') && (text.match(/,/g) || []).length <= 1) return;
    const shown = r.value === null ? '' : formatForInput(r.value);
    if (shown !== text) setText(shown);
  };
  return (
    <FormField
      label={label}
      value={text}
      onChangeText={handleChange}
      keyboardType={integer ? 'number-pad' : 'decimal-pad'}
      half={half}
      third={third}
      grid={grid}
      required={required}
      error={warn ?? error}
      onBlur={handleBlur}
      placeholder={integer ? undefined : '0,00'}
      bare={bare}
      align={align}
    />
  );
}

export const formFieldStyles = StyleSheet.create({
  bareContainer: { marginBottom: 0 },
  bareInput: { paddingVertical: 8, paddingHorizontal: 10, fontSize: 15 },
  collapseRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginBottom: 4 },
  collapseText: { flex: 1, minWidth: 0, fontSize: 16, letterSpacing: -0.2 },
  container: {
    marginBottom: 12,
  },
  gridContainer: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 140,
    marginBottom: 0,
  },
  message: { fontSize: 12, lineHeight: 16, marginTop: 4 },
  // tarjeta de sección, como los bloques de la ficha: radio 22, título 20/700 dentro y 18 px a los lados
  sectionCard: { borderRadius: 22, marginBottom: 16 },
  // zIndex: la zona de toque de sus botones baja unos píxeles sobre el contenido, que si no la taparía
  sectionHead: { zIndex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 10, minHeight: 44, paddingHorizontal: 18, paddingTop: 14 },
  sectionTitleRow: { flexGrow: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  sectionTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700' as const, letterSpacing: -0.44, flexShrink: 1 },
  sectionCount: { fontSize: 17, fontWeight: '600' as const, fontVariant: ['tabular-nums'] },
  sectionSub: { fontSize: 13, lineHeight: 18, marginTop: 4, paddingHorizontal: 18 },
  // 6 px y los 12 que deja debajo cada casilla: 18, como a los lados. Lo que no sea una casilla lleva sus propios 12
  sectionBody: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 6 },
  sectionBodyFlush: { paddingHorizontal: 0, paddingBottom: 0 },
  halfContainer: {
    flex: 1,
  },
  thirdContainer: {
    flex: 1,
  },
  label: { fontSize: 13, fontWeight: '500' as const, color: StaticColors.textSecondary, marginBottom: LABEL_GAP,
  },
  input: { backgroundColor: StaticColors.background, borderWidth: 1.5, borderColor: 'transparent', borderRadius: 10, minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, letterSpacing: -0.2, ...webInputReset,
    color: StaticColors.text,
  },
  multiline: {
    minHeight: 64,
    textAlignVertical: 'top' as const,
  },
});
