import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { command, usePrimaryAdmin, useRows } from '../../portal/lib/api';
import { dateText, money, type Row } from '../../portal/lib/domain';
import { financeRows } from '../../portal/lib/finance';
import { payrollPeople } from '../../portal/lib/payRun';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { openPath } from '../../ui/nav';
import { Bone, Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import type { useHome } from './data';

const isAds = (category: string) => /\bads?\b|advert|marketing|إعلان|اعلان/i.test(category);

/**
 * Everything still to pay up to this cycle's salary day: salaries and rewards (fixed amounts, or the server's
 * estimate until they are fixed) and every unpaid bill, subscription and advertisement due by then.
 */
export function MonthToPay({ h }: { h: ReturnType<typeof useHome> }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const tables = {
    obligations: useRows('financial_obligations'), payments: useRows('payments'), expenses: useRows('expenses'), occurrences: useRows('subscription_occurrences'),
    subscriptions: useRows('subscriptions'), statements: useRows('statements'), employees: useRows('employees'), profiles: useRows('profiles'),
  };
  const primary = usePrimaryAdmin();
  const data = (key: keyof typeof tables) => tables[key].data ?? [];
  const { cycle, prev } = h;
  const all = Object.values(tables);
  const ready = all.every((q) => q.isSuccess);
  // The last cycle counts too while something in it is not fixed yet (its rewards are paid later).
  const open = !ready ? [] : [prev, cycle].flatMap((cy) => (!cy ? [] : payrollPeople(cy, data('employees'), data('profiles'), primary).flatMap((p) => (['payroll', 'incentive'] as const)
    .filter((kind) => !data('statements').some((s) => s.employee_id === p.id && s.cycle_id === cy.id && s.kind === kind && ['approved', 'paid'].includes(s.status)))
    .map((kind) => ({ employee: String(p.id), cycle: String(cy.id), kind })))));
  const estimates = useQueries({ queries: open.map((x) => ({
    queryKey: ['estimate', x.employee, x.cycle, x.kind], staleTime: 60_000, retry: 1,
    queryFn: ({ signal }: { signal: AbortSignal }) => command('calculate_statement', { employee_id: x.employee, cycle_id: x.cycle, kind: x.kind }, undefined, signal) as Promise<Row>,
  })) });
  if (!cycle) return null;
  const until = String(cycle.salary_due_on);
  const sums = { salaries: 0, rewards: 0, subscriptions: 0, ads: 0, bills: 0 };
  estimates.forEach((q, i) => {
    if (!q.data) return;
    const amount = Number(q.data.expected_amount ?? q.data.amount) || 0;
    sums[open[i].kind === 'incentive' || q.data.pay_mode === 'commission' ? 'rewards' : 'salaries'] += amount;
  });
  for (const r of financeRows(data('obligations'), data('payments'), data('expenses'), data('occurrences'), data('subscriptions'), data('statements'))) {
    if (r.payment || r.direction === 'receivable' || r.currency !== 'EGP') continue;
    const pay = r.source_kind === 'statement';
    if (!pay && r.due_on > until) continue;
    sums[pay ? (r.category === 'Incentives and bonuses' ? 'rewards' : 'salaries') : isAds(`${r.category} ${r.name}`) ? 'ads' : r.source_kind === 'subscription' ? 'subscriptions' : 'bills'] += Number(r.amount) || 0;
  }
  const loading = !all.some((q) => q.isError) && (!ready || estimates.some((q) => q.isLoading));
  const partial = all.some((q) => q.isError) || estimates.some((q) => q.isError);
  const egp = (n: number) => money(n, 'EGP', i18n.language);
  const rows: [string, string, number][] = [
    ['banknote', 'Salaries', sums.salaries], ['gift', 'home.payRewards', sums.rewards], ['calendar-days', 'Subscriptions', sums.subscriptions], ['megaphone', 'home.payAds', sums.ads], ['receipt', 'home.payBills', sums.bills],
  ];
  return (
    <Card onPress={() => openPath('/finance')}>
      <Txt v="h3" center>{t('home.toPay')}</Txt>
      {loading ? <Bone style={{ height: 40, borderRadius: 12 }} /> : <Txt v="number" center color={c.brand}>{egp(rows.reduce((n, r) => n + r[2], 0))}</Txt>}
      <Txt v="xs" center color={c.inkMuted}>{t('home.toPayUntil', { date: dateText(until, i18n.language) })}</Txt>
      {loading ? null : rows.map(([icon, label, amount]) => (
        <HRow key={label} gap={10}><Icon name={icon} size={17} color={c.inkMuted} /><Txt v="body" style={{ flex: 1 }}>{t(label)}</Txt><Txt v="small" style={{ fontFamily: font.bold }}>{egp(amount)}</Txt></HRow>
      ))}
      {partial ? <Txt v="xs" center color={c.warn}>{t('home.payPartial')}</Txt> : null}
    </Card>
  );
}
