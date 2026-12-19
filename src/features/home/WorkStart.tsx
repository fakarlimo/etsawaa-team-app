import { useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { I18nManager, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { command, useEmployeeAccountPauses, useRows } from '../../portal/lib/api';
import { money, type Row } from '../../portal/lib/domain';
import { ruleFor } from '../staff/Attendance';
import { SearchField } from '../../ui/controls';
import { awayInPeriod, hideAway } from '../../portal/lib/staff-visibility';
import { SuspendedToggle } from '../staff/SuspendedToggle';
import { employeeStarts, notStarted, shiftWorkDay, staffActivity, workDate, workTime, type ActivityKind } from '../../portal/lib/work-activity';
import { useCairoDay } from '../../portal/lib/use-cairo-day';
import { useWorkActivity } from '../../portal/lib/use-work-activity';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, Icon, Progress, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { DateField } from '../../ui/DateField';
import { PersonAvatar } from '../team/parts';

const attendanceLabels: Record<string, string> = {
  present: 'Present, no activity recorded', paid_leave: 'On leave', unpaid_leave: 'On leave',
  absent: 'Absent', not_marked: 'Work attendance not recorded',
};
const kinds: Record<ActivityKind, { icon: string; label: string; tone: 'ok' | 'blue' | 'warn' | 'brand' }> = {
  created: { icon: 'store', label: 'New merchant', tone: 'brand' },
  comment: { icon: 'message-square', label: 'Activity comment', tone: 'blue' },
  photo: { icon: 'image', label: 'Activity photo', tone: 'ok' },
  voice: { icon: 'mic', label: 'Activity voice note', tone: 'warn' },
};

/**
 * "Work starts today" from the website home (admins and sales managers): who started, when, on which
 * merchant, and who has not started. Same data and helpers as the website (work activity for the day).
 */
export function WorkStart() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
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
  const rows = staffActivity(activity.data || [], profiles.data || []);
  const started = employeeStarts(rows);
  // People suspended or deactivated on this day are hidden unless asked for; whoever worked always shows.
  const awayList = hideAway(notStarted(day, profiles.data || [], employees.data || [], attendance.data || [], rows, pauses.data || []),
    { show: showAway, away: (p) => awayInPeriod(p, pauses.data || [], day, day) });
  const idle = awayList.shown;
  const person = (id: string) => profiles.data?.find((p) => p.id === id);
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
    const target = Number(term?.target ?? ruleFor(rules.data || [], id, cycle.starts_on)?.target ?? 0);
    return { approved, target, percent: target ? Math.round((approved / target) * 100) : 0 };
  };
  const num = (n: number) => new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB').format(n);
  const egp = (v: unknown) => money(Number(v) || 0, 'EGP', i18n.language);
  const query = search.trim().toLowerCase();
  const matches = (name?: string) => !query || (name || '').toLowerCase().includes(query);
  const cycleStats = (id: string) => {
    const pay = payOf(id), tg = targetOf(id);
    const present = Number(pay?.present_days || 0) + Number(pay?.paid_leave_days || 0);
    const absent = Number(pay?.absent_days || 0) + Number(pay?.unpaid_leave_days || 0);
    const cell = (label: string, value: string, color?: string, sub?: string) => (
      <View style={{ flex: 1, minWidth: '46%', gap: 1 }}>
        <Txt v="xs" color={c.inkMuted}>{label}</Txt>
        <Txt v="small" color={color} style={{ fontFamily: font.bold }}>{value}</Txt>
        {sub ? <Txt v="xs" color={c.inkMuted}>{sub}</Txt> : null}
      </View>
    );
    return (
      <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 }}>
        <View style={{ gap: 4 }}>
          <HRow style={{ justifyContent: 'space-between' }}>
            <Txt v="xs" color={c.inkMuted}>{t('Target this cycle')}</Txt>
            <Txt v="xs" style={{ fontFamily: font.bold }}>{tg.target ? `${num(tg.percent)}% · ${t('{{approved}} of {{target}}', { approved: num(tg.approved), target: num(tg.target) })}` : t('No target set')}</Txt>
          </HRow>
          {tg.target ? <Progress value={tg.percent} tone={tg.percent >= 100 ? 'ok' : tg.percent >= 50 ? 'blue' : 'brand'} /> : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {cell(t('Attendance this cycle'), pay ? `${t('{{count}} present', { count: present })} · ${t('{{count}} absent', { count: absent })}` : '—', absent ? c.brand : undefined)}
          {cell(t('Penalties'), pay ? egp(pay.penalties) : '—', Number(pay?.penalties) ? c.brand : undefined)}
          {cell(t('Salary so far'), pay ? egp(pay.amount) : '—', undefined, pay && pay.base_salary != null ? t('of {{amount}}', { amount: egp(pay.base_salary) }) : undefined)}
        </View>
      </View>
    );
  };
  const queries = [activity, profiles, employees, attendance, pauses, businesses, cycles, rules, terms, credits];
  const loading = queries.some((q) => q.isLoading);
  const error = queries.some((q) => q.isError);
  const earliest = started[0];
  const tone = (k: 'ok' | 'blue' | 'warn' | 'brand') => ({ ok: [c.okSoft, c.ok], blue: [c.blueSoft, c.blue], warn: [c.warnSoft, c.warn], brand: [c.brandSoft, c.brand] }[k]);
  const stat = (icon: string, label: string, value: string, sub: string) => (
    <View style={{ flex: 1, minWidth: '46%', backgroundColor: c.cardAlt, borderRadius: 16, padding: 12, gap: 2 }}>
      <HRow gap={6}><Icon name={icon} size={15} color={c.brand} /><Txt v="xs" color={c.inkMuted}>{label}</Txt></HRow>
      <Txt v="h2">{value}</Txt>
      <Txt v="xs" color={c.inkMuted} lines={1}>{sub}</Txt>
    </View>
  );
  return (
    <Card style={{ gap: 12 }}>
      <Txt v="h3">{day === today ? t('Work starts today') : t('Work starts on {{date}}', { date: workDate(day, i18n.language) })}</Txt>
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
            {stat('users', t('Started work'), t('{{started}} of {{total}}', { started: started.length, total: started.length + idle.length }), t('{{count}} have not started', { count: idle.length }))}
            {stat('clock-3', t('Earliest start'), earliest ? workTime(earliest.first.created_at, i18n.language) : '—', earliest ? person(earliest.author_id)?.full_name || t('Unknown person') : '—')}
            {stat('store', t('Merchants worked on'), String(new Set(rows.map((r) => r.business_id)).size), t('{{count}} activities', { count: rows.length }))}
          </View>
          {!started.length && !idle.length ? <Txt v="small" color={c.inkMuted}>{t('No work activity')}</Txt> : null}
          {people.length > 6 ? <SearchField value={search} onChange={setSearch} placeholder={t('Search by name')} /> : null}
          {started.map((s) => {
            const p = person(s.author_id);
            if (!matches(p?.full_name)) return null;
            const k = kinds[s.first.kind as ActivityKind] ?? kinds.comment;
            const [bg, fg] = tone(k.tone);
            return (
              <View key={s.author_id} style={{ borderRadius: 16, borderWidth: 1, borderColor: c.line, borderStartWidth: 4, borderStartColor: c.brand, padding: 12, gap: 8 }}>
                <HRow gap={10}>
                  <PersonAvatar person={p ?? { full_name: '' }} size={44} story={s.author_id} />
                  <View style={{ flex: 1 }}>
                    <Txt v="bodyBold" lines={1}>{p?.full_name || t('Unknown person')}</Txt>
                    <Txt v="xs" color={c.inkMuted} lines={1}>{t(p?.job_title || employees.data?.find((e) => e.id === s.author_id)?.title || '')}</Txt>
                  </View>
                  <Txt v="bodyBold">{workTime(s.first.created_at, i18n.language)}</Txt>
                </HRow>
                <Txt v="xs" color={c.inkMuted}>{t('Started on merchant')}</Txt>
                <HRow gap={8} style={{ flexWrap: 'wrap' }}>
                  <Pressable onPress={() => router.push(`/merchants/${s.first.business_id}` as Href)}><Txt v="bodyBold" color={c.blue}>{s.first.business_name}</Txt></Pressable>
                  <HRow gap={4} style={{ backgroundColor: bg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Icon name={k.icon} size={13} color={fg} /><Txt v="xs" color={fg} style={{ fontFamily: font.bold }}>{t(k.label)}</Txt>
                  </HRow>
                </HRow>
                <Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{t(day === today ? '{{count}} merchants today' : '{{count}} merchants on day', { count: s.merchantIds.size })}</Txt>
                {cycleStats(s.author_id)}
              </View>
            );
          })}
          {idle.filter((p) => matches(p.full_name)).map((p) => (
            <View key={p.id} style={{ borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 12, gap: 8, opacity: 0.85 }}>
              <HRow gap={10}>
                <PersonAvatar person={p} size={44} story={p?.id} />
                <View style={{ flex: 1 }}>
                  <HRow gap={6}><Txt v="bodyBold" lines={1} style={{ flexShrink: 1 }}>{p.full_name}</Txt>{p.active === false || p.suspended ? <Tag tone="warn" text={t('Suspended')} /> : null}</HRow>
                  <Txt v="xs" color={c.inkMuted} lines={1}>{t(p.job_title || p.title || '')}</Txt>
                </View>
                <Txt v="small" color={c.inkMuted}>{t('Not started')}</Txt>
              </HRow>
              <Txt v="xs" color={c.inkMuted}>{t(attendanceLabels[p.attendance] || 'Work attendance not recorded')}</Txt>
              {cycleStats(p.id)}
            </View>
          ))}
          <SuspendedToggle count={awayList.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
        </>}
    </Card>
  );
}
