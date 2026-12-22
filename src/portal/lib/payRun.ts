import { compareStaff } from "./staff-order";
import { today, type Row } from "./domain";

/** The pay run a page should open on: the last cycle that has ended, or the current one. */
export function lastEndedCycle(cycles: Row[], now = today()): Row | undefined {
  return [...cycles]
    .filter((c) => c.ends_on < now)
    .sort((a, b) => b.ends_on.localeCompare(a.ends_on))[0];
}

/** Employees who are paid in a cycle (the owner account is never paid). */
export function payrollPeople(
  cycle: Row | undefined,
  employees: Row[],
  profiles: Row[],
  primary?: string,
): Row[] {
  if (!cycle) return [];
  return employees
    .filter(
      (e) =>
        e.id !== primary &&
        e.joined_on <= cycle.ends_on &&
        (!e.ended_on || e.ended_on >= cycle.starts_on) &&
        profiles.some((p) => p.id === e.id),
    )
    .map((e) => {
      const p = profiles.find((x) => x.id === e.id);
      return { ...e, role: p?.role, job_title: p?.job_title, full_name: p?.full_name || "—", avatar_path: p?.avatar_path, active: p?.active !== false };
    })
    .sort(compareStaff);
}

/** Who still has a salary that is fixed but not received, for one cycle. */
export function payrollProgress(
  cycle: Row | undefined,
  people: Row[],
  statements: Row[],
) {
  const rows = people.map((p) => ({
    person: p,
    statement: statements.find(
      (s) => s.employee_id === p.id && s.cycle_id === cycle?.id && s.kind === "payroll",
    ),
  }));
  const fixed = rows.filter((r) => ["approved", "paid"].includes(r.statement?.status));
  const paid = rows.filter((r) => r.statement?.status === "paid");
  const due = fixed.filter((r) => r.statement?.status === "approved" && Number(r.statement.amount) > 0);
  return {
    rows,
    unfixed: rows.length - fixed.length,
    paidCount: paid.length,
    dueCount: due.length,
    dueTotal: due.reduce((n, r) => n + Number(r.statement!.amount), 0),
    paidTotal: paid.reduce((n, r) => n + Number(r.statement!.amount), 0),
  };
}

export const shiftDay = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The day the daily job fixes this kind automatically (salaries: the day after the cycle; rewards: on their payday, the 15th, so the merchant review stays open until then). */
export const autoFixDay = (cycle: Row, kind: "payroll" | "incentive") =>
  kind === "payroll" ? shiftDay(cycle.ends_on, 1) : cycle.incentive_due_on;

/** The cycle right before this one. */
export const previousCycle = (cycles: Row[], cycle: Row) =>
  [...cycles].filter((c) => c.ends_on < cycle.starts_on).sort((a, b) => b.ends_on.localeCompare(a.ends_on))[0];

/** Progress of one kind of payment in a cycle. */
export function kindProgress(cycle: Row | undefined, people: Row[], statements: Row[], kind: "payroll" | "incentive") {
  return payrollProgress(
    cycle,
    people,
    statements.filter((s) => s.kind === kind).map((s) => ({ ...s, kind: "payroll" })),
  );
}
