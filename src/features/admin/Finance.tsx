import { useState } from 'react';
import { Linking, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from 'react-i18next';
import { errorText, supabase, useCommand, useRows } from '../../portal/lib/api';
import { dateText, money, today, type Row } from '../../portal/lib/domain';
import { financeRows, spendingSummary } from '../../portal/lib/finance';
import { uploadFile } from '../../portal/lib/media-store';
import { useTheme } from '../../theme/ThemeProvider';
import { methodName, MoneyCard, useMoneyFilter } from './money';
import { Button, Card, Row as HRow, Txt } from '../../ui/primitives';
import { Fab, KV, StatTile } from '../../ui/controls';
import { DataCards } from '../../ui/data';
import { DateField } from '../../ui/DateField';
import { Picker } from '../../ui/Picker';
import { confirmAction } from '../../ui/confirm';
import { Sheet, toast } from '../../ui/Overlays';
import { FormSheet, type FormField } from '../../ui/RecordForm';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { ReceiptPick, type PickedFile } from '../payout/receipts';

const paymentFields: FormField[] = [
  { name: 'paid_on', label: 'Paid on', type: 'date', required: true },
  { name: 'method', label: 'Payment method' },
  { name: 'reference', label: 'Reference' },
];

function PaymentSheet({ obligation, onClose, children }: { obligation: Row | null; onClose: () => void; children?: React.ReactNode }) {
  const mutation = useCommand();
  const [key, setKey] = useState(randomUUID());
  return (
    <FormSheet visible={!!obligation} onClose={onClose} title="Record payment" submitLabel="Record payment" fields={paymentFields} initial={{ paid_on: today() }} busy={mutation.isPending}
      onSubmit={async (v) => { await mutation.mutateAsync({ action: 'record_payment', payload: { ...v, obligation_id: obligation!.id }, key }); setKey(randomUUID()); onClose(); }}>
      {children}
    </FormSheet>
  );
}

const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
const shiftMonth = (month: string, n: number) => { const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function FinancePage() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const query = useRows('financial_obligations');
  const paymentQuery = useRows('payments');
  const expenseQuery = useRows('expenses');
  const occurrenceQuery = useRows('subscription_occurrences');
  const subscriptionQuery = useRows('subscriptions');
  const statementQuery = useRows('statements');
  const lookupQuery = useRows('lookup_values');
  const [obligationPeriod, setObligationPeriod] = useState('all');
  const [selected, setSelected] = useState<Row | null>(null);
  const [category, setCategory] = useState('');
  const currency = 'EGP';
  const [periodMode, setPeriodMode] = useState('month');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [from, setFrom] = useState(today().slice(0, 7) + '-01');
  const [to, setTo] = useState(today());
  const rangeFrom = periodMode === 'month' ? month + '-01' : from;
  const rangeTo = periodMode === 'month' ? lastDay(month) : to;
  const invalidRange = rangeFrom > rangeTo;
  const ledger = financeRows(query.data ?? [], paymentQuery.data ?? [], expenseQuery.data ?? [], occurrenceQuery.data ?? [], subscriptionQuery.data ?? [], statementQuery.data ?? []);
  const summary = spendingSummary(ledger, category, currency, rangeFrom, rangeTo, today());
  const categories = [...new Set([...(lookupQuery.data ?? []).filter((x) => x.kind === 'expense_category' && x.active).map((x) => x.name as string), ...ledger.map((x) => x.category as string)])].sort();
  const sources = [paymentQuery, query, expenseQuery, occurrenceQuery, subscriptionQuery, statementQuery, lookupQuery];
  const loading = sources.some((x) => x.isPending);
  const listFor = (tab: string): Row[] => (invalidRange && (tab === 'paid' || obligationPeriod === 'selected') ? [] : tab === 'paid'
    ? summary.period.map((x: Row) => ({ ...x, amount: x.payment.amount, currency: x.payment.currency }))
    : ledger.filter((x) => !x.payment && x.currency === currency && (!category || x.category === category) && (obligationPeriod === 'all' || (x.due_on >= rangeFrom && x.due_on <= rangeTo)) && x.direction !== 'receivable'));
  const table = (tab: string) => (
    <View style={{ gap: 10 }}>
      {tab !== 'paid' ? <Picker label={t('Obligation dates')} value={obligationPeriod} onChange={setObligationPeriod} options={[{ value: 'all', label: t('All due dates') }, { value: 'selected', label: t('Selected period only') }]} /> : null}
      <DataCards totalKey="amount" rows={listFor(tab).map((r, i) => ({ ...r, id: r.id ?? `${tab}-${i}` })).sort((a: Row, b: Row) => (tab === 'paid' ? String(b.paid_on).localeCompare(String(a.paid_on)) : String(a.due_on).localeCompare(String(b.due_on))))}
        error={sources.some((x) => x.isError)} retry={() => sources.forEach((x) => void x.refetch())} columns={[]} card={(r) => (
          <MoneyCard name={String(r.name).replace(/ · (payroll|incentive)$/, (_, k) => ` · ${t(k === 'payroll' ? 'Payroll' : 'Reward')}`)} status={r.status} amount={r.amount} currency={r.currency}
            lines={[`${t(r.category)} · ${dateText(r.paid_on || r.due_on, i18n.language)}`, !!methodName(r.method) && `${t('pay.method')}: ${t(methodName(r.method))}`]}>
            {tab !== 'paid' ? <Button small kind="soft" title={t('Record payment')} onPress={() => setSelected(r)} /> : null}
          </MoneyCard>
        )} />
    </View>
  );
  return (
    <Screen title={t('Finance')} loading={loading} onRefresh={() => sources.forEach((x) => void x.refetch())}>
      <Card>
        <Picker label={t('Expense type')} value={category} onChange={setCategory} options={[{ value: '', label: t('All types') }, ...categories.map((x) => ({ value: x, label: t(x) }))]} />
        <Picker label={t('Period')} value={periodMode} onChange={setPeriodMode} options={[{ value: 'month', label: t('Month') }, { value: 'custom', label: t('Custom period') }]} />
        {periodMode === 'month' ? (
          <HRow gap={8}>
            <Button small kind="ghost" icon={i18n.dir() === 'rtl' ? 'chevron-right' : 'chevron-left'} title="" onPress={() => setMonth(shiftMonth(month, -1))} />
            <Txt v="bodyBold" style={{ flex: 1, textAlign: 'center' }}>{new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))}</Txt>
            <Button small kind="ghost" icon={i18n.dir() === 'rtl' ? 'chevron-left' : 'chevron-right'} title="" onPress={() => setMonth(shiftMonth(month, 1))} />
          </HRow>
        ) : (
          <HRow gap={8}>
            <View style={{ flex: 1 }}><DateField label={t('From')} value={from} onChange={(v) => { if (v) setFrom(v); }} /></View>
            <View style={{ flex: 1 }}><DateField label={t('To')} value={to} onChange={(v) => { if (v) setTo(v); }} /></View>
          </HRow>
        )}
        {invalidRange ? <Txt v="small" color={c.brand}>{t('Start date must not exceed end date')}</Txt> : null}
      </Card>
      <HRow gap={8} style={{ alignItems: 'stretch' }}>
        <StatTile style={{ flexBasis: 0 }} label={`${t('Total spent to date')}${category ? ` · ${t(category)}` : ''}`} value={money(summary.total, currency, i18n.language)} />
        <StatTile style={{ flexBasis: 0 }} label={`${t(periodMode === 'month' && month === today().slice(0, 7) ? 'Spent this month' : 'Spent in selected period')}${category ? ` · ${t(category)}` : ''}`} value={invalidRange ? '—' : money(summary.periodTotal, currency, i18n.language)} />
      </HRow>
      <Txt v="xs" color={c.inkMuted}>{t('Spending totals include recorded payments only. Unpaid obligations are shown separately by due date.')}</Txt>
      <SwipeTabs items={[
        { key: 'paid', label: t('Paid payments'), render: () => table('paid') },
        { key: 'unpaid', label: t('Unpaid obligations'), render: () => table('unpaid') },
      ]} />
      <PaymentSheet obligation={selected} onClose={() => setSelected(null)}>
        {selected ? <KV rows={[[t('Name'), selected.name], [t('Amount'), money(selected.amount, selected.currency, i18n.language)], [t('Due date'), dateText(selected.due_on, i18n.language)]]} /> : null}
      </PaymentSheet>
    </Screen>
  );
}

