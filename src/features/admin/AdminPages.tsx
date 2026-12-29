import { SourceLabel } from '../../ui/SourceIcon';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, serverCommand, useCommand, useDirectory, useRatingMutation, useRows } from '../../portal/lib/api';
import { businessSchema, cycleFor, dateText, isAdminRole, money, teamName, today, type Role, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { monetaryBand, ratingCeiling, validRatingSettings, type RatingBand, type RatingSettings } from '../../portal/lib/ratings';
import { useRatingSettings } from '../../portal/features/ratings/useRatings';
import { useStaffCommand, useStaffGrowth } from '../../portal/features/staff/StaffGrowthApi';
import { randomUUID } from 'expo-crypto';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Bone, Button, Card, Empty, Icon, Row as HRow, Section, Tag, Txt } from '../../ui/primitives';
import { CheckCircle, Fab, Field, KV, ToggleRow } from '../../ui/controls';
import { Badge, DataCards, type Column } from '../../ui/data';
import { DateField } from '../../ui/DateField';
import { Picker } from '../../ui/Picker';
import { Sheet, toast } from '../../ui/Overlays';
import { FormSheet, InlineForm } from '../../ui/RecordForm';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { confirmAction } from '../../ui/confirm';
import { LevelBadge } from '../profile/parts';
import { useJobTitles } from './People';
import { useAwayToday } from '../../features/staff/SuspendedToggle';

/* ---------------------------------------------------------------- Reports */

export function ReportsPage() {
  const { t, i18n } = useTranslation();
  const awayToday = useAwayToday();
  const profile = useSession((s) => s.profile);
  const businessQ = useRows('business_records');
  const business = businessQ.data ?? [];
  const people = useDirectory().data ?? [];
  const teams = useRows('teams').data ?? [];
  const members = useRows('team_memberships').data ?? [];
  const attendance = useRows('attendance_records').data ?? [];
  const statements = useRows('statements').data ?? [];
  const appointments = useRows('appointments').data ?? [];
  const outcomes = useRows('appointment_outcomes').data ?? [];
  const offers = useRows('shipping_offers').data ?? [];
  const products = useRows('packaging_products').data ?? [];
  const obligations = useRows('financial_obligations').data ?? [];
  const payments = useRows('payments').data ?? [];
  const subscriptions = useRows('subscriptions').data ?? [];
  const [report, setReport] = useState('Merchant acquisition');
  const [from, setFrom] = useState(cycleFor(today()).starts_on);
  const [to, setTo] = useState(today());
  const [employee, setEmployee] = useState('');
  const [team, setTeam] = useState('');
  const [status, setStatus] = useState('');
  const [drill, setDrill] = useState<Row[] | null>(null);
  const reports = ['Merchant acquisition', 'Source performance', 'Category performance', 'Geographic coverage', 'Employee performance', 'Team performance', 'Appointment performance', 'Attendance report', 'Payroll report', 'Incentives report', 'Shipping report', 'Packaging report', ...(isAdminRole(profile?.role) ? ['Financial report', 'Subscription report'] : [])];
  const scoped = (id: string) => !employee || id === employee;
  const scopedTeam = (id: string) => !team || members.some((m) => m.team_id === team && m.employee_id === id && !m.ended_on);
  const inRange = (v: string) => !!v && (!from || v.slice(0, 10) >= from) && (!to || v.slice(0, 10) <= to);
  const d = (v?: string) => (v ? dateText(v, i18n.language) : '—');
  let rows: Row[] = [];
  let columns: Column[] = [];
  const merchant = business.filter((b) => b.kind === 'merchant' && scoped(b.owner_id) && scopedTeam(b.owner_id) && inRange(b.added_on || b.created_at) && (!status || b.status === status));
  const bcols: Column[] = [
    { key: 'name', label: 'Name' }, { key: 'owner', label: 'Employee' }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
    { key: 'source', label: 'Source', render: (r) => <SourceLabel name={r.source} text={r.source ? t(r.source) : undefined} /> }, { key: 'category', label: 'Category', render: (r) => (r.category ? t(r.category) : '—') },
    { key: 'governorate', label: 'Governorate', render: (r) => (r.governorate ? t(r.governorate) : '—') }, { key: 'added_on', label: 'Added on', render: (r) => d(r.added_on) },
  ];
  if (report === 'Merchant acquisition') { rows = merchant.map((b) => ({ ...b, owner: people.find((p) => p.id === b.owner_id)?.full_name })); columns = bcols; }
  else if (['Source performance', 'Category performance', 'Geographic coverage', 'Employee performance', 'Team performance'].includes(report)) {
    const key = report === 'Source performance' ? 'source' : report === 'Category performance' ? 'category' : report === 'Geographic coverage' ? 'governorate' : report === 'Employee performance' ? 'owner_id' : 'team_id';
    const groups = new Map<string, Row[]>();
    for (const b of merchant) {
      const g = key === 'team_id' ? members.find((m) => m.employee_id === b.owner_id && !m.ended_on)?.team_id || '' : b[key] || '';
      groups.set(g, [...(groups.get(g) ?? []), b]);
    }
    rows = [...groups].map(([id, records]) => ({
      id: id || '-', records, total: records.length,
      name: key === 'owner_id' ? people.find((p) => p.id === id)?.full_name : key === 'team_id' ? teamName(teams.find((p) => p.id === id)) || '—' : id ? t(id) : '—',
      onboarded: records.filter((b) => b.status === 'onboarded').length, rejected: records.filter((b) => b.status === 'rejected').length,
      conversion: `${Math.round((records.filter((b) => b.status === 'onboarded').length / records.length) * 100)}%`,
    }));
    columns = [{ key: 'name', label: 'Name' }, { key: 'total', label: 'Total merchants' }, { key: 'onboarded', label: 'Onboarded' }, { key: 'rejected', label: 'Rejected' }, { key: 'conversion', label: 'Achievement' }];
  } else if (report === 'Appointment performance') {
    rows = appointments.filter((a) => scoped(a.employee_id) && scopedTeam(a.employee_id) && inRange(a.starts_at)).map((a) => ({ ...a, name: business.find((b) => b.id === a.business_id)?.name, employee: people.find((p) => p.id === a.employee_id)?.full_name, outcome: outcomes.find((o) => o.appointment_id === a.id)?.outcome || '' }));
    columns = [{ key: 'name', label: 'Name' }, { key: 'employee', label: 'Employee' }, { key: 'starts_at', label: 'Starts at', render: (r) => dateText(r.starts_at, i18n.language, true) }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> }, { key: 'outcome', label: 'Outcome', render: (r) => (r.outcome ? t(label(r.outcome)) : '—') }];
  } else if (report === 'Attendance report') {
    rows = attendance.filter((a) => scoped(a.employee_id) && scopedTeam(a.employee_id) && inRange(a.day)).map((a) => ({ ...a, name: people.find((p) => p.id === a.employee_id)?.full_name }));
    columns = [{ key: 'name', label: 'Employee' }, { key: 'day', label: 'Date', render: (r) => d(r.day) }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> }, { key: 'note', label: 'Notes' }];
  } else if (['Payroll report', 'Incentives report'].includes(report)) {
    rows = statements.filter((s) => s.kind === (report === 'Payroll report' ? 'payroll' : 'incentive') && scoped(s.employee_id) && scopedTeam(s.employee_id) && inRange(s.snapshot?.starts_on)).map((s) => ({ ...s, name: people.find((p) => p.id === s.employee_id)?.full_name }));
    columns = [{ key: 'name', label: 'Employee' }, { key: 'amount', label: 'Amount', render: (r) => money(r.amount, 'EGP', i18n.language) }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> }, { key: 'approved_at', label: 'Date', render: (r) => d(r.approved_at) }];
  } else if (report === 'Shipping report') {
    rows = offers.filter((o) => inRange(o.effective_on) && business.some((b) => b.id === o.business_id && scoped(b.owner_id) && scopedTeam(b.owner_id))).map((o) => ({ ...o, name: business.find((b) => b.id === o.business_id)?.name }));
    columns = [{ key: 'name', label: 'Name' }, { key: 'price', label: 'Price' }, { key: 'min_orders', label: 'Minimum orders' }, { key: 'effective_on', label: 'Effective on', render: (r) => d(r.effective_on) }, { key: 'notes', label: 'Notes' }];
  } else if (report === 'Packaging report') {
    rows = products.filter((p) => business.some((b) => b.id === p.business_id && scoped(b.owner_id) && scopedTeam(b.owner_id))).map((p) => ({ ...p, supplier: business.find((b) => b.id === p.business_id)?.name }));
    columns = [{ key: 'name', label: 'Name' }, { key: 'supplier', label: 'Supplier name' }, { key: 'unit', label: 'Unit' }, { key: 'dimensions', label: 'Dimensions' }, { key: 'material', label: 'Material' }];
  } else if (report === 'Financial report') {
    rows = obligations.filter((o) => !o.voided && inRange(o.due_on)).map((o) => ({ ...o, name: o.label, paid_on: payments.find((p) => p.obligation_id === o.id)?.paid_on, status: payments.some((p) => p.obligation_id === o.id) ? 'paid' : 'pending' }));
    columns = [{ key: 'name', label: 'Name' }, { key: 'source_kind', label: 'Type', render: (r) => t(label(r.source_kind)) }, { key: 'amount', label: 'Amount', render: (r) => money(r.amount, r.currency, i18n.language) }, { key: 'due_on', label: 'Due date', render: (r) => d(r.due_on) }, { key: 'paid_on', label: 'Paid on', render: (r) => d(r.paid_on) }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> }];
  } else {
    rows = subscriptions.filter((s) => inRange(s.renews_on));
    columns = [{ key: 'name', label: 'Name' }, { key: 'provider', label: 'Provider' }, { key: 'amount', label: 'Amount', render: (r) => money(r.amount, r.currency, i18n.language) }, { key: 'renews_on', label: 'Renews on', render: (r) => d(r.renews_on) }];
  }
  if (status) rows = rows.filter((r) => !r.status || r.status === status);
  const all = { value: '', label: t('All') };
  return (
    <Screen title={t('Reports')} loading={businessQ.isPending} onRefresh={() => void businessQ.refetch()}>
      <Card>
        <Picker label={t('Reports')} value={report} onChange={setReport} options={reports.map((v) => ({ value: v, label: t(v) }))} />
        <HRow gap={8}>
          <View style={{ flex: 1 }}><DateField label={t('From')} value={from} clearable onChange={setFrom} /></View>
          <View style={{ flex: 1 }}><DateField label={t('To')} value={to} min={from || undefined} clearable onChange={setTo} /></View>
        </HRow>
        <Picker label={t('Employee')} value={employee} onChange={setEmployee} options={[all, ...people.filter((p) => !awayToday(p) || p.id === employee).map((p) => ({ value: p.id, label: p.full_name }))]} />
        {teams.length ? <Picker label={t('Teams')} value={team} onChange={setTeam} options={[all, ...teams.map((p) => ({ value: p.id, label: teamName(p) }))]} /> : null}
        <Picker label={t('Status')} value={status} onChange={setStatus} options={[all, ...['lead', 'awaiting_response', 'initial_approval', 'onboarded', 'rejected', 'present', 'absent', 'paid_leave', 'unpaid_leave', 'approved', 'paid', 'pending', 'scheduled', 'resolved'].map((v) => ({ value: v, label: t(label(v)) }))]} />
      </Card>
      <Txt v="h3">{t(report)} · {rows.length}</Txt>
      <DataCards rows={rows} columns={columns} onRow={rows.some((r) => r.records) ? (r) => setDrill(r.records) : undefined} />
      <Sheet visible={!!drill} onClose={() => setDrill(null)} title={t('Related records')}>
        <DataCards rows={(drill ?? []).map((b) => ({ ...b, owner: people.find((p) => p.id === b.owner_id)?.full_name }))} columns={bcols} onRow={(r) => { setDrill(null); router.push(`/merchants/${r.id}` as Href); }} />
      </Sheet>
    </Screen>
  );
}

