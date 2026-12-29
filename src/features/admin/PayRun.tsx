import { SuspendedMark } from '../../ui/SuspendedMark';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { command, useCommand, useEmployeeAccountPauses, usePrimaryAdmin, useRatingSummary, useRows } from '../../portal/lib/api';
import { cycleName, dateText, money, today, type Row } from '../../portal/lib/domain';
import { autoFixDay, lastEndedCycle, payrollPeople, previousCycle } from '../../portal/lib/payRun';
import { accountPauseOverlaps } from '../../portal/lib/account-pauses';
import { awayInPeriod, hideAway } from '../../portal/lib/staff-visibility';
import { SuspendedToggle } from '../staff/SuspendedToggle';
import { payoutName } from '../../portal/lib/payout';
import { useRatingSettings } from '../../portal/features/ratings/useRatings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, Empty, Icon, Progress, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { CheckCircle, StatTile } from '../../ui/controls';
import { CycleNav } from '../../ui/data';
import { Picker } from '../../ui/Picker';
import { Screen } from '../../ui/Screen';
import { TabStrip } from '../../ui/TabStrip';
import { askText, confirmAction } from '../../ui/confirm';
import { PaymentReceipt, TransferSheet } from '../payout/receipts';
import { trainingPayLines } from '../payroll/Earnings';
import { PayEditedNote, PayEditSheet } from '../payroll/PayEdit';
import { targetFor } from '../staff/target';
import { TrainingBadge } from '../profile/parts';
import { PersonAvatar } from '../team/parts';

type Kind = 'payroll' | 'incentive';
type Line = { person: Row; statement?: Row; data?: Row; state: 'paid' | 'due' | 'nothing' | 'review' | 'estimate'; reasons: string[]; paidOn?: string; change?: number | null };

function Alert({ tone, icon, children }: { tone: 'ok' | 'warn' | 'info'; icon: string; children: React.ReactNode }) {
  const { c } = useTheme();
  const bg = tone === 'ok' ? c.okSoft : tone === 'warn' ? c.warnSoft : c.blueSoft;
  const fg = tone === 'ok' ? c.ok : tone === 'warn' ? c.warn : c.blue;
  return <Card style={{ backgroundColor: bg }}><HRow gap={8} style={{ alignItems: 'flex-start' }}><Icon name={icon} size={18} color={fg} /><View style={{ flex: 1, gap: 4 }}>{children}</View></HRow></Card>;
}

/** One page for all staff pay: salaries, and rewards with their merchant review (owner 2026-12-28). The cycle is shared by the tabs. */
export function PayPage({ tab, view, cycle }: { tab?: string; view?: string; cycle?: string }) {
  const { t } = useTranslation();
  const credits = useRows('target_credits').data ?? [];
  const [rewards, setRewards] = useState(tab === 'rewards');
  const [merchants, setMerchants] = useState(view === 'merchants');
  const [cycleId, setCycleId] = useState(cycle ?? '');
  const waiting = credits.filter(isWaiting).length;
  return (
    <PayRunPage key={rewards ? 'incentive' : 'payroll'} kind={rewards ? 'incentive' : 'payroll'} merchants={rewards && merchants} cycleId={cycleId} onCycle={setCycleId} onRewards={() => { setMerchants(false); setRewards(true); }}
      tabs={<View style={{ gap: 8 }}>
        <TabStrip active={rewards ? 'rewards' : 'salaries'} onPress={(key) => setRewards(key === 'rewards')}
          items={[{ key: 'salaries', label: t('Salaries') }, { key: 'rewards', label: t('Rewards'), count: waiting }]} />
        {rewards ? <TabStrip segmented active={merchants ? 'merchants' : 'pay'} onPress={(key) => setMerchants(key === 'merchants')}
          items={[{ key: 'pay', label: t('Pay rewards') }, { key: 'merchants', label: t('Approve merchants'), count: waiting }]} /> : null}
      </View>} />
  );
}

/** A merchant counted toward a target that nobody reviewed yet. */
const isWaiting = (x: Row) => !x.excluded && !x.reviewed_at && !x.settled;

