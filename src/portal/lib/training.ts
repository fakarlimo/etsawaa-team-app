import { shiftDay } from "./payRun";
import { today, type Row } from "./domain";

export type TrainingPeriod = {
  id: string;
  employee_id: string;
  starts_on: string;
  planned_days: number;
  ends_on: string;
  paid: boolean;
  ended_early_on: string | null;
  ended_by: string | null;
  back_pay: boolean | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  note: string;
  created_at: string;
  created_by: string;
};

export function trainingOn(periods: TrainingPeriod[], employeeId: string, day = today()) {
  return periods.find((period) => period.employee_id === employeeId && !period.cancelled_at &&
    period.starts_on <= day && period.ends_on >= day);
}

export function trainingInput(value: Row) {
  if (!value.training_enabled) return null;
  const days = Number(value.training_days);
  if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error("INVALID_TRAINING_DAYS");
  return {
    starts_on: String(value.training_start || ""),
    planned_days: days,
    paid: value.training_pay === "paid",
    note: String(value.training_note || "").trim(),
  };
}

export function trainingRegularOn(periods: TrainingPeriod[], end: string) {
  let regularOn = shiftDay(end, 1);
  for (const next of periods.filter((p) => !p.cancelled_at).sort((a, b) => a.starts_on.localeCompare(b.starts_on))) {
    if (next.starts_on === regularOn) regularOn = shiftDay(next.ends_on, 1);
  }
  return regularOn;
}
