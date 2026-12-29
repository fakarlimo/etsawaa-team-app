import { compareStaff } from '../../portal/lib/staff-order';
import { SuspendedMark } from '../../ui/SuspendedMark';
import { useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { command, errorText, rpc, supabase, useCommand, useDirectory, useEmployeeAccountPauses, usePrimaryAdmin, useRatingSummary, useRows } from '../../portal/lib/api';
import { cycleFor, cycleName, dateText, isAdminRole, money, today, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { accountPauseOverlaps, accountPausedOn } from '../../portal/lib/account-pauses';
import { awayInPeriod, hideAway } from '../../portal/lib/staff-visibility';
import { SuspendedToggle, useAwayToday } from '../staff/SuspendedToggle';
import { useRatingSettings } from '../../portal/features/ratings/useRatings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Bone, Button, Card, Empty, Icon, Progress, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Chips, Field, KV, Note, SearchField, StatTile } from '../../ui/controls';
import { Badge, CycleNav, DataCards, shiftDay } from '../../ui/data';
import { Picker } from '../../ui/Picker';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { FormSheet } from '../../ui/RecordForm';
import { Screen } from '../../ui/Screen';
import { targetFor } from '../staff/target';
import { AdjustmentSheet } from '../staff/Approvals';
import { ATT, ATT_LABEL, ruleFor } from '../staff/Attendance';
import { RatingPct, TrainingBadge } from '../profile/parts';
import { PayoutSummary, StatementReceipt } from '../payout/receipts';
import { AdvanceSheet, AdvancesCard } from '../advances/Advances';
import { PayEditedNote } from './PayEdit';

const num = (v: unknown) => Number(v) || 0;

export function trainingPayLines(data?: Row): Array<[string, number]> {
  return ([['Unpaid training days', num(data?.unpaid_training_days)], ['Paid training days', num(data?.paid_training_days)]] as Array<[string, number]>).filter((l) => l[1] > 0);
}
function TrainingPayLines({ data }: { data?: Row }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const lines = trainingPayLines(data);
  if (!lines.length) return null;
  return <View>{lines.map(([l, d]) => <Txt key={l} v="xs" color={c.inkMuted}>{t('{{label}}: {{days}}', { label: t(l), days: new Intl.NumberFormat(i18n.language).format(d) })}</Txt>)}
    {data?.fully_unpaid_training && data.pay_mode !== 'commission' ? <Txt v="xs" color={c.inkMuted}>{t('No base salary for a cycle spent entirely in unpaid training.')}</Txt> : null}</View>;
}

function Tile({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return <StatTile label={title} value={value} sub={sub} />;
}

export function EarningsSummary({ data, kind, frozen, admin, role }: { data: Row; kind: 'payroll' | 'incentive'; frozen: boolean; admin: boolean; role?: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const egp = (v: unknown) => money(num(v), 'EGP', i18n.language);
  const hasDays = data.paid_days !== undefined;
  const fullyUnpaid = data.fully_unpaid_training && data.pay_mode !== 'commission';
  const hero = (children: React.ReactNode) => <View style={{ backgroundColor: c.hero, borderRadius: 24, padding: 16, gap: 6 }}>{children}</View>;
  if (data.pay_mode === 'commission') return (
    <View style={{ gap: 10 }}>
      {hero(<>
        <HRow style={{ justifyContent: 'space-between' }}><Txt v="bodyBold" color={c.onHero}>{t(kind === 'payroll' ? 'My commission this cycle' : 'Approved bonuses')}</Txt><Tag text={t('Pay system: commission')} tone="gray" /></HRow>
        {kind === 'payroll' ? <>
          <HRow gap={8} style={{ flexWrap: 'wrap' }}>
            <View><Txt v="xs" color={c.onHeroMuted}>{t('Approved merchants')}</Txt><Txt v="h2" color={c.onHero}>{num(data.approved_merchants)}</Txt></View>
            <Txt v="h2" color={c.onHero}>×</Txt>
            <View><Txt v="xs" color={c.onHeroMuted}>{t('Commission per approved merchant')}</Txt><Txt v="h2" color={c.onHero}>{egp(data.commission)}</Txt></View>
            <Txt v="h2" color={c.onHero}>=</Txt>
            <View><Txt v="xs" color={c.onHeroMuted}>{t('Due so far')}</Txt><Txt v="h2" color={c.onHero}>{egp(num(data.approved_merchants) * num(data.commission))}</Txt></View>
          </HRow>
          <Txt v="xs" color={c.onHeroMuted}>{t('There is no base salary or target with commission pay. The commission is paid with the salary, and penalties are deducted from it.')}</Txt>
        </> : <><Txt v="number" color={c.onHero}>{egp(data.amount)}</Txt><Txt v="xs" color={c.onHeroMuted}>{t('Commission pay: bonuses only here, commission is paid with the salary')}</Txt></>}
      </>)}
      <PayEditedNote data={data} />
      <TrainingPayLines data={data} />
    </View>
  );
  if (kind === 'incentive') {
    const approved = num(data.approved_merchants); const target = targetFor({ role }, data.target);
    const extra = Math.max(0, approved - target);
    const share = target ? Math.min(100, (approved / target) * 100) : approved ? 100 : 0;
    return (
      <View style={{ gap: 10 }}>
        {hero(<>
          <Txt v="small" color={c.onHeroMuted}>{t(frozen ? 'Reward due for payment' : 'Reward earned to date')}</Txt>
          <Txt v="number" color={c.onHero}>{egp(data.amount)}</Txt>
          <Txt v="xs" color={c.onHeroMuted}>{data.training_reward_blocked ? t('Target rewards are paused for this cycle because it includes unpaid training.') : !target ? t('pay.noTarget') : t('{{extra}} extra merchants × {{reward}}', { extra, reward: egp(data.reward) })}{num(data.bonuses) > 0 ? ` + ${t('Approved bonuses')} ${egp(data.bonuses)}` : ''}</Txt>
          {target ? <Progress value={share / 100} onHero /> : null}
          <Txt v="xs" color={c.onHeroMuted}>{target ? t('{{approved}} of {{target}} merchants approved', { approved, target }) : t('pay.approvedCount', { count: approved })}</Txt>
        </>)}
        <PayEditedNote data={data} />
        <TrainingPayLines data={data} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {target ? <><Tile title={t('Target')} value={String(target)} sub={t('Merchants in this cycle')} />
          <Tile title={t('Reward per extra merchant')} value={egp(data.reward)} sub={t('For each merchant above the target')} /></> : null}
          <Tile title={t('Approved bonuses')} value={egp(data.bonuses)} sub={data.due_on ? t('Paid on {{date}}', { date: dateText(data.due_on, i18n.language) }) : '—'} />
        </View>
      </View>
    );
  }
  const paid = num(data.paid_days); const missing = num(data.missing_days); const remaining = num(data.remaining_days);
  const total = num(data.eligible_days) || num(data.cycle_days) || 1;
  const off = num(data.absent_days) + num(data.unpaid_leave_days);
  const bar = (n: number, color: string) => <View style={{ width: `${(n / total) * 100}%`, backgroundColor: color }} />;
  return (
    <View style={{ gap: 10 }}>
      {hero(<>
        <Txt v="small" color={c.onHeroMuted}>{t(frozen ? 'Salary due for payment' : 'Earned to date')}</Txt>
        <Txt v="number" color={c.onHero}>{egp(data.amount)}</Txt>
        {fullyUnpaid ? <Txt v="xs" color={c.onHeroMuted}>{t('No base salary for a cycle spent entirely in unpaid training.')}</Txt> : null}
        {hasDays && !fullyUnpaid ? <Txt v="xs" color={c.onHeroMuted}>
          {data.salary_rule === 'full_cycle' && remaining === 0 ? (num(data.lost_days) > 0 ? t('Monthly salary {{salary}} − {{days}} unpaid days × {{rate}}', { salary: egp(data.base_salary), days: num(data.lost_days), rate: egp(data.daily_rate) }) : t('Full monthly salary for the whole cycle')) : t('{{days}} attendance days × {{rate}} daily pay', { days: paid, rate: egp(data.daily_rate) })}
          {num(data.penalties) > 0 ? ` − ${t('Penalties')} ${egp(data.penalties)}` : ''}
        </Txt> : null}
        {hasDays ? <>
          <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: c.heroTrack }}>
            {bar(paid, '#22C55E')}{bar(off, '#F87171')}{bar(missing, '#FBBF24')}{bar(num(data.unpaid_training_elapsed_days), '#A78BFA')}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 10 }}>
            <Txt v="xs" color={c.onHero}>{t('Paid days')} {paid}</Txt><Txt v="xs" color={c.onHero}>{t('Unpaid days')} {off}</Txt><Txt v="xs" color={c.onHero}>{t('No record')} {missing}</Txt><Txt v="xs" color={c.onHero}>{t('Remaining')} {remaining}</Txt>
            {num(data.unpaid_training_elapsed_days) > 0 ? <Txt v="xs" color={c.onHero}>{t('Unpaid training days')} {num(data.unpaid_training_elapsed_days)}</Txt> : null}
            <Txt v="xs" color={c.onHero}>{t('{{elapsed}} of {{total}} days passed', { elapsed: num(data.elapsed_days), total })}</Txt>
          </View>
        </> : null}
      </>)}
      <PayEditedNote data={data} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Tile title={t('Monthly salary')} value={egp(data.base_salary)} sub={data.due_on ? t('Paid on {{date}}', { date: dateText(data.due_on, i18n.language) }) : t('Agreed salary')} />
        <Tile title={t('Daily pay')} value={egp(data.daily_rate)} sub={t('Monthly salary ÷ 30 days, rounded to whole pounds')} />
        <Tile title={t('Expected at cycle end')} value={data.expected_amount !== undefined ? egp(data.expected_amount) : egp(data.amount)} sub={t('If the remaining days are attended')} />
      </View>
      {hasDays ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>
        <Tag tone="ok" text={`${t('Present')} ${num(data.present_days)}`} /><Tag tone="blue" text={`${t('Paid leave')} ${num(data.paid_leave_days)}`} />
        <Tag tone="red" text={`${t('Absent')} ${num(data.absent_days)}`} /><Tag tone="warn" text={`${t('Unpaid leave')} ${num(data.unpaid_leave_days)}`} />
      </HRow> : null}
      <TrainingPayLines data={data} />
      {admin && missing > 0 ? <Card onPress={() => router.push('/attendance' as Href)} style={{ backgroundColor: c.warnSoft }}>
        <HRow gap={8}><Icon name="triangle-alert" size={16} color="#B45309" /><Txt v="small" style={{ flex: 1 }}>{t('{{count}} days have no attendance record and will not be paid until attendance is recorded.', { count: missing })}</Txt></HRow>
        <Txt v="small" color={c.blue}>{t('Open attendance')}</Txt>
      </Card> : null}
    </View>
  );
}

