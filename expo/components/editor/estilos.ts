import { StyleSheet } from 'react-native';
import { LightColors as StaticColors } from '@/constants/colors';

/** Estilos que comparten varios bloques del editor (los de un solo bloque van en su archivo) */
export const comunes = StyleSheet.create({
  fieldGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  fieldRow: {
    flexDirection: 'row',
    gap: 12,
  },
  help: { fontSize: 12, lineHeight: 16 },
  checkTitle: { fontSize: 15, fontWeight: '600' as const },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999, backgroundColor: StaticColors.primarySoft, borderWidth: 0, borderColor: 'transparent',
  },
  addBtnText: { fontSize: 15,
    color: StaticColors.primary,
    fontWeight: '600' as const,
  },
  itemCard: {
    backgroundColor: StaticColors.background,
    borderRadius: 14,
    padding: 16,
    borderWidth: 0,
    borderColor: StaticColors.border,
    marginBottom: 12,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  itemTitle: { fontSize: 13, fontWeight: '600' as const, textTransform: 'uppercase', letterSpacing: 0.3 },
  deleteBtn: { padding: 8, borderRadius: 999,
    backgroundColor: StaticColors.errorBg,
  },
  calcRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: StaticColors.divider,
  },
  calcTag: { fontSize: 12, fontWeight: '600' as const, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden', textTransform: 'uppercase', letterSpacing: 0.3 },
  calcText: {
    fontSize: 13,
    fontWeight: '500' as const,
    color: StaticColors.textSecondary,
  },
});