/* ---------------------------------------------------------------- Settings */

function Panel({ title, children, action }: { title?: string; children: React.ReactNode; action?: React.ReactNode }) {
  const { t } = useTranslation();
  return <Card style={{ gap: 10 }}>{title || action ? <HRow style={{ justifyContent: 'space-between' }}>{title ? <Txt v="h3" style={{ flex: 1 }}>{t(title)}</Txt> : null}{action}</HRow> : null}{children}</Card>;
}

function DefaultCompensationForm() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const rules = useRows('compensation_rules');
  const mutation = useCommand();
  if (rules.isPending) return <Bone style={{ height: 300, borderRadius: 20 }} />;
  const rule = [...(rules.data ?? [])].filter((r) => !r.employee_id).sort((a, b) => b.effective_on.localeCompare(a.effective_on))[0];
  return (
    <Panel title="Salary rules">
      <Txt v="small" color={c.inkMuted}>{t('All future unapproved cycles use the new defaults unless an individual rule applies.')}</Txt>
      <InlineForm key={rule?.id || 'default'} fields={[
        { name: 'commission', label: 'Default commission per approved merchant', type: 'number', help: 'Filled in automatically when you move a person to commission. You can change it for each person.' },
        { name: 'effective_on', label: 'Effective from cycle', type: 'date', required: true },
        { name: 'base_salary', label: 'Base salary', type: 'number', required: true },
        { name: 'target', label: 'Target', type: 'number', required: true },
        { name: 'reward', label: 'Reward per extra merchant', type: 'number', required: true },
      ]} initial={{ commission: rule?.commission ?? 0, base_salary: rule?.base_salary ?? 3000, target: rule?.target ?? 80, reward: rule?.reward ?? 100, effective_on: cycleFor(today()).starts_on }}
        onSubmit={(v) => mutation.mutateAsync({ action: 'save_default_compensation', payload: v })} />
    </Panel>
  );
}

const outcomeLabels = { none: 'No deduction', penalty: 'Salary deduction', commission: 'Suggested: move to commission', bonus: 'Bonus' } as const;

