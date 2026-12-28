import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText, useRatingMutation } from '../../portal/lib/api';
import { money, type Row } from '../../portal/lib/domain';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Field } from '../../ui/controls';
import { Sheet } from '../../ui/Overlays';
import { Button, Icon, Row as HRow, Txt } from '../../ui/primitives';

/** An amount as typed on a phone: Arabic digits, "2,700" and a comma or an Arabic mark before the piastres. */
export function typedAmount(text: string): number {
  const plain = text.trim().replace(/[٠-٩]/g, (x) => String(x.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (x) => String(x.charCodeAt(0) - 0x6f0))
    .replace(/[\s٬]/g, '').replace(/٫/g, '.');
  const value = plain.includes('.') || !/,\d{1,2}$/.test(plain) ? plain.replace(/,/g, '') : plain.replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '');
  return /^\d+(\.\d{1,2})?$/.test(value) ? Number(value) : NaN;
}

/** An administrator changes what one employee receives for an ended cycle, before it is paid. The employee sees it. */
export function PayEditSheet({ employee, cycle, kind, data, onClose }: { employee: Row; cycle: Row; kind: 'payroll' | 'incentive'; data: Row; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const mutation = useRatingMutation();
  const edited = data.edited as Row | undefined;
  const calculated = Number(edited ? edited.calculated : data.amount) || 0;
  const [amount, setAmount] = useState(String(Number(data.amount) || 0));
  const [reason, setReason] = useState(String(edited?.reason || ''));
  const [error, setError] = useState('');
  const egp = (n: number) => money(n, 'EGP', i18n.language);
  const value = typedAmount(amount);
  const save = async (next: number | null) => {
    setError('');
    try {
      await mutation.mutateAsync({ name: 'edit_pay', args: { p_employee: employee.id, p_cycle: cycle.id, p_kind: kind, p_amount: next, p_reason: next === null ? '' : reason.trim() } });
      onClose();
    } catch (e) { setError(errorText(e)); }
  };
  return (
    <Sheet visible onClose={() => { if (!mutation.isPending) onClose(); }} title={`${t(kind === 'payroll' ? 'Edit salary' : 'Edit reward')} · ${employee.full_name}`}
      footer={<>
        <Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} disabled={mutation.isPending} onPress={onClose} />
        <Button title={t('Save')} style={{ flex: 1 }} disabled={mutation.isPending} onPress={() => (Number.isNaN(value) ? setError(t('Enter an amount of 0 or more.')) : void save(value))} />
      </>}>
      <HRow style={{ justifyContent: 'space-between' }}><Txt v="body" color={c.inkMuted}>{t('Calculated amount')}</Txt><Txt v="bodyBold">{egp(calculated)}</Txt></HRow>
      <Field label={t('Amount to pay (EGP)')} keyboardType="decimal-pad" value={amount} onChangeText={(x) => { setAmount(x); setError(''); }} error={error} help={Number.isNaN(value) ? undefined : egp(value)} selectTextOnFocus />
      <Field label={t('Reason (optional)')} multiline maxLength={300} value={reason} onChangeText={setReason} />
      <Txt v="small" color={c.inkMuted}>{t('The employee sees the new amount, the calculated amount and the reason.')}</Txt>
      {edited ? <Button kind="soft" icon="rotate-ccw" title={t('Restore the calculated amount')} disabled={mutation.isPending} onPress={() => void save(null)} /> : null}
    </Sheet>
  );
}

/** Says that the administration changed this amount, what the calculation was, and why. */
export function PayEditedNote({ data }: { data?: Row }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const edited = data?.edited as Row | undefined;
  if (!edited) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8, backgroundColor: c.blueSoft, borderRadius: 14, padding: 10 }}>
      <Icon name="pencil" size={16} color={c.blue} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="small" style={{ fontFamily: font.bold }}>{t('Adjusted by the administration. The calculated amount was {{amount}}.', { amount: money(Number(edited.calculated) || 0, 'EGP', i18n.language) })}</Txt>
        {edited.reason ? <Txt v="small" color={c.inkMuted}>{t('Reason')}: {edited.reason}</Txt> : null}
      </View>
    </View>
  );
}