/** One cycle and kind (salaries on the 5th, target rewards on the 15th); with `merchants`, only the merchant review of that cycle. */
function PayRunPage({ kind, merchants, tabs, cycleId, onCycle, onRewards }: {
  kind: Kind; merchants: boolean; tabs: React.ReactNode; cycleId: string; onCycle: (id: string) => void; onRewards: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const cyclesQ = useRows('work_cycles');
  const cycles = cyclesQ.data ?? [];
  const employees = useRows('employees').data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const pauses = useEmployeeAccountPauses().data ?? [];
  const statements = useRows('statements').data ?? [];
  const obligations = useRows('financial_obligations').data ?? [];
  const payments = useRows('payments').data ?? [];
  const adjustments = useRows('employee_adjustments').data ?? [];
  const payoutMethods = useRows('payout_methods').data ?? [];
  const [transfer, setTransfer] = useState<Line | null>(null);
  const primary = usePrimaryAdmin();
  const mutation = useCommand();
  const [editing, setEditing] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [method, setMethod] = useState('cash');
  const canPay = profile?.role === 'administrator';
  const reward = kind === 'incentive';
  const now = today();
  const cycle = cycles.find((x) => x.id === cycleId) || cycles.find((x) => x.starts_on <= now && x.ends_on >= now) || lastEndedCycle(cycles, now);
  // Website 6994e09: open on the cycle that holds today; the last ended cycle only when none is open.
  const ratingSummary = useRatingSummary(cycle?.id).data ?? [];
  const { settings: ratingSettings } = useRatingSettings();
  const [ratingBlocked, setRatingBlocked] = useState('');
  const [showAway, setShowAway] = useState(false);
  const ended = !!cycle && cycle.ends_on < now;
  const autoDay = cycle ? autoFixDay(cycle, kind) : now;
  const people = payrollPeople(cycle, employees, profiles, primary);
  const before = cycle ? previousCycle(cycles, cycle) : undefined;
  const statementOf = (id: string, cy = cycle) => statements.find((s) => s.employee_id === id && s.cycle_id === cy?.id && s.kind === kind);
  const open = people.filter((p) => !['approved', 'paid'].includes(statementOf(p.id)?.status));
  const estimates = useQueries({ queries: open.map((p) => ({
    queryKey: ['estimate', p.id, cycle?.id, kind],
    queryFn: () => command('calculate_statement', { employee_id: p.id, cycle_id: cycle?.id, kind }),
    enabled: !!cycle, staleTime: 30000,
  })) });
  const fixedAmount = (l: Pick<Line, 'statement' | 'data' | 'state'>) => Number(l.statement && ['paid', 'due', 'nothing'].includes(l.state) ? l.statement.amount : l.data?.amount) || 0;
  const lines: Line[] = people.map((person) => {
    const statement = statementOf(person.id);
    const last = before ? statementOf(person.id, before) : undefined;
    const lastAmount = last && ['approved', 'paid'].includes(last.status) ? Number(last.amount) : null;
    const withChange = (line: Omit<Line, 'change'>): Line => { const amount = fixedAmount(line); return { ...line, change: lastAmount === null ? null : lastAmount === 0 ? (amount ? 1 : 0) : (amount - lastAmount) / lastAmount }; };
    if (statement?.status === 'paid') {
      const obligation = obligations.find((o) => o.source_kind === 'statement' && o.source_id === statement.id);
      const payment = payments.find((x) => x.obligation_id === obligation?.id);
      return withChange({ person, statement, data: statement.snapshot, state: 'paid', reasons: [], paidOn: payment?.paid_on });
    }
    if (statement?.status === 'approved') return withChange({ person, statement, data: statement.snapshot, state: Number(statement.amount) > 0 ? 'due' : 'nothing', reasons: [] });
    const data = estimates[open.findIndex((p) => p.id === person.id)]?.data as Row | undefined;
    const reasons: string[] = [];
    if (data) {
      if (!reward && !data.fully_unpaid_training && data.pay_mode !== 'commission' && Number(data.base_salary) <= 0) reasons.push(t('Monthly salary is not set'));
      if (!reward && Number(data.missing_days) > 0 && (data.pay_mode !== 'commission' || ratingSettings.commission_attendance)) reasons.push(t('{{count}} days without attendance', { count: Number(data.missing_days) }));
      if (Number(data.pending_requests) > 0) reasons.push(t('{{count}} requests waiting for review', { count: Number(data.pending_requests) }));
    }
    if (statement?.status === 'under_review') reasons.push(t('Reopened for correction'));
    const late = ended && (now >= autoDay || statement?.status === 'under_review');
    return withChange({ person, statement, data, state: late ? 'review' : 'estimate', reasons });
  });
  // Owner rule (as the website): a person suspended in this cycle is hidden unless money is due or was paid to them in it.
  const awayLines = hideAway(lines, { show: showAway, away: (l) => !!cycle && awayInPeriod(l.person, pauses, cycle.starts_on, cycle.ends_on),
    hasRecords: (l) => l.state === 'paid' || fixedAmount(l) !== 0 });
  const total = lines.reduce((n, l) => n + fixedAmount(l), 0);
  const paidTotal = lines.filter((l) => l.state === 'paid').reduce((n, l) => n + fixedAmount(l), 0);
  const dueLines = lines.filter((l) => l.state === 'due');
  const dueTotal = dueLines.reduce((n, l) => n + fixedAmount(l), 0);
  const review = lines.filter((l) => l.state === 'review');
  const paidCount = lines.filter((l) => l.state === 'paid').length;
  const allDone = ended && lines.length > 0 && lines.every((l) => ['paid', 'nothing'].includes(l.state));
  const missing = before ? statements.filter((s) => s.cycle_id === before.id && s.kind === kind && ['approved', 'paid'].includes(s.status)).filter((s) => !people.some((p) => p.id === s.employee_id)).map((s) => profiles.find((p) => p.id === s.employee_id)?.full_name || '—') : [];
  const egp = (n: unknown) => money(Number(n) || 0, 'EGP', i18n.language);
  const dueOn = reward ? cycle?.incentive_due_on : cycle?.salary_due_on;
  const receive = async (ids: string[]) => {
    if (!ids.length) return;
    const chosen = lines.filter((l) => ids.includes(l.statement?.id));
    const ok = await confirmAction({ title: 'Mark as received', message: 'Record that {{names}} received {{amount}} today?', values: { names: chosen.map((l) => l.person.full_name).join('، '), amount: egp(chosen.reduce((n, l) => n + fixedAmount(l), 0)) }, confirmLabel: 'Mark as received' });
    if (!ok) return;
    await mutation.mutateAsync({ action: 'mark_received', payload: { statement_ids: ids, method } });
    setPicked([]);
  };
  const fix = async (l: Line) => {
    const days = reward ? 0 : Number(l.data?.missing_days) || 0;
    const ok = await confirmAction({
      title: reward ? 'Fix reward for payment' : 'Fix salary for payment',
      message: days > 0 ? "Fix {{name}}'s salary at {{amount}}? {{count}} days have no attendance record and will not be paid." : reward ? "Fix {{name}}'s reward at {{amount}}?" : "Fix {{name}}'s salary at {{amount}}?",
      values: { name: l.person.full_name, amount: egp(l.data?.amount), count: String(days) }, confirmLabel: reward ? 'Fix reward for payment' : 'Fix salary for payment',
    });
    if (!ok) return;
    try { await mutation.mutateAsync({ action: 'approve_statement', payload: { employee_id: l.person.id, cycle_id: cycle!.id, kind } }); setRatingBlocked(''); }
    catch (e) { if (String((e as Error)?.message).includes('RATINGS_NOT_APPROVED')) setRatingBlocked(l.person.full_name); }
  };
  // Any amount of an ended cycle can be changed until it is paid (owner 2026-12-28).
  const canEdit = (l: Line) => canPay && ended && l.state !== 'paid' && !!l.data;
  const editLine = lines.find((l) => l.person.id === editing);
  const title = t('Salaries and rewards');
  const statusText = (l: Line) => (l.state === 'paid' ? t('Received {{date}}', { date: l.paidOn ? dateText(l.paidOn, i18n.language) : '' }) : l.state === 'due' ? t('Fixed, waiting to be received') : l.state === 'nothing' ? t('Nothing to pay') : l.state === 'review' ? t('Needs review') : t(l.reasons.length ? 'Missing data' : 'Estimate'));
  // Website 54f3239: the reasons show under the status, and tapping it explains what it means.
  const statusExplain = (l: Line) => (l.state === 'paid' ? t('This amount was paid to the employee.')
    : l.state === 'due' ? t('The amount is fixed and ready. Mark it paid when the employee receives it.')
      : l.state === 'nothing' ? t('Nothing is due to this employee in this cycle.')
        : l.state === 'review' ? t('The cycle has ended but the amount is not fixed yet. Check the reasons, then fix it.')
          : l.reasons.length ? t('The amount is an estimate until these details are complete. It is fixed automatically on {{date}} when the data is complete.', { date: dateText(autoDay, i18n.language) })
            : t('The amount is an estimate and can still change until the cycle ends on {{date}}.', { date: dateText(cycle?.ends_on, i18n.language) }));
  const statusTone = (l: Line) => (l.state === 'paid' ? 'ok' : l.state === 'due' ? 'blue' : l.state === 'review' ? 'warn' : 'gray') as 'ok' | 'blue' | 'warn' | 'gray';
  const selectable = dueLines.map((l) => l.statement!.id as string);
  return (
    <Screen title={title} loading={cyclesQ.isPending} onRefresh={() => void cyclesQ.refetch()}
      below={cycle ? <CycleNav cycle={cycle} disabled={mutation.isPending} onGo={async (day) => { try { const x = await mutation.mutateAsync({ action: 'ensure_cycle', payload: { day } }); onCycle(x.id); setPicked([]); } catch { /* toast shown */ } }} /> : undefined}>
      {tabs}
      {!cycle ? <Empty icon="wallet" title={title} /> : merchants ? <TargetReview cycle={cycle} cycles={cycles} onCycle={onCycle} /> : <>
        <Txt v="small" color={c.inkMuted}>{t('Payment date: {{date}}', { date: dateText(dueOn, i18n.language) })} · {t('Fixed automatically on {{date}} when the data is complete.', { date: dateText(autoDay, i18n.language) })}</Txt>
        {allDone ? <Alert tone="ok" icon="circle-check">
          <Txt v="small">{reward ? t('All target rewards for this cycle have been paid.') : `${t('All salaries for this cycle have been paid.')} ${t('Next: target rewards, paid on {{date}}.', { date: dateText(cycle.incentive_due_on, i18n.language) })}`}</Txt>
          {!reward ? <Button small kind="soft" title={t('Pay rewards')} onPress={() => { onCycle(cycle.id); onRewards(); }} /> : null}
        </Alert> : null}
        {!ended ? <Alert tone="info" icon="info"><Txt v="small">{t('This cycle ends on {{date}}. Amounts are estimates until they are fixed.', { date: dateText(cycle.ends_on, i18n.language) })}</Txt></Alert> : null}
        {missing.length ? <Alert tone="warn" icon="user-minus"><Txt v="small">{t('Paid in the previous cycle but not in this one: {{names}}', { names: missing.join('، ') })}</Txt><Button small kind="soft" title={t('Employees')} onPress={() => router.push('/employees' as Href)} /></Alert> : null}
        {ratingBlocked ? <Alert tone="warn" icon="triangle-alert"><Txt v="small">{t('Cannot fix earnings for {{name}}: some work days have no rating yet.', { name: ratingBlocked })}</Txt><Button small kind="soft" title={t('Go to the review')} onPress={() => router.push(`/ratings?cycle=${cycle.id}` as Href)} /></Alert> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {([[t(ended ? (reward ? 'Total rewards' : 'Total salaries') : 'Estimated total'), egp(total)], [t('Paid'), egp(paidTotal)], [t('Remaining to pay'), egp(dueTotal)], [t('Employees'), t('{{paid}} of {{total}} received', { paid: paidCount, total: lines.length })]] as const).map(([k, v]) => (
            <StatTile key={k} label={k} value={v} />
          ))}
          {!reward ? <StatTile style={{ flexBasis: '100%' }} label={t('Advances deducted this cycle')} value={egp(lines.reduce((n, l) => n + Number(l.data?.advances_total || 0), 0))}
            sub={`${t('Employees')}: ${lines.filter((l) => Number(l.data?.advances_total) > 0).length} · ${t('pay.carryTotal', { amount: egp(lines.reduce((n, l) => n + Number(l.data?.advances_carried || 0), 0)) })}`} /> : null}
        </View>
        <Progress value={total ? paidTotal / total : 0} tone="ok" />
        {review.length ? <Alert tone="warn" icon="triangle-alert">
          <Txt v="bodyBold">{t('Needs review ({{count}})', { count: review.length })}</Txt>
          {review.map((l) => <Txt key={l.person.id} v="small">{l.person.full_name}: {l.reasons.join('، ') || t('Not fixed yet')}</Txt>)}
        </Alert> : null}
        {canPay && selectable.length ? <Card>
          <Pressable onPress={() => setPicked(picked.length === selectable.length ? [] : selectable)}><HRow gap={8}><CheckCircle on={picked.length === selectable.length} /><Txt v="body">{t('Select all ready to pay')}</Txt></HRow></Pressable>
          <Picker label={t('Receiving method')} value={method} onChange={setMethod} options={[{ value: 'cash', label: t('Cash') }, { value: 'bank_transfer', label: t('Bank transfer') }]} />
          <Button title={t('Mark selected as received ({{count}})', { count: picked.length })} disabled={!picked.length || mutation.isPending} onPress={() => void receive(picked)} />
        </Card> : null}
        <SuspendedToggle count={awayLines.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
        {!lines.length ? <Empty icon="users" title={t('No employees in this cycle.')} /> : awayLines.shown.map((l) => {
          const summary = ratingSummary.find((s) => s.employee_id === l.person.id);
          const required = cycle.starts_on >= ratingSettings.enabled_from && !!summary && !(l.data?.fully_unpaid_training && l.data?.pay_mode !== 'commission');
          const m = payoutMethods.find((x) => x.profile_id === l.person.id && x.slot === 'primary');
          const commission = l.data?.pay_mode === 'commission';
          const target = targetFor(l.person, l.data?.target);
          const extra = target ? Math.max(0, (Number(l.data?.approved_merchants) || 0) - target) : 0;
          // Bonuses are paid with the rewards, so the salary card shows them apart from the net salary.
          const bonus = adjustments.filter((a) => a.kind === 'bonus' && a.employee_id === l.person.id && a.cycle_id === cycle.id).reduce((n, a) => n + Number(a.amount || 0), 0);
          const expected = l.data?.expected_amount;
          const training = [
            ...trainingPayLines(l.data).map(([k, n]) => t('{{label}}: {{days}}', { label: t(k), days: new Intl.NumberFormat(i18n.language).format(n) })),
            ...(l.data?.fully_unpaid_training && !commission ? [t('No base salary: whole cycle in unpaid training')] : []),
          ];
          const penaltyNotes = ((l.data?.items ?? []) as Row[]).filter((i) => i.amount < 0 && i.label !== 'Stopped during suspension' && !((l.data?.advances ?? []) as Row[]).some((a) => a.id === i.reference_id)).map((i) => String(i.label || ''));
          const advanceNotes = ((l.data?.advances ?? []) as Row[]).filter((a) => Number(a.deducted) > 0).map((a) => `${t('Salary advance')} ${dateText(a.given_on, i18n.language)}`);
          const edge = l.state === 'paid' ? c.ok : l.state === 'due' ? c.blue : l.state === 'review' ? c.warn : c.line;
          const suspended = !l.person.active || accountPauseOverlaps(pauses, l.person.id, cycle.starts_on, cycle.ends_on);
          return (
            <Card key={l.person.id} style={{ gap: 10, borderStartWidth: 4, borderStartColor: edge }}>
              <HRow gap={10}>
                {canPay && l.state === 'due' ? <Pressable hitSlop={8} onPress={() => setPicked((x) => (x.includes(l.statement!.id) ? x.filter((y) => y !== l.statement!.id) : [...x, l.statement!.id]))}><CheckCircle on={picked.includes(l.statement!.id)} /></Pressable> : null}
                <PersonAvatar person={l.person} size={40} story={l.person.id} />
                <View style={{ flex: 1, gap: 4 }}>
                  <HRow gap={6} style={{ flexWrap: 'wrap' }}><Txt v="bodyBold">{l.person.full_name}</Txt>
                    {suspended ? <SuspendedMark /> : null}
                    <TrainingBadge employeeId={l.person.id} /></HRow>
                  <HRow gap={6} style={{ flexWrap: 'wrap' }}>
                    <Tag tone="gray" text={t(commission ? 'Commission' : 'Fixed salary')} />
                    <Tag tone={!required || summary?.review ? 'ok' : 'warn'} text={`${t('Rating')}: ${t(!required ? 'Not required' : summary?.review ? 'Approved' : 'Not approved yet')}`} />
                  </HRow>
                </View>
              </HRow>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {reward ? <>
                  <PayFigure label={target || commission ? 'Merchants / target' : 'Approved merchants'} value={commission ? '—' : target ? `${Number(l.data?.approved_merchants) || 0} / ${target}` : String(Number(l.data?.approved_merchants) || 0)}
                    notes={commission ? [] : !target ? [t('pay.noTarget')] : extra > 0 ? [t('{{count}} above target', { count: extra })] : []} />
                  <PayFigure label="Bonuses" value={egp(l.data?.bonuses)} notes={[...training, ...(l.data?.training_reward_blocked ? [t('Target reward paused during unpaid training')] : [])]} />
                </> : <>
                  <PayFigure label={commission ? 'Merchants × commission' : 'Paid days'}
                    value={commission ? `${l.data?.approved_merchants ?? 0} × ${egp(l.data?.commission)}` : l.data?.paid_days !== undefined ? `${l.data.paid_days} / ${l.data.eligible_days}` : '—'} notes={training} />
                  <PayFigure label="Bonus" value={bonus ? egp(bonus) : '—'} notes={bonus ? [t('pay.withRewards', { date: dateText(cycle.incentive_due_on, i18n.language) })] : []} tone={bonus ? 'green' : undefined} />
                  <PayFigure label="Penalties" value={Number(l.data?.penalties) ? egp(l.data?.penalties) : '—'} notes={penaltyNotes} tone={Number(l.data?.penalties) ? 'red' : undefined} />
                  <PayFigure label="Salary advances" value={Number(l.data?.advances_total) > 0 ? egp(l.data?.advances_total) : '—'} notes={advanceNotes} tone={Number(l.data?.advances_total) > 0 ? 'amber' : undefined} />
                  {commission || l.data?.base_salary === undefined ? null : <PayFigure label="pay.fullCycle" value={egp(l.data.base_salary)}
                    notes={!ended && expected !== undefined && Number(expected) !== Number(l.data.base_salary) ? [t('pay.expected', { amount: egp(expected) })] : []} />}
                </>}
                <View style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: c.red, borderRadius: 14, padding: 10, gap: 2, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt v="xs" color="rgba(255,255,255,0.85)">{t(reward ? 'Incentive total' : 'Net salary')}</Txt>
                  <Txt v="h3" color="#fff">{egp(fixedAmount(l))}</Txt>
                  {l.change === null || l.change === undefined ? <Txt v="xs" color="rgba(255,255,255,0.8)">{t('First cycle')}</Txt>
                    : <HRow gap={4}>{Math.abs(l.change) > 0.2 ? <Icon name="triangle-alert" size={12} color="#fff" /> : null}<Txt v="xs" color="#fff" style={{ fontFamily: font.bold }}>{l.change > 0 ? '+' : ''}{Math.round(l.change * 100)}%</Txt></HRow>}
                </View>
              </View>
              {!reward && fixedAmount(l) === 0 && Number(l.data?.advances_carried) > 0 ? <Txt v="xs" color={c.warn}>{t('Advance carry', { amount: egp(l.data?.advances_carried), next: dateText(new Date(Date.parse(cycle.ends_on) + 86400000).toISOString().slice(0, 10), i18n.language) })}</Txt> : null}
              <PayEditedNote data={l.data} />
              <PayStatus tone={statusTone(l)} text={statusText(l)} reasons={l.reasons} explain={statusExplain(l)} />
              <HRow gap={8} style={{ flexWrap: 'wrap' }}>
                {m ? <Txt v="xs" color={c.inkMuted} lines={1} style={{ flexShrink: 1 }}>{t(payoutName({ kind: m.kind, provider: m.provider }))} · {m.account}</Txt> : <Tag tone="warn" text={t('No payout method added')} />}
              </HRow>
              <HRow gap={8} style={{ flexWrap: 'wrap' }}>
                {l.state === 'paid' ? <PaymentReceipt admin={canPay} person={l.person} payment={payments.find((p) => obligations.some((o) => o.id === p.obligation_id && o.source_kind === 'statement' && o.source_id === l.statement?.id))} /> : null}
                {l.state === 'due' && canPay ? <>
                  <Button small icon="send" title={t('Transfer')} disabled={mutation.isPending} onPress={() => setTransfer(l)} />
                  <Button small kind="soft" title={t('Received')} disabled={mutation.isPending} onPress={() => void receive([l.statement!.id])} />
                </> : null}
                {l.state === 'review' || (ended && l.state === 'estimate') ? <>
                  <Button small kind="soft" title={t('Fix now')} disabled={mutation.isPending || !l.data} onPress={() => void fix(l)} />
                  {!reward ? <Button small kind="ghost" title={t('Attendance')} onPress={() => router.push('/attendance' as Href)} /> : null}
                </> : null}
                {canEdit(l) ? <Button small kind="ghost" icon="pencil" title={t('Edit amount')} disabled={mutation.isPending} onPress={() => setEditing(l.person.id)} /> : null}
              </HRow>
            </Card>
          );
        })}
      </>}
      {cycle && editLine?.data ? <PayEditSheet key={editLine.person.id} employee={editLine.person} cycle={cycle} kind={kind} data={editLine.data} onClose={() => setEditing('')} /> : null}
      {transfer ? <TransferSheet person={transfer.person} statement={transfer.statement} onClose={() => setTransfer(null)} /> : null}
    </Screen>
  );
}

/** The status with its reasons under it; tapping it shows what the status means. */
function PayStatus({ tone, text, reasons, explain }: { tone: 'ok' | 'blue' | 'warn' | 'gray'; text: string; reasons: string[]; explain: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 4, alignItems: 'flex-start' }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8} onPress={() => setOpen(!open)}><Tag icon="info" tone={tone} text={text} /></Pressable>
      {reasons.map((r) => <Txt key={r} v="xs" color={c.brand}>{r}</Txt>)}
      {open ? <Txt v="small" color={c.inkMuted}>{explain}</Txt> : null}
    </View>
  );
}

/** One figure tile on a pay card; long notes show one line each and open with "+N more" (as the website). */
function PayFigure({ label, value, notes = [], tone }: { label: string; value: string; notes?: string[]; tone?: 'red' | 'amber' | 'green' }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const shown = open ? notes : notes.slice(0, 1);
  const fg = tone === 'red' ? c.brand : tone === 'amber' ? c.warn : tone === 'green' ? c.ok : c.ink;
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: c.cardAlt, borderRadius: 14, padding: 10, gap: 2, alignItems: 'center' }}>
      <Txt v="xs" center color={c.inkMuted}>{t(label)}</Txt>
      <Txt v="bodyBold" color={fg}>{value}</Txt>
      {shown.map((note, i) => <Txt key={i} v="xs" color={c.inkMuted} center lines={open ? undefined : 2}>{note}</Txt>)}
      {notes.length > 1 ? <Txt v="xs" color={c.blue} style={{ fontFamily: font.bold }} onPress={() => setOpen((x) => !x)}>{open ? t('Show less') : t('+{{count}} more', { count: notes.length - 1 })}</Txt>
        : notes.length === 1 && notes[0].length > 40 && !open ? <Txt v="xs" color={c.blue} style={{ fontFamily: font.bold }} onPress={() => setOpen(true)}>{t('Show all')}</Txt> : null}
    </View>
  );
}

