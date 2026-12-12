import { useState } from "react";
import { command, useEmployeeAccountPauses, usePrimaryAdmin, useRatingSummary, useRows } from "../../lib/api";
import { today, cycleFor, type Row } from "../../lib/domain";
import { accountPausedOn } from "../../lib/account-pauses";
import { defaultRatingSettings, type RatingSettings } from "../../lib/ratings";

export function useRatingSettings() {
  const query = useRows("system_settings");
  const settings: RatingSettings = { ...defaultRatingSettings, ...query.data?.find((s) => s.key === "ratings")?.value };
  return { settings, query };
}
export function useRatings(initialCycle = "") {
  const [selected, setSelected] = useState(initialCycle);
  const cycles = useRows("work_cycles");
  const employees = useRows("employees");
  const profiles = useRows("profiles");
  const ratings = useRows("daily_ratings");
  const attendance = useRows("attendance_records");
  const rules = useRows("compensation_rules");
  const terms = useRows("employee_cycle_terms");
  const pauses = useEmployeeAccountPauses();
  const primary = usePrimaryAdmin();
  const { settings } = useRatingSettings();
  const now = today();
  const cycle: Row = cycles.data?.find((c) => c.id === selected || c.starts_on === selected) || cycles.data?.find((c) => c.starts_on <= now && c.ends_on >= now) || cycleFor(now);
  const summary = useRatingSummary(cycle.id);
  const payFor = (employee: string, day = cycle.starts_on) => {
    const sorted = [...(rules.data || [])].filter((r) => r.effective_on <= day).sort((a, b) => b.effective_on.localeCompare(a.effective_on));
    return terms.data?.find((t) => t.employee_id === employee && t.cycle_id === cycle.id) || sorted.find((r) => r.employee_id === employee) || sorted.find((r) => !r.employee_id);
  };
  const tracks = (employee: string) => payFor(employee)?.pay_mode !== "commission" || settings.commission_attendance;
  // Only employees are rated; administrators and team leaders never are.
  const rated = (e: Row, day: string) => e.id !== primary && profiles.data?.some((p) => p.id === e.id && p.role === "employee" && (p.active || !accountPausedOn(pauses.data || [], e.id, day))) && !accountPausedOn(pauses.data || [], e.id, day) && e.joined_on <= day && (!e.ended_on || e.ended_on >= day) && (payFor(e.id, day)?.pay_mode !== "commission" || settings.commission_rated);
  const go = async (day: string) => {
    const c = await command("ensure_cycle", { day });
    await cycles.refetch(); setSelected(c.id);
  };
  return { cycle, cycles, employees, profiles, ratings, attendance, pauses, settings, summary, tracks, rated, payFor, go };
}
