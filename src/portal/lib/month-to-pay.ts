import type { Row } from "./domain";

const isAds = (text: string) => /\bads?\b|advert|marketing|إعلان|اعلان/i.test(text);
const add = (a: number, b: unknown) => Math.round((a + (Number(b) || 0)) * 100) / 100;

export type Estimate = { employee: string; cycle: string; kind: "payroll" | "incentive"; data?: Row };
export type CyclePay = {
  cycle: Row;
  /** The cycle has not ended: its amounts are only expected and are not due. */
  running: boolean;
  salaries: number; rewards: number; total: number;
  /** Employees whose salary or reward is not closed although the cycle has ended. */
  openSalaries: string[]; openRewards: string[];
};

/**
 * What is still to pay to staff, one entry per work cycle and never two cycles added together: fixed amounts that are
 * not paid, and the server's calculation for what is not fixed. The latest ended cycle and the running one always
 * appear; an older one only while something in it is unpaid or not closed. Newest ended cycle first, running one last.
 */
export function cyclesToPay(cycles: Row[], ledger: Row[], statements: Row[], estimates: Estimate[], now: string): CyclePay[] {
  const latest = cycles.filter((c) => c.ends_on < now).sort((a, b) => b.ends_on.localeCompare(a.ends_on))[0];
  const cycleOf = new Map(statements.map((s) => [s.id, s.cycle_id]));
  return cycles.filter((c) => c.starts_on <= now).map((cycle) => {
    const running = cycle.ends_on >= now;
    const pay: CyclePay = { cycle, running, salaries: 0, rewards: 0, total: 0, openSalaries: [], openRewards: [] };
    for (const row of ledger) {
      if (row.source_kind !== "statement" || row.payment || cycleOf.get(row.source_id) !== cycle.id) continue;
      const part = row.category === "Incentives and bonuses" ? "rewards" : "salaries";
      pay[part] = add(pay[part], row.amount);
    }
    for (const { employee, cycle: id, kind, data } of estimates) {
      if (id !== cycle.id || !data) continue;
      const amount = Number(kind === "payroll" && running ? data.expected_amount ?? data.amount : data.amount) || 0;
      const part = kind === "payroll" ? "salaries" : "rewards";
      pay[part] = add(pay[part], amount);
      // Somebody with nothing to receive needs closing only while details of the latest cycle are missing.
      const incomplete = cycle === latest && ((kind === "payroll" && Number(data.missing_days) > 0) || Number(data.pending_requests) > 0);
      if (!running && (amount !== 0 || incomplete)) pay[kind === "payroll" ? "openSalaries" : "openRewards"].push(employee);
    }
    pay.total = add(pay.salaries, pay.rewards);
    return pay;
  }).filter((p) => p.running || p.cycle === latest || p.total !== 0 || p.openSalaries.length || p.openRewards.length)
    .sort((a, b) => Number(a.running) - Number(b.running) || b.cycle.ends_on.localeCompare(a.cycle.ends_on));
}

/** Every unpaid subscription, advertisement and bill due up to a day, in EGP. Staff pay is not here. */
export function billsToPay(ledger: Row[], until: string) {
  const sums = { subscriptions: 0, ads: 0, bills: 0 };
  for (const row of ledger) {
    if (row.payment || row.direction === "receivable" || row.currency !== "EGP" || row.source_kind === "statement" || row.due_on > until) continue;
    const part = isAds(`${row.category} ${row.name}`) ? "ads" : row.source_kind === "subscription" ? "subscriptions" : "bills";
    sums[part] = add(sums[part], row.amount);
  }
  return { ...sums, total: add(add(sums.subscriptions, sums.ads), sums.bills) };
}
