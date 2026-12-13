import { useMemo, useState } from 'react';
import { useStaffDirectory } from '../staff/SuspendedToggle';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { router, type Href } from 'expo-router';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { command, useDirectory, useRows } from '../../portal/lib/api';
import { dateText, isAdminRole, today, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { statusLabel, useStatusRules } from '../../portal/lib/status-labels';
import { outcomeFor, scoreTone } from '../../portal/lib/ratings';
import { useRatings } from '../../portal/features/ratings/useRatings';
import { useStaffGrowthBadges } from '../../portal/features/staff/StaffGrowthApi';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, Empty, Icon, IconBox, Progress, Row as HRow, Section, Txt } from '../../ui/primitives';
import { Chips } from '../../ui/controls';
import { Badge } from '../../ui/data';
import { Picker } from '../../ui/Picker';
import { Screen } from '../../ui/Screen';
import { BusinessForm } from '../business/BusinessForm';
import { AppointmentSheet } from '../business/Detail';
import { LevelStars, RatingOutcome, useHasPay, usePayoutMethods } from '../profile/parts';

const go = (to: string) => router.push(to as Href);

function AreaChart({ points }: { points: { day: string; count: number }[] }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const w = width - 64; const h = 150;
  if (!points.length) return null;
  const max = Math.max(...points.map((p) => p.count), 1);
  const x = (i: number) => (points.length === 1 ? w / 2 : (i / (points.length - 1)) * w);
  const y = (v: number) => h - 8 - (v / max) * (h - 20);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.count).toFixed(1)}`).join(' ');
  return (
    <View style={{ gap: 4 }}>
      <Svg width={w} height={h}>
        <Defs><LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={c.brand} stopOpacity={0.2} /><Stop offset="1" stopColor={c.brand} stopOpacity={0} /></LinearGradient></Defs>
        <Path d={`${line} L${x(points.length - 1)},${h} L${x(0)},${h} Z`} fill="url(#fill)" />
        <Path d={line} stroke={c.brand} strokeWidth={2.5} fill="none" />
      </Svg>
      <HRow style={{ justifyContent: 'space-between' }}><Txt v="xs" color={c.inkMuted}>{points[0].day}</Txt><Txt v="xs" color={c.inkMuted}>{points[points.length - 1].day}</Txt></HRow>
    </View>
  );
}

function RatingTiles() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const data = useRatings();
  const profile = useSession((s) => s.profile);
  const { settings } = data;
  const mine = isAdminRole(profile?.role) ? undefined : data.summary.data?.find((s) => s.employee_id === profile?.id);
  const own = (data.ratings.data ?? []).filter((r) => r.employee_id === profile?.id && r.day <= today()).sort((a, b) => b.day.localeCompare(a.day));
  const latest = own[0];
  const scores = (data.summary.data ?? []).filter((s) => s.pct_to_date != null);
  const average = scores.length ? Math.round(scores.reduce((n, s) => n + s.pct_to_date!, 0) / scores.length) : null;
  const missing = (data.employees.data ?? []).filter((e) => data.rated(e, today()) && data.attendance.data?.some((a) => a.employee_id === e.id && a.day === today() && a.status === 'present') && !data.ratings.data?.some((r) => r.employee_id === e.id && r.day === today())).length;
  const toneColor = (tone: string) => (tone === 'green' || tone === 'over' ? c.okSoft : tone === 'amber' ? c.warnSoft : tone === 'red' ? c.brandSoft : c.card);
  const tile = (l: string, v: string, tone: string, to: string) => (
    <Pressable key={l} onPress={() => go(to)} style={{ flex: 1, minWidth: 100, backgroundColor: toneColor(tone), borderRadius: 18, padding: 12, gap: 2 }}><Txt v="xs" color={c.inkMuted}>{t(l)}</Txt><Txt v="h3">{v}</Txt></Pressable>
  );
  const outcome = mine && (mine.review || mine.pct === mine.pct_to_date) ? mine : outcomeFor(mine?.pct_to_date ?? null, settings);
  return (
    <View style={{ gap: 8 }}>
      {mine ? <>
        <RatingOutcome outcome={outcome.outcome} amount={outcome.amount} expected={!mine.review} />
        <HRow gap={8}>
          {tile('Cycle rating so far', mine.pct_to_date == null ? '—' : `${mine.pct_to_date}%`, mine.pct_to_date == null ? 'muted' : scoreTone(mine.pct_to_date, 100), '/(tabs)/account?tab=ratings')}
          {tile('Latest rating', latest ? `${latest.score} / ${settings.normal_max}` : '—', latest ? scoreTone(latest.score, settings.normal_max) : 'muted', '/(tabs)/account?tab=ratings')}
          {tile('Rated days', String(mine.counted_days), 'muted', '/(tabs)/account?tab=ratings')}
        </HRow>
      </> : null}
      {isAdminRole(profile?.role) ? <HRow gap={8}>
        {tile('Team average this cycle', average == null ? '—' : `${average}%`, average == null ? 'muted' : scoreTone(average, 100), '/ratings')}
        {tile('Not rated today', String(missing), 'amber', '/ratings')}
        {tile('Below 80%', String(scores.filter((s) => s.pct_to_date! < 80).length), 'red', '/ratings')}
      </HRow> : null}
    </View>
  );
}

function PayoutNotice() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const hasPay = useHasPay();
  const profile = useSession((s) => s.profile);
  const q = usePayoutMethods(hasPay ? profile?.id : undefined);
  if (!hasPay || !q.isSuccess || q.data.some((m) => m.slot === 'primary')) return null;
  return (
    <Card style={{ backgroundColor: c.warnSoft }}>
      <HRow gap={10}><Icon name="wallet" size={22} color="#B45309" /><Txt v="small" style={{ flex: 1 }}>{t('Add your salary payout method so we can transfer your earnings.')}</Txt></HRow>
      <Button small kind="soft" title={t('Add now')} onPress={() => go('/(tabs)/account?tab=payout')} />
    </Card>
  );
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const growth = useStaffGrowthBadges(profile ? [profile.id] : []);
  const businesses = useRows('business_records');
  const employees = useRows('employees').data ?? [];
  const people = useDirectory().data ?? [];
  const staffToday = new Map((useStaffDirectory().data ?? []).map((p) => [String(p.id), p]));
  const appointments = useRows('appointments').data ?? [];
  const requests = useRows('approval_requests').data ?? [];
  const obligations = useRows('financial_obligations').data ?? [];
  const payments = useRows('payments').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  const credits = useRows('target_credits').data ?? [];
  const rules = useRows('compensation_rules').data ?? [];
  const attendance = useRows('attendance_records').data ?? [];
  const statusRules = useStatusRules().data ?? [];
  const [workspace, setWorkspace] = useState('my');
  const [cycle, setCycle] = useState('');
  const [quick, setQuick] = useState('');
  const admin = isAdminRole(profile?.role);
  const active = cycles.find((x) => x.id === cycle) || cycles.find((x) => x.starts_on <= today() && x.ends_on >= today()) || cycles[0];
  const records = (businesses.data ?? []).filter((b) => !b.archived && (admin || workspace === 'team' || b.owner_id === profile?.id));
  const merchants = records.filter((b) => b.kind === 'merchant');
  const onboarded = merchants.filter((b) => b.status === 'onboarded' && (!active || (b.first_onboarded_on >= active.starts_on && b.first_onboarded_on <= active.ends_on)));
  const pending = requests.filter((r) => r.status === 'pending');
  const upcoming = appointments.filter((a) => a.status === 'scheduled' && (admin || workspace === 'team' || a.employee_id === profile?.id)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const outstanding = obligations.filter((o) => !o.voided && !payments.some((p) => p.obligation_id === o.id));
  const ownRule = [...rules].sort((a, b) => b.effective_on.localeCompare(a.effective_on)).find((r) => r.employee_id === profile?.id) || rules.find((r) => !r.employee_id) || { target: 80 };
  const ownCount = credits.filter((x) => x.employee_id === profile?.id && !x.excluded && (!active || x.cycle_id === active.id)).length;
  const perf = useQuery({ queryKey: ['dashboard-performance', profile?.id, active?.id], queryFn: () => command('calculate_statement', { employee_id: profile?.id, cycle_id: active?.id, kind: 'incentive' }), enabled: !admin && !!active?.id, staleTime: 30000 });
  const target = perf.data?.target ?? ownRule.target;
  const count = perf.data?.approved_merchants ?? ownCount;
  const chart = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of merchants) { const d = b.added_on || b.created_at?.slice(0, 10); if (d && (!active || (d >= active.starts_on && d <= active.ends_on))) map[d] = (map[d] || 0) + 1; }
    let sum = 0;
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b)).map(([d, n]) => ({ day: dateText(d, i18n.language), count: (sum += n) }));
  }, [merchants, active, i18n.language]);
  const metrics: { label: string; value: string | number; icon: string; to: string; detail: string }[] = [
    { label: admin ? 'Active employees' : 'Total merchants', value: admin ? employees.filter((e) => (!e.ended_on || e.ended_on >= today()) && people.some((p) => p.id === e.id && p.active !== false && !staffToday.get(String(p.id))?.paused_today && staffToday.get(String(p.id))?.active !== false)).length : merchants.length, icon: admin ? 'users' : 'store', to: admin ? '/employees' : '/merchants', detail: admin ? 'Staff directory' : 'Merchant pipeline' },
    { label: 'Merchants onboarded', value: onboarded.length, icon: 'store', to: '/merchants?status=onboarded', detail: 'Current cycle' },
    { label: admin ? 'Pending requests' : 'Appointments', value: admin ? pending.length : upcoming.length, icon: admin ? 'clipboard-check' : 'calendar-days', to: admin ? '/approvals' : '/calendar', detail: admin ? 'Needs your attention' : 'Upcoming' },
    { label: admin ? 'Upcoming payments' : 'Achievement', value: admin ? outstanding.length : `${Math.round((count / Math.max(1, target)) * 100)}%`, icon: 'wallet', to: admin ? '/finance' : '/performance', detail: admin ? 'Outstanding' : 'Your cycle progress' },
  ];
  const late = upcoming.filter((a) => new Date(a.starts_at).getTime() <= Date.now());
  const overdue = outstanding.filter((o) => o.due_on < today());
  const attention = [
    pending.length ? { icon: 'clipboard-check', tone: 'warn' as const, title: `${pending.length} ${t('Pending requests')}`, sub: t('Approvals'), to: '/approvals' } : null,
    late.length ? { icon: 'clock-3', tone: 'brand' as const, title: t('Outcome required'), sub: t('Appointments'), to: '/calendar' } : null,
    admin && employees.some((e) => !attendance.some((a) => a.employee_id === e.id && a.day === today())) ? { icon: 'users', tone: 'blue' as const, title: t('Not marked'), sub: t('Attendance'), to: '/attendance' } : null,
    overdue.length ? { icon: 'wallet', tone: 'brand' as const, title: `${overdue.length} ${t('Overdue')}`, sub: t('Upcoming payments'), to: '/finance' } : null,
  ].filter(Boolean) as { icon: string; tone: 'warn' | 'brand' | 'blue'; title: string; sub: string; to: string }[];
  return (
    <Screen title={t('Dashboard')} sub={t('Everything you need to move work forward.')} loading={businesses.isPending} onRefresh={() => void businesses.refetch()}>
      <Card>
        <Txt v="h3">{t('Welcome back, {{name}}', { name: profile?.full_name.trim().split(/\s+/)[0] })}</Txt>
        <LevelStars growth={profile ? growth.data?.[profile.id] : undefined} />
        <Txt v="xs" color={c.inkMuted}>{dateText(today(), i18n.language)}</Txt>
      </Card>
      <Picker label={t('Cycle')} value={active?.id || ''} onChange={setCycle} options={cycles.map((x) => ({ value: x.id, label: `${dateText(x.starts_on, i18n.language)} – ${dateText(x.ends_on, i18n.language)}` }))} />
      <Button icon="plus" title={t('Add merchant')} onPress={() => setQuick('merchant')} />
      <PayoutNotice />
      <RatingTiles />
      {profile?.role === 'team_leader' ? <Chips bleed={false} value={workspace} onChange={setWorkspace} items={[{ key: 'my', label: t('My workspace') }, { key: 'team', label: t('Team overview') }]} /> : null}
      <Section title={t('Key numbers')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {metrics.map((m) => (
          <Pressable key={m.label} onPress={() => go(m.to)} style={{ width: '48.5%', backgroundColor: c.card, borderRadius: 20, padding: 14, gap: 6 }}>
            <HRow style={{ justifyContent: 'space-between' }}><Txt v="xs" color={c.inkMuted} style={{ flex: 1 }}>{t(m.label)}</Txt><Icon name={m.icon} size={18} color={c.brand} /></HRow>
            <Txt v="number">{String(m.value)}</Txt>
            <HRow gap={4}><Txt v="xs" color={c.inkMuted} style={{ flex: 1 }}>{t(m.detail)}</Txt><Icon name="arrow-up-right" size={14} color={c.inkFaint} /></HRow>
          </Pressable>
        ))}
      </View>
      <Card>
        <HRow style={{ justifyContent: 'space-between' }}><Txt v="h3">{t('Acquisition over time')}</Txt>{admin ? <Pressable onPress={() => go('/reports')}><Txt v="small" color={c.blue}>{t('View all')}</Txt></Pressable> : null}</HRow>
        <HRow gap={6}><Txt v="h2">{merchants.filter((b) => !active || (b.added_on >= active.starts_on && b.added_on <= active.ends_on)).length}</Txt><Txt v="xs" color={c.inkMuted}>{t('Cumulative merchants')} · {t('Current cycle')}</Txt></HRow>
        {chart.length ? <AreaChart points={chart} /> : <Empty icon="chart-area" title={t('No data for this period')} />}
      </Card>
      <Card>
        <Txt v="h3">{t('Needs your attention')}</Txt>
        {attention.length ? attention.map((a) => (
          <Pressable key={a.title} onPress={() => go(a.to)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <IconBox name={a.icon} tone={a.tone === 'warn' ? 'warn' : a.tone === 'blue' ? 'blue' : 'brand'} size={38} />
            <View style={{ flex: 1 }}><Txt v="bodyBold">{a.title}</Txt><Txt v="xs" color={c.inkMuted}>{a.sub}</Txt></View>
            <Icon name="chevron-left" size={16} color={c.inkFaint} />
          </Pressable>
        )) : <HRow gap={8}><Icon name="circle-check" size={22} color={c.ok} /><Txt v="body">{t('Nothing needs your attention')}</Txt></HRow>}
        <Txt v="bodyBold">{t('Quick actions')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Button small kind="soft" icon="plus" title={t('Add merchant')} onPress={() => setQuick('merchant')} />
          <Button small kind="soft" icon="calendar-days" title={t('Schedule appointment')} onPress={() => setQuick('appointment')} />
          {profile?.role !== 'employee' ? <Button small kind="soft" icon="clipboard-check" title={t('Save attendance')} onPress={() => go('/attendance')} /> : null}
          {admin ? <Button small kind="soft" icon="user-plus" title={t('Create account')} onPress={() => go('/users')} /> : null}
        </View>
      </Card>
      <Card>
        <Txt v="h3">{t('Merchant pipeline')}</Txt>
        {['lead', 'awaiting_response', 'initial_approval', 'onboarded', 'rejected'].map((s) => {
          const n = merchants.filter((b) => b.status === s).length;
          return (
            <Pressable key={s} onPress={() => go(`/merchants?status=${s}`)} style={{ gap: 4 }}>
              <HRow style={{ justifyContent: 'space-between' }}><Txt v="small">{t(statusLabel('merchant', s, statusRules))}</Txt><Txt v="small" style={{ fontFamily: font.bold }}>{n}</Txt></HRow>
              <Progress value={merchants.length ? n / merchants.length : 0} tone={s === 'onboarded' ? 'ok' : s === 'rejected' ? 'brand' : 'blue'} />
            </Pressable>
          );
        })}
      </Card>
      <Card>
        <HRow style={{ justifyContent: 'space-between' }}><Txt v="h3">{t('Upcoming appointments')}</Txt><Pressable onPress={() => go('/calendar')}><Txt v="small" color={c.blue}>{t('View all')}</Txt></Pressable></HRow>
        {upcoming.length ? upcoming.slice(0, 4).map((a) => (
          <Pressable key={a.id} onPress={() => go('/calendar')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <IconBox name="calendar-days" size={38} tone="blue" />
            <View style={{ flex: 1 }}><Txt v="bodyBold">{(businesses.data ?? []).find((b: Row) => b.id === a.business_id)?.name || t('Merchants')}</Txt><Txt v="xs" color={c.inkMuted}>{t(label(a.kind))} · {dateText(a.starts_at, i18n.language, true)}</Txt></View>
            <Badge value={new Date(a.starts_at).getTime() < Date.now() ? 'pending' : 'scheduled'} />
          </Pressable>
        )) : <Empty icon="calendar-days" title={t('No records yet')} text={t('Schedule appointment')} />}
      </Card>
      <BusinessForm kind="merchant" visible={quick === 'merchant'} onClose={() => setQuick('')} />
      <AppointmentSheet visible={quick === 'appointment'} onClose={() => setQuick('')} />
    </Screen>
  );
}