export function EarningsLines({ data, kind, frozen, bonuses = [] }: { data: Row; kind: 'payroll' | 'incentive'; frozen: boolean; bonuses?: Row[] }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const egp = (v: unknown) => money(num(v), 'EGP', i18n.language);
  const adv = (l: string) => (l.startsWith('Advance ') ? `${t('Salary advance')} ${dateText(l.slice(8), i18n.language)}` : null);
  // A change by the administration is one line of its own, after everything that was calculated.
  const edited = data.edited as Row | undefined;
  const calculated = num(edited ? edited.calculated : data.amount);
  // Stopped by the suspension decision: the usual lines, then one line that takes it all back.
  const base: Row = (data.suspension as Row | undefined)?.before ?? data;
  const stopped = base !== data;
  const baseAmount = stopped ? num(base.amount) : calculated;
  // Nothing is taken from advances when the pay is stopped; they move to the next salary.
  const items: Row[] = (base.items || []).filter((i: Row) => i.label !== 'Adjusted before payment' && !(stopped && String(i.label).startsWith('Advance ')));
  const lines: [string, string][] = base.pay_mode === 'commission'
    ? items.filter((i: Row) => !i.days).map((i: Row) => [adv(i.label) ?? t(i.label), egp(i.amount)])
    : kind === 'payroll'
      ? [[base.fully_unpaid_training ? t('No base salary for a cycle spent entirely in unpaid training.') : base.salary_rule === 'full_cycle' && num(base.remaining_days) === 0 ? (num(base.lost_days) > 0 ? t('Monthly salary {{salary}} − {{days}} unpaid days × {{rate}}', { salary: egp(base.base_salary), days: num(base.lost_days), rate: egp(base.daily_rate) }) : t('Full monthly salary for the whole cycle')) : base.paid_days !== undefined ? t('Pay for attendance days ({{days}} × {{rate}})', { days: num(base.paid_days), rate: egp(base.daily_rate) }) : t('Pay for attendance days'), egp(num(base.pay_before_advances ?? baseAmount) + num(base.penalties))],
        ...items.filter((i: Row) => Number(i.amount) < 0).map((i: Row) => [adv(i.label) ?? i.label, egp(i.amount)] as [string, string]),
        ...(!items.some((i: Row) => Number(i.amount) < 0) && num(base.penalties) > 0 ? [[t('Penalties'), `− ${egp(base.penalties)}`] as [string, string]] : []),
        ...(num(base.pending_requests) > 0 ? [[t('Pending requests'), String(num(base.pending_requests))] as [string, string]] : [])]
      : [[base.training_reward_blocked ? t('Target reward paused during unpaid training') : t('{{extra}} extra merchants × {{reward}}', { extra: Math.max(0, num(base.approved_merchants) - num(base.target)), reward: egp(base.reward) }), egp(baseAmount - num(base.bonuses))],
        ...(num(base.bonuses) > 0 ? [[t('Approved bonuses'), egp(base.bonuses)] as [string, string]] : [])];
  if (stopped) lines.push([t('Stopped during suspension'), `− ${egp(Math.abs(num(base.pay_before_advances ?? baseAmount)))}`]);
  const change = num(data.amount) - calculated;
  if (edited && change) lines.push([`${t('Adjusted before payment')}${edited.reason ? ` · ${edited.reason}` : ''}`, `${change > 0 ? '+' : '−'} ${egp(Math.abs(change))}`]);
  const all = [...lines, ...trainingPayLines(data).map(([k, d]): [string, string] => [t(k), new Intl.NumberFormat(i18n.language).format(d)])];
  const totalLabel = kind === 'payroll' ? (frozen ? 'Salary due for payment' : 'Earned to date') : frozen ? 'Reward due for payment' : 'Reward earned to date';
  return (
    <View style={{ gap: 8 }}>
      {all.map(([k, v], i) => <HRow key={`${i}-${k}`} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}><Txt v="small" style={{ flex: 1 }}>{k}</Txt><Txt v="small" style={{ fontFamily: font.bold }}>{v}</Txt></HRow>)}
      <HRow style={{ justifyContent: 'space-between', borderTopWidth: 1, borderColor: c.line, paddingTop: 8 }}><Txt v="bodyBold">{t(totalLabel)}</Txt><Txt v="bodyBold">{egp(data.amount)}</Txt></HRow>
      {kind === 'payroll' && bonuses.length ? <View style={{ gap: 4, backgroundColor: c.okSoft, borderRadius: 14, padding: 10 }}>
        <Txt v="bodyBold">{t('Bonus paid with the rewards')}</Txt>
        {bonuses.map((b) => <HRow key={b.id} style={{ justifyContent: 'space-between' }}><Txt v="small" style={{ flex: 1 }}>{b.reason}{b.effective_on ? ` · ${dateText(b.effective_on, i18n.language)}` : ''}</Txt><Txt v="small">{egp(b.amount)}</Txt></HRow>)}
        <Txt v="xs" color={c.inkMuted}>{t("Approved bonuses in this cycle, paid with the rewards and not part of this statement's total.")}</Txt>
      </View> : null}
    </View>
  );
}

