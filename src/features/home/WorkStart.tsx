import { SuspendedMark } from '../../ui/SuspendedMark';
import { useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { I18nManager, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { command, useEmployeeAccountPauses, useRows } from '../../portal/lib/api';
import { money, type Row } from '../../portal/lib/domain';
import { ruleFor } from '../staff/Attendance';
import { targetFor } from '../staff/target';
import { SearchField, StatTile } from '../../ui/controls';
import { toast } from '../../ui/Overlays';
import { awayInPeriod, hideAway } from '../../portal/lib/staff-visibility';
import { SuspendedToggle } from '../staff/SuspendedToggle';
import { useDayActivity } from './TodayActivity';
import { DayListSheet, EmployeeDaySheet, joinedOn, type DayList, type DayShared, type DayTab } from './WorkDayLists';
import { sortStaff } from '../../portal/lib/staff-order';
import { employeeStarts, notStarted, shiftWorkDay, staffActivity, workDate, workTime } from '../../portal/lib/work-activity';
import { useCairoDay } from '../../portal/lib/use-cairo-day';
import { useWorkActivity } from '../../portal/lib/use-work-activity';
import { useTheme } from '../../theme/ThemeProvider';
import { font, type CardTone } from '../../theme/tokens';
import { usePrefs } from '../../state/prefs';
import { StaffGroupIcon } from '../admin/People';
import { TrainingBadge } from '../profile/parts';
import { Button, Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { DateField } from '../../ui/DateField';
import { PersonAvatar } from '../team/parts';

const attendanceLabels: Record<string, string> = {
  present: 'Present, no activity recorded', paid_leave: 'On leave', unpaid_leave: 'On leave',
  absent: 'Absent', not_marked: 'Work attendance not recorded',
};

/**
 * "Work starts today" from the website home (admins and sales managers): who started, when, on which
 * merchant, and who has not started. Same data and helpers as the website (work activity for the day).
 */
export function WorkStart() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const folded = usePrefs((s) => !!s.folded['work-start']), toggleFold = usePrefs((s) => s.toggleFold);
  const today = useCairoDay();
  const [chosen, setChosen] = useState<string | null>(null);
  const [showAway, setShowAway] = useState(false);
  const day = chosen ?? today;
  const setDay = (v: string) => setChosen(v === today ? null : v);
  const activity = useWorkActivity(day);
  const profiles = useRows('profiles'), employees = useRows('employees'), attendance = useRows('attendance_records');
  const pauses = useEmployeeAccountPauses();
  const businesses = useRows('business_records');
  const cycles = useRows('work_cycles'), rules = useRows('compensation_rules'), terms = useRows('employee_cycle_terms'), credits = useRows('target_credits');
  const [search, setSearch] = useState('');
  const [list, setList] = useState<DayList | null>(null);
  const [focus, setFocus] = useState<{ id: string; tab?: DayTab } | null>(null);
  const rows = staffActivity(activity.data || [], profiles.data || []);
  const started = employeeStarts(rows);
  // People suspended or deactivated on this day are hidden unless asked for; whoever worked always shows.
  const awayList = hideAway(notStarted(day, profiles.data || [], employees.data || [], attendance.data || [], rows, pauses.data || []),
    { show: showAway, away: (p) => awayInPeriod(p, pauses.data || [], day, day) });
  const idle = awayList.shown;
  const person = (id: string) => profiles.data?.find((p) => p.id === id);
  // Website 0b3cfbb: merchants onboarded on the day, and products the store says their merchants added.
  const store = useDayActivity(day, today);
  const joinedToday = joinedOn(businesses.data || [], day);
  const nameOf = (id: string | null | undefined, fallback?: string) => {
    const p = id ? person(id) : undefined;
    return (i18n.language === 'en' ? p?.full_name_en || p?.full_name : p?.full_name) || fallback || t('Unknown person');
  };
  const shared: DayShared = { day, rows, businesses: businesses.data || [], activity: store.data, storeError: store.isError, storeLoading: store.isLoading, person, name: nameOf };
  const titleOf = (id: string) => person(id)?.job_title || employees.data?.find((e) => e.id === id)?.title || '';
  // Same as the website (ec066eb): target, attendance days, penalties and salary for the pay cycle that holds the chosen day.
  const cycle = useMemo(() => (cycles.data || []).find((x) => x.starts_on <= day && x.ends_on >= day), [cycles.data, day]);
  const people = [...started.map((s) => s.author_id), ...idle.map((p) => p.id)];
  const estimates = useQueries({
    queries: people.map((id) => ({
      queryKey: ['estimate', id, cycle?.id, 'payroll'],
      queryFn: ({ signal }: { signal: AbortSignal }) => command('calculate_statement', { employee_id: id, cycle_id: cycle?.id, kind: 'payroll' }, undefined, signal) as Promise<Row>,
      enabled: !!cycle,
      staleTime: 30000,
      retry: false,
    })),
  });
  const payOf = (id: string) => estimates[people.indexOf(id)]?.data as Row | undefined;
  const targetOf = (id: string) => {
    if (!cycle) return { approved: 0, target: 0, percent: 0 };
    const approved = (credits.data || []).filter((x) => {
      if (x.employee_id !== id || x.cycle_id !== cycle.id || x.excluded) return false;
      const b = businesses.data?.find((y) => y.id === x.business_id);
      return !b || (b.status === 'onboarded' && !b.archived);
    }).length;
    const term = (terms.data || []).find((x) => x.employee_id === id && x.cycle_id === cycle.id);
    const target = targetFor(person(id), term?.target ?? ruleFor(rules.data || [], id, cycle.starts_on)?.target);
    return { approved, target, percent: target ? Math.round((approved / target) * 100) : 0 };
  };
  const num = (n: number) => new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB').format(n);
  const egp = (v: unknown) => money(Number(v) || 0, 'EGP', i18n.language);
  const query = search.trim().toLowerCase();
  const matches = (name?: string) => !query || (name || '').toLowerCase().includes(query);
  // Website 8908b1c: on phones each person is two short lines, then icon numbers; tapping a number says what it means.
  const chip = (icon: string, value: string, tip: string, color: string, onPress?: () => void) => (
    <Pressable key={icon} accessibilityRole="button" accessibilityLabel={`${tip}: ${value}`} onPress={onPress ?? (() => toast(tip))}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.cardAlt, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
      <Icon name={icon} size={14} color={color} /><Txt v="xs" color={color} style={{ fontFamily: font.bold }}>{value}</Txt>
    </Pressable>
  );
  const cycleStats = (id: string, merchants?: number) => {
    const pay = payOf(id), tg = targetOf(id);
    const present = Number(pay?.present_days || 0) + Number(pay?.paid_leave_days || 0);
    const joined = joinedToday.filter((b) => b.owner_id === id).length;
    const added = store.data?.staff.find((x) => x.staff_key === id)?.products_added || 0;
    const penalties = Number(pay?.penalties || 0);
    const tip = t('Target this cycle: {{approved}} of {{target}} merchants', { approved: tg.approved, target: tg.target });
    return (
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {merchants != null ? chip('store', num(merchants), t('Merchants worked on that day'), c.brand) : null}
          {chip('badge-check', num(joined), t('Merchants onboarded on this day'), joined ? c.ok : c.inkMuted, joined ? () => setFocus({ id, tab: 'merchants' }) : undefined)}
          {store.isError ? null : chip('package-plus', store.isLoading ? '…' : num(added), t('Products their merchants added on this day'), added ? c.brand : c.inkMuted, added ? () => setFocus({ id, tab: 'products' }) : undefined)}
          {pay ? <>
            {chip('calendar-check', num(present), t('Days present this cycle, paid leave included'), c.ok)}
            {chip('gavel', num(penalties), t('Penalties this cycle in EGP'), penalties ? c.brand : c.inkMuted)}
            {chip('wallet', num(Number(pay.amount || 0)), pay.base_salary != null ? t('Salary earned so far this cycle in EGP, out of {{amount}}', { amount: egp(pay.base_salary) }) : t('Salary earned so far this cycle in EGP'), c.blue)}
          </> : null}
        </View>
        {tg.target ? <Pressable accessibilityLabel={tip} onPress={() => toast(tip)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.cardAlt, overflow: 'hidden' }}>
            <View style={{ width: `${Math.min(100, tg.percent)}%`, height: '100%', borderRadius: 3, backgroundColor: tg.percent >= 100 ? c.ok : tg.percent >= 50 ? c.blue : c.brand }} />
          </View>
          <Txt v="xs" style={{ fontFamily: font.bold }}>{num(tg.percent)}%</Txt>
        </Pressable> : <Txt v="xs" color={c.inkMuted}>{t('pay.noTarget')}</Txt>}
      </View>
    );
  };
  const queries = [activity, profiles, employees, attendance, pauses, businesses, cycles, rules, terms, credits];
  const loading = queries.some((q) => q.isLoading);
  const error = queries.some((q) => q.isError);
  const earliest = started[0];
  const stat = (icon: string, label: string, value: string, sub: string, tone: CardTone, onPress?: () => void) => (
    <StatTile key={label} icon={icon} label={label} value={value} sub={sub} tone={tone} onPress={onPress} />
  );
  // Everyone in staff number order, whether they started or not (owner, 2026-12-25).
  const startedCard = (s: (typeof started)[number]) => {
    const p = person(s.author_id);
    if (!matches(p?.full_name)) return null;
    return (
      <View key={s.author_id} style={{ borderRadius: 14, borderWidth: 1, borderColor: c.line, borderStartWidth: 4, borderStartColor: c.brand, padding: 10, gap: 8 }}>
        <HRow gap={10}>
          <PersonAvatar person={p ?? { full_name: '' }} size={36} story={s.author_id} />
          <Pressable accessibilityRole="button" accessibilityHint={t("Show this employee's day")} hitSlop={8} onPress={() => setFocus({ id: s.author_id })} style={{ flex: 1, alignItems: 'flex-start' }}><HRow gap={6}><Txt v="bodyBold" lines={1} style={{ flexShrink: 1 }}>{nameOf(s.author_id)}</Txt><StaffGroupIcon profileId={s.author_id} /></HRow><TrainingBadge employeeId={s.author_id} /></Pressable>
          <Txt v="bodyBold">{workTime(s.first.created_at, i18n.language)}</Txt>
        </HRow>
        {cycleStats(s.author_id, s.merchantIds.size)}
      </View>
    );
  };
  const idleCard = (p: Row) => (matches(p.full_name) ? (
    <View key={p.id} style={{ borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 10, gap: 8, opacity: 0.85 }}>
      <HRow gap={10}>
        <PersonAvatar person={p} size={36} story={p?.id} />
        <Pressable accessibilityRole="button" accessibilityHint={t("Show this employee's day")} hitSlop={8} onPress={() => setFocus({ id: p.id })} style={{ flex: 1, alignItems: 'flex-start' }}><HRow gap={6}><Txt v="bodyBold" lines={1} style={{ flexShrink: 1 }}>{nameOf(p.id)}</Txt><StaffGroupIcon profileId={String(p.id)} />{p.active === false || p.suspended ? <SuspendedMark /> : null}</HRow><TrainingBadge employeeId={String(p.id)} /></Pressable>
        <Txt v="small" color={c.inkMuted}>{t('Not started')}</Txt>
      </HRow>
      <Txt v="xs" color={c.inkMuted}>{t(attendanceLabels[p.attendance] || 'Work attendance not recorded')}</Txt>
      {cycleStats(p.id)}
    </View>
  ) : null);
  const cards: { id: string; start?: (typeof started)[number]; idle?: Row }[] = sortStaff([...started.map((s) => ({ id: s.author_id, start: s })), ...idle.map((p) => ({ id: String(p.id), idle: p }))], profiles.data);
  return (
    <Card style={{ gap: 12 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: !folded }} accessibilityLabel={t(folded ? 'Expand {{name}}' : 'Collapse {{name}}', { name: t('Work starts today') })} hitSlop={10} onPress={() => toggleFold('work-start')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Txt v="h3" style={{ flex: 1 }}>{day === today ? t('Work starts today') : t('Work starts on {{date}}', { date: workDate(day, i18n.language) })}</Txt>
        <Icon name={folded ? 'chevron-down' : 'chevron-up'} size={20} color={c.inkMuted} />
      </Pressable>
      {folded ? null : <>
      <Txt v="xs" color={c.inkMuted}>{t('The first merchant added, comment, photo post or voice note recorded by each employee.')}</Txt>
      <HRow gap={8} style={{ alignItems: 'flex-end' }}>
        <Pressable accessibilityLabel={t('Previous activity day')} onPress={() => setDay(shiftWorkDay(day, -1))} style={{ width: 44, height: 48, borderRadius: 14, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={I18nManager.isRTL ? 'chevron-right' : 'chevron-left'} size={20} color={c.ink} />
        </Pressable>
        <View style={{ flex: 1 }}><DateField label="" value={day} max={today} onChange={(v) => { if (v && v <= today) setDay(v); }} /></View>
        <Pressable accessibilityLabel={t('Next activity day')} disabled={day >= today} onPress={() => setDay(shiftWorkDay(day, 1))} style={{ width: 44, height: 48, borderRadius: 14, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center', opacity: day >= today ? 0.4 : 1 }}>
          <Icon name={I18nManager.isRTL ? 'chevron-left' : 'chevron-right'} size={20} color={c.ink} />
        </Pressable>
      </HRow>
      {error ? <Button kind="ghost" icon="rotate-cw" title={t('Retry')} onPress={() => queries.forEach((q) => void q.refetch())} />
        : loading ? <Txt v="small" color={c.inkMuted}>{t('Loading')}</Txt> : <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {stat('badge-check', t('Merchants onboarded'), num(joinedToday.length), t('Show the list'), 'green', () => setList('joined'))}
            {stat('package-plus', t('Products added'), store.isLoading ? '…' : store.isError ? '—' : num(store.data?.totals.products_added || 0), store.isError ? t("The store's activity is not available right now.") : t('Show the list'), 'orange', store.isError ? undefined : () => setList('products'))}
            <View style={{ flexBasis: '100%' }}>{stat('store', t('Merchants worked on'), num(new Set(rows.map((r) => r.business_id)).size), t('{{count}} activities', { count: rows.length }), 'pink', () => setList('worked'))}</View>
            {stat('users', t('Started work'), t('{{started}} of {{total}}', { started: num(started.length), total: num(started.length + idle.length) }), t('{{count}} have not started', { count: idle.length }), 'blue')}
            {stat('clock-3', t('Earliest start'), earliest ? workTime(earliest.first.created_at, i18n.language) : '—', earliest ? person(earliest.author_id)?.full_name || t('Unknown person') : '—', 'yellow')}
          </View>
          {!started.length && !idle.length ? <Txt v="small" color={c.inkMuted}>{t('No work activity')}</Txt> : null}
          {people.length > 6 ? <SearchField value={search} onChange={setSearch} placeholder={t('Search by name')} /> : null}
          {cards.map((x) => (x.start ? startedCard(x.start) : idleCard(x.idle!)))}
          <SuspendedToggle count={awayList.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
        </>}
      </>}
      {list ? <DayListSheet list={list} onClose={() => setList(null)} shared={shared} /> : null}
      {focus ? <EmployeeDaySheet employee={focus.id} initialTab={focus.tab} jobTitle={titleOf(focus.id)} onClose={() => setFocus(null)} shared={shared} /> : null}
    </Card>
  );
}
