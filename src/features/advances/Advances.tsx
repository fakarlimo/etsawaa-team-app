import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { command, errorText, rpc, useRows } from '../../portal/lib/api';
import { cycleName, dateText, money, today, type Row } from '../../portal/lib/domain';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Bone, Button, Card, Empty, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Field, StatTile, ToggleRow } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { Sheet, toast } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { MethodCard, usePayoutMethods } from '../profile/parts';
import { PaymentReceipt, ReceiptPick, receiptPath, removeReceipt, uploadReceipt, type PickedFile } from '../payout/receipts';
import { useAwayToday } from '../../features/staff/SuspendedToggle';

/** Texts, amounts and dates in the app's language (the website shows this area in Arabic only). */
function useWords() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return { t, egp: (v: unknown) => money(Number(v || 0), 'EGP', lang), date: (v: string) => dateText(v, lang), cycleOf: (endsOn: string) => cycleName({ ends_on: endsOn }, lang) };
}
const STATES: Record<string, string> = { pending: 'adv.pending', partly: 'adv.partly', done: 'adv.done', cancelled: 'adv.cancelled' };
const shift = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function useAdvances(employee?: string | null, cycle?: string | null) {
  return useQuery({ queryKey: ['advances', employee, cycle], queryFn: () => rpc<Row[]>('advances_list', { p_employee: employee || null, p_cycle: cycle || null }) });
}
function useLimit(employee: string, cycle?: string, enabled = true) {
  return useQuery({ queryKey: ['advance-limit', employee, cycle], queryFn: () => rpc<Row>('advance_limit', { p_employee: employee, p_cycle: cycle }), enabled: enabled && !!employee && !!cycle });
}
function State({ value }: { value: string }) {
  const { t } = useWords();
  return <Tag text={STATES[value] ? t(STATES[value]) : value} tone={value === 'done' ? 'ok' : value === 'cancelled' ? 'gray' : value === 'partly' ? 'blue' : 'warn'} />;
}

