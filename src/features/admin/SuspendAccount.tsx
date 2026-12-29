import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCommand } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { useTheme } from '../../theme/ThemeProvider';
import { ToggleRow } from '../../ui/controls';
import { Popup } from '../../ui/Overlays';
import { Button, Row as HRow, Txt } from '../../ui/primitives';

/**
 * Suspending an account. For an employee the administrator also decides whether the salary and the reward
 * of the running cycle are still paid (owner 2026-12-29); it can be changed on the pay page when the cycle ends.
 */
export function SuspendAccount({ person, withPay, onClose }: { person: Row; withPay: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const mutation = useCommand();
  const [salary, setSalary] = useState(true);
  const [bonus, setBonus] = useState(true);
  const box = { backgroundColor: c.cardAlt, borderRadius: 16, padding: 12 };
  return (
    <Popup visible locked={mutation.isPending} onClose={onClose}>
      <View style={{ gap: 2 }}><Txt v="h2">{t('Suspend account')}</Txt><Txt v="body">{person.full_name}</Txt></View>
      <Txt v="small" color={c.inkMuted}>{t('The employee cannot sign in, and the days of the suspension are not paid.')}</Txt>
      {withPay ? <>
        <Txt v="bodyBold">{t('For the current cycle')}</Txt>
        <View style={box}><ToggleRow label={t('Pay the salary')} sub={t('The days worked before the suspension are paid. Off: no salary for this cycle.')} value={salary} onChange={setSalary} /></View>
        <View style={box}><ToggleRow label={t('Pay the reward')} sub={t('Off: no reward or bonus for this cycle.')} value={bonus} onChange={setBonus} /></View>
        <Txt v="xs" color={c.inkMuted}>{t('You can change this on the pay page when the cycle ends, until it is paid.')}</Txt>
      </> : null}
      <Txt v="xs" color={c.inkMuted}>{t('This action will be recorded in the activity log.')}</Txt>
      <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} disabled={mutation.isPending} onPress={onClose} />
        <Button title={t('Suspend account')} style={{ flex: 1.6 }} disabled={mutation.isPending}
          onPress={() => mutation.mutate({ action: 'set_user_active', payload: { id: person.id, active: false, ...(withPay ? { salary, bonus } : {}) } }, { onSuccess: onClose })} /></HRow>
    </Popup>
  );
}
