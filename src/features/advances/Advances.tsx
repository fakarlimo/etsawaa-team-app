import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { command, errorText, rpc, useRows } from '../../portal/lib/api';
import { dateText, money, today, type Row } from '../../portal/lib/domain';
import { advanceStates } from '../../portal/lib/advances';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Bone, Button, Card, Empty, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Field, ToggleRow } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { Sheet, toast } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { MethodCard, usePayoutMethods } from '../profile/parts';
import { PaymentReceipt, ReceiptPick, receiptPath, removeReceipt, uploadReceipt, type PickedFile } from '../payout/receipts';
import { useAwayToday } from '../../features/staff/SuspendedToggle';

// The website shows this whole area in Arabic only; the app keeps the same words.
const egp = (v: unknown) => money(Number(v || 0), 'EGP', 'ar');
const date = (v: string) => dateText(v, 'ar');
const shift = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function useAdvances(employee?: string | null, cycle?: string | null) {
  return useQuery({ queryKey: ['advances', employee, cycle], queryFn: () => rpc<Row[]>('advances_list', { p_employee: employee || null, p_cycle: cycle || null }) });
}
function useLimit(employee: string, cycle?: string, enabled = true) {
  return useQuery({ queryKey: ['advance-limit', employee, cycle], queryFn: () => rpc<Row>('advance_limit', { p_employee: employee, p_cycle: cycle }), enabled: enabled && !!employee && !!cycle });
}
function State({ value }: { value: string }) {
  return <Tag text={advanceStates[value] ?? value} tone={value === 'done' ? 'ok' : value === 'cancelled' ? 'gray' : value === 'partly' ? 'blue' : 'warn'} />;
}

export function AdvanceSheet({ employee, onClose }: { employee: Row; onClose: () => void }) {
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
      saved = true; await cache.invalidateQueries(); toast('حُفظت السلفة'); onClose();
    } catch (e) {
      if (uploaded && !saved) { try { await removeReceipt(path); } catch { toast('تعذر حذف الإيصال غير المستخدم'); } }
      setError(errorText(e)); void limit.refetch();
    } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={() => { if (!busy) onClose(); }} title={`سلفة لـ ${employee.full_name}`}
      footer={<HRow style={{ flex: 1 }}><Button title="حفظ السلفة" style={{ flex: 1 }} disabled={!ok} onPress={() => void save()} /><Button kind="ghost" title="إلغاء" disabled={busy} onPress={onClose} /></HRow>}>
      {limit.data ? <Card>
        <Txt v="small" color={c.inkMuted}>الحد المتاح للسلفة</Txt>
        <Txt v="h2">{egp(limit.data.available)}</Txt>
        {limit.data.pay_mode === 'commission' ? <><Txt v="small">التجار المقبولون في الدورة الحالية: {limit.data.approved_merchants} × {egp(limit.data.commission)} = {egp(limit.data.earned_so_far)}</Txt><Txt v="small">يزداد الحد مع قبول تجار جدد.</Txt></> : <Txt v="small">المرتب {egp(limit.data.base_salary)}</Txt>}
        <Txt v="small">سلف لم تُخصم بعد: {egp(limit.data.outstanding)}</Txt>
      </Card> : <Bone style={{ height: 110, borderRadius: 20 }} />}
      <Field label="قيمة السلفة" required keyboardType="decimal-pad" value={amount} onChangeText={setAmount} editable={!busy} error={over ? 'قيمة السلفة تتجاوز الحد المتاح.' : undefined} />
      <Txt v="bodyBold">تُخصم من</Txt>
      {(choices.data ?? []).map((cy, i) => (
        <Pressable key={cy.id} disabled={busy} onPress={() => setChoice(i)} style={{ padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: choice === i ? c.brand : c.line, gap: 2 }}>
          <Txt v="bodyBold">{i === 0 ? 'الدورة الحالية' : 'الدورة القادمة'}</Txt>
          <Txt v="small">{date(cy.starts_on)} – {date(cy.ends_on)}</Txt>
          <Txt v="xs" color={c.inkMuted}>موعد الصرف: {date(cy.salary_due_on)}</Txt>
        </Pressable>
      ))}
      {locked ? <Txt v="small" color={c.brand}>اعتُمد مرتب هذه الدورة. اختر الدورة القادمة.</Txt> : null}
      <Field label="السبب (اختياري)" multiline maxLength={300} value={reason} onChangeText={setReason} editable={!busy} />
      <ToggleRow label="حوّلها الآن على وسيلة الموظف" value={transfer} onChange={setTransfer} />
      {transfer ? <>
        {methods.isPending ? <Bone style={{ height: 90, borderRadius: 20 }} /> : primary ? <MethodCard method={primary} copy /> : <Txt v="small" color={c.brand}>لم يضف الموظف وسيلة استلام أساسية.</Txt>}
        <Txt v="bodyBold">إيصال التحويل (مطلوب)</Txt>
        <ReceiptPick file={file} onChange={setFile} disabled={busy} />
      </> : null}
      {limit.data?.pay_mode === 'commission' ? <Txt v="small" color="#B45309">إذا انخفضت العمولة فلن يتجاوز الخصم المستحق الفعلي. مثال: سلفة 500 ج.م وعمولة 300 ج.م؛ يُخصم 300 ج.م ويُرحّل 200 ج.م للدورة القادمة.</Txt> : null}
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
    </Sheet>
  );
}