/** Ranks employees in one cycle by approved merchants, target, new merchants and rating. */
function PerformanceBoard({ cycle, onSelect, selected }: { cycle: Row; onSelect: (id: string) => void; selected?: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const ratings = useRatingSummary(cycle.id).data ?? [];
  const { settings } = useRatingSettings();
  const employees = useRows('employees').data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const pauses = useEmployeeAccountPauses().data ?? [];
  const business = useRows('business_records').data ?? [];
  const credits = useRows('target_credits').data ?? [];
  const terms = useRows('employee_cycle_terms').data ?? [];
  const rules = useRows('compensation_rules').data ?? [];
  const [showAway, setShowAway] = useState(false);
  const inCycle = (d?: string) => !!d && d >= cycle.starts_on && d <= cycle.ends_on;
  const rows = employees.filter((e) => e.joined_on <= cycle.ends_on && (!e.ended_on || e.ended_on >= cycle.starts_on)).map((e) => {
    const approved = credits.filter((x) => { if (x.employee_id !== e.id || x.cycle_id !== cycle.id || x.excluded) return false; const b = business.find((y) => y.id === x.business_id); return !b || (b.status === 'onboarded' && !b.archived); }).length;
    const p = profiles.find((x) => x.id === e.id);
    const target = targetFor(p, terms.find((x) => x.employee_id === e.id && x.cycle_id === cycle.id)?.target ?? ruleFor(rules, e.id, cycle.starts_on)?.target);
    const added = business.filter((b) => b.kind === 'merchant' && b.owner_id === e.id && !b.archived && inCycle(b.added_on));
    const converted = added.filter((b) => b.status === 'onboarded').length;
    return { id: e.id, name: p?.full_name || '—', active: p?.active !== false, approved, target, achievement: target ? Math.round((approved / target) * 100) : 0, added: added.length, conversion: added.length ? Math.round((converted / added.length) * 100) : 0 };
  }).sort((a, b) => b.approved - a.approved || b.achievement - a.achievement || compareStaff(a, b));
  // Suspended people with no merchants in this cycle are hidden unless asked for.
  const awayList = hideAway(rows, { show: showAway, away: (r) => !r.active || accountPauseOverlaps(pauses, r.id, cycle.starts_on, cycle.ends_on),
    hasRecords: (r) => r.approved > 0 || r.added > 0, keep: (r) => r.id === selected });
  if (!rows.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <HRow gap={8}><Icon name="trophy" size={18} color="#B45309" /><Txt v="h3">{t('Employee performance this cycle')}</Txt></HRow>
      {awayList.shown.map((r, i) => (
        <Pressable key={r.id} onPress={() => onSelect(r.id)} style={{ backgroundColor: c.card, borderRadius: 18, padding: 12, gap: 6, borderWidth: selected === r.id ? 1.5 : 0, borderColor: c.brand }}>
          <HRow gap={10}>
            <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: i === 0 ? '#F5B301' : i === 1 ? '#C0C0C0' : i === 2 ? '#CD7F32' : c.cardAlt }}><Txt v="small" style={{ fontFamily: font.bold }}>{i + 1}</Txt></View>
            <Txt v="bodyBold" style={{ flex: 1 }}>{r.name}</Txt>
            {!r.active || accountPauseOverlaps(pauses, r.id, cycle.starts_on, cycle.ends_on) ? <SuspendedMark /> : null}
          </HRow>
          <HRow gap={10} style={{ flexWrap: 'wrap' }}>
            <Txt v="xs">{t('Approved merchants')}: {r.approved}</Txt><Txt v="xs">{r.target ? `${t('Target')}: ${r.target}` : t('pay.noTarget')}</Txt><Txt v="xs">{t('New merchants')}: {r.added}</Txt><Txt v="xs">{t('Lead to approved rate')}: {r.conversion}%</Txt>
          </HRow>
          {r.target ? <HRow gap={8}><View style={{ flex: 1 }}><Progress value={Math.min(100, r.achievement) / 100} tone={r.achievement >= 100 ? 'ok' : 'brand'} /></View><Txt v="xs">{r.achievement}%</Txt></HRow> : null}
          <RatingPct pct={ratings.find((s) => s.employee_id === r.id)?.pct_to_date ?? null} settings={settings} />
        </Pressable>
      ))}
      <SuspendedToggle count={awayList.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
    </View>
  );
}

