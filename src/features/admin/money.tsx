import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { money, type Row } from '../../portal/lib/domain';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Row as HRow, Txt } from '../../ui/primitives';
import { Field, FilterButton } from '../../ui/controls';
import { Badge } from '../../ui/data';
import { DateField } from '../../ui/DateField';
import { Picker } from '../../ui/Picker';
import { Sheet } from '../../ui/Overlays';

/** Payment methods were typed by hand for a long time: one clean name for each. */
const METHODS: Record<string, string> = {
  vodafone_cash: 'Vodafone Cash', vc: 'Vodafone Cash', 'vodafone cash': 'Vodafone Cash', orange_cash: 'Orange Cash', etisalat_cash: 'Etisalat Cash', we_pay: 'WE Pay',
  instapay: 'InstaPay', cash: 'Cash', 'كاش': 'Cash', 'نقدا': 'Cash', 'نقدًا': 'Cash', bank_transfer: 'Bank transfer', online: 'pay.online', 'اونلين': 'pay.online', 'أونلاين': 'pay.online', 'غير محدد': '',
};
/** The key to translate, or '' when no method was recorded. */
export function methodName(value: unknown) {
  const raw = String(value ?? '').trim();
  return METHODS[raw.toLowerCase()] ?? raw.replace(/_/g, ' ');
}

/** The inside of one short money card: name and status, then what and when, and the amount. */
export function MoneyCard({ name, status, lines, amount, currency, children }: { name: string; status?: string; lines: (string | false | undefined)[]; amount: unknown; currency?: string; children?: React.ReactNode }) {
  const { i18n } = useTranslation();
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <HRow gap={8} style={{ alignItems: 'flex-start' }}><Txt v="bodyBold" style={{ flex: 1 }}>{name}</Txt>{status ? <Badge value={status} /> : null}</HRow>
      <HRow gap={8} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>{lines.filter(Boolean).map((x) => <Txt key={String(x)} v="xs" color={c.inkMuted}>{x}</Txt>)}</View>
        <Txt v="h3">{money(Number(amount) || 0, currency || 'EGP', i18n.language)}</Txt>
      </HRow>
      {children}
    </View>
  );
}

type Values = { from: string; to: string; category: string; min: string; max: string };
const EMPTY: Values = { from: '', to: '', category: '', min: '', max: '' };

/** Date, type and amount filters for a money list. `dateOf` says which date of a row counts. */
export function useMoneyFilter(rows: Row[], dateOf: (r: Row) => string) {
  const { t } = useTranslation();
  const [v, setV] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const set = (key: keyof Values) => (value: string) => setV((x) => ({ ...x, [key]: value }));
  const count = [v.from || v.to, v.category, v.min || v.max].filter(Boolean).length;
  const shown = rows.filter((r) => (!v.from || dateOf(r) >= v.from) && (!v.to || dateOf(r) <= v.to) && (!v.category || r.category === v.category)
    && (!v.min || Number(r.amount) >= Number(v.min)) && (!v.max || Number(r.amount) <= Number(v.max)));
  const categories = [...new Set(rows.map((r) => String(r.category || '')).filter(Boolean))].sort();
  const bar = (
    <>
      <HRow gap={10}>
        <View style={{ flex: 1 }}><Picker value={v.category} onChange={set('category')} options={[{ value: '', label: t('All types') }, ...categories.map((x) => ({ value: x, label: t(x) }))]} /></View>
        <FilterButton count={count} label={t('Filters')} onPress={() => setOpen(true)} />
      </HRow>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('Filters')}
        footer={<HRow style={{ flex: 1 }}><Button title={t('money.show', { count: shown.length })} style={{ flex: 1 }} onPress={() => setOpen(false)} /><Button kind="ghost" title={t('Clear filters')} disabled={!count} onPress={() => setV(EMPTY)} /></HRow>}>
        <HRow gap={8}>
          <View style={{ flex: 1 }}><DateField label={t('From')} value={v.from} onChange={set('from')} /></View>
          <View style={{ flex: 1 }}><DateField label={t('To')} value={v.to} onChange={set('to')} /></View>
        </HRow>
        <Picker label={t('Expense type')} value={v.category} onChange={set('category')} options={[{ value: '', label: t('All types') }, ...categories.map((x) => ({ value: x, label: t(x) }))]} />
        <HRow gap={8}>
          <View style={{ flex: 1 }}><Field label={t('money.min')} keyboardType="decimal-pad" value={v.min} onChangeText={set('min')} /></View>
          <View style={{ flex: 1 }}><Field label={t('money.max')} keyboardType="decimal-pad" value={v.max} onChangeText={set('max')} /></View>
        </HRow>
      </Sheet>
    </>
  );
  return { shown, bar };
}