const dateOf = (r: Row) => String(r.paid_on || r.due_on || '');

export function ExpensesPage() {
  const { t, i18n } = useTranslation();
  const query = useRows('expenses');
  const lookup = useRows('lookup_values').data ?? [];
  const obligations = useRows('financial_obligations').data ?? [];
  const payments = useRows('payments').data ?? [];
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState<PickedFile | null>(null);
  const [selected, setSelected] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const mutation = useCommand();
  const categories = lookup.filter((x) => x.kind === 'expense_category' && x.active).map((x) => ({ value: String(x.name), label: t(x.name) }));
  // Deleted for good (owner 2026-12-29): the expense, what was due, its payment and the receipt files.
  const remove = async (r: Row) => {
    const ok = await confirmAction({ title: 'Delete {{name}}?', values: { name: r.name }, danger: true, confirmLabel: 'Delete',
      message: r.status === 'paid' ? 'Delete this expense for good? Its payment is deleted too, and this cannot be undone.' : 'Delete this expense for good? This cannot be undone.' });
    if (!ok) return;
    try {
      const files = (await mutation.mutateAsync({ action: 'delete_expense', payload: { id: r.id } })) as Row | null;
      if (files?.receipt) await supabase.storage.from('receipts').remove([files.receipt]);
      if (files?.payment_receipts?.length) await supabase.storage.from('payment-receipts').remove(files.payment_receipts);
    } catch { /* useCommand already showed the reason */ }
  };
  const rows = (query.data ?? []).map<Row>((e) => {
    const o = obligations.find((x) => x.source_kind === 'expense' && x.source_id === e.id);
    const p = payments.find((x) => x.obligation_id === o?.id);
    return { ...e, obligation: o, status: p ? 'paid' : e.due_on < today() ? 'overdue' : 'unpaid', paid_on: p?.paid_on };
  }).sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  const filter = useMoneyFilter(rows, dateOf);
  return (
    <Screen title={t('Expenses')} loading={query.isPending} onRefresh={() => void query.refetch()} fab={<Fab tabbed={false} icon="plus" label={t('Add expense')} onPress={() => setOpen(true)} />}>
      {filter.bar}
      <DataCards totalKey="amount" rows={filter.shown} error={query.isError} retry={() => void query.refetch()} columns={[]} card={(r) => (
        <MoneyCard name={r.name} status={r.status} amount={r.amount} currency={r.currency}
          lines={[t(r.category), r.paid_on ? `${t('Paid on')} ${dateText(r.paid_on, i18n.language)}` : `${t('Due date')}: ${dateText(r.due_on, i18n.language)}`]}>
          <HRow gap={6} style={{ flexWrap: 'wrap' }}>
            {r.status !== 'paid' && r.obligation ? <Button small kind="soft" title={t('Record payment')} onPress={() => setSelected(r.obligation)} /> : null}
            {r.receipt_path ? <Button small kind="ghost" icon="receipt" title={t('Receipt')} onPress={async () => { const { data, error } = await supabase.storage.from('receipts').createSignedUrl(r.receipt_path, 60); if (error) toast(errorText(error)); else await Linking.openURL(data.signedUrl); }} /> : null}
            <Button small kind="ghost" icon="pencil" title={t('Edit')} disabled={mutation.isPending} onPress={() => setEditing(r)} />
            <Button small kind="ghost" icon="trash-2" title={t('Delete')} disabled={mutation.isPending} onPress={() => void remove(r)} />
          </HRow>
        </MoneyCard>
      )} />
      <FormSheet visible={open} onClose={() => { setOpen(false); setReceipt(null); }} title="Add expense"
        initial={{ currency: 'EGP', due_on: today(), category: 'Operating expenses' }}
        fields={[
          { name: 'name', label: 'Name', required: true },
          { name: 'category', label: 'Category', required: true, options: categories },
          { name: 'amount', label: 'Amount', type: 'number', required: true },
          { name: 'due_on', label: 'Due date', type: 'date', required: true },
          { name: 'note', label: 'Notes', type: 'textarea' },
        ]}
        onSubmit={async (v) => {
          let receipt_path: string | undefined;
          if (receipt) {
            if (receipt.size > 10485760 || !['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(receipt.type)) throw new Error('INVALID_INPUT');
            receipt_path = `${randomUUID()}/${receipt.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
            await uploadFile('receipts', receipt_path, receipt.uri, receipt.type);
          }
          await mutation.mutateAsync({ action: 'save_expense', payload: { ...v, currency: 'EGP', receipt_path } });
          setOpen(false); setReceipt(null);
        }}>
        <Txt v="bodyBold">{t('Upload receipt')}</Txt>
        <ReceiptPick file={receipt} onChange={setReceipt} optional />
      </FormSheet>
      {editing ? <FormSheet key={editing.id} visible onClose={() => setEditing(null)} title="Edit expense"
        initial={{ name: editing.name, category: editing.category, amount: editing.amount, due_on: editing.due_on, paid_on: editing.paid_on, note: editing.note || '' }}
        fields={[
          { name: 'name', label: 'Name', required: true },
          { name: 'category', label: 'Category', required: true, options: categories.some((x) => x.value === editing.category) ? categories : [{ value: String(editing.category), label: t(editing.category) }, ...categories] },
          { name: 'amount', label: 'Amount', type: 'number', required: true },
          { name: 'due_on', label: 'Due date', type: 'date', required: true },
          ...(editing.status === 'paid' ? [{ name: 'paid_on', label: 'Paid on', type: 'date', required: true } as FormField] : []),
          { name: 'note', label: 'Notes', type: 'textarea' },
        ]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'update_expense', payload: { ...v, id: editing.id, amount: Number(v.amount) } }); setEditing(null); }} /> : null}
      <PaymentSheet obligation={selected} onClose={() => setSelected(null)} />
    </Screen>
  );
}

const nextRenewal = (r: Row) => { const d = new Date(r.renews_on + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + Number(r.interval_months)); return d.toISOString().slice(0, 10); };

export function SubscriptionsPage() {
  const { t, i18n } = useTranslation();
  const query = useRows('subscriptions');
  const occurrences = useRows('subscription_occurrences').data ?? [];
  const categoryLookup = useRows('lookup_values').data ?? [];
  const [open, setOpen] = useState(false);
  const [renew, setRenew] = useState<Row | null>(null);
  const [schedule, setSchedule] = useState<Row | null>(null);
  const [history, setHistory] = useState<Row | null>(null);
  const mutation = useCommand();
  const [key, setKey] = useState(randomUUID());
  // The next renewal comes first; stopped ones go last.
  const filter = useMoneyFilter([...(query.data ?? [])].sort((a, b) => Number(!!b.active) - Number(!!a.active) || String(a.renews_on).localeCompare(String(b.renews_on))), (r) => String(r.renews_on || ''));
  const every = (r: Row) => (Number(r.interval_months) === 1 ? t('money.everyMonth') : t('money.everyMonths', { count: Number(r.interval_months) }));
  return (
    <Screen title={t('Subscriptions')} loading={query.isPending} onRefresh={() => void query.refetch()} fab={<Fab tabbed={false} icon="plus" label={t('Add subscription')} onPress={() => setOpen(true)} />}>
      {filter.bar}
      <DataCards totalKey="amount" rows={filter.shown} error={query.isError} retry={() => void query.refetch()} onRow={setHistory} columns={[]} card={(r) => (
        <MoneyCard name={r.name} status={r.active ? 'active' : 'inactive'} amount={r.amount} currency={r.currency}
          lines={[t('money.renews', { date: dateText(r.renews_on, i18n.language) }), every(r)]}>
          <HRow gap={6}>
            {r.active ? <Button small kind="soft" title={t('pay.renew')} style={{ flex: 1, paddingHorizontal: 6 }} onPress={() => { setKey(randomUUID()); setRenew(r); }} /> : null}
            <Button small kind="ghost" title={t('Edit')} style={{ flex: 1, paddingHorizontal: 6 }} onPress={() => setSchedule(r)} />
            <Button small kind="ghost" title={t(r.active ? 'Cancel' : 'Restore')} style={{ flex: 1, paddingHorizontal: 6 }} onPress={() => mutation.mutate({ action: 'set_subscription_active', payload: { id: r.id, active: !r.active } })} />
          </HRow>
        </MoneyCard>
      )} />
      <FormSheet visible={open} onClose={() => setOpen(false)} title="Add subscription"
        initial={{ currency: 'EGP', category: 'Other', starts_on: today(), renews_on: today(), interval_months: 1, reminder_days: 7 }}
        fields={[
          { name: 'name', label: 'Name', required: true }, { name: 'provider', label: 'Provider', required: true },
          { name: 'category', label: 'Expense type', required: true, options: categoryLookup.filter((x) => x.kind === 'expense_category' && x.active).map((x) => ({ value: x.name, label: t(x.name) })) },
          { name: 'amount', label: 'Amount', type: 'number', required: true },
          { name: 'starts_on', label: 'Starts on', type: 'date', required: true }, { name: 'renews_on', label: 'Renews on', type: 'date', required: true },
          { name: 'interval_months', label: 'Every (months)', type: 'number', required: true },
          { name: 'reminder_days', label: 'Reminder (days)', type: 'number', required: true },
          { name: 'auto_renew', label: 'Auto renewal', type: 'checkbox' },
          { name: 'note', label: 'Notes', type: 'textarea' },
        ]}
        onSubmit={async (v) => {
          if (v.renews_on && v.starts_on && String(v.renews_on) < String(v.starts_on)) throw new Error('subscriptions_check');
          await mutation.mutateAsync({ action: 'save_subscription', payload: { ...v, currency: 'EGP' } });
          setOpen(false);
        }} />
      <FormSheet visible={!!renew} onClose={() => setRenew(null)} title="Renew subscription" submitLabel="Renew subscription" busy={mutation.isPending}
        initial={renew ? { paid_on: today(), amount: renew.amount, next_amount: renew.amount, next_renews_on: nextRenewal(renew) } : {}}
        fields={[...paymentFields, { name: 'amount', label: 'Renewal payment amount', type: 'number', required: true }, { name: 'next_renews_on', label: 'Next renewal date', type: 'date', required: true }, { name: 'next_amount', label: 'Next renewal amount', type: 'number' }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'renew_subscription', payload: { ...v, id: renew!.id, expected_due_on: renew!.renews_on }, key }); setRenew(null); }}>
        {renew ? <KV rows={[[t('Name'), renew.name], [t('Amount'), money(renew.amount, renew.currency, i18n.language)], [t('Renews on'), dateText(renew.renews_on, i18n.language)]]} /> : null}
      </FormSheet>
      <FormSheet visible={!!schedule} onClose={() => setSchedule(null)} title="Change renewal" busy={mutation.isPending}
        initial={schedule ? { amount: schedule.amount, renews_on: schedule.renews_on } : {}}
        fields={[{ name: 'amount', label: 'Next renewal amount', type: 'number', required: true }, { name: 'renews_on', label: 'Next renewal date', type: 'date', required: true }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'update_subscription_schedule', payload: { ...v, id: schedule!.id, expected_due_on: schedule!.renews_on } }); setSchedule(null); }} />
      <Sheet visible={!!history} onClose={() => setHistory(null)} title={history?.name || t('Subscriptions')}>
        {history ? <>
          <KV rows={[[t('Provider'), history.provider], [t('Expense type'), t(history.category)], [t('pay.renewal'), every(history)], [t('Starts on'), dateText(history.starts_on, i18n.language)], [t('Renews on'), dateText(history.renews_on, i18n.language)], [t('Notes'), history.note || '—']]} />
          <DataCards totalKey="amount" rows={occurrences.filter((x) => x.subscription_id === history.id)} columns={[{ key: 'due_on', label: 'Due date', render: (r) => dateText(r.due_on, i18n.language) }, { key: 'amount', label: 'Amount', render: (r) => money(r.amount, r.currency, i18n.language) }]} />
        </> : null}
      </Sheet>
    </Screen>
  );
}