function RatingSettingsPanel() {
  const { settings, query } = useRatingSettings();
  return query.isPending ? <Bone style={{ height: 300, borderRadius: 20 }} /> : <RatingSettingsForm key={JSON.stringify(settings)} initial={settings} />;
}
function RatingSettingsForm({ initial }: { initial: RatingSettings }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const mutation = useRatingMutation();
  const set = (key: keyof RatingSettings, v: unknown) => setValue((s) => ({ ...s, [key]: v }));
  const band = (i: number, u: Partial<RatingBand>) => set('bands', value.bands.map((b, j) => (j === i ? { ...b, ...u } : b)));
  const ceiling = ratingCeiling(value);
  const sorted = value.bands.map((b, index) => ({ ...b, index })).sort((a, b) => b.min - a.min);
  const fmt = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const pct = (n: number) => `${fmt.format(n)}%`;
  const tone = (o: string) => (o === 'bonus' ? c.ok : o === 'penalty' ? c.brand : o === 'commission' ? c.warn : c.inkMuted);
  const addBand = (outcome: 'bonus' | 'penalty') => {
    const minimum = outcome === 'bonus' ? 100 : 0;
    const gaps = [...new Set([...sorted.map((b) => b.min), minimum, ceiling])].filter((m) => m >= minimum && m <= ceiling).sort((a, b) => a - b);
    let min = outcome === 'bonus' && !sorted.some((b) => b.min === minimum) ? minimum : undefined;
    if (min === undefined) {
      const widest = gaps.slice(1).reduce<{ lower: number; width: number }>((g, upper, i) => (upper - gaps[i] > g.width ? { lower: gaps[i], width: upper - gaps[i] } : g), { lower: minimum, width: 0 });
      min = widest.width > 0 ? widest.lower + widest.width / 2 : minimum;
    }
    set('bands', [...value.bands, { min, outcome }]);
  };
  const ascending = [...sorted].reverse().filter((b, i, r) => b.min >= 0 && b.min <= ceiling && b.min !== r[i + 1]?.min);
  const num = (s: string) => Number(s.replace(/[٠-٩]/g, (x) => String(x.charCodeAt(0) - 0x660)));
  return (
    <Panel title="Daily rating rules">
      <Field label={t('Full score for a normal day')} help={t('A person who fully completes their task gets this score.')} keyboardType="number-pad" value={String(value.normal_max)} onChangeText={(v) => set('normal_max', num(v))} />
      <Field label={t('Highest score above target')} help={t('For days when the person did more than required.')} keyboardType="number-pad" value={String(value.over_max)} onChangeText={(v) => set('over_max', num(v))} />
      {Number.isFinite(ceiling) && ceiling >= 100 ? <View style={{ gap: 6 }}>
        <Txt v="bodyBold">{t('Result map')}</Txt>
        <Txt v="xs" color={c.inkMuted}>{t('Maximum rating: {{ceiling}}', { ceiling: pct(ceiling) })}</Txt>
        <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden' }}>
          {ascending.map((b, i) => { const end = ascending[i + 1]?.min ?? ceiling; return end > b.min ? <View key={b.min} style={{ flex: end - b.min, backgroundColor: tone(b.outcome) }} /> : null; })}
        </View>
        {ascending.map((b, i) => { const end = ascending[i + 1]?.min ?? ceiling; return (
          <HRow key={b.min} gap={8}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tone(b.outcome) }} />
            <Txt v="small" style={{ flex: 1 }}>{b.min === end ? pct(b.min) : t('{{minimum}} to {{maximum}}', { minimum: pct(b.min), maximum: pct(end) })}</Txt>
            <Txt v="small" style={{ fontFamily: font.bold }}>{b.amount && monetaryBand(b.outcome) ? `${b.outcome === 'bonus' ? '+' : '−'}${fmt.format(b.amount)}` : t(b.outcome === 'commission' ? 'Commission' : outcomeLabels[b.outcome])}</Txt></HRow>
        ); })}
      </View> : null}
      <Txt v="bodyBold">{t('Rating bands')}</Txt>
      {sorted.map((b) => (
        <View key={b.index} style={{ borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 10, gap: 6, borderStartWidth: 4, borderStartColor: tone(b.outcome) }}>
          <HRow gap={8}>
            <View style={{ flex: 1 }}><Field label={`${t('Minimum cycle rating')} (%)`} keyboardType="decimal-pad" value={String(b.min)} onChangeText={(v) => band(b.index, { min: num(v) })} /></View>
            <Pressable hitSlop={8} accessibilityLabel={t('Remove band')} onPress={() => set('bands', value.bands.filter((_, i) => i !== b.index))}><Icon name="trash-2" size={18} color={c.brand} /></Pressable>
          </HRow>
          <Picker label={t('Result')} value={b.outcome} onChange={(o) => band(b.index, { outcome: o as RatingBand['outcome'], amount: o === b.outcome ? b.amount : undefined })} options={Object.entries(outcomeLabels).map(([k, v]) => ({ value: k, label: t(v) }))} />
          {monetaryBand(b.outcome) ? <Field label={t('Amount')} keyboardType="decimal-pad" value={b.amount == null ? '' : String(b.amount)} onChangeText={(v) => band(b.index, { amount: v === '' ? undefined : num(v) })} /> : null}
        </View>
      ))}
      <HRow gap={8}>
        <Button small kind="soft" icon="plus" title={t('Add bonus band')} style={{ flex: 1 }} onPress={() => addBand('bonus')} />
        <Button small kind="soft" icon="plus" title={t('Add deduction band')} style={{ flex: 1 }} onPress={() => addBand('penalty')} />
      </HRow>
      <Txt v="xs" color={c.inkMuted}>{t('Bonus bands start at 100% or higher, up to the maximum rating. At cycle end, bonuses are sent for approval and then added to incentives.')}</Txt>
      <Txt v="bodyBold">{t('Showing the cycle rating above 100%')}</Txt>
      {([[true, 'Show the real number', 'A person who did extra sees 104% or 120% as it is.'], [false, 'Stop at 100% with an "above target" mark', 'The number never goes above 100%, and a green mark appears next to it.']] as const).map(([v, title, help]) => (
        <Pressable key={String(v)} onPress={() => set('show_over_100', v)}><HRow gap={10} style={{ alignItems: 'flex-start' }}><CheckCircle on={value.show_over_100 === v} /><View style={{ flex: 1 }}><Txt v="bodyBold">{t(title)}</Txt><Txt v="xs" color={c.inkMuted}>{t(help)}</Txt></View></HRow></Pressable>
      ))}
      <Txt v="xs" color={c.inkMuted}>{t('This choice affects display only. Deductions and bonuses use the calculated rating.')}</Txt>
      <Txt v="bodyBold">{t('Commission employees')}</Txt>
      <ToggleRow label={t('Commission employees record attendance')} value={!!value.commission_attendance} onChange={(v) => set('commission_attendance', v)} />
      <ToggleRow label={t('Commission employees are rated daily')} value={!!value.commission_rated} onChange={(v) => set('commission_rated', v)} />
      <Txt v="xs" color={c.inkMuted}>{t('Penalties of commission employees are deducted from their commission.')}</Txt>
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
      <Button title={t('Save')} disabled={mutation.isPending} onPress={async () => {
        setError('');
        const s = { ...value, bands: sorted.map(({ min, outcome, amount }) => ({ min, outcome, amount })) };
        if (!validRatingSettings(s)) { setError(t('Use unique thresholds within the rating range and enter a positive amount for each bonus or deduction.')); return; }
        try { await mutation.mutateAsync({ name: 'save_rating_settings', args: { p: s } }); } catch (e) { setError(errorText(e)); }
      }} />
    </Panel>
  );
}

