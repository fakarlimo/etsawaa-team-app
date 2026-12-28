import { Pressable, View } from 'react-native';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { command, usePrimaryAdmin, useRows } from '../../portal/lib/api';
import { cycleName, dateText, money, today, type Row } from '../../portal/lib/domain';
import { financeRows } from '../../portal/lib/finance';
import { billsToPay, cyclesToPay, type CyclePay } from '../../portal/lib/month-to-pay';
import { payrollPeople } from '../../portal/lib/payRun';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { openPath } from '../../ui/nav';
import { Bone, Button, Card, Icon, Row as HRow, Txt } from '../../ui/primitives';

/** Administrators: what is due now, each work cycle on its own, and a red notice while a cycle is not closed (as the website). */
export function MonthToPay() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const lang = i18n.language, now = today();
  const obligations = useRows('financial_obligations'), payments = useRows('payments'), expenses = useRows('expenses');
  const occurrences = useRows('subscription_occurrences'), subscriptions = useRows('subscriptions'), statements = useRows('statements');
  const employees = useRows('employees'), profiles = useRows('profiles'), settings = useRows('system_settings'), cycles = useRows('work_cycles');
  const primary = usePrimaryAdmin();
  const queries = [obligations, payments, expenses, occurrences, subscriptions, statements, employees, profiles, settings, cycles];
  const ready = queries.every((q) => q.isSuccess);
  // The running cycle and the three before it: a cycle nobody closed must not disappear from the card.
  const recent = (cycles.data ?? []).filter((x) => x.starts_on <= now).sort((a, b) => b.starts_on.localeCompare(a.starts_on)).slice(0, 4);
  const open = !ready ? [] : recent.flatMap((row) => payrollPeople(row, employees.data!, profiles.data!, primary)
    .flatMap((person) => (['payroll', 'incentive'] as const)
      .filter((kind) => !statements.data!.some((s) => s.employee_id === person.id && s.cycle_id === row.id && s.kind === kind && ['approved', 'paid'].includes(s.status)))
      .map((kind) => ({ employee: String(person.id), cycle: String(row.id), kind }))));
  const estimates = useQueries({ queries: open.map((x) => ({
    queryKey: ['estimate', x.employee, x.cycle, x.kind], staleTime: 60_000, retry: 1,
    queryFn: ({ signal }: { signal: AbortSignal }) => command('calculate_statement', { employee_id: x.employee, cycle_id: x.cycle, kind: x.kind }, undefined, signal) as Promise<Row>,
  })) });
  const egp = (n: number) => money(n, 'EGP', lang);
  const day = (d: string) => dateText(d, lang);
  const names = (ids: string[]) => ids.map((id) => profiles.data?.find((p) => p.id === id)?.full_name || '—').join(lang === 'ar' ? '، ' : ', ');
  const failed = queries.some((q) => q.isError);
  const loading = !failed && (!ready || estimates.some((q) => q.isLoading));
  const ledger = ready && !loading ? financeRows(obligations.data!, payments.data!, expenses.data!, occurrences.data!, subscriptions.data!, statements.data!) : null;
  const parts = ledger ? cyclesToPay(cycles.data!, ledger, statements.data!, open.map((x, i) => ({ ...x, data: estimates[i]?.data })), now) : [];
  const ended = parts.filter((p) => !p.running), running = parts.filter((p) => p.running);
  // Bills up to the last payday of the cycle being paid, or up to today once that day has passed.
  const until = [now, ...ended.slice(0, 1).map((p) => String(p.cycle.incentive_due_on))].sort().at(-1)!;
  const bills = ledger ? billsToPay(ledger, until) : null;
  const total = ended.reduce((n, p) => n + p.total, 0) + (bills?.total ?? 0);

  const line = (icon: string, label: string, amount: number, note?: string) => (
    <HRow key={label} gap={10} style={{ opacity: amount ? 1 : 0.6 }}>
      <Icon name={icon} size={17} color={c.inkMuted} />
      <View style={{ flex: 1 }}><Txt v="small">{t(label)}</Txt>{note ? <Txt v="xs" color={c.inkMuted}>{note}</Txt> : null}</View>
      <Txt v="small" style={{ fontFamily: font.bold }}>{egp(amount)}</Txt>
    </HRow>
  );
  const box = (key: string, title: string, sub: string, amount: number, children: React.ReactNode, red = false) => (
    <View key={key} style={{ backgroundColor: c.cardAlt, borderRadius: 16, padding: 12, gap: 10, borderWidth: 1, borderColor: red ? c.brand : c.line }}>
      <HRow gap={8} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}><Txt v="bodyBold">{title}</Txt><Txt v="xs" color={c.inkMuted}>{sub}</Txt></View>
        <Txt v="bodyBold">{egp(amount)}</Txt>
      </HRow>
      {children}
    </View>
  );
  const alert = (p: CyclePay, tab: 'salaries' | 'rewards', text: string) => (
    <Pressable accessibilityRole="button" onPress={() => openPath(`/pay-run?tab=${tab}&cycle=${p.cycle.id}`)}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: c.brandSoft, borderRadius: 12, padding: 10, opacity: pressed ? 0.7 : 1 })}>
      <Icon name="triangle-alert" size={16} color={c.brand} />
      <Txt v="xs" color={c.brand} style={{ flex: 1, fontFamily: font.bold }}>{text}</Txt>
      <Icon name="chevron-forward" size={16} color={c.brand} />
    </Pressable>
  );
  const block = (p: CyclePay) => {
    const isOpen = p.openSalaries.length + p.openRewards.length > 0;
    return box(p.cycle.id, t('Cycle of {{month}}', { month: cycleName(p.cycle, lang) }),
      `${day(p.cycle.starts_on)} – ${day(p.cycle.ends_on)}${p.running ? ` · ${t('Still running, expected amounts')}` : ''}`, p.total, <>
        {line('banknote', 'Salaries', p.salaries, t('Payday {{date}}', { date: day(p.cycle.salary_due_on) }))}
        {line('gift', 'Rewards', p.rewards, t('Payday {{date}}', { date: day(p.cycle.incentive_due_on) }))}
        {p.openSalaries.length ? alert(p, 'salaries', t('Salaries of this cycle are not closed: {{names}}', { names: names(p.openSalaries) })) : null}
        {p.openRewards.length ? alert(p, 'rewards', t('Rewards of this cycle are not closed: {{names}}', { names: names(p.openRewards) })) : null}
        {!p.running && !isOpen && p.total === 0 ? <HRow gap={8}><Icon name="circle-check" size={16} color={c.ok} /><Txt v="xs" color={c.ok} style={{ flex: 1 }}>{t('Nothing is left to pay in this cycle.')}</Txt></HRow> : null}
      </>, isOpen);
  };
  return (
    <Card>
      <Txt v="h3" center>{t('Total to pay')}</Txt>
      {failed ? <>
        <Txt v="small" center color={c.inkMuted}>{t('Something went wrong')}</Txt>
        <Button small kind="soft" title={t('Retry')} style={{ alignSelf: 'center' }} onPress={() => queries.forEach((q) => { if (q.isError) void q.refetch(); })} />
      </> : !bills ? <><Bone style={{ height: 40, borderRadius: 12 }} /><Bone style={{ height: 150, borderRadius: 16 }} /></> : <>
        <Txt v="number" center color={c.brand}>{egp(total)}</Txt>
        <Txt v="xs" center color={c.inkMuted}>{t('Ended cycles, and bills due up to {{date}}', { date: day(until) })}</Txt>
        {ended.map(block)}
        {box('bills', t('Subscriptions and bills'), t('Due up to {{date}}', { date: day(until) }), bills.total, <>
          {line('calendar-days', 'Subscriptions', bills.subscriptions)}{line('megaphone', 'home.payAds', bills.ads)}{line('receipt', 'home.payBills', bills.bills)}
        </>)}
        {running.map(block)}
        {running.length ? <Txt v="xs" center color={c.inkMuted}>{t('The running cycle is not part of the total until it ends.')}</Txt> : null}
        {estimates.some((q) => q.isError) ? <Txt v="xs" center color={c.warn}>{t('Some salaries could not be calculated, so the total is not complete.')}</Txt> : null}
      </>}
      <Button small kind="soft" title={t('Open finance')} onPress={() => openPath('/finance')} />
    </Card>
  );
}
