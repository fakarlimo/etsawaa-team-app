import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/primitives';
import { rpc, useEmployeeAccountPauses } from '../../portal/lib/api';
import { today, type Row } from '../../portal/lib/domain';
import { hideAway, staffSuspended } from '../../portal/lib/staff-visibility';

/** staff_picker_directory: active, employed, ended_on and paused_today for everyone (same as the website). */
export function useStaffDirectory() {
  return useQuery({ queryKey: ['staff-picker-directory'], staleTime: 60000, queryFn: () => rpc<Row[]>('staff_picker_directory', {}) });
}

/** "Show suspended (N)" under a staff list. Hidden by default each time the page opens. */
export function SuspendedToggle({ count, show, onToggle }: { count: number; show: boolean; onToggle: () => void }) {
  const { t, i18n } = useTranslation();
  if (!count) return null;
  const total = new Intl.NumberFormat(i18n.language).format(count);
  return <Button small kind="ghost" icon={show ? 'eye-off' : 'eye'} title={t(show ? 'Hide suspended ({{total}})' : 'Show suspended ({{total}})', { total })} onPress={onToggle} />;
}

/** For staff pickers: true for anyone deactivated or suspended today. The picked value always stays. */
export function useAwayToday() {
  const pauses = useEmployeeAccountPauses().data ?? [];
  const directory = useStaffDirectory().data ?? [];
  const byId = new Map(directory.map((p) => [String(p.id), p]));
  const day = today();
  return (person: Row) => {
    const id = String(person.id ?? person.user_id ?? '');
    return staffSuspended({ ...person, ...byId.get(id), id }, pauses, day);
  };
}

/**
 * A staff picker's list: suspended people hidden until "Show suspended" is pressed.
 * People already chosen always stay. `idOf` reads the person id (chat people use user_id).
 */
export function useStaffPicker<T>(people: T[], selected: readonly string[], idOf: (row: T) => string = (r) => String((r as Row).id)) {
  const away = useAwayToday();
  const [show, setShow] = useState(false);
  const isAway = (r: T) => away({ ...(r as Row), id: idOf(r) });
  const { shown, count } = hideAway(people, { away: isAway, keep: (r) => selected.includes(idOf(r)), show });
  return { people: shown, count, show, onToggle: () => setShow(!show), away: isAway };
}
