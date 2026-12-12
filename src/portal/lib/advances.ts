import type { Row } from "./domain";

export const advanceStates: Record<string, string> = {
  pending: "في انتظار الخصم", partly: "خُصم جزء ورُحّل الباقي", done: "خُصمت بالكامل", cancelled: "ملغاة",
};
const cents = (n: unknown) => Math.round(Number(n || 0) * 100);
export function advanceAvailable(base: number, outstanding: number) {
  return Math.max(0, cents(base) - cents(outstanding)) / 100;
}
export function advanceDeducted(id: string, statements: Row[], except?: string) {
  return statements.filter((s) => s.id !== except && s.kind === "payroll" && ["approved", "paid"].includes(s.status))
    .reduce((n, s) => n + (s.snapshot?.advances || []).filter((a: Row) => a.id === id).reduce((v: number, a: Row) => v + cents(a.deducted), 0), 0) / 100;
}
/** Allocate in integer cents, oldest first, using approved/paid snapshots as the ledger. */
export function deductAdvances(pay: number, advances: Row[], statements: Row[], cycles: Row[], employee: string, cycle: Row) {
  const own = statements.find((s) => s.employee_id === employee && s.cycle_id === cycle.id && s.kind === "payroll");
  let available = Math.max(0, cents(pay)), due = 0, deducted = 0;
  const entries = advances.filter((a) => a.employee_id === employee && a.status === "active" && cycles.some((c) => c.id === a.repay_cycle_id && c.starts_on <= cycle.starts_on))
    .sort((a, b) => a.given_on.localeCompare(b.given_on) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .flatMap((a) => {
      const balance = Math.max(0, cents(a.amount) - cents(advanceDeducted(a.id, statements, own?.id)));
      if (!balance) return [];
      const take = Math.min(balance, available); available -= take; due += balance; deducted += take;
      return [{ id: a.id, given_on: a.given_on, amount: Number(a.amount), deducted: take / 100 }];
    });
  return { amount: available / 100, pay_before_advances: pay, advances: entries, advances_total: deducted / 100, advances_carried: (due - deducted) / 100 };
}
export function advanceRows(db: Record<string, Row[]>, employee?: string | null, cycle?: string | null) {
  return (db.advances || []).filter((a) => (!employee || a.employee_id === employee) && (!cycle || a.repay_cycle_id === cycle || db.statements.some((s) => s.employee_id === a.employee_id && s.cycle_id === cycle && s.kind === "payroll" && ["approved", "paid"].includes(s.status) && s.snapshot?.advances?.some((x: Row) => x.id === a.id && Number(x.deducted) > 0))))
    .map<Row>((a) => {
      const deducted = advanceDeducted(a.id, db.statements), remaining = advanceAvailable(a.amount, deducted);
      const c = db.work_cycles.find((c) => c.id === a.repay_cycle_id);
      return { ...a, deducted, remaining, repay_starts_on: c?.starts_on, repay_ends_on: c?.ends_on,
        person_name: db.profiles.find((p) => p.id === a.employee_id)?.full_name,
        recorded_by: db.profiles.find((p) => p.id === a.created_by)?.full_name,
        state: a.status === "cancelled" ? "cancelled" : !remaining ? "done" : deducted > 0 ? "partly" : "pending" };
    }).sort((a, b) => b.given_on.localeCompare(a.given_on) || b.created_at.localeCompare(a.created_at));
}