function LevelSettings() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const q = useStaffGrowth(profile?.id);
  const mutation = useStaffCommand();
  if (q.isPending) return <Bone style={{ height: 120, borderRadius: 20 }} />;
  const maxLevel = q.data?.max_level;
  return (
    <Panel title="Levels" action={<LevelBadge level={maxLevel} />}>
      <Txt v="small" color={c.inkMuted}>{t('Employees move up one level for each full year of paid service.')}</Txt>
      <Button kind="soft" icon="plus" title={t('Add next level')} disabled={mutation.isPending || !maxLevel} onPress={() => mutation.mutate({ action: 'add_level', payload: { max_level: maxLevel }, key: randomUUID() })} />
    </Panel>
  );
}

function JobTitlesPanel() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const titles = useJobTitles();
  const command = useCommand();
  const [editing, setEditing] = useState<Row | true | null>(null);
  const current = editing === true ? null : editing;
  return (
    <Panel title="Job titles" action={<Button small kind="soft" icon="plus" title={t('Add job title')} onPress={() => setEditing(true)} />}>
      <DataCards rows={titles.data ?? []} loading={titles.isPending} error={titles.isError} retry={() => void titles.refetch()} columns={[
        { key: 'name', label: 'Title name' }, { key: 'people', label: 'People with this title', render: (r) => String(Number(r.people || 0)) },
        { key: 'actions', label: 'Actions', render: (r) => <HRow gap={6}>
          <Button small kind="ghost" icon="pencil" title={t('Edit')} onPress={() => setEditing(r)} />
          <Button small kind="ghost" icon="trash-2" title={t('Delete')} disabled={command.isPending} onPress={async () => {
            if (!(await confirmAction({ title: 'Delete {{name}}?', values: { name: r.name }, danger: true, confirmLabel: 'Delete' }))) return;
            try { await command.mutateAsync({ action: 'delete_job_title', payload: { id: r.id } }); void titles.refetch(); } catch (e) { toast(errorText(e)); }
          }} />
        </HRow> },
      ]} />
      <Txt v="xs" color={c.inkMuted}>{t('Deleting a title is refused while people still hold it. Move them to another title first.')}</Txt>
      <FormSheet visible={!!editing} onClose={() => setEditing(null)} title={current ? 'Job title' : 'Add job title'} submitLabel={current ? 'Save' : 'Add job title'} initial={{ name: current?.name || '' }}
        fields={[{ name: 'name', label: 'Title name', required: true }]}
        onSubmit={async (v) => { await command.mutateAsync({ action: 'save_job_title', payload: { ...(current ? { id: current.id } : {}), name: String(v.name).trim() } }); void titles.refetch(); setEditing(null); }} />
    </Panel>
  );
}

const ROLES: Array<{ value: Role; label: string }> = [{ value: 'administrator', label: 'Administrator' }, { value: 'team_leader', label: 'Sales manager' }, { value: 'employee', label: 'Employee' }];
function StaffIdentitySettings() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const client = useQueryClient();
  const [draft, setDraft] = useState<Role[] | null>(null);
  const key = ['staff-identity', 'access', profile?.id];
  const access = useQuery({ queryKey: key, queryFn: () => rpc<Role[]>('staff_identity_access', {}), staleTime: 0 });
  const save = useMutation({
    mutationFn: (selected: Role[]) => rpc<Role[]>('staff_identity_access', { p_roles: selected }),
    onSuccess: (saved) => { client.setQueryData(key, saved); void client.invalidateQueries({ queryKey: ['staff-identity', 'scan'] }); setDraft(null); toast(t('Saved successfully')); },
    onError: (e) => toast(errorText(e)),
  });
  if (access.isPending) return <Bone style={{ height: 160, borderRadius: 20 }} />;
  const selected = draft ?? access.data ?? [];
  return (
    <Panel title="Staff QR access">
      <Txt v="small" color={c.inkMuted}>{t('Choose which Hug account roles can open a scanned staff card.')}</Txt>
      <Txt v="bodyBold">{t('Allowed account roles')}</Txt>
      {ROLES.map((r) => <ToggleRow key={r.value} label={t(r.label)} value={selected.includes(r.value)} onChange={(on) => setDraft(on ? [...selected, r.value] : selected.filter((x) => x !== r.value))} />)}
      <Button title={t('Save')} disabled={!draft || !draft.length || save.isPending} onPress={() => save.mutate(selected)} />
    </Panel>
  );
}

const IMPORT_COLUMNS = ['name', 'kind', 'owner_email', 'status', 'phone', 'source', 'category', 'governorate', 'address', 'store_url', 'onboarded_on', 'added_on', 'comment'];
/** Small CSV reader: quoted fields, doubled quotes, commas and new lines inside quotes. */
function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x.trim())) out.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((x) => x.trim())) out.push(row);
  return out;
}
function ImportPanel() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profiles = useRows('profiles').data ?? [];
  const [rows, setRows] = useState<Row[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const mutation = useCommand();
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'], copyToCacheDirectory: true });
    if (r.canceled) return;
    const a = r.assets[0];
    if ((a.size ?? 0) > 2097152) { setErrors([t('Import file must be smaller than 2 MB.')]); return; }
    const text = (await new File(a.uri).text()).replace(/^﻿/, '');
    const [head = [], ...body] = parseCsv(text);
    const headers = head.map((h) => h.trim());
    const issues: string[] = [];
    const normalized = body.map((cells, index) => {
      const r0: Row = Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? '']));
      const owner = profiles.find((p) => p.email.toLowerCase() === String(r0.owner_email ?? '').trim().toLowerCase() && p.role !== 'administrator');
      const value = { ...r0, kind: r0.kind || 'merchant', status: r0.status || 'lead', owner_id: owner?.id, added_on: r0.added_on || today(), historical_import: true };
      if (!owner) issues.push(`${index + 2}: ${t('Employee')}`);
      if (!businessSchema.safeParse(value).success) issues.push(`${index + 2}: ${t('Please complete the required fields.')}`);
      return value;
    });
    if (normalized.length > 500) issues.push(t('500 rows maximum'));
    setRows(normalized); setErrors(issues);
  };
  return (
    <Panel title="Import historical records">
      <Txt v="small" color={c.inkMuted}>{t('All rows are saved together. A failed row prevents the entire import.')}</Txt>
      <HRow gap={8}>
        <Button small kind="soft" icon="download" title={t('Download template')} style={{ flex: 1 }} onPress={async () => {
          const f = new File(Paths.cache, 'etsawaa-business-import.csv'); if (f.exists) f.delete(); f.create(); f.write('﻿' + IMPORT_COLUMNS.join(',') + '\n');
          await Sharing.shareAsync(f.uri, { mimeType: 'text/csv' });
        }} />
        <Button small kind="soft" icon="upload" title={t('Choose CSV file')} style={{ flex: 1 }} onPress={() => void pick()} />
      </HRow>
      {errors.length ? <Card style={{ backgroundColor: c.brandSoft }}><Txt v="bodyBold" color={c.brand}>{t('Import errors')}</Txt>{errors.slice(0, 20).map((e, i) => <Txt key={i} v="small">{e}</Txt>)}</Card> : null}
      {rows.length ? <>
        <Txt v="bodyBold">{t('Preview')} · {rows.length} {t('Rows')}</Txt>
        <DataCards rows={rows.map((r, i) => ({ ...r, id: `imp-${i}` }))} columns={[{ key: 'name', label: 'Name' }, { key: 'owner_email', label: 'Email' }, { key: 'kind', label: 'Type' }, { key: 'status', label: 'Status' }]} />
        <Button title={t('Import records')} disabled={errors.length > 0 || mutation.isPending} onPress={async () => { await mutation.mutateAsync({ action: 'import_businesses', payload: { rows } }); setRows([]); toast(t('Import completed')); }} />
      </> : null}
    </Panel>
  );
}