export function AdvanceSheet({ employee, onClose }: { employee: Row; onClose: () => void }) {
  const { t, egp, date, cycleOf } = useWords();
  const { c } = useTheme();
  const cache = useQueryClient();
  const choices = useQuery({ queryKey: ['advance-cycles', today()], queryFn: async () => { const cur = await command('ensure_cycle', { day: today() }); const next = await command('ensure_cycle', { day: shift(cur.ends_on, 1) }); return [cur, next] as Row[]; } });
  const [choice, setChoice] = useState(0);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [transfer, setTransfer] = useState(false);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cycle = choices.data?.[choice];
  const limit = useLimit(employee.id, cycle?.id);
  const methods = usePayoutMethods(transfer ? employee.id : undefined);
  const primary = methods.data?.find((m) => m.slot === 'primary');
  const statements = useRows('statements').data ?? [];
  const locked = statements.some((s) => s.employee_id === employee.id && s.cycle_id === cycle?.id && s.kind === 'payroll' && ['approved', 'paid'].includes(s.status));
  const over = !!limit.data && Number(amount) > Number(limit.data.available);
  const ok = !busy && !locked && !!limit.data && !limit.isFetching && !over && Number(amount) > 0 && (!transfer || (!!primary && !!file));
  const save = async () => {
    if (!cycle || !ok) return;
    setBusy(true); setError('');
    let path = ''; let uploaded = false; let saved = false;
    try {
      if (transfer && file) { path = receiptPath(employee.id, file); await uploadReceipt(path, file); uploaded = true; }
      await rpc('create_advance', { p: { employee_id: employee.id, amount: Number(amount), repay_cycle_id: cycle.id, reason, transfer, slot: 'primary', receipt_path: path || null } });
      saved = true; await cache.invalidateQueries(); toast(t('adv.saved')); onClose();
    } catch (e) {
      if (uploaded && !saved) { try { await removeReceipt(path); } catch { toast(t('adv.receiptNotRemoved')); } }
      setError(errorText(e)); void limit.refetch();
    } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={() => { if (!busy) onClose(); }} title={t('adv.for', { name: employee.full_name })}
      footer={<HRow style={{ flex: 1 }}><Button title={t('adv.save')} style={{ flex: 1 }} disabled={!ok} onPress={() => void save()} /><Button kind="ghost" title={t('Cancel')} disabled={busy} onPress={onClose} /></HRow>}>
      {limit.data ? <Card>
        <Txt v="small" color={c.inkMuted}>{t('adv.limit')}</Txt>
        <Txt v="h2">{egp(limit.data.available)}</Txt>
        {limit.data.pay_mode === 'commission' ? <><Txt v="small">{t('adv.approvedNow')}: {limit.data.approved_merchants} × {egp(limit.data.commission)} = {egp(limit.data.earned_so_far)}</Txt><Txt v="small">{t('adv.limitGrows')}</Txt></> : <Txt v="small">{t('Salary')}: {egp(limit.data.base_salary)}</Txt>}
        <Txt v="small">{t('adv.outstanding')}: {egp(limit.data.outstanding)}</Txt>
      </Card> : <Bone style={{ height: 110, borderRadius: 20 }} />}
      <Field label={t('adv.amount')} required keyboardType="decimal-pad" value={amount} onChangeText={setAmount} editable={!busy} error={over ? t('adv.over') : undefined} />
      <Txt v="bodyBold">{t('adv.from')}</Txt>
      {(choices.data ?? []).map((cy, i) => (
        <Pressable key={cy.id} disabled={busy} onPress={() => setChoice(i)} style={{ padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: choice === i ? c.brand : c.line, gap: 2 }}>
          <Txt v="bodyBold">{t(i === 0 ? 'Current cycle' : 'Next cycle')}</Txt>
          <Txt v="small">{cycleOf(cy.ends_on)}</Txt>
          <Txt v="xs" color={c.inkMuted}>{t('Payment date')}: {date(cy.salary_due_on)}</Txt>
        </Pressable>
      ))}
      {locked ? <Txt v="small" color={c.brand}>{t('adv.locked')}</Txt> : null}
      <Field label={t('adv.reason')} multiline maxLength={300} value={reason} onChangeText={setReason} editable={!busy} />
      <ToggleRow label={t('adv.transferNow')} value={transfer} onChange={setTransfer} />
      {transfer ? <>
        {methods.isPending ? <Bone style={{ height: 90, borderRadius: 20 }} /> : primary ? <MethodCard method={primary} copy /> : <Txt v="small" color={c.brand}>{t('adv.noMethod')}</Txt>}
        <Txt v="bodyBold">{t('adv.receiptRequired')}</Txt>
        <ReceiptPick file={file} onChange={setFile} disabled={busy} />
      </> : null}
      {limit.data?.pay_mode === 'commission' ? <Txt v="small" color={c.warn}>{t('adv.commissionNote', { a: egp(500), b: egp(300), rest: egp(200) })}</Txt> : null}
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
    </Sheet>
  );
}

function AdvanceAction({ advance, action, onClose }: { advance: Row; action: 'cancel' | 'receipt'; onClose: () => void }) {
  const { t, egp } = useWords();
  const { c } = useTheme();
  const cache = useQueryClient();
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true); setError('');
    let path = ''; let uploaded = false; let saved = false;
    try {
      if (action === 'cancel') await rpc('cancel_advance', { p_id: advance.id, p_reason: reason });
      else { if (!file) return; path = receiptPath(advance.employee_id, file, advance.id); await uploadReceipt(path, file); uploaded = true; await rpc('attach_advance_receipt', { p_id: advance.id, p_path: path }); }
      saved = true; await cache.invalidateQueries(); toast(t('Saved successfully')); onClose();
    } catch (e) { if (uploaded && !saved) { try { await removeReceipt(path); } catch { toast(t('adv.receiptNotRemoved')); } } setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={() => { if (!busy) onClose(); }} title={t(action === 'cancel' ? 'adv.cancel' : 'adv.addReceipt')}
      footer={<HRow style={{ flex: 1 }}><Button title={t('Save')} style={{ flex: 1 }} disabled={busy || (action === 'cancel' ? !reason.trim() : !file)} onPress={() => void save()} /><Button kind="ghost" title={t('Back')} disabled={busy} onPress={onClose} /></HRow>}>
      <Txt v="body">{advance.person_name} · {egp(advance.amount)}</Txt>
      {action === 'cancel' ? <Field label={t('adv.cancelReason')} required multiline maxLength={300} value={reason} onChangeText={setReason} editable={!busy} /> : <ReceiptPick file={file} onChange={setFile} disabled={busy} />}
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
    </Sheet>
  );
}

