import type { Row } from "./domain";
import { accountPauseOverlaps } from "./account-pauses";

/** Not working in the period: a deactivated account, or a suspension/pause that overlaps it. */
export function awayInPeriod(person: Row | undefined, pauses: Row[], from: string, to: string) {
  if (!person) return false;
  return person.active === false || accountPauseOverlaps(pauses, String(person.id), from, to);
}

/**
 * Lists hide staff who are away for the period being viewed, unless they have records in it
 * (never hide money or history) or are picked in a filter. `show` reveals them all.
 */
export function hideAway<T>(rows: T[], options: { away: (row: T) => boolean; hasRecords?: (row: T) => boolean; keep?: (row: T) => boolean; show: boolean }) {
  const hideable = rows.filter((r) => options.away(r) && !options.hasRecords?.(r) && !options.keep?.(r));
  const hidden = new Set(hideable);
  return { shown: options.show ? rows : rows.filter((r) => !hidden.has(r)), count: hideable.length };
}
