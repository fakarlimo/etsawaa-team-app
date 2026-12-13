import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/primitives';
import { useEmployeeAccountPauses } from '../../portal/lib/api';
import { today, type Row } from '../../portal/lib/domain';
import { awayInPeriod } from '../../portal/lib/staff-visibility';

/** "Show suspended (N)" under a staff list. Hidden by default each time the page opens. */
export function SuspendedToggle({ count, show, onToggle }: { count: number; show: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  if (!count) return null;
  return <Button small kind="ghost" icon={show ? 'eye-off' : 'eye'} title={show ? t('Hide suspended') : t('Show suspended ({{count}})', { count })} onPress={onToggle} />;
}

/** For staff pickers: true for anyone deactivated or suspended today. The picked value always stays. */
export function useAwayToday() {
  const pauses = useEmployeeAccountPauses().data ?? [];
  const day = today();
  return (person: Row) => awayInPeriod(person, pauses, day, day);
}