function AdvanceTransfer({ advance }: { advance: Row }) {
  const { t } = useWords();
  return advance.receipt_path ? <PaymentReceipt payment={advance} /> : <Txt v="small">{advance.payout_snapshot ? '—' : t('Cash')}</Txt>;
}

export function AdvancesCard({ employeeId, cycle, data, personal = false, enabled = true }: { employeeId: string; cycle: Row; data?: Row; personal?: boolean; enabled?: boolean }) {
  const { t, egp, date, cycleOf } = useWords();
  const { c } = useTheme();
  const query = useAdvances(employeeId);
  const rows = query.data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  const profile = useSession((s) => s.profile);
  const admin = profile?.role === 'administrator' && !personal;
  const actual = cycles.find((x) => x.starts_on <= today() && x.ends_on >= today());
  const limit = useLimit(employeeId, actual?.id, admin && enabled);
  const [action, setAction] = useState<{ row: Row; kind: 'cancel' | 'receipt' } | null>(null);
  const due = data?.advances_total !== undefined ? Number(data.advances_total) + Number(data.advances_carried || 0) : rows.filter((a) => a.status === 'active' && a.repay_starts_on <= cycle.starts_on).reduce((n, a) => n + Number(a.remaining), 0);
  const future = rows.filter((a) => a.status === 'active' && a.repay_starts_on > cycle.starts_on).reduce((n, a) => n + Number(a.remaining), 0) + (cycle.ends_on < today() ? Number(data?.advances_carried || 0) : 0);
  return (
    <Card>
      <HRow gap={8}><Icon name="wallet" size={19} color={c.brand} /><Txt v="h3">{t(personal ? 'adv.mine' : 'adv.title')}</Txt></HRow>
      {query.isPending ? <Bone style={{ height: 80, borderRadius: 16 }} /> : <>
        <HRow gap={8} style={{ flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 100 }}><Txt v="xs" color={c.inkMuted}>{t(personal ? 'adv.dueMine' : 'adv.due')}</Txt><Txt v="bodyBold">{egp(due)}</Txt></View>
          {!personal ? <>
            <View style={{ flex: 1, minWidth: 100 }}><Txt v="xs" color={c.inkMuted}>{t('adv.next')}</Txt><Txt v="bodyBold">{egp(future)}</Txt></View>
            <View style={{ flex: 1, minWidth: 100 }}><Txt v="xs" color={c.inkMuted}>{t('adv.limitNow')}</Txt><Txt v="bodyBold">{limit.isPending ? '…' : egp(limit.data?.available)}</Txt></View>
          </> : null}
        </HRow>
        {!rows.length ? <Txt v="small" color={c.inkMuted}>{t('adv.none')}</Txt> : (personal ? rows : rows.slice(0, 5)).map((a) => (
          <View key={a.id} style={{ gap: 3, paddingTop: 8, borderTopWidth: 1, borderColor: c.line }}>
            <HRow style={{ justifyContent: 'space-between' }}><Txt v="bodyBold" style={{ fontFamily: font.bold }}>{egp(a.amount)}</Txt><State value={a.state} /><Txt v="xs" color={c.inkMuted}>{date(a.given_on)}</Txt></HRow>
            <Txt v="small">{t('adv.cycle')}: {cycleOf(a.repay_ends_on)}</Txt>
            <Txt v="xs" color={c.inkMuted}>{t('adv.by')}: {a.recorded_by}{a.reason ? ` · ${a.reason}` : ''}</Txt>
            <AdvanceTransfer advance={a} />
            {admin ? <HRow gap={6}>
              {a.status === 'active' && Number(a.deducted) === 0 ? <Button small kind="ghost" title={t('adv.cancel')} onPress={() => setAction({ row: a, kind: 'cancel' })} /> : null}
              {!a.receipt_path ? <Button small kind="ghost" title={t('adv.addReceipt')} onPress={() => setAction({ row: a, kind: 'receipt' })} /> : null}
            </HRow> : null}
          </View>
        ))}
        {!personal && admin ? <Button small kind="soft" title={t('adv.all')} onPress={() => router.push(`/advances?employee=${employeeId}` as Href)} /> : null}
      </>}
      {action ? <AdvanceAction advance={action.row} action={action.kind} onClose={() => setAction(null)} /> : null}
    </Card>
  );
}