/** Every active user with or without a salary, for salary management. */
function SalaryPeople({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profiles = useRows('profiles').data ?? [];
  const employees = useRows('employees').data ?? [];
  const rules = useRows('compensation_rules').data ?? [];
  const primary = usePrimaryAdmin();
  const [search, setSearch] = useState('');
  const [showAway, setShowAway] = useState(false);
  const awayToday = useAwayToday();
  const awayList = hideAway(profiles.filter((p) => (p.active || employees.some((e) => e.id === p.id)) && p.id !== primary)
    .filter((p) => (p.full_name || '').toLowerCase().includes(search.trim().toLowerCase())).sort(compareStaff),
  { show: showAway, away: awayToday, keep: (p) => p.id === selected });
  const people = awayList.shown;
  return (
    <View style={{ gap: 8 }}>
      <SearchField value={search} onChange={setSearch} placeholder={t('Search by name')} />
      <SuspendedToggle count={awayList.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
      {people.map((p) => {
        const paid = employees.some((e) => e.id === p.id);
        const rule = paid ? ruleFor(rules, p.id) : undefined;
        return (
          <Pressable key={p.id} onPress={() => onSelect(p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: selected === p.id ? c.brandSoft : c.card }}>
            <View style={{ flex: 1 }}>
              <HRow gap={6} style={{ flexWrap: 'wrap' }}><Txt v="bodyBold">{p.full_name}</Txt>{awayToday(p) ? <SuspendedMark /> : null}<TrainingBadge employeeId={p.id} /></HRow>
              {p.job_title ? <Txt v="xs" color={c.inkMuted}>{t(p.job_title)}</Txt> : null}
            </View>
            <Txt v="small" style={{ fontFamily: font.bold }} color={paid ? c.ink : c.inkMuted}>{paid && rule ? (rule.pay_mode === 'commission' ? t('Commission') : money(rule.base_salary, 'EGP', i18n.language)) : t('No salary')}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

function PayModeChoice({ mode, onChange }: { mode: string; onChange: (m: string) => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return <View style={{ gap: 8 }}>{[['salary', 'Fixed salary + reward above target', 'The current system: a base salary by attendance days, and a reward for each merchant above the target.'], ['commission', 'Commission only', 'No base salary and no target. The person earns a commission for every approved merchant, from the first one.']].map(([k, title, desc]) => (
    <Pressable key={k} onPress={() => onChange(k)} style={{ padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: mode === k ? c.brand : c.line, gap: 2 }}><Txt v="bodyBold">{t(title)}</Txt><Txt v="xs" color={c.inkMuted}>{t(desc)}</Txt></Pressable>
  ))}</View>;
}

export function PayModeSheet({ employeeId, onClose }: { employeeId: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const cache = useQueryClient();
  const rules = useRows('compensation_rules').data ?? [];
  const terms = useRows('employee_cycle_terms').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  const statements = useRows('statements').data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const current: Row = cycles.find((x) => x.starts_on <= today() && x.ends_on >= today()) || cycleFor(today());
  const rule = terms.find((r) => r.employee_id === employeeId && r.cycle_id === current.id) || ruleFor(rules, employeeId, current.starts_on);
  const defaults = ruleFor(rules.filter((r) => !r.employee_id), employeeId);
  const [mode, setMode] = useState(rule?.pay_mode || 'salary');
  const [commission, setCommission] = useState(String(rule?.commission || defaults?.commission || 0));
  const next = shiftDay(current.ends_on, 1);
  const [effective, setEffective] = useState(next);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = statements.some((s) => s.employee_id === employeeId && s.cycle_id === current.id && ['approved', 'paid'].includes(s.status));
  return (
    <Sheet visible onClose={onClose} title={`${t('Change pay system')} · ${profiles.find((p) => p.id === employeeId)?.full_name || ''}`}
      footer={<Button title={t('Save')} style={{ flex: 1 }} disabled={!reason.trim() || busy} onPress={async () => { setBusy(true); try { await rpc('set_pay_mode', { p_employee: employeeId, p_mode: mode, p_commission: Number(commission), p_effective_on: effective, p_reason: reason }); await cache.invalidateQueries(); onClose(); } catch (e) { toast(errorText(e)); } finally { setBusy(false); } }} />}>
      <PayModeChoice mode={mode} onChange={setMode} />
      {mode === 'commission' ? <Field label={t('Commission per approved merchant')} keyboardType="decimal-pad" value={commission} onChangeText={setCommission} /> : null}
      <Picker label={t('Starts from cycle')} value={effective} onChange={setEffective} options={[...(!locked ? [{ value: current.starts_on, label: `${t('Current cycle')} · ${cycleName(current, i18n.language)}` }] : []), { value: next, label: `${t('Next cycle')} · ${cycleName(cycleFor(next), i18n.language)}` }]} />
      {locked ? <Txt v="xs">{t('This period is locked. Use an administrative correction or settlement.')}</Txt> : null}
      <Field label={t('Reason')} required multiline value={reason} onChangeText={setReason} />
    </Sheet>
  );
}

function SalaryForm({ employeeId, current, onClose }: { employeeId: string; current?: Row; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const mutation = useCommand();
  const cache = useQueryClient();
  const employees = useRows('employees').data ?? [];
  const employee = employees.find((e) => e.id === employeeId);
  const rules = useRows('compensation_rules').data ?? [];
  const statements = useRows('statements').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  const actual: Row = cycles.find((x) => x.starts_on <= today() && x.ends_on >= today()) || cycleFor(today());
  const next = shiftDay(actual.ends_on, 1);
  const [mode, setMode] = useState(current?.pay_mode || 'salary');
  const salary = ruleFor(rules.filter((r) => r.pay_mode !== 'commission'), employeeId);
  const locked = statements.some((s) => s.employee_id === employeeId && s.cycle_id === actual.id && ['approved', 'paid'].includes(s.status));
  return (
    <FormSheet visible onClose={onClose} title={employee ? 'Edit salary and target' : 'Add salary'} busy={mutation.isPending}
      initial={{ base_salary: current?.pay_mode === 'commission' ? salary?.base_salary ?? 0 : current?.base_salary ?? salary?.base_salary ?? '', target: salary?.target ?? 0, reward: salary?.reward ?? 0, commission: current?.commission || salary?.commission || 0, title: employee?.title ?? '', effective_on: locked ? next : actual.starts_on }}
      fields={[
        { name: 'base_salary', label: 'Base salary', type: 'number', required: true, show: () => mode === 'salary' },
        { name: 'target', label: 'Target', type: 'number', show: () => mode === 'salary' },
        { name: 'reward', label: 'Reward per extra merchant', type: 'number', show: () => mode === 'salary' },
        { name: 'commission', label: 'Commission per approved merchant', type: 'number', required: true, show: () => mode === 'commission' },
        { name: 'effective_on', label: 'Starts from cycle', required: true, options: [...(!locked ? [{ value: actual.starts_on, label: `${t('Current cycle')} (${cycleName(actual, i18n.language)})` }] : []), { value: next, label: `${t('Next cycle')} (${cycleName(cycleFor(next), i18n.language)})` }] },
        { name: 'reason', label: 'Reason', type: 'textarea', required: true },
      ]}
      onSubmit={async (v) => {
        const changeMode = () => rpc('set_pay_mode', { p_employee: employeeId, p_mode: mode, p_commission: Number(v.commission || 0), p_effective_on: v.effective_on, p_reason: v.reason });
        if (mode === 'salary' && current?.pay_mode === 'commission') await changeMode();
        await mutation.mutateAsync({ action: 'save_employment', payload: { employee_id: employeeId, title: v.title ?? '', reason: v.reason, ...(mode === 'salary' || !employee ? { base_salary: mode === 'commission' ? 0 : Number(v.base_salary), target: mode === 'commission' ? 0 : Number(v.target) || 0, reward: mode === 'commission' ? 0 : Number(v.reward) || 0, effective_on: v.effective_on } : {}) } });
        if (mode === 'commission') await changeMode();
        await cache.invalidateQueries(); toast(t('Salary saved')); onClose();
      }}>
      <PayModeChoice mode={mode} onChange={setMode} />
      <Txt v="xs">{t("Choosing the current cycle changes this cycle's salary too, unless it is already fixed for payment.")}</Txt>
    </FormSheet>
  );
}

function CycleAttendance({ employeeId, cycle, locked }: { employeeId: string; cycle: Row; locked: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const records = useRows('attendance_records').data ?? [];
  const pauses = useEmployeeAccountPauses().data ?? [];
  const employees = useRows('employees').data ?? [];
  const employee = employees.find((e) => e.id === employeeId);
  const mutation = useCommand();
  const [pick, setPick] = useState('');
  const days = useMemo(() => { const out: string[] = []; for (let d = cycle.starts_on; d <= cycle.ends_on; d = shiftDay(d, 1)) out.push(d); return out; }, [cycle.starts_on, cycle.ends_on]);
  const mine = records.filter((r) => r.employee_id === employeeId);
  const outside = (d: string) => !employee || d < employee.joined_on || (!!employee.ended_on && d > employee.ended_on);
  const statusOf = (d: string) => (accountPausedOn(pauses, employeeId, d) ? 'absent' : mine.find((r) => r.day === d)?.status || '');
  const now = today();
  const color = (s: string) => (s === 'present' ? c.okSoft : s === 'absent' ? c.brandSoft : s === 'paid_leave' ? c.blueSoft : s === 'unpaid_leave' ? c.warnSoft : c.cardAlt);
  const short: Record<string, string> = { present: 'P', absent: 'A', paid_leave: 'PL', unpaid_leave: 'UL' };
  return (
    <Card>
      <Txt v="h3">{t('Attendance this cycle')}</Txt>
      <HRow gap={6} style={{ flexWrap: 'wrap' }}>{ATT.map((s) => <Tag key={s} tone="gray" text={`${t(ATT_LABEL[s])} ${days.filter((d) => !outside(d) && statusOf(d) === s).length}`} />)}</HRow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {days.map((d) => {
          const st = statusOf(d);
          const disabled = d > now || outside(d) || accountPausedOn(pauses, employeeId, d) || locked;
          return (
            <Pressable key={d} disabled={disabled} onPress={() => setPick(d)} style={{ width: 40, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: color(st), opacity: d > now || outside(d) ? 0.45 : 1 }}>
              <Txt v="xs" color={c.inkMuted}>{new Intl.NumberFormat(i18n.language).format(Number(d.slice(8)))}</Txt>
              <Txt v="xs" style={{ fontFamily: font.bold }}>{st ? t(short[st]) : '–'}</Txt>
            </Pressable>
          );
        })}
      </View>
      <Sheet visible={!!pick} onClose={() => setPick('')} title={pick ? dateText(pick, i18n.language) : ''}>
        {ATT.map((s) => <Button key={s} kind={statusOf(pick) === s ? 'primary' : 'soft'} title={t(ATT_LABEL[s])} onPress={() => { const d = pick; setPick(''); mutation.mutate({ action: 'submit_attendance', payload: { day: d, items: [{ employee_id: employeeId, status: s, note: '' }] } }); }} />)}
        {mine.find((r) => r.day === pick) ? <Button kind="ghost" title={t('Not marked')} onPress={() => { const d = pick; setPick(''); mutation.mutate({ action: 'clear_attendance', payload: { employee_id: employeeId, day: d } }); }} /> : null}
      </Sheet>
    </Card>
  );
}

function SalaryHistory({ employeeId }: { employeeId: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const rules = useRows('compensation_rules').data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const audits = useRows('audit_logs').data ?? [];
  const own = rules.filter((r) => r.employee_id === employeeId).sort((a, b) => b.effective_on.localeCompare(a.effective_on) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  if (!own.length) return null;
  const before = (r: Row) => own.find((x) => x !== r && x.effective_on < r.effective_on) || ruleFor(rules.filter((x) => !x.employee_id), employeeId, r.effective_on);
  const val = (key: string, r: Row, prev?: Row, isMoney = true) => {
    const changed = prev && Number(prev[key]) !== Number(r[key]);
    return <Txt v="small" style={{ fontFamily: changed ? font.bold : font.medium }} color={changed ? c.brand : c.ink}>{isMoney ? money(Number(r[key] ?? 0), 'EGP', i18n.language) : String(r[key] ?? 0)}</Txt>;
  };
  return (
    <Card>
      <Txt v="h3">{t('Pay system history')}</Txt>
      {own.map((r) => {
        const prev = before(r);
        return (
          <View key={r.id} style={{ gap: 4, borderTopWidth: 1, borderColor: c.line, paddingTop: 8 }}>
            <HRow style={{ justifyContent: 'space-between' }}><Txt v="bodyBold">{t('Starts from')} {dateText(r.effective_on, i18n.language)}</Txt><Tag tone="gray" text={t(r.pay_mode === 'commission' ? 'Commission' : 'Pay system: fixed salary')} /></HRow>
            <KV rows={[
              [t('Base salary'), val('base_salary', r, prev)], [t('Target'), val('target', r, prev, false)], [t('Reward per extra merchant'), val('reward', r, prev)],
              [t('Commission per approved merchant'), money(r.commission || 0, 'EGP', i18n.language)],
              [t('Reason'), audits.filter((a) => a.entity_id === r.id && a.reason).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.reason || '—'],
              [t('Changed by'), `${profiles.find((p) => p.id === r.created_by)?.full_name || '—'}${r.created_at ? ` · ${dateText(String(r.created_at).slice(0, 10), i18n.language)}` : ''}`],
            ]} />
          </View>
        );
      })}
    </Card>
  );
}

function SalaryPanel({ employeeId, cycle, data, hasSalary, locked }: { employeeId: string; cycle: Row; data?: Row; hasSalary: boolean; locked: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const profiles = useRows('profiles').data ?? [];
  const person = profiles.find((p) => p.id === employeeId);
  const primary = usePrimaryAdmin();
  const { settings } = useRatingSettings();
  const payRules = useRows('compensation_rules').data ?? [];
  const history = payRules.filter((r) => r.employee_id === employeeId && r.effective_on <= cycle.starts_on).sort((a, b) => b.effective_on.localeCompare(a.effective_on));
  const commissionPay = data?.pay_mode === 'commission';
  const [edit, setEdit] = useState(false);
  const [advance, setAdvance] = useState(false);
  const [payMode, setPayMode] = useState(false);
  const [adjustment, setAdjustment] = useState<'' | 'bonus' | 'penalty'>('');
  return (
    <View style={{ gap: 10 }}>
      {hasSalary ? <Card>
        <HRow style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}><Tag text={t(commissionPay ? 'Pay system: commission' : 'Pay system: fixed salary')} tone="blue" />
            <Txt v="xs" color={c.inkMuted}>{dateText(history[0]?.effective_on, i18n.language)}{history[1] ? ` · ${t('Previous pay system')}: ${t(history[1].pay_mode === 'commission' ? 'Commission' : 'Pay system: fixed salary')}` : ''}</Txt></View>
          <Button small kind="soft" title={t('Change pay system')} onPress={() => setPayMode(true)} />
        </HRow>
        <KV rows={[[t('Base salary'), money(data?.base_salary ?? 0, 'EGP', i18n.language)], [t('Target'), commissionPay ? t('None') : String(data?.target ?? 0)], [t(commissionPay ? 'Commission per approved merchant' : 'Reward per extra merchant'), money(commissionPay ? data?.commission ?? 0 : data?.reward ?? 0, 'EGP', i18n.language)]]} />
        <Button kind="soft" icon="pencil" title={t('Edit salary and target')} onPress={() => setEdit(true)} />
      </Card> : <Card style={{ alignItems: 'center' }}><Txt v="body">{t('This user has no salary yet.')}</Txt><Button icon="circle-plus" title={t('Add salary')} onPress={() => setEdit(true)} /></Card>}
      <TrainingPayLines data={data} />
      <HRow gap={8}>
        <Button kind="ok" icon="circle-plus" title={t('Add bonus')} style={{ flex: 1 }} disabled={locked || !hasSalary} onPress={() => setAdjustment('bonus')} />
        <Button kind="soft" icon="circle-minus" title={t('Add penalty')} style={{ flex: 1 }} disabled={locked || !hasSalary} onPress={() => setAdjustment('penalty')} />
      </HRow>
      {profile?.role === 'administrator' ? <Button kind="blue" icon="wallet" title={t('Salary advance')} disabled={locked || !hasSalary || !data || employeeId === primary || (data.pay_mode !== 'commission' && Number(data.base_salary) <= 0)} onPress={() => setAdvance(true)} /> : null}
      {advance && person ? <AdvanceSheet employee={person} onClose={() => setAdvance(false)} /> : null}
      {hasSalary && profile?.role === 'administrator' ? <AdvancesCard employeeId={employeeId} cycle={cycle} data={data} enabled={!!data && employeeId !== primary} /> : null}
      {hasSalary && (!commissionPay || settings.commission_attendance) ? <CycleAttendance employeeId={employeeId} cycle={cycle} locked={locked} /> : null}
      {hasSalary ? <SalaryHistory employeeId={employeeId} /> : null}
      {payMode ? <PayModeSheet employeeId={employeeId} onClose={() => setPayMode(false)} /> : null}
      {edit ? <SalaryForm employeeId={employeeId} current={data} onClose={() => setEdit(false)} /> : null}
      <AdjustmentSheet kind={adjustment || 'bonus'} visible={!!adjustment} employeeId={employeeId} onClose={() => setAdjustment('')} />
    </View>
  );
}

export function EarningsPage({ kind: initialKind = 'payroll', personal = false, initialEmployee = '' }: { kind?: 'payroll' | 'incentive'; personal?: boolean; initialEmployee?: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const employees = useRows('employees').data ?? [];
  const people = useDirectory().data ?? [];
  const cyclesQ = useRows('work_cycles');
  const cycles = cyclesQ.data ?? [];
  const statements = useRows('statements').data ?? [];
  const credits = useRows('target_credits').data ?? [];
  const adjustments = useRows('employee_adjustments').data ?? [];
  const settlements = useRows('settlements').data ?? [];
  const [employee, setEmployee] = useState(initialEmployee);
  const [cycleId, setCycleId] = useState('');
  const [kind, setKind] = useState(initialKind);
  const [detail, setDetail] = useState<Row | null>(null);
  const [form, setForm] = useState('');
  const [adjustment, setAdjustment] = useState<'' | 'bonus' | 'penalty'>('');
  const [fixAsk, setFixAsk] = useState(false);
  const [pickPerson, setPickPerson] = useState(false);
  const mutation = useCommand();
  const admin = isAdminRole(profile?.role);
  const manage = admin && !personal && kind === 'payroll';
  const selectedEmployee = personal || profile?.role === 'employee' ? profile!.id : employee;
  const cycle = cycles.find((x) => x.id === cycleId) || cycles.find((x) => x.starts_on <= today() && x.ends_on >= today()) || cycles[0];
  const statement = statements.find((s) => s.employee_id === selectedEmployee && s.cycle_id === cycle?.id && s.kind === kind);
  const frozen = !!statement && ['approved', 'paid'].includes(statement.status);
  const estimate = useQuery({ queryKey: ['estimate', selectedEmployee, cycle?.id, kind], queryFn: () => command('calculate_statement', { employee_id: selectedEmployee, cycle_id: cycle?.id, kind }), enabled: !!selectedEmployee && !!cycle && !frozen && employees.some((e) => e.id === selectedEmployee), staleTime: 30000 });
  const data: Row | undefined = frozen ? statement!.snapshot : estimate.data;
  const cycleBonuses = adjustments.filter((r) => r.employee_id === selectedEmployee && r.cycle_id === cycle?.id && r.kind === 'bonus');
  const creditIds = credits.filter((x) => x.employee_id === selectedEmployee && x.cycle_id === cycle?.id).map((x) => x.business_id).sort();
  const business = useQuery<Row[]>({ queryKey: ['credit-business-details', creditIds], enabled: creditIds.length > 0, staleTime: 60000, queryFn: async () => {
    const rows: Row[] = [];
    for (let i = 0; i < creditIds.length; i += 100) { const { data: d, error } = await supabase.from('business_records').select('id,name,store_url').in('id', creditIds.slice(i, i + 100)); if (error) throw error; rows.push(...(d as Row[])); }
    return rows;
  } }).data ?? [];
  const person = people.find((p) => p.id === selectedEmployee);
  const cycleCredits = credits.filter((x) => x.employee_id === selectedEmployee && x.cycle_id === cycle?.id).map<Row>((x) => {
    const b = business.find((y) => y.id === x.business_id); const m = data?.merchants?.find((y: Row) => y.business_id === x.business_id);
    return { ...x, id: x.business_id, name: b?.name || m?.name || t('Merchants'), store_url: b?.store_url || m?.store_url, status: x.excluded ? 'rejected' : x.settled ? 'approved' : 'pending' };
  });
  const cycleAdjustments = adjustments.filter((a) => a.employee_id === selectedEmployee && a.cycle_id === cycle?.id);
  const title = personal ? 'My earnings' : manage ? 'Salary management' : kind === 'payroll' ? 'Payroll' : 'Performance';
  const goCycle = async (day: string) => { try { const x = await mutation.mutateAsync({ action: 'ensure_cycle', payload: { day } }); setCycleId(x.id); } catch { /* shown */ } };
  const name = person?.full_name || (selectedEmployee === profile?.id ? profile?.full_name : '');
  const fixMessage = kind === 'payroll'
    ? `${t('Fixing the salary saves the final amount for payment and notifies the employee. After that, attendance, bonuses and deductions for this cycle cannot be changed for this employee unless you reopen it.')}${data && Number(data.missing_days) > 0 ? ` ${t('{{count}} days have no attendance record and will not be paid.', { count: Number(data.missing_days) })}` : ''}`
    : t('Fixing the reward saves the final amount for payment and notifies the employee.');

  const statementView = !selectedEmployee || !cycle ? <Empty icon="file-text" title={t(manage ? 'Choose a user from the list' : 'No statement selected')} />
    : manage && !employees.some((e) => e.id === selectedEmployee) ? <View style={{ gap: 10 }}><Txt v="h2">{people.find((p) => p.id === selectedEmployee)?.full_name}</Txt><SalaryPanel employeeId={selectedEmployee} cycle={cycle} hasSalary={false} locked={false} /></View>
      : estimate.isLoading && !frozen ? <View style={{ gap: 10 }}><Bone style={{ height: 160, borderRadius: 24 }} /><Bone style={{ height: 90, borderRadius: 18 }} /><Bone style={{ height: 200, borderRadius: 18 }} /></View>
        : data ? (
          <View style={{ gap: 12 }}>
            <HRow gap={8} style={{ flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 160 }}><Txt v="h2">{name}</Txt><Txt v="small" color={c.inkMuted}>{cycleName(cycle, i18n.language)}</Txt></View>
              <Badge value={statement?.status || 'draft'} /><TrainingBadge employeeId={selectedEmployee} /><Tag tone="gray" text={t(frozen ? 'Fixed for payment' : 'Estimate')} />
            </HRow>
            {manage ? <SalaryPanel employeeId={selectedEmployee} cycle={cycle} data={data} hasSalary locked={frozen} /> : null}
            <EarningsSummary data={data} kind={kind} frozen={frozen} admin={admin} role={selectedEmployee === profile?.id ? profile?.role : person?.role} />
            <View style={{ gap: 8 }}>
              {admin && !frozen ? <Button icon="check" title={t(kind === 'payroll' ? 'Fix salary for payment' : 'Fix reward for payment')} disabled={mutation.isPending} onPress={() => setFixAsk(true)} /> : null}
              {admin && statement?.status === 'approved' ? <Button kind="soft" icon="rotate-ccw" title={t('Reopen for correction')} onPress={() => setForm('correction')} /> : null}
              {admin && statement?.status === 'paid' ? <Button kind="soft" title={t('Create settlement')} onPress={() => setForm('settlement')} /> : null}
              {profile?.role !== 'employee' && !manage ? <HRow><Button kind="ghost" title={t('Add bonus')} style={{ flex: 1 }} onPress={() => setAdjustment('bonus')} /><Button kind="ghost" title={t('Add penalty')} style={{ flex: 1 }} onPress={() => setAdjustment('penalty')} /></HRow> : null}
            </View>
            <Card>
              <Txt v="h3">{t(kind === 'incentive' ? 'Reward slip' : 'Pay slip')}</Txt>
              <KV rows={[
                [t('Employee'), name || '—'], [t('Work cycle'), cycleName(cycle, i18n.language)],
                [t('Payment date'), dateText(kind === 'incentive' ? cycle.incentive_due_on : cycle.salary_due_on, i18n.language)],
                [t('Status'), t(statement?.status === 'paid' ? 'Paid' : frozen ? 'Fixed for payment' : 'Estimate')],
                ...(kind !== 'incentive' && data.paid_days !== undefined ? [[t('Attendance'), `${t('Present')} ${data.present_days} · ${t('Paid leave')} ${data.paid_leave_days} · ${t('Absent')} ${data.absent_days} · ${t('Unpaid leave')} ${data.unpaid_leave_days} · ${t('No record')} ${data.missing_days}`] as [string, string]] : []),
              ]} />
            </Card>
            {statement?.status === 'paid' ? <Card><Txt v="h3">{t('Transfer receipt')}</Txt><StatementReceipt statement={statement} /></Card> : null}
            <Card><Txt v="h3">{t('Statement')}</Txt><EarningsLines data={data} kind={kind} frozen={frozen} bonuses={cycleBonuses} /></Card>
            {(kind === 'incentive' && data.pay_mode !== 'commission') || (kind === 'payroll' && data.pay_mode === 'commission') ? <View style={{ gap: 8 }}>
              <Txt v="h3">{t('Merchants')}</Txt>
              <DataCards rows={cycleCredits} columns={[
                { key: 'name', label: 'Name' },
                { key: 'store_url', label: 'Store page URL', render: (r) => (r.store_url ? <Pressable onPress={() => void Linking.openURL(r.store_url)}><Txt v="small" color={c.blue}>{t('View details')}</Txt></Pressable> : '—') },
                { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
                { key: 'exclusion_reason', label: 'Reason' },
                ...(admin ? [{ key: 'action', label: 'Actions', render: (r: Row) => (!r.settled ? <Button small kind="ghost" title={t(r.excluded ? 'Reinstate' : 'Exclude')} onPress={() => setDetail(r)} /> : t('Counted')) }] : []),
              ]} />
            </View> : null}
            {cycleAdjustments.length ? <View style={{ gap: 8 }}><Txt v="h3">{t('Bonuses and penalties')}</Txt>
              <DataCards rows={cycleAdjustments} columns={[{ key: 'kind', label: 'Type', render: (r) => t(label(r.kind)) }, { key: 'amount', label: 'Amount', render: (r) => money(r.amount, 'EGP', i18n.language) }, { key: 'reason', label: 'Reason' }, { key: 'effective_on', label: 'Effective date', render: (r) => dateText(r.effective_on, i18n.language) }]} />
            </View> : null}
            {statement && settlements.some((s) => s.statement_id === statement.id) ? <View style={{ gap: 8 }}><Txt v="h3">{t('Settlement')}</Txt>
              <DataCards rows={settlements.filter((s) => s.statement_id === statement.id)} columns={[{ key: 'amount', label: 'Amount', render: (r) => money(r.amount, 'EGP', i18n.language) }, { key: 'reason', label: 'Reason' }, { key: 'due_on', label: 'Due date', render: (r) => dateText(r.due_on, i18n.language) }]} />
            </View> : null}
          </View>
        ) : <View style={{ gap: 8, alignItems: 'center' }}><Empty icon="cloud-off" title={t('Something went wrong')} /><Button kind="soft" title={t('Retry')} onPress={() => void estimate.refetch()} /></View>;

  return (
    <Screen title={t(title)} loading={cyclesQ.isPending} onRefresh={() => void estimate.refetch()}
      top={<View style={{ gap: 8 }}>
        {personal ? <Chips bleed={false} value={kind} onChange={(k) => setKind(k as 'payroll' | 'incentive')} items={[{ key: 'payroll', label: t('Payroll') }, { key: 'incentive', label: t('Performance') }]} /> : null}
        {cycle ? <CycleNav cycle={cycle} disabled={mutation.isPending} onGo={(d) => void goCycle(d)} /> : null}
        {!personal && profile?.role !== 'employee' ? <Button kind="soft" icon="user-round" title={selectedEmployee ? (people.find((p) => p.id === selectedEmployee)?.full_name || t('Employee')) : t(manage ? 'Choose a user from the list' : 'Choose an employee')} onPress={() => setPickPerson(true)} /> : null}
      </View>}>
      {personal ? <PayoutSummary /> : null}
      {admin && !personal && kind === 'incentive' && cycle ? <PerformanceBoard cycle={cycle} selected={selectedEmployee} onSelect={setEmployee} /> : null}
      {statementView}
      <Sheet visible={pickPerson} onClose={() => setPickPerson(false)} title={t(manage ? 'Choose a user from the list' : 'Choose an employee')}>
        {manage ? <SalaryPeople selected={selectedEmployee} onSelect={(id) => { setEmployee(id); setPickPerson(false); }} />
          : <View style={{ gap: 6 }}>{employees.map((e) => <Button key={e.id} kind={selectedEmployee === e.id ? 'primary' : 'soft'} title={people.find((p) => p.id === e.id)?.full_name || '—'} onPress={() => { setEmployee(e.id); setPickPerson(false); }} />)}</View>}
      </Sheet>
      <Popup visible={fixAsk} onClose={() => setFixAsk(false)}>
        <Txt v="h2">{t(kind === 'payroll' ? 'Fix salary for payment' : 'Fix reward for payment')}</Txt>
        <Txt v="body" color={c.inkMuted}>{fixMessage}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setFixAsk(false)} />
          <Button title={t('Confirm')} style={{ flex: 1 }} onPress={() => { setFixAsk(false); mutation.mutate({ action: 'approve_statement', payload: { employee_id: selectedEmployee, cycle_id: cycle!.id, kind } }); }} /></HRow>
      </Popup>
      <FormSheet visible={!!detail} onClose={() => setDetail(null)} title={detail?.excluded ? 'Reinstate' : 'Exclude'} fields={[{ name: 'reason', label: 'Reason', type: 'textarea', required: true }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'exclude_credit', payload: { business_id: detail!.business_id, excluded: !detail!.excluded, ...v } }); setDetail(null); }} />
      <FormSheet key={form} visible={!!form} onClose={() => setForm('')} title={form === 'correction' ? 'Reopen for correction' : 'Create settlement'} initial={{ due_on: today() }}
        fields={form === 'correction' ? [{ name: 'reason', label: 'Correction reason', type: 'textarea', required: true }] : [{ name: 'amount', label: 'Amount', type: 'number', required: true }, { name: 'due_on', label: 'Due date', type: 'date', required: true }, { name: 'reason', label: 'Reason', type: 'textarea', required: true }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: form === 'correction' ? 'correct_statement' : 'create_settlement', payload: { ...v, ...(form === 'correction' ? { id: statement?.id } : { statement_id: statement?.id }) } }); setForm(''); }}>
        <Note>{t(form === 'correction' ? 'Finalized amounts are preserved in the history.' : 'Negative settlements are recorded as receivables, without an automatic salary deduction.')}</Note>
      </FormSheet>
      <AdjustmentSheet kind={adjustment || 'bonus'} visible={!!adjustment} onClose={() => setAdjustment('')} />
    </Screen>
  );
}
