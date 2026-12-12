import type { Row } from "./domain";
import { addDays, cairoDate, cairoToday } from "./workspace";

/**
 * Helpers for work lists over a period. They never call t(); each returns a
 * translation key (and values) so every screen can translate in its own way.
 */
export type WorkPeriod = { startsOn: string; endsOn: string };

export const isWorkItemActive = (item: Row, day: string) =>
  item.starts_on <= day && item.ends_on >= day &&
  (!item.ended_at || cairoDate(String(item.ended_at)) >= day);

export const workItemsFor = (items: Row[], employeeId: string) =>
  items.filter((item) => item.employee_id === employeeId && !item.ended_at)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on) || a.ends_on.localeCompare(b.ends_on));

export const openItemsOn = (items: Row[], day = cairoToday()) => items.filter((item) => isWorkItemActive(item, day));

export const itemsActiveOn = (items: Row[], day: string) =>
  items.filter((item) => isWorkItemActive(item, day) && item.starts_on <= day);

/** Days left in a period, today included; null when the period already ended. */
export function daysLeft(endsOn: string, day = cairoToday()): number | null {
  const end = new Date(`${endsOn}T12:00:00Z`).getTime();
  const start = new Date(`${day}T12:00:00Z`).getTime();
  const diff = Math.round((end - start) / 86400000);
  return diff < 0 ? null : diff;
}

/** The phrase for days left: "{{count}} days left" with the count, or a fixed sentence. */
export function remainingText(days: number | null): { key: string; count?: number } {
  if (days === null) return { key: "Finished" };
  if (days === 0) return { key: "Last day" };
  if (days === 1) return { key: "One day left" };
  return { key: "{{count}} days left", count: days };
}



/** "From {{from}} to {{to}}" for a period, or "One day only". */
export type PeriodLabel = { key: string; values: Record<string, string> };
export function periodLabel(item: Row, language: string): PeriodLabel {
  const fmt = (day: string) =>
    new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-GB", {
      timeZone: "Africa/Cairo", day: "numeric", month: "long",
    }).format(new Date(`${day}T12:00:00Z`));
  if (item.starts_on === item.ends_on) return { key: "One day only", values: { day: fmt(item.starts_on) } };
  return { key: "From {{from}} to {{to}}", values: { from: fmt(item.starts_on), to: fmt(item.ends_on) } };
}

/** The period plus what is left, as two keys the screen joins with a separator. */
export function periodWithRemaining(item: Row, language: string, day = cairoToday()) {
  return { period: periodLabel(item, language), remaining: remainingText(daysLeft(item.ends_on, day)) };
}

/** Worked / not worked of one employee's open list on a day. */
export function listProgress(progressRows: Row[], employeeId: string, day = cairoToday()) {
  const rows = progressRows.filter((row) => row.employee_id === employeeId);
  const total = rows.length;
  const worked = rows.filter((row) => row.worked).length;
  return { worked, total, notWorked: Math.max(0, total - worked), pct: total ? Math.round((worked / total) * 100) : 0 };
}

/**
 * A short description of a day's work on one merchant, built from the four kinds.
 * Returns null when nothing was recorded that day.
 */
export function workSummary(activity: Row[]): { kind: string; at: string } | null {
  const last = [...activity].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  return last ? { kind: { comment: "Comment", voice: "Voice note", photo: "Photo", status: "Status change" }[String(last.kind)] || "Comment", at: String(last.created_at) } : null;
}

/**
 * One mark per merchant for a day: on a list and worked, on a list and not worked,
 * expired without work, or not listed.
 */
export type WorkMark = "worked" | "pending" | "expired" | "none";

export function workMarks(items: Row[], progress: Row[], day = cairoToday()): Map<string, WorkMark> {
  const marks = new Map<string, WorkMark>();
  const byItem = new Map(progress.map((row) => [row.item_id, row]));
  for (const item of items) {
    if (isWorkItemActive(item, day)) {
      const row = byItem.get(item.id);
      marks.set(item.business_id, row?.worked_on_day ? "worked" : "pending");
    } else if (item.ends_on < day && !item.ended_at) {
      marks.set(item.business_id, "expired");
    }
  }
  return marks;
}

/** The list a merchant is on right now, if any. One open item per merchant (server rule). */
export const openItemFor = (items: Row[], businessId: string) =>
  items.find((item) => item.business_id === businessId && !item.ended_at);

export type LastWork = { at: string; kind: string };

