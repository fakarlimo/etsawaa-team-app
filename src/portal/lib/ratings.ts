export type RatingBand = { min: number; outcome: "none" | "penalty" | "commission" | "bonus"; amount?: number };
export type RatingSettings = {
  enabled_from: string; normal_max: number; over_max: number; show_over_100: boolean;
  bands: RatingBand[]; commission_attendance: boolean; commission_rated: boolean;
};
export const defaultRatingSettings: RatingSettings = {
  enabled_from: "2026-11-26", normal_max: 5, over_max: 10, show_over_100: true,
  bands: [{ min: 80, outcome: "none" }, { min: 70, outcome: "penalty", amount: 200 }, { min: 60, outcome: "penalty", amount: 500 }, { min: 0, outcome: "commission" }],
  commission_attendance: true, commission_rated: true,
};
export type RatingDay = { day: string; score?: number | null; status?: string | null };
export type RatingSummary = {
  employee_id: string; pct: number | null; pct_to_date: number | null;
  rater_names?: Record<string, string>;
  counted_days: number; missing_days: number; missing_dates?: string[];
  outcome: RatingBand["outcome"]; amount: number | null; ready: boolean;
  review: { id: string; outcome: string; pct: number; adjustment_id?: string | null } | null;
};
export function scoreTone(score: number, normalMax: number) {
  return score > normalMax ? "over" : score / normalMax >= 0.8 ? "green" : score / normalMax >= 0.6 ? "amber" : "red";
}
export function countedDays(days: RatingDay[], tracksAttendance = true) {
  return {
    counted: days.filter((d) => d.score != null && (!tracksAttendance || !d.status || d.status === "present")),
    missing: tracksAttendance ? days.filter((d) => d.status === "present" && d.score == null) : [],
  };
}
export function ratingCeiling({ normal_max, over_max }: Pick<RatingSettings, "normal_max" | "over_max">) {
  return over_max * 100 / normal_max;
}
export function cyclePct(days: RatingDay[], normalMax: number, tracksAttendance = true, overMax = 50): number | null {
  const { counted } = countedDays(days, tracksAttendance);
  if (!counted.length) return null;
  const pct = counted.reduce((n, d) => n + Number(d.score), 0) * 100 / (counted.length * normalMax);
  const ceiling = ratingCeiling({ normal_max: normalMax, over_max: overMax });
  return pct >= ceiling ? ceiling : Math.min(Math.round(pct), ceiling);
}
export function outcomeFor(pct: number | null, settings: RatingSettings): RatingBand {
  const ceiling = ratingCeiling(settings);
  return pct == null ? { min: 0, outcome: "none" }
    : settings.bands.find((b) => pct <= ceiling && (pct === ceiling ? pct : Math.min(Math.round(pct), ceiling)) >= b.min) || { min: 0, outcome: "none" };
}
export function monetaryBand(outcome: RatingBand["outcome"]) {
  return outcome === "bonus" || outcome === "penalty";
}
export function displayPct(pct: number | null, showOver100: boolean) {
  return { value: pct == null ? null : showOver100 ? pct : Math.min(100, pct), aboveTarget: pct != null && pct > 100 && !showOver100 };
}
export function validRatingSettings(p: RatingSettings): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(p.enabled_from) && Number.isInteger(p.normal_max) && p.normal_max >= 1 && p.normal_max <= 20 &&
    Number.isInteger(p.over_max) && p.over_max >= p.normal_max && p.over_max <= 50 &&
    [p.show_over_100, p.commission_attendance, p.commission_rated].every((v) => typeof v === "boolean") &&
    Array.isArray(p.bands) && p.bands.length > 0 && p.bands.at(-1)?.min === 0 &&
    p.bands.every((b, i) => Number.isFinite(b.min) && b.min >= 0 && b.min <= ratingCeiling(p) && (!i || b.min < p.bands[i - 1].min) &&
      ["none", "penalty", "commission", "bonus"].includes(b.outcome) && (b.outcome !== "bonus" || b.min >= 100) &&
      (!monetaryBand(b.outcome) || (b.amount != null && b.amount > 0 && b.amount <= 999999999999.99 && Number(b.amount.toFixed(2)) === b.amount)));
}
export function shiftRatingDay(day: string, n: number) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}
export function ratingDays(start: string, end: string): string[] {
  const days: string[] = [];
  for (let d = start; d <= end; d = shiftRatingDay(d, 1)) days.push(d);
  return days;
}
