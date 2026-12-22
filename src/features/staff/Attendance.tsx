import { compareStaff } from '../../portal/lib/staff-order';
import { SuspendedMark } from '../../ui/SuspendedMark';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCommand, useEmployeeAccountPauses, usePrimaryAdmin, useRows } from '../../portal/lib/api';
import { cycleFor, dateText, isAdminRole, today, type Row } from '../../portal/lib/domain';
import { accountPauseOverlaps, accountPausedOn } from '../../portal/lib/account-pauses';
import { awayInPeriod, hideAway } from '../../portal/lib/staff-visibility';
import { SuspendedToggle } from './SuspendedToggle';
import { useRatingSettings } from '../../portal/features/ratings/useRatings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, Empty, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { SearchField } from '../../ui/controls';
import { CycleNav, shiftDay } from '../../ui/data';
import { Popup } from '../../ui/Overlays';
import { FormSheet } from '../../ui/RecordForm';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { PersonAvatar } from '../team/parts';

export const ATT = ['present', 'absent', 'paid_leave', 'unpaid_leave'] as const;
export const ATT_LABEL: Record<string, string> = { present: 'Present', absent: 'Absent', paid_leave: 'Paid leave', unpaid_leave: 'Unpaid leave' };
const ATT_SHORT: Record<string, string> = { present: 'P', absent: 'A', paid_leave: 'PL', unpaid_leave: 'UL' };

export function ruleFor(rules: Row[], employeeId: string, day = today()) {
  const sorted = [...rules].filter((r) => r.effective_on <= day).sort((a, b) => b.effective_on.localeCompare(a.effective_on));
  return sorted.find((r) => r.employee_id === employeeId) || sorted.find((r) => !r.employee_id);
}

function useAttColors() {
  const { c } = useTheme();
  return (s?: string) => (s === 'present' ? { bg: c.okSoft, fg: c.ok } : s === 'absent' ? { bg: c.brandSoft, fg: c.brand } : s === 'paid_leave' ? { bg: c.blueSoft, fg: c.blue } : s === 'unpaid_leave' ? { bg: c.warnSoft, fg: '#B45309' } : { bg: c.cardAlt, fg: c.inkMuted });
}