const EVENTS: [string, 'employee' | 'admin'][] = [
  ['Your earnings have been approved', 'employee'], ['Your payment has been recorded', 'employee'], ['Your pay was adjusted before payment', 'employee'], ['Your attendance was approved', 'employee'], ['Your bonus was approved', 'employee'],
  ['A penalty was added to your salary', 'employee'], ['Your document change request was approved', 'employee'], ['Your document change request was declined', 'employee'],
  ['Your request has been approved', 'employee'], ['Your request was declined', 'employee'], ['Your cycle rating was approved', 'employee'], ['Your pay system has changed', 'employee'],
  ['An appointment needs your outcome', 'employee'], ['A merchant eligibility decision was updated', 'employee'], ['Records were assigned to you', 'employee'], ['Records were moved to another employee', 'employee'],
  ['Merchant transfer awaiting your response', 'employee'], ['Exchange offer awaiting your response', 'employee'], ['Merchant transfer accepted', 'employee'], ['Merchant transfer closed', 'employee'],
  ['Your duplicate review has been processed', 'employee'], ['Leads are waiting for follow-up', 'employee'],
  ['A colleague tagged you in a photo', 'employee'], ['A colleague mentioned you', 'employee'], ['A colleague reacted to your photo', 'employee'], ['A colleague commented on your photo', 'employee'],
  ['A colleague reacted to your achievement', 'employee'], ['A colleague commented on your achievement', 'employee'], ['A team announcement', 'employee'],
  ['A new request needs your review', 'admin'], ['Attendance you recorded was approved', 'admin'], ['A bonus you requested was approved', 'admin'], ['A penalty you requested was approved', 'admin'],
  ['Your team request has been approved', 'admin'], ['Your attendance request was declined', 'admin'], ['Your bonus request was declined', 'admin'], ['Your penalty request was declined', 'admin'],
  ['A payment is due', 'admin'], ['Review today’s unmarked attendance', 'admin'], ['An employee was absent three days in a row', 'admin'], ['An employee is close to the target', 'admin'],
  ['An employee is far from the target at mid-cycle', 'admin'], ['Approve the cycle ratings so salaries can be fixed', 'admin'], ['The work cycle ends soon', 'admin'],
  ['Salaries were fixed automatically', 'admin'], ['Target rewards were fixed automatically', 'admin'], ['Salaries are not fixed for payment yet', 'admin'], ['Automatic fixing failed', 'admin'],
];
const CHANNELS = ['email', 'whatsapp', 'sms'] as const;
type Channels = Record<string, Partial<Record<(typeof CHANNELS)[number], boolean>>>;
type MsgStatus = { connected: boolean; webhook_configured?: boolean; webhook_url?: string; error?: string; balance?: Record<string, { remaining?: number | null; unlimited?: boolean }> };