/** The newest of the four work kinds for every merchant, whoever did it. */
export function lastWorkMap(comments: Row[], voices: Row[], photos: Row[], changes: Row[]): Map<string, LastWork> {
  const map = new Map<string, LastWork>();
  const add = (businessId: string, at: string, kind: string) => {
    const previous = map.get(businessId);
    if (!previous || previous.at < at) map.set(businessId, { at, kind });
  };
  for (const row of comments) add(row.business_id, row.created_at, "comment");
  for (const row of voices) add(row.business_id, row.created_at, "voice");
  for (const row of photos) add(row.business_id, row.created_at, "photo");
  for (const row of changes) add(row.business_id, row.created_at, "status");
  return map;
}

/** The last-worked-on filter, in Cairo days; null means no filter. */
export const lastWorkChoices = ["today", "3", "7", "older7", "older30", "never"] as const;
export type LastWorkChoice = typeof lastWorkChoices[number];

export function matchesLastWork(last: LastWork | undefined, choice: LastWorkChoice | "", day = cairoToday()): boolean {
  if (!choice) return true;
  if (choice === "never") return !last;
  if (!last) return false;
  const days = Math.max(0, Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${cairoDate(String(last.at))}T12:00:00Z`)) / 86400000));
  if (choice === "today") return days === 0;
  if (choice === "3") return days <= 3;
  if (choice === "7") return days <= 7;
  if (choice === "older7") return days > 7;
  return days > 30;
}

/** The work-list filter: which merchants are on a list now, or were worked on / not worked on. */
export const workListChoices = ["now", "worked", "pending", "expired", "none"] as const;
export type WorkListChoice = typeof workListChoices[number];

export function matchesWorkList(
  businessId: string,
  choice: WorkListChoice | "",
  items: Row[],
  progress: Row[],
  workedBy?: (item: Row) => boolean,
): boolean {
  if (!choice) return true;
  const open = items.find((item) => item.business_id === businessId && !item.ended_at);
  const did = (item: Row) => workedBy ? workedBy(item)
    : !!progress.find((row) => row.item_id === item.id)?.worked;
  if (choice === "now") return !!open;
  if (choice === "worked") return !!open && did(open);
  if (choice === "pending") return !!open && !did(open);
  if (choice === "expired") {
    const ended = items.filter((item) => item.business_id === businessId && item.ended_at)
      .sort((a, b) => String(b.ended_at).localeCompare(String(a.ended_at)))[0];
    return !open && !!ended && !did(ended);
  }
  return !items.some((item) => item.business_id === businessId);
}

/** Did the assigned employee work on the merchant within the item's period? */
export function workedWithin(item: Row, sources: { comments: Row[]; voices: Row[]; photos: Row[]; changes: Row[] }): boolean {
  const inPeriod = (row: Row) => row.business_id === item.business_id && row.author === item.employee_id &&
    cairoDate(String(row.at)) >= item.starts_on && cairoDate(String(row.at)) <= item.ends_on;
  return [...sources.comments, ...sources.voices, ...sources.photos, ...sources.changes].some(inPeriod);
}

/** The four work sources flattened with author/at names the sample and the page share. */
export function workSources(data: { comments: Row[]; voiceNotes: Row[]; photoPosts: Row[]; changes: Row[] }) {
  return {
    comments: data.comments.map((row) => ({ business_id: row.business_id, author: row.author_id, at: row.created_at })),
    voices: data.voiceNotes.map((row) => ({ business_id: row.business_id, author: row.author_id, at: row.created_at })),
    photos: data.photoPosts.map((row) => ({ business_id: row.business_id, author: row.author_id, at: row.created_at })),
    changes: data.changes.map((row) => ({ business_id: row.business_id, author: row.actor_id, at: row.created_at })),
  };
}

export const periodChoices = ["today", "three", "week", "other"] as const;
export type PeriodChoice = typeof periodChoices[number];

/** The end date of a period chip; "other" keeps the date fields. */
export function periodEnd(startsOn: string, choice: PeriodChoice, current = ""): string {
  if (choice === "today") return startsOn;
  if (choice === "three") return addDays(startsOn, 2);
  if (choice === "week") return addDays(startsOn, 6);
  return current || addDays(startsOn, 6);
}

export const isPastStart = (startsOn: string, day = cairoToday()) => !startsOn || startsOn < day;

/** Chip labels for the period choice. */
export const periodChipLabel = (choice: PeriodChoice) =>
  ({ today: "Today only", three: "3 days", week: "A week", other: "Another period" })[choice];
