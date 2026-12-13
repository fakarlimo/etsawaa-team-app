import type { Row } from "./domain";
import { accountPauseOverlaps } from "./account-pauses";

/**
 * Same rule as the website (src/lib/staff-visibility.ts): the current period uses today's status,
 * past and future periods use pause overlap; deactivated or left people count as suspended.
 */
export function staffSuspended(person: Row, pauses: Row[], day: string, period?: Row) {
  const historical = !!period && period.ends_on < day;
  const future = !!period && period.starts_on > day;
  const start = historical || future ? period.starts_on : day;
  const end = historical || future ? period.ends_on : day;
  const inactive = person.active === false && (!historical ||
    !pauses.some((p) => p.profile_id === person.id && !p.resumes_on && p.starts_on > end));
  return inactive || (!!person.ended_on && person.ended_on < start) ||
    accountPauseOverlaps(pauses, person.id, start, end) || (!historical && !future && person.paused_today === true);
}

/** Not working in the period from..to (see staffSuspended), judged on `today`. */
export function awayInPeriod(person: Row | undefined, pauses: Row[], from: string, to: string, today = cairoToday()) {
  if (!person) return false;
  return staffSuspended(person, pauses, today, { starts_on: from, ends_on: to });
}

const cairoToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

/**
 * Lists hide suspended staff unless they have records in the period (never hide money or history)
 * or are picked in a filter. `show` reveals them all.
 */
export function hideAway<T>(rows: T[], options: { away: (row: T) => boolean; hasRecords?: (row: T) => boolean; keep?: (row: T) => boolean; show: boolean }) {
  const hideable = rows.filter((r) => options.away(r) && !options.hasRecords?.(r) && !options.keep?.(r));
  const hidden = new Set(hideable);
  return { shown: options.show ? rows : rows.filter((r) => !hidden.has(r)), count: hideable.length };
}