function AdvanceAction({ advance, action, onClose }: { advance: Row; action: 'cancel' | 'receipt'; onClose: () => void }) {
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
      saved = true; await cache.invalidateQueries(); toast('حُفظت التغييرات'); onClose();
    } catch (e) { if (uploaded && !saved) { try { await removeReceipt(path); } catch { toast('تعذر حذف الإيصال غير المستخدم'); } } setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={() => { if (!busy) onClose(); }} title={action === 'cancel' ? 'إلغاء السلفة' : 'إضافة إيصال السلفة'}
      footer={<HRow style={{ flex: 1 }}><Button title="حفظ" style={{ flex: 1 }} disabled={busy || (action === 'cancel' ? !reason.trim() : !file)} onPress={() => void save()} /><Button kind="ghost" title="رجوع" disabled={busy} onPress={onClose} /></HRow>}>
      <Txt v="body">{advance.person_name} · {egp(advance.amount)}</Txt>
      {action === 'cancel' ? <Field label="سبب الإلغاء" required multiline maxLength={300} value={reason} onChangeText={setReason} editable={!busy} /> : <ReceiptPick file={file} onChange={setFile} disabled={busy} />}
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
    </Sheet>
  );
}

function AdvanceTransfer({ advance }: { advance: Row }) {
  return advance.receipt_path ? <PaymentReceipt payment={advance} /> : <Txt v="small">{advance.payout_snapshot ? '—' : 'نقدًا'}</Txt>;
}

export function AdvancesCard({ employeeId, cycle, data, personal = false, enabled = true }: { employeeId: string; cycle: Row; data?: Row; personal?: boolean; enabled?: boolean }) {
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
      <HRow gap={8}><Icon name="wallet" size={19} color={c.brand} /><Txt v="h3">{personal ? 'سلفي' : 'السلف'}</Txt></HRow>
      {query.isPending ? <Bone style={{ height: 80, borderRadius: 16 }} /> : <>
        <HRow gap={8} style={{ flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 100 }}><Txt v="xs" color={c.inkMuted}>{personal ? 'تُخصم من مرتب هذه الدورة' : 'تُخصم في هذه الدورة'}</Txt><Txt v="bodyBold">{egp(due)}</Txt></View>
          {!personal ? <>
            <View style={{ flex: 1, minWidth: 100 }}><Txt v="xs" color={c.inkMuted}>مؤجلة للدورة القادمة</Txt><Txt v="bodyBold">{egp(future)}</Txt></View>
            <View style={{ flex: 1, minWidth: 100 }}><Txt v="xs" color={c.inkMuted}>الحد المتاح الآن</Txt><Txt v="bodyBold">{limit.isPending ? '…' : egp(limit.data?.available)}</Txt></View>
          </> : null}
        </HRow>
        {!rows.length ? <Txt v="small" color={c.inkMuted}>لا توجد سلف مسجلة</Txt> : (personal ? rows : rows.slice(0, 5)).map((a) => (
          <View key={a.id} style={{ gap: 3, paddingTop: 8, borderTopWidth: 1, borderColor: c.line }}>
            <HRow style={{ justifyContent: 'space-between' }}><Txt v="bodyBold" style={{ fontFamily: font.bold }}>{egp(a.amount)}</Txt><State value={a.state} /><Txt v="xs" color={c.inkMuted}>{date(a.given_on)}</Txt></HRow>
            <Txt v="small">دورة الخصم: {date(a.repay_starts_on)} – {date(a.repay_ends_on)}</Txt>
            <Txt v="xs" color={c.inkMuted}>سجّلها: {a.recorded_by}{a.reason ? ` · ${a.reason}` : ''}</Txt>
            <AdvanceTransfer advance={a} />
            {admin ? <HRow gap={6}>
              {a.status === 'active' && Number(a.deducted) === 0 ? <Button small kind="ghost" title="إلغاء السلفة" onPress={() => setAction({ row: a, kind: 'cancel' })} /> : null}
              {!a.receipt_path ? <Button small kind="ghost" title="إضافة إيصال" onPress={() => setAction({ row: a, kind: 'receipt' })} /> : null}
            </HRow> : null}
          </View>
        ))}
        {!personal && admin ? <Button small kind="soft" title="سجل السلف الكامل" onPress={() => router.push(`/advances?employee=${employeeId}` as Href)} /> : null}
      </>}
      {action ? <AdvanceAction advance={action.row} action={action.kind} onClose={() => setAction(null)} /> : null}
    </Card>
  );
}

