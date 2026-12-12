import type { Row } from "./domain";

export function financeRows(
  obligations: Row[],
  payments: Row[],
  expenses: Row[],
  occurrences: Row[],
  subscriptions: Row[],
  statements: Row[],
): Row[] {
  const expenseMap = new Map(expenses.map((x) => [x.id, x]));
  const occurrenceMap = new Map(occurrences.map((x) => [x.id, x]));
  const subscriptionMap = new Map(subscriptions.map((x) => [x.id, x]));
  const statementMap = new Map(statements.map((x) => [x.id, x]));
  const paymentMap = new Map(payments.map((x) => [x.obligation_id, x]));
  return obligations
    .filter((o) => !o.voided)
    .map((o) => {
      const expense = expenseMap.get(o.source_id);
      const subscription = subscriptionMap.get(
        occurrenceMap.get(o.source_id)?.subscription_id,
      );
      const statement = statementMap.get(o.source_id);
      let category =
        o.source_kind === "subscription"
          ? subscription?.category
          : o.source_kind === "expense"
            ? expense?.category
            : statement?.kind === "payroll"
              ? "Salaries"
              : statement?.kind === "incentive"
                ? "Incentives and bonuses"
                : null;
      if (category === "Operations") category = "Operating expenses";
      const payment = paymentMap.get(o.id);
      return {
        ...o,
        name: o.label,
        category: category || "Other",
        renewal_on: subscription?.renews_on,
        payment,
        paid_on: payment?.paid_on,
        method: payment?.method || "",
        reference: payment?.reference || "",
        status: payment ? "paid" : "unpaid",
      };
    });
}

export function spendingSummary(
  rows: Row[],
  category: string,
  currency: string,
  from: string,
  to: string,
  today: string,
) {
  const paid = rows.filter(
    (r) =>
      r.payment &&
      r.direction !== "receivable" &&
      r.payment.paid_on <= today &&
      r.payment.currency === currency &&
      (!category || r.category === category),
  );
  const period = paid.filter(
    (r) => r.payment.paid_on >= from && r.payment.paid_on <= to,
  );
  const sum = (data: Row[]) =>
    Math.round(
      data.reduce((n, r) => n + Math.round(Number(r.payment.amount) * 100), 0),
    ) / 100;
  return { total: sum(paid), periodTotal: sum(period), period };
}