export function AttendancePage() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const colors = useAttColors();
  const profile = useSession((s) => s.profile);
  const query = useRows('employees');
  const profilesQ = useRows('profiles');
  const pausesQ = useEmployeeAccountPauses();
  const pauses = pausesQ.data ?? [];
  const attendance = useRows('attendance_records').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  const payRules = useRows('compensation_rules').data ?? [];
  const payTerms = useRows('employee_cycle_terms').data ?? [];
  const { settings: ratingSettings } = useRatingSettings();
  const primary = usePrimaryAdmin();
  const mutation = useCommand();
  const editable = isAdminRole(profile?.role);
  const [cycleStart, setCycleStart] = useState('');
  const [search, setSearch] = useState('');
  const [rangeOpen, setRangeOpen] = useState(false);
  const [confirmDay, setConfirmDay] = useState('');
  const [showAway, setShowAway] = useState(false);
  const now = today();
  const current = cycles.find((x) => x.starts_on === cycleStart) || cycles.find((x) => x.starts_on <= now && x.ends_on >= now) || (cycleStart ? undefined : cycleFor(now));
  const cycle: Row = current || cycleFor(cycleStart || now);
  const days = useMemo(() => { const out: string[] = []; for (let d = cycle.starts_on; d <= cycle.ends_on; d = shiftDay(d, 1)) out.push(d); return out; }, [cycle.starts_on, cycle.ends_on]);
  const [day, setDay] = useState(now);
  useEffect(() => { if (day < cycle.starts_on || day > cycle.ends_on) setDay(now >= cycle.starts_on && now <= cycle.ends_on ? now : cycle.ends_on < now ? cycle.ends_on : cycle.starts_on); }, [cycle.starts_on, cycle.ends_on]); // eslint-disable-line react-hooks/exhaustive-deps
  const profiles = profilesQ.data ?? [];
  const everyone = (query.data ?? [])
    .filter((e) => e.joined_on <= cycle.ends_on && (!e.ended_on || e.ended_on >= cycle.starts_on) && (editable || e.id === profile?.id) && e.id !== primary
      && (ratingSettings.commission_attendance || (payTerms.find((r) => r.employee_id === e.id && r.cycle_id === cycle.id) || ruleFor(payRules, e.id, cycle.starts_on))?.pay_mode !== 'commission'))
    .map<Row>((e) => { const p = profiles.find((x) => x.id === e.id); return { ...e, role: p?.role, job_title: p?.job_title, full_name: p?.full_name || '—', avatar_path: p?.avatar_path, active: p?.active !== false }; })
    .filter((e) => e.full_name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort(compareStaff);
  // Suspended or deactivated staff with no attendance in this cycle stay hidden unless asked for.
  const awayList = hideAway(everyone, { show: showAway, away: (e) => awayInPeriod(e, pauses, cycle.starts_on, cycle.ends_on),
    hasRecords: (e) => attendance.some((a) => a.employee_id === e.id && a.day >= cycle.starts_on && a.day <= cycle.ends_on) });
  const employees = awayList.shown;
  const recordFor = (emp: string, d: string) => attendance.find((a) => a.employee_id === emp && a.day === d);
  const inRange = (e: Row, d: string) => d >= e.joined_on && (!e.ended_on || d <= e.ended_on);
  const statusOf = (e: Row, d: string) => (accountPausedOn(pauses, e.id, d) ? 'absent' : recordFor(e.id, d)?.status || '');
  const save = (d: string, items: { employee_id: string; status: string }[]) => items.length && mutation.mutate({ action: 'submit_attendance', payload: { day: d, items: items.map((x) => ({ ...x, note: '' })) } });
  const go = async (d: string) => { try { const x = await mutation.mutateAsync({ action: 'ensure_cycle', payload: { day: d } }); setCycleStart(x.starts_on); } catch { /* shown by command */ } };
  const unmarked = (d: string) => employees.filter((e) => inRange(e, d) && !accountPausedOn(pauses, e.id, d) && !recordFor(e.id, d));
  const weekday = (d: string) => new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar-EG' : 'en', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  const loading = query.isPending || profilesQ.isPending || pausesQ.isPending;

  const dayStrip = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {days.map((d) => {
        const on = d === day;
        const friday = new Date(`${d}T00:00:00Z`).getUTCDay() === 5;
        return (
          <Pressable key={d} onPress={() => setDay(d)} style={{ width: 50, paddingVertical: 8, alignItems: 'center', borderRadius: 14, backgroundColor: on ? c.red : friday ? c.cardAlt : c.card, borderWidth: d === now && !on ? 1.5 : 0, borderColor: c.brand, opacity: d > now ? 0.5 : 1 }}>
            <Txt v="xs" color={on ? '#fff' : c.inkMuted}>{weekday(d)}</Txt>
            <Txt v="bodyBold" color={on ? '#fff' : c.ink}>{new Intl.NumberFormat(i18n.language).format(Number(d.slice(8)))}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const dayTab = (
    <View style={{ gap: 10 }}>
      {dayStrip}
      <HRow style={{ justifyContent: 'space-between' }}>
        <Txt v="h3">{dateText(day, i18n.language)}</Txt>
        {editable && day <= now ? <Button small kind="soft" icon="check-check" title={`${t('Mark everyone present on this day')} (${unmarked(day).length})`} style={{ flexShrink: 1, paddingVertical: 6 }} disabled={!unmarked(day).length || mutation.isPending} onPress={() => setConfirmDay(day)} /> : null}
      </HRow>
      {!employees.length && !loading ? <Empty icon="clipboard-check" title={t('No employees in this cycle.')} /> : employees.map((e) => {
        const off = !inRange(e, day);
        const paused = accountPausedOn(pauses, e.id, day);
        const st = statusOf(e, day);
        const suspended = !e.active || accountPauseOverlaps(pauses, e.id, cycle.starts_on, cycle.ends_on);
        return (
          <Card key={e.id} style={{ gap: 8, opacity: off ? 0.5 : 1 }}>
            <HRow gap={10}>
              <PersonAvatar person={e} size={38} story={e.id} />
              <View style={{ flex: 1 }}><Txt v="bodyBold">{e.full_name}</Txt>{suspended ? <SuspendedMark /> : null}</View>
              {st ? <Tag text={t(ATT_LABEL[st])} tone={st === 'present' ? 'ok' : st === 'absent' ? 'red' : st === 'paid_leave' ? 'blue' : 'warn'} /> : <Txt v="xs" color={c.inkMuted}>{off ? '' : day > now ? '' : t('Not marked')}</Txt>}
            </HRow>
            {editable && !off && day <= now && !paused ? (
              <HRow gap={6}>
                {ATT.map((s) => {
                  const col = colors(s);
                  const on = st === s;
                  return (
                    <Pressable key={s} disabled={mutation.isPending} onPress={() => (on ? mutation.mutate({ action: 'clear_attendance', payload: { employee_id: e.id, day } }) : save(day, [{ employee_id: e.id, status: s }]))}
                      style={{ flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 12, backgroundColor: on ? col.fg : col.bg }}>
                      <Txt v="xs" center color={on ? '#fff' : col.fg} style={{ fontFamily: font.bold }}>{t(ATT_LABEL[s])}</Txt>
                    </Pressable>
                  );
                })}
              </HRow>
            ) : null}
          </Card>
        );
      })}
    </View>
  );

  const summaryTab = (
    <View style={{ gap: 10 }}>
      <HRow gap={6} style={{ flexWrap: 'wrap' }}>{ATT.map((s) => <Tag key={s} text={`${t(ATT_SHORT[s])} = ${t(ATT_LABEL[s])}`} tone="gray" />)}</HRow>
      {employees.map((e) => {
        const sts = days.filter((d) => inRange(e, d)).map((d) => statusOf(e, d)).filter(Boolean);
        return (
          <Card key={e.id}>
            <HRow gap={10}><PersonAvatar person={e} size={34} /><Txt v="bodyBold" style={{ flex: 1 }}>{e.full_name}</Txt></HRow>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {days.map((d) => {
                const st = inRange(e, d) ? statusOf(e, d) : '';
                const col = colors(st);
                return <View key={d} style={{ width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: inRange(e, d) ? col.bg : 'transparent', borderWidth: d === now ? 1.5 : 0, borderColor: c.brand }}>
                  <Txt v="xs" color={col.fg}>{st ? t(ATT_SHORT[st]) : d > now || !inRange(e, d) ? '' : '·'}</Txt>
                </View>;
              })}
            </View>
            <HRow gap={6} style={{ flexWrap: 'wrap' }}>
              <Tag tone="ok" text={`${t('Present')}: ${sts.filter((s) => s === 'present').length}`} />
              <Tag tone="red" text={`${t('Absent')}: ${sts.filter((s) => s === 'absent').length}`} />
              <Tag tone="blue" text={`${t('Leave')}: ${sts.filter((s) => s === 'paid_leave' || s === 'unpaid_leave').length}`} />
            </HRow>
          </Card>
        );
      })}
    </View>
  );

  return (
    <Screen title={t('Attendance')} loading={loading} onRefresh={() => { void query.refetch(); void profilesQ.refetch(); }}
      top={<View style={{ gap: 8 }}>
        <CycleNav cycle={cycle} onGo={(d) => void go(d)} disabled={mutation.isPending} />
        {editable ? <SearchField value={search} onChange={setSearch} placeholder={t('Search by name')} /> : null}
      </View>}>
      {editable ? <HRow>
        <Button kind="soft" icon="calendar-range" title={t('Record a period')} style={{ flex: 1, alignSelf: 'stretch' }} onPress={() => setRangeOpen(true)} />
        {cycle.starts_on <= now && cycle.ends_on >= now ? <Button icon="check" title={`${t('Mark today present for everyone')} (${unmarked(now).length})`} style={{ flex: 1, paddingVertical: 6 }} disabled={!unmarked(now).length || mutation.isPending} onPress={() => setConfirmDay(now)} /> : null}
      </HRow> : null}
      {editable ? <SuspendedToggle count={awayList.count} show={showAway} onToggle={() => setShowAway(!showAway)} /> : null}
      {editable ? <SwipeTabs items={[{ key: 'day', label: t('Day'), render: () => dayTab }, { key: 'summary', label: t('Summary'), render: () => summaryTab }]} /> : summaryTab}
      <Popup visible={!!confirmDay} onClose={() => setConfirmDay('')}>
        <Txt v="h2">{t('Mark all present')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('Mark everyone without attendance on {{day}} as present?', { day: confirmDay ? dateText(confirmDay, i18n.language) : '' })}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setConfirmDay('')} />
          <Button title={t('Mark all present')} style={{ flex: 1 }} onPress={() => { const d = confirmDay; setConfirmDay(''); save(d, unmarked(d).map((e) => ({ employee_id: e.id, status: 'present' }))); }} /></HRow>
      </Popup>
      <FormSheet visible={rangeOpen} onClose={() => setRangeOpen(false)} title="Record a period" submitLabel="Record"
        initial={{ employee_id: '__all', from: cycle.starts_on, to: cycle.ends_on < now ? cycle.ends_on : now, status: 'present', overwrite: false }}
        fields={[
          { name: 'employee_id', label: 'Employee', required: true, options: [{ value: '__all', label: 'All employees' }, ...employees.map((e) => ({ value: e.id, label: e.full_name }))] },
          { name: 'from', label: 'From', type: 'date', required: true },
          { name: 'to', label: 'To', type: 'date', required: true },
          { name: 'status', label: 'Status', required: true, options: ATT.map((s) => ({ value: s, label: ATT_LABEL[s] })) },
          { name: 'overwrite', label: 'Replace days that are already recorded', type: 'checkbox' },
        ]}
        onSubmit={async (v) => {
          const ids = v.employee_id === '__all' ? employees.map((e) => e.id) : [v.employee_id];
          for (const id of ids) {
            const segments: Array<{ from: string; to: string }> = [];
            let s = ''; let e = '';
            for (let d = v.from; d <= v.to; d = shiftDay(d, 1)) {
              if (accountPausedOn(pauses, id, d)) { if (s) segments.push({ from: s, to: e }); s = ''; } else { if (!s) s = d; e = d; }
            }
            if (s) segments.push({ from: s, to: e });
            for (const seg of segments) await mutation.mutateAsync({ action: 'submit_attendance_range', payload: { employee_id: id, ...seg, status: v.status, overwrite: !!v.overwrite } });
          }
          setRangeOpen(false);
        }}>
        <Txt v="small">{t('One status for many days at once. Days that are already recorded stay as they are unless you choose to replace them.')}</Txt>
      </FormSheet>
    </Screen>
  );
}