export function AdvancesPage({ initialEmployee = '' }: { initialEmployee?: string }) {
  const awayToday = useAwayToday();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const [employee, setEmployee] = useState(initialEmployee);
  const [cycle, setCycle] = useState('');
  const [state, setState] = useState('');
  const query = useAdvances(employee, cycle);
  const profiles = useRows('profiles').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  if (profile?.role !== 'administrator') return <Screen title="سجل السلف"><Empty icon="lock" title="Not available" /></Screen>;
  const rows = (query.data ?? []).filter((a) => !state || a.state === state);
  const active = rows.filter((a) => a.status === 'active');
  const carried = active.filter((a) => Number(a.remaining) > 0 && (a.state === 'partly' || a.repay_ends_on < today()));
  const waiting = active.filter((a) => a.state === 'pending' && !carried.some((x) => x.id === a.id));
  const sum = (items: Row[], key: string) => items.reduce((n, a) => n + Number(a[key]), 0);
  const stat = (l: string, v: string, sub?: string) => <View style={{ width: '48%', backgroundColor: c.card, borderRadius: 18, padding: 12, gap: 2 }}><Txt v="xs" color={c.inkMuted}>{l}</Txt><Txt v="h3">{v}</Txt>{sub ? <Txt v="xs" color={c.inkMuted}>{sub}</Txt> : null}</View>;
  return (
    <Screen title="سجل السلف" loading={query.isPending} onRefresh={() => void query.refetch()}>
      <Picker label="الشخص" value={employee} onChange={setEmployee} options={[{ value: '', label: 'الجميع' }, ...profiles.filter((p) => !awayToday(p) || p.id === employee || (query.data ?? []).some((a) => a.employee_id === p.id)).map((p) => ({ value: p.id, label: p.full_name }))]} />
      <Picker label="الدورة" value={cycle} onChange={setCycle} options={[{ value: '', label: 'كل الدورات' }, ...[...cycles].sort((a, b) => b.starts_on.localeCompare(a.starts_on)).map((x) => ({ value: x.id, label: `${date(x.starts_on)} – ${date(x.ends_on)}` }))]} />
      <Picker label="الحالة" value={state} onChange={setState} options={[{ value: '', label: 'كل الحالات' }, ...Object.entries(advanceStates).map(([k, v]) => ({ value: k, label: v }))]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {stat('إجمالي السلف', egp(sum(rows, 'amount')), `${rows.length} سلفة`)}
        {stat('خُصمت', egp(sum(active, 'deducted')))}
        {stat('في انتظار الخصم', egp(sum(waiting, 'remaining')))}
        {stat('رُحّلت لدورة لاحقة', egp(sum(carried, 'remaining')))}
      </View>
      {!rows.length && !query.isPending ? <Empty icon="wallet" title="لا توجد سلف تطابق الفلاتر" /> : rows.map((a) => (
        <Card key={a.id}>
          <HRow style={{ justifyContent: 'space-between' }}>
            <Pressable onPress={() => router.push(`/payroll?employee=${a.employee_id}` as Href)}><Txt v="bodyBold" color={c.blue}>{a.person_name}</Txt></Pressable>
            <State value={a.state} />
          </HRow>
          <Txt v="h3">{egp(a.amount)}</Txt>
          <Txt v="small">التاريخ: {date(a.given_on)}</Txt>
          <Txt v="small">دورة الخصم: {date(a.repay_starts_on)} – {date(a.repay_ends_on)}</Txt>
          <Txt v="small">خُصم حتى الآن: {egp(a.deducted)}</Txt>
          <Txt v="xs" color={c.inkMuted}>سجّلها: {a.recorded_by}</Txt>
          <AdvanceTransfer advance={a} />
        </Card>
      ))}
    </Screen>
  );
}