function MessagingSettings() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const cache = useQueryClient();
  const settings = useRows('system_settings').data ?? [];
  const senders = useRows('wa_senders').data ?? [];
  const mutation = useCommand();
  const saved = (settings.find((s) => s.key === 'notification_channels')?.value || {}) as Channels;
  const [draft, setDraft] = useState<Channels | null>(null);
  const [key, setKey] = useState('');
  const [hook, setHook] = useState('');
  const [sender, setSender] = useState({ label: '', session_id: '' });
  const [busy, setBusy] = useState(false);
  const channels = draft || saved;
  const owner = profile?.role === 'administrator';
  const status = useQuery({ queryKey: ['messaging-status'], queryFn: () => serverCommand<MsgStatus>('messaging_status', {}), retry: false });
  const s = status.data;
  const on = (title: string, ch: (typeof CHANNELS)[number]) => channels[title]?.[ch] ?? ch === 'email';
  const toggle = (title: string, ch: (typeof CHANNELS)[number]) => setDraft({ ...channels, [title]: { ...channels[title], [ch]: !on(title, ch) } });
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); toast(t(done)); } catch (e) { toast(t(e instanceof Error && e.message === 'INVALID_PHONE' ? 'Add your phone number in your profile first.' : 'Something went wrong')); } finally { setBusy(false); }
  };
  const left = (k: 'whatsapp' | 'sms') => { const b = s?.balance?.[k]; return b?.unlimited ? t('Unlimited') : b?.remaining ?? '—'; };
  return (
    <View style={{ gap: 12 }}>
      <Panel title="Rasvio connection">
        {status.isPending ? <Txt v="small" color={c.inkMuted}>{t('Checking…')}</Txt> : s?.connected
          ? <HRow gap={6}><Icon name="circle-check" size={18} color={c.ok} /><Txt v="bodyBold" color={c.ok}>{t('Connected')}</Txt></HRow>
          : <HRow gap={6}><Icon name="circle-x" size={18} color={c.brand} /><Txt v="bodyBold" color={c.brand}>{t(s?.error ? 'Connection failed. Check the key.' : 'Not connected')}</Txt></HRow>}
        {s?.connected ? <Txt v="small" color={c.inkMuted}>{t('WhatsApp left: {{w}} · SMS left: {{s}}', { w: left('whatsapp'), s: left('sms') })}</Txt> : null}
        {owner ? <>
          <Field label={t('Rasvio API key')} secureTextEntry autoCapitalize="none" value={key} onChangeText={setKey} placeholder={t(s?.connected ? 'Saved. Enter a new key to replace it.' : 'Paste the key from your Rasvio account')} />
          <Button small title={t('Save key')} disabled={busy || key.trim().length < 16} onPress={() => void run(async () => { await serverCommand('set_messaging_key', { api_key: key }); setKey(''); await cache.invalidateQueries({ queryKey: ['messaging-status'] }); }, 'Saved successfully')} />
          <Txt v="xs" color={c.inkMuted}>{t('The key is stored encrypted and is never shown again.')}</Txt>
        </> : <Txt v="small" color={c.inkMuted}>{t('Only administrators can change the connection.')}</Txt>}
        {s?.connected ? <HRow gap={8}>
          <Button small kind="soft" icon="message-circle" title={t('Send a WhatsApp test to me')} style={{ flex: 1 }} disabled={busy} onPress={() => void run(() => serverCommand('messaging_test', { channel: 'whatsapp' }), 'Test message sent')} />
          <Button small kind="soft" icon="smartphone" title={t('Send an SMS test to me')} style={{ flex: 1 }} disabled={busy} onPress={() => void run(() => serverCommand('messaging_test', { channel: 'sms' }), 'Test message sent')} />
        </HRow> : null}
      </Panel>
      <Panel title="WhatsApp numbers">
        <Txt v="xs" color={c.inkMuted}>{t('Add the Instance ID (session) of each WhatsApp number from your Rasvio account. It starts with ses_. Messages go out from the default number.')}</Txt>
        {senders.map((w) => (
          <View key={w.id} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, gap: 6 }}>
            <HRow gap={6} style={{ flexWrap: 'wrap' }}><Txt v="bodyBold">{w.label || '—'}</Txt>{w.is_default ? <Tag tone="blue" text={t('Default')} /> : null}<Tag tone={w.is_active ? 'ok' : 'gray'} text={t(w.is_active ? 'Active' : 'Stopped')} /></HRow>
            <Txt v="xs" color={c.inkMuted} style={{ writingDirection: 'ltr' }}>{w.session_id} · {w.status ? t(`wa_${w.status}`, { defaultValue: w.status }) : '—'}</Txt>
            {owner ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>
              {!w.is_default && w.is_active ? <Button small kind="ghost" icon="star" title={t('Make default')} disabled={busy} onPress={() => void run(() => serverCommand('wa_sender_default', { id: w.id }).then(() => cache.invalidateQueries()), 'Saved successfully')} /> : null}
              <Button small kind="ghost" title={t(w.is_active ? 'Stop' : 'Activate')} disabled={busy} onPress={() => void run(() => serverCommand('wa_sender_active', { id: w.id, active: !w.is_active }).then(() => cache.invalidateQueries()), 'Saved successfully')} />
              <Button small kind="ghost" icon="trash-2" title={t('Remove')} disabled={busy} onPress={async () => {
                if (await confirmAction({ title: 'Remove number', message: 'Remove {{name}} from the sending numbers?', values: { name: w.label || w.session_id }, confirmLabel: 'Remove', danger: true }))
                  void run(() => serverCommand('wa_sender_remove', { id: w.id }).then(() => cache.invalidateQueries()), 'Saved successfully');
              }} />
            </HRow> : null}
          </View>
        ))}
        {owner ? <>
          <Field label={t('Name')} maxLength={60} value={sender.label} onChangeText={(v) => setSender({ ...sender, label: v })} placeholder={t('For example: Main number')} />
          <Field label={t('Instance ID')} autoCapitalize="none" value={sender.session_id} onChangeText={(v) => setSender({ ...sender, session_id: v.trim() })} placeholder="ses_..." />
          <Button small title={t('Add number')} disabled={busy || !/^ses_[A-Za-z0-9]{4,64}$/.test(sender.session_id)} onPress={() => void run(async () => { await serverCommand('wa_sender_add', sender); setSender({ label: '', session_id: '' }); await cache.invalidateQueries(); }, 'Saved successfully')} />
        </> : null}
      </Panel>
      <Panel title="Delivery updates (webhook)">
        <Txt v="xs" color={c.inkMuted}>{t('In your Rasvio account, add this address as a webhook and copy its signing secret here. Rasvio will then tell the portal when each message is delivered or read.')}</Txt>
        <Txt v="small" style={{ writingDirection: 'ltr', fontFamily: font.medium }}>{s?.webhook_url || '—'}</Txt>
        <HRow gap={8}>
          <Button small kind="soft" icon="copy" title={t('Copy address')} disabled={!s?.webhook_url} onPress={async () => { await Clipboard.setStringAsync(s!.webhook_url!); toast(t('Copied')); }} />
          <HRow gap={4}><Icon name={s?.webhook_configured ? 'circle-check' : 'circle-x'} size={16} color={s?.webhook_configured ? c.ok : c.brand} /><Txt v="small">{t(s?.webhook_configured ? 'Secret saved' : 'Secret not saved')}</Txt></HRow>
        </HRow>
        {owner ? <>
          <Field label={t('Webhook signing secret')} secureTextEntry autoCapitalize="none" value={hook} onChangeText={setHook} placeholder={t('Paste the signing secret from Rasvio')} />
          <Button small title={t('Save secret')} disabled={busy || hook.trim().length < 16} onPress={() => void run(async () => { await serverCommand('set_messaging_key', { name: 'rasvio_webhook_secret', api_key: hook }); setHook(''); await cache.invalidateQueries({ queryKey: ['messaging-status'] }); }, 'Saved successfully')} />
        </> : null}
      </Panel>
      <Panel title="Where each notification is sent">
        <Txt v="xs" color={c.inkMuted}>{t('Notifications always appear in the portal. Choose where else each one goes. WhatsApp and SMS reach only people who added a phone number.')}</Txt>
        {EVENTS.map(([title, who]) => (
          <View key={title} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, gap: 6 }}>
            <Txt v="bodyBold">{t(title)}</Txt>
            <Txt v="xs" color={c.inkMuted}>{t('Sent to')}: {t(who === 'admin' ? 'Management' : 'Employee')} · {t('In the portal')}</Txt>
            <HRow gap={6}>
              {CHANNELS.map((ch) => (
                <Pressable key={ch} onPress={() => toggle(title, ch)} accessibilityState={{ checked: on(title, ch) }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 12, backgroundColor: on(title, ch) ? c.blueSoft : c.cardAlt }}>
                  <Icon name={on(title, ch) ? 'check' : 'minus'} size={14} color={on(title, ch) ? c.blue : c.inkFaint} />
                  <Txt v="xs" color={on(title, ch) ? c.blue : c.inkMuted}>{t(ch === 'email' ? 'Email' : ch === 'whatsapp' ? 'WhatsApp' : 'SMS')}</Txt>
                </Pressable>
              ))}
            </HRow>
          </View>
        ))}
        <HRow gap={8}>
          <Button icon="send" title={t('Save channels')} style={{ flex: 1 }} disabled={!draft || mutation.isPending} onPress={() => mutation.mutate({ action: 'save_setting', payload: { key: 'notification_channels', value: channels } }, { onSuccess: () => setDraft(null) })} />
          {draft ? <Button kind="ghost" title={t('Cancel')} onPress={() => setDraft(null)} /> : null}
        </HRow>
      </Panel>
    </View>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const settingsQ = useRows('system_settings');
  const settings = settingsQ.data ?? [];
  const lookup = useRows('lookup_values').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  const jobs = useRows('job_queue').data ?? [];
  const [add, setAdd] = useState(false);
  const [kind, setKind] = useState('source');
  const [healthOn, setHealthOn] = useState(false);
  const mutation = useCommand();
  const health = useQuery({ queryKey: ['integration-health'], queryFn: () => serverCommand<Row>('health', {}), enabled: healthOn, retry: false });
  const val = (key: string): Row => settings.find((s) => s.key === key)?.value || {};
  const num = (v: Row) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x)]));
  const tabs: { key: string; render: () => React.ReactNode }[] = [
    { key: 'General', render: () => <Panel><InlineForm key={JSON.stringify(val('general'))} initial={val('general')} fields={[{ name: 'name', label: 'Company name', required: true }, { name: 'currency', label: 'Currency', options: ['EGP'], required: true }, { name: 'timezone', label: 'Time', options: ['Africa/Cairo'], required: true }]} onSubmit={(value) => mutation.mutateAsync({ action: 'save_setting', payload: { key: 'general', value } })} /></Panel> },
    { key: 'Salary rules', render: () => <View style={{ gap: 12 }}>
      <DefaultCompensationForm />
      <Panel title="Training"><InlineForm key={JSON.stringify(val('training'))} initial={{ target_rewards: false, ...val('training') }} fields={[{ name: 'target_rewards', label: 'Count merchants above the target during unpaid training', type: 'checkbox' }]} onSubmit={(value) => mutation.mutateAsync({ action: 'save_setting', payload: { key: 'training', value } })} /></Panel>
      <RatingSettingsPanel />
    </View> },
    { key: 'Levels', render: () => <LevelSettings /> },
    { key: 'Reference data', render: () => (
      <Panel>
        <Picker label={t('Kind')} value={kind} onChange={setKind} options={['source', 'category', 'platform', 'product_type', 'unit', 'expense_category'].map((v) => ({ value: v, label: t(({ source: 'Source', category: 'Category', platform: 'Platform', product_type: 'Product type', unit: 'Unit', expense_category: 'Expenses' } as Record<string, string>)[v] || v) }))} />
        <Button small kind="soft" icon="plus" title={t('Add value')} onPress={() => setAdd(true)} />
        <DataCards rows={lookup.filter((x) => x.kind === kind).map((x) => ({ ...x, id: x.id ?? `${x.kind}:${x.name}` }))} columns={[
          { key: 'name', label: 'Name' }, { key: 'name_ar', label: 'Arabic name' }, { key: 'active', label: 'Status', render: (r) => <Badge value={r.active ? 'active' : 'inactive'} /> },
          { key: 'action', label: 'Actions', render: (r) => <Button small kind="ghost" title={t(r.active ? 'Archive' : 'Restore')} onPress={() => mutation.mutate({ action: 'save_lookup', payload: { kind: r.kind, name: r.name, name_ar: r.name_ar, active: !r.active } })} /> },
        ]} />
      </Panel>
    ) },
    { key: 'Duplicate detection', render: () => <Panel><InlineForm key={JSON.stringify(val('duplicates'))} initial={val('duplicates')} fields={[
      { name: 'threshold', label: 'Similarity threshold', type: 'number', required: true }, { name: 'name_weight', label: 'Name weight', type: 'number', required: true },
      { name: 'phone_weight', label: 'Phone weight', type: 'number', required: true }, { name: 'link_weight', label: 'Link weight', type: 'number', required: true }, { name: 'location_weight', label: 'Location weight', type: 'number', required: true },
    ]} onSubmit={async (v) => { const value = num(v); if (Math.abs(value.name_weight + value.phone_weight + value.link_weight + value.location_weight - 1) > 0.0001) throw new Error('INVALID_INPUT'); await mutation.mutateAsync({ action: 'save_setting', payload: { key: 'duplicates', value } }); }} /></Panel> },
    { key: 'Work cycles', render: () => <View style={{ gap: 12 }}>
      <Panel><InlineForm key={JSON.stringify(val('cycles'))} initial={val('cycles')} fields={[{ name: 'start_day', label: 'Cycle start day', type: 'number', required: true }, { name: 'salary_day', label: 'Salary payment day', type: 'number', required: true }, { name: 'incentive_day', label: 'Incentive payment day', type: 'number', required: true }]} onSubmit={(v) => mutation.mutateAsync({ action: 'save_setting', payload: { key: 'cycles', value: num(v) } })} /></Panel>
      <Panel title="Work cycles">
        <InlineForm fields={[{ name: 'day', label: 'Date', type: 'date', required: true }]} initial={{ day: today() }} submitLabel="Create" onSubmit={(v) => mutation.mutateAsync({ action: 'ensure_cycle', payload: v })} />
        <DataCards rows={cycles} columns={[{ key: 'starts_on', label: 'Starts on' }, { key: 'ends_on', label: 'To' }, { key: 'salary_due_on', label: 'Salary payment day' }, { key: 'incentive_due_on', label: 'Incentive payment day' }]} />
      </Panel>
    </View> },
    { key: 'Import', render: () => <ImportPanel /> },
    { key: 'Messages and notifications', render: () => <MessagingSettings /> },
    { key: 'Job titles', render: () => <JobTitlesPanel /> },
    ...(profile?.role === 'administrator' ? [{ key: 'Staff QR access', render: () => <StaffIdentitySettings /> }] : []),
    { key: 'System health', render: () => { if (!healthOn) setTimeout(() => setHealthOn(true), 0); const failed = jobs.filter((j) => j.status === 'failed'); return (
      <Panel title="System health">
        <KV rows={[
          [t('Email configured'), health.data?.mail_configured ? <Badge key="m" value="approved" /> : t('Setup required')],
          [t('Scheduled jobs'), health.data?.cron_enabled || val('integrations').cron_enabled ? <Badge key="j" value="approved" /> : t('Setup required')],
        ]} />
        <Txt v="h3">{t('Failed jobs')}</Txt>
        {failed.length ? <DataCards rows={failed} columns={[
          { key: 'kind', label: 'Type' }, { key: 'attempts', label: 'Delivery attempts' }, { key: 'due_at', label: 'Due date' }, { key: 'status', label: 'Status', render: () => <Badge value="rejected" /> },
          { key: 'action', label: 'Actions', render: (r) => <Button small kind="soft" title={t('Retry delivery')} onPress={() => mutation.mutate({ action: 'retry_job', payload: { id: r.id } })} /> },
        ]} /> : <HRow gap={8}><Icon name="circle-check" size={20} color={c.ok} /><Txt v="body">{t('No failed jobs')}</Txt></HRow>}
      </Panel>
    ); } },
  ];
  return (
    <Screen title={t('Settings')} loading={settingsQ.isPending} onRefresh={() => void settingsQ.refetch()}>
      <SwipeTabs items={tabs.map((x) => ({ key: x.key, label: t(x.key), render: x.render }))} />
      <FormSheet visible={add} onClose={() => setAdd(false)} title="Add value" fields={[{ name: 'name', label: 'Name', required: true }, { name: 'name_ar', label: 'Arabic name' }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'save_lookup', payload: { ...v, kind } }); setAdd(false); }} />
    </Screen>
  );
}