export function AdvancesPage({ initialEmployee = '' }: { initialEmployee?: string }) {
  const { t, egp, date, cycleOf } = useWords();
  const awayToday = useAwayToday();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const [employee, setEmployee] = useState(initialEmployee);
  const [cycle, setCycle] = useState('');
  const [state, setState] = useState('');
  const query = useAdvances(employee, cycle);
  const profiles = useRows('profiles').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  if (profile?.role !== 'administrator') return <Screen title={t('Advance history')}><Empty icon="lock" title={t('Not available')} /></Screen>;
  const rows = (query.data ?? []).filter((a) => !state || a.state === state);
  const active = rows.filter((a) => a.status === 'active');
  const carried = active.filter((a) => Number(a.remaining) > 0 && (a.state === 'partly' || a.repay_ends_on < today()));
  const waiting = active.filter((a) => a.state === 'pending' && !carried.some((x) => x.id === a.id));
  const sum = (items: Row[], key: string) => items.reduce((n, a) => n + Number(a[key]), 0);
  return (
    <Screen title={t('Advance history')} loading={query.isPending} onRefresh={() => void query.refetch()}>
      <Picker label={t('Employee')} value={employee} onChange={setEmployee} options={[{ value: '', label: t('Everyone') }, ...profiles.filter((p) => !awayToday(p) || p.id === employee || (query.data ?? []).some((a) => a.employee_id === p.id)).map((p) => ({ value: p.id, label: p.full_name }))]} />
      <Picker label={t('Work cycle')} value={cycle} onChange={setCycle} options={[{ value: '', label: t('adv.allCycles') }, ...[...cycles].sort((a, b) => b.starts_on.localeCompare(a.starts_on)).map((x) => ({ value: x.id, label: cycleOf(x.ends_on) }))]} />
      <Picker label={t('Status')} value={state} onChange={setState} options={[{ value: '', label: t('adv.allStates') }, ...Object.entries(STATES).map(([k, v]) => ({ value: k, label: t(v) }))]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <StatTile label={t('adv.total')} value={egp(sum(rows, 'amount'))} sub={t('adv.count', { count: rows.length })} />
        <StatTile label={t('adv.deducted')} value={egp(sum(active, 'deducted'))} />
        <StatTile label={t('adv.pending')} value={egp(sum(waiting, 'remaining'))} />
        <StatTile label={t('adv.carried')} value={egp(sum(carried, 'remaining'))} />
      </View>
      {!rows.length && !query.isPending ? <Empty icon="wallet" title={t('adv.noMatch')} /> : rows.map((a) => (
        <Card key={a.id}>
          <HRow style={{ justifyContent: 'space-between' }}>
            <Pressable onPress={() => router.push(`/payroll?employee=${a.employee_id}` as Href)}><Txt v="bodyBold" color={c.blue}>{a.person_name}</Txt></Pressable>
            <State value={a.state} />
          </HRow>
          <Txt v="h3">{egp(a.amount)}</Txt>
          <Txt v="small">{t('Date')}: {date(a.given_on)}</Txt>
          <Txt v="small">{t('adv.cycle')}: {cycleOf(a.repay_ends_on)}</Txt>
          <Txt v="small">{t('adv.soFar')}: {egp(a.deducted)}</Txt>
          <Txt v="xs" color={c.inkMuted}>{t('adv.by')}: {a.recorded_by}</Txt>
          <AdvanceTransfer advance={a} />
        </Card>
      ))}
    </Screen>
  );
}