/** Merchants counted toward the target in a cycle: accept them, or exclude with a reason. */
function TargetReview({ cycle, cycles, onCycle }: { cycle: Row; cycles: Row[]; onCycle: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const credits = useRows('target_credits').data ?? [];
  const business = useRows('business_records').data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const mutation = useCommand();
  const [picked, setPicked] = useState<string[]>([]);
  const [showDone, setShowDone] = useState(false);
  const mine = credits.filter((x) => x.cycle_id === cycle.id);
  const pending = mine.filter(isWaiting);
  const accepted = mine.filter((x) => !x.excluded && (x.reviewed_at || x.settled));
  const excluded = mine.filter((x) => x.excluded);
  const rows = showDone ? [...pending, ...accepted, ...excluded] : pending;
  const accept = (ids: string[]) => { if (ids.length) mutation.mutate({ action: 'review_credits', payload: { business_ids: ids } }, { onSuccess: () => setPicked([]) }); };
  const exclude = async (x: Row) => {
    const reason = await askText({ title: 'Exclude merchant', message: "The merchant will not count toward {{name}}'s target.", values: { name: profiles.find((p) => p.id === x.employee_id)?.full_name || '' }, confirmLabel: 'Exclude', danger: true, input: { label: 'Reason' } });
    if (reason?.trim()) mutation.mutate({ action: 'exclude_credit', payload: { business_id: x.business_id, excluded: true, reason } });
  };
  // Merchants waiting in another cycle: the count on the tab covers every cycle.
  const elsewhere = cycles.map((x) => ({ cycle: x, count: credits.filter((y) => y.cycle_id === x.id && isWaiting(y)).length }))
    .filter((x) => x.count > 0 && x.cycle.id !== cycle.id).sort((a, b) => b.cycle.ends_on.localeCompare(a.cycle.ends_on));
  const others = elsewhere.length ? <Alert tone="warn" icon="info">
    <Txt v="small">{t('Waiting in other cycles:')}</Txt>
    <HRow gap={8} style={{ flexWrap: 'wrap' }}>{elsewhere.map((x) => <Button key={x.cycle.id} small kind="soft" title={`${cycleName(x.cycle, i18n.language)} (${x.count})`} onPress={() => { setPicked([]); onCycle(x.cycle.id); }} />)}</HRow>
  </Alert> : null;
  if (!mine.length) return <>{others}<Alert tone="info" icon="info"><Txt v="small">{t('No merchants were onboarded in this cycle yet. Each onboarded merchant appears here for review.')}</Txt></Alert></>;
  return (<>
    {others}
    <Card>
      <Txt v="bodyBold">{t('Merchants to review: {{count}}', { count: pending.length })}</Txt>
      <Txt v="xs" color={c.inkMuted}>{t('Accepted {{a}} · Excluded {{e}}', { a: accepted.length, e: excluded.length })}</Txt>
      <Txt v="xs" color={c.inkMuted}>{t('Merchants not reviewed by the payment date are counted.')}</Txt>
      <HRow gap={8} style={{ flexWrap: 'wrap' }}>
        <Button small kind="ghost" title={t(showDone ? 'Show waiting only' : 'Show all')} onPress={() => setShowDone((v) => !v)} />
        {pending.length ? <>
          <Button small kind="soft" title={t('Select all')} onPress={() => setPicked(picked.length === pending.length ? [] : pending.map((x) => x.business_id))} />
          <Button small title={t('Accept selected ({{count}})', { count: picked.length })} disabled={!picked.length || mutation.isPending} onPress={() => accept(picked)} />
        </> : null}
      </HRow>
      {rows.map((x) => {
        const b = business.find((y) => y.id === x.business_id);
        const waiting = isWaiting(x);
        return (
          <View key={x.business_id} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, gap: 4 }}>
            <HRow gap={8}>
              {waiting ? <Pressable hitSlop={8} onPress={() => setPicked((v) => (v.includes(x.business_id) ? v.filter((y) => y !== x.business_id) : [...v, x.business_id]))}><CheckCircle on={picked.includes(x.business_id)} /></Pressable> : null}
              <View style={{ flex: 1 }}>
                <Txt v="bodyBold">{b?.name || '—'}</Txt>
                <Txt v="xs" color={c.inkMuted}>{profiles.find((p) => p.id === x.employee_id)?.full_name || '—'} · {t('Onboarded on')} {b?.first_onboarded_on ? dateText(b.first_onboarded_on, i18n.language) : '—'}</Txt>
              </View>
              <Tag tone={x.excluded ? 'gray' : waiting ? 'warn' : 'ok'} text={x.excluded ? t('Excluded') : waiting ? t('Waiting for review') : t('Accepted')} />
            </HRow>
            {x.excluded && x.exclusion_reason ? <Txt v="xs" color={c.inkMuted}>{x.exclusion_reason}</Txt> : null}
            <HRow gap={6}>
              {b?.store_url ? <Button small kind="ghost" style={{ flex: 1.3, paddingHorizontal: 4 }} title={t('View details')} onPress={() => void Linking.openURL(b.store_url)} /> : null}
              {waiting ? <Button small kind="soft" style={{ flex: 1, paddingHorizontal: 4 }} title={t('Accept')} disabled={mutation.isPending} onPress={() => accept([x.business_id])} /> : null}
              {!x.settled && !x.excluded ? <Button small kind="ghost" style={{ flex: 1, paddingHorizontal: 4 }} title={t('Exclude')} disabled={mutation.isPending} onPress={() => void exclude(x)} /> : null}
              {!x.settled && x.excluded ? <Button small kind="ghost" style={{ flex: 1, paddingHorizontal: 4 }} title={t('Reinstate')} disabled={mutation.isPending} onPress={() => mutation.mutate({ action: 'exclude_credit', payload: { business_id: x.business_id, excluded: false, reason: t('Reinstated') } })} /> : null}
            </HRow>
          </View>
        );
      })}
    </Card>
  </>);
}