/* ---------------------------------------------------------------- Audit */

const AUDIT: Record<string, string> = { 'business.saved': 'Record saved', 'account.created': 'Account created', 'appointment.scheduled': 'Schedule appointment', 'appointment.resolved': 'Appointment resolved', 'appointment.transferred': 'Ownership transferred', 'transfer.accepted': 'Accept transfer', 'statement.approved': 'Statement approved', 'statement.reopened': 'Statement reopened', 'payment.recorded': 'Payment recorded', 'approval.approved': 'Approval approved', 'employment.updated': 'Employment', 'subscription.renewed': 'Renew subscription', 'expense.created': 'Add expense', 'expense.updated': 'Edit expense', 'expense.deleted': 'Expense deleted', 'identity.access_requested': 'View document', 'compensation.default_updated': 'Compensation updated', 'job.retried': 'Retry delivery', save_profile: 'Profile saved', save_business: 'Record saved', save_employment: 'Employment', approve_statement: 'Statement approved', record_payment: 'Payment recorded', create_settlement: 'Create settlement', save_permissions: 'Permissions', save_team: 'Teams', assign_team: 'Assign team', save_setting: 'Settings', save_lookup: 'Reference data', add_comment: 'Add comment', register_identity: 'Upload document', read_notifications: 'Mark all read', submit_attendance: 'Save attendance', submit_adjustment: 'Approvals', approve_request: 'Approve', reject_request: 'Reject', exclude_credit: 'Performance', request_transfer: 'Send transfer', accept_transfer: 'Accept transfer', decline_transfer: 'Transfers', save_expense: 'Add expense', save_subscription: 'Add subscription', renew_subscription: 'Renew subscription' };
const AUDIT_FIELDS: Record<string, string> = { name: 'Name', full_name: 'Full name', email: 'Email', role: 'Role', status: 'Status', amount: 'Amount', currency: 'Currency', reason: 'Reason', note: 'Notes', body: 'Comment', day: 'Date', effective_on: 'Effective on', starts_at: 'Starts at', base_salary: 'Base salary', target: 'Target', reward: 'Reward per extra merchant', source: 'Source', category: 'Category', governorate: 'Governorate', address: 'Address', store_url: 'Store page URL', rejection_reason: 'Rejection reason', threshold: 'Similarity threshold', start_day: 'Cycle start day', salary_day: 'Salary payment day', incentive_day: 'Incentive payment day' };

