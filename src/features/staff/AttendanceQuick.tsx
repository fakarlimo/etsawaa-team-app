import { compareStaff } from '../../portal/lib/staff-order';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOutDown, LinearTransition } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { useCommand, useEmployeeAccountPauses, usePrimaryAdmin, useRows } from '../../portal/lib/api';
import { cycleFor, isAdminRole, today, type Row } from '../../portal/lib/domain';
import { accountPausedOn } from '../../portal/lib/account-pauses';
import { useRatingSettings } from '../../portal/features/ratings/useRatings';
import { useSession } from '../../state/session';
import { font } from '../../theme/tokens';
import { toast } from '../../ui/Overlays';
import { Icon, Row as HRow, Txt } from '../../ui/primitives';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../team/parts';
import { ruleFor } from './Attendance';
import { useAwayToday } from './SuspendedToggle';

/**
 * Employees whose attendance is not taken today, with the attendance page's rules:
 * in the current cycle, not the primary admin, commission staff only when the setting allows,
 * not paused today, no record yet. Suspended or inactive people never appear.
 * Only for people who can take attendance (administrators and team leaders).
 */
export function useAttendanceToday() {
  const profile = useSession((s) => s.profile);
  const can = isAdminRole(profile?.role);
  const employees = useRows('employees', { enabled: can }).data ?? [];
  const profiles = useRows('profiles', { enabled: can }).data ?? [];
  const attendance = useRows('attendance_records', { enabled: can }).data ?? [];
  const cycles = useRows('work_cycles', { enabled: can }).data ?? [];
  const payRules = useRows('compensation_rules', { enabled: can }).data ?? [];
  const payTerms = useRows('employee_cycle_terms', { enabled: can }).data ?? [];
  const pauses = useEmployeeAccountPauses().data ?? [];
  const { settings } = useRatingSettings();
  const primary = usePrimaryAdmin();
  const away = useAwayToday();
  const day = today();
  if (!can) return [];
  const cycle: Row = cycles.find((x) => x.starts_on <= day && x.ends_on >= day) || cycleFor(day);
  return employees
    .filter((e) => e.joined_on <= day && (!e.ended_on || e.ended_on >= day) && e.id !== primary
      && (settings.commission_attendance || (payTerms.find((r) => r.employee_id === e.id && r.cycle_id === cycle.id) || ruleFor(payRules, e.id, cycle.starts_on))?.pay_mode !== 'commission'))
    .map<Row>((e) => { const p = profiles.find((x) => x.id === e.id); return { ...e, role: p?.role, job_title: p?.job_title, full_name: p?.full_name || '—', avatar_path: p?.avatar_path, active: p?.active !== false }; })
    .filter((e) => e.active && !away(e) && !accountPausedOn(pauses, e.id, day) && !attendance.some((a) => a.employee_id === e.id && a.day === day))
    .sort(compareStaff);
}

/**
 * Home header card: three people at a time. A tap marks that person present; their tile slides
 * down and the next person takes the place. When the list is empty the card is not shown.
 */
export function AttendanceQuickCard({ people }: { people: Row[] }) {
  const { c } = useTheme();
  const { t, i18n } = useTranslation();
  const mutation = useCommand();
  const [done, setDone] = useState<string[]>([]);
  const left = people.filter((p) => !done.includes(p.id));
  const shown = left.slice(0, 3);
  const mark = (p: Row) => {
    void Haptics.selectionAsync();
    setDone((d) => [...d, p.id]);
    mutation.mutate({ action: 'submit_attendance', payload: { day: today(), items: [{ employee_id: p.id, status: 'present', note: '' }] } },
      { onError: () => { setDone((d) => d.filter((x) => x !== p.id)); toast(t('Something went wrong')); } });
  };
  const count = new Intl.NumberFormat(i18n.language).format(left.length);
  return (
    <View style={{ gap: 10 }}>
      <HRow style={{ justifyContent: 'space-between' }}>
        <Txt v="small" color={c.blue} style={{ fontFamily: font.bold }}>{t('Take attendance')}</Txt>
        <Txt v="small" color={c.onHero}>{t('Left today: {{value}}', { value: count })}</Txt>
      </HRow>
      {shown.length ? (
        <HRow gap={8}>
          {shown.map((p) => (
            <Animated.View key={p.id} entering={FadeIn.duration(260)} exiting={FadeOutDown.duration(240)} layout={LinearTransition.duration(220)} style={{ flex: 1 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Mark {{name}} present', { name: p.full_name })} onPress={() => mark(p)}
                style={({ pressed }) => ({ alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 16, backgroundColor: pressed ? c.heroPress : c.card })}>
                <PersonAvatar person={p} size={44} />
                <Txt v="xs" color={c.onHero} lines={1} center>{String(p.full_name).split(/\s+/).slice(0, 2).join(' ')}</Txt>
                <HRow gap={4}><Icon name="check" size={12} color={c.ok} /><Txt v="xs" color={c.ok} style={{ fontFamily: font.bold }}>{t('Present')}</Txt></HRow>
              </Pressable>
            </Animated.View>
          ))}
        </HRow>
      ) : (
        <HRow gap={6}><Icon name="circle-check" size={18} color={c.onHero} /><Txt v="small" color={c.onHero}>{t('Attendance is taken for everyone today.')}</Txt></HRow>
      )}
    </View>
  );
}