export function AuditPage() {
  const { t, i18n } = useTranslation();
  const query = useRows('audit_logs');
  const profiles = useRows('profiles').data ?? [];
  const [selected, setSelected] = useState<Row | null>(null);
  const flatten = (v: Row | null): Row => ({ ...v, ...v?.payload, ...v?.value, ...v?.candidate });
  const display = (v: unknown) => (v == null ? '—' : typeof v === 'boolean' ? t(v ? 'Active' : 'Inactive') : typeof v === 'object' ? '—' : t(label(String(v))));
  const changes = (() => {
    if (!selected) return [];
    const a = flatten(selected.before_data), b = flatten(selected.after_data);
    return Object.entries(AUDIT_FIELDS).filter(([k]) => k in a || k in b).map(([k, name]) => ({ id: k, name: t(name), before: display(a[k]), after: display(b[k]) }));
  })();
  return (
    <Screen title={t('Audit log')} loading={query.isPending} onRefresh={() => void query.refetch()}>
      <DataCards error={query.isError} retry={() => void query.refetch()} onRow={setSelected}
        rows={(query.data ?? []).map((r): Row => ({ ...r, action: t(AUDIT[r.action] || 'Activity'), actor: profiles.find((p) => p.id === r.actor_id)?.full_name || t('Administrator') })).sort((a, b) => b.created_at.localeCompare(a.created_at))}
        columns={[{ key: 'action', label: 'Action' }, { key: 'actor', label: 'Actor' }, { key: 'created_at', label: 'Time', render: (r) => dateText(r.created_at, i18n.language, true) }, { key: 'reason', label: 'Reason' }]} />
      <Sheet visible={!!selected} onClose={() => setSelected(null)} title={t('Audit details')}>
        {selected ? <>
          <KV rows={[[t('Action'), selected.action], [t('Actor'), selected.actor], [t('Time'), dateText(selected.created_at, i18n.language, true)], [t('Reason'), selected.reason || '—']]} />
          {changes.length ? <DataCards rows={changes} columns={[{ key: 'name', label: 'Name' }, { key: 'before', label: 'Before' }, { key: 'after', label: 'After' }]} /> : null}
        </> : null}
      </Sheet>
    </Screen>
  );
}

/* ---------------------------------------------------------------- Staff ID scan */

const merchantLists = { added: 'Merchants added', onboarded: 'Merchants onboarded', assigned: 'Merchants assigned' } as const;
type MerchantList = keyof typeof merchantLists;
type Scan = Record<MerchantList, number> & { person: Row; merchants: Array<{ id: string | null; name: string; status: string; date: string | null }> };
const pageSize = 20;

export function StaffIdentityPage({ scanId }: { scanId: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const [list, setList] = useState<MerchantList>('added');
  const [page, setPage] = useState(0);
  const valid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(scanId);
  const record = useQuery({ queryKey: ['staff-identity', 'scan', profile?.id, scanId, list, page], queryFn: () => rpc<Scan>('staff_identity_scan', { p_scan: scanId, p_list: list, p_offset: page * pageSize }), enabled: !!profile?.id && valid, retry: false, staleTime: 0 });
  const d = (v?: string | null) => (v ? dateText(v, i18n.language) : '—');
  const unavailable = !valid || (record.isError && ['NOT_ALLOWED', 'RECORD_NOT_FOUND'].some((code) => String(record.error?.message ?? record.error).includes(code)));
  const data = record.data;
  const pages = data ? Math.max(1, Math.ceil(data[list] / pageSize)) : 1;
  return (
    <Screen title={t('Staff record')} loading={valid && record.isPending} onRefresh={() => void record.refetch()}>
      {unavailable ? <Empty icon="id-card" title={t('Staff record unavailable')} text={valid ? t('This account may not have permission to open this staff record.') : undefined} />
        : record.isError ? <View style={{ gap: 10 }}><Empty icon="circle-alert" title={t('Something went wrong')} /><Button small title={t('Retry')} onPress={() => void record.refetch()} /></View>
        : data ? <>
          <Card>
            <Txt v="h3">{data.person.full_name}</Txt>
            <KV rows={[[t('ID'), data.person.number || '—'], [t('Job title'), data.person.job_title || '—'], [t('Email'), data.person.email || '—'], [t('Date of birth'), d(data.person.birth_date)], [t('Hiring date'), d(data.person.hired_on)]]} />
          </Card>
          <HRow gap={8}>
            {(Object.keys(merchantLists) as MerchantList[]).map((k) => (
              <Pressable key={k} onPress={() => { setList(k); setPage(0); }} accessibilityState={{ selected: list === k }} style={{ flex: 1, padding: 10, borderRadius: 16, backgroundColor: list === k ? c.red : c.card, alignItems: 'center', gap: 2 }}>
                <Txt v="h3" color={list === k ? '#fff' : c.ink}>{new Intl.NumberFormat(i18n.language).format(data[k])}</Txt>
                <Txt v="xs" color={list === k ? '#fff' : c.inkMuted} style={{ textAlign: 'center' }}>{t(merchantLists[k])}</Txt>
              </Pressable>
            ))}
          </HRow>
          <Section title={t(merchantLists[list])} />
          <View style={{ gap: 8 }}>
            {data.merchants.length ? data.merchants.map((m, i) => (
              <Pressable key={m.id || i} disabled={!m.id} onPress={() => router.push(`/merchants/${m.id}` as Href)}>
                <Card tight><HRow><View style={{ flex: 1 }}><Txt v="bodyBold" color={m.id ? c.blue : c.ink}>{m.name}</Txt><Txt v="xs" color={c.inkMuted}>{t(label(m.status))}</Txt></View><Txt v="xs" color={c.inkMuted}>{d(m.date)}</Txt></HRow></Card>
              </Pressable>
            )) : <Empty icon="store" title={t('No merchants to show')} />}
          </View>
          {pages > 1 ? <HRow gap={8}>
            <Button small kind="soft" title={t('Previous')} disabled={page === 0} onPress={() => setPage(page - 1)} />
            <Txt v="small" style={{ flex: 1, textAlign: 'center' }}>{t('Page {{page}} of {{total}}', { page: page + 1, total: pages })}</Txt>
            <Button small kind="soft" title={t('Next')} disabled={page + 1 >= pages} onPress={() => setPage(page + 1)} />
          </HRow> : null}
        </> : null}
    </Screen>
  );
}

