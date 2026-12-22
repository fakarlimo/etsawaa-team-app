import type { Row } from "./domain";
import { accountPausedOn } from "./account-pauses";

export type ActivityKind = "comment" | "photo" | "voice" | "created";
export type WorkActivity = {
  business_id: string;
  business_name: string;
  business_status: string;
  author_id: string;
  kind: ActivityKind;
  created_at: string;
};

const cairoCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
});
export const cairoDay = (timestamp: string | number | Date = Date.now()) =>
  cairoCalendar.format(new Date(timestamp));

export function isNewMerchant(createdAt: string | null | undefined, day: string) {
  const instant = Date.parse(createdAt || "");
  return Number.isFinite(instant) && cairoDay(instant) === day;
}

/** Find the first instant on the next Cairo day, including a skipped midnight. */
export function nextCairoMidnight(now: number) {
  const day = cairoDay(now);
  let lastToday = now;
  let firstTomorrow = now + 26 * 60 * 60 * 1000;
  while (firstTomorrow - lastToday > 1) {
    const middle = Math.floor((lastToday + firstTomorrow) / 2);
    if (cairoDay(middle) === day) lastToday = middle;
    else firstTomorrow = middle;
  }
  return firstTomorrow;
}

export function validActivityDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function shiftWorkDay(day: string, offset: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export const workTime = (timestamp: string, language: string) =>
  new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit", hourCycle: "h12",
  }).format(new Date(timestamp));

export const workDate = (day: string, language: string) =>
  new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo", weekday: "long", year: "numeric", month: "long", day: "numeric",
  }).format(new Date(`${day}T12:00:00Z`));

/** Stable tie rule, independent of response order: instant, merchant ID, kind, author ID. */
export function compareActivity(a: WorkActivity, b: WorkActivity) {
  return Date.parse(a.created_at) - Date.parse(b.created_at) ||
    a.business_id.localeCompare(b.business_id) || a.kind.localeCompare(b.kind) || a.author_id.localeCompare(b.author_id);
}

export function activityOnDay(rows: WorkActivity[], day: string) {
  return rows.filter((r) => cairoDay(r.created_at) === day).sort(compareActivity);
}

export function employeeStarts(rows: WorkActivity[]) {
  const groups = new Map<string, { author_id: string; first: WorkActivity; last: WorkActivity; merchantIds: Set<string>; createdIds: Set<string> }>();
  for (const row of [...rows].sort(compareActivity)) {
    let group = groups.get(row.author_id);
    if (!group) {
      group = { author_id: row.author_id, first: row, last: row, merchantIds: new Set(), createdIds: new Set() };
      groups.set(row.author_id, group);
    }
    group.last = row;
    group.merchantIds.add(row.business_id);
    if (row.kind === "created") group.createdIds.add(row.business_id);
  }
  return [...groups.values()];
}

/** The work-start board is for employees only: administrators and team leaders never appear. */
export function staffActivity(rows: WorkActivity[], profiles: Row[]) {
  const staff = new Set(profiles.filter((p) => p.role === "employee").map((p) => p.id));
  return rows.filter((r) => staff.has(r.author_id));
}

export function notStarted(day: string, profiles: Row[], employees: Row[], attendance: Row[], activity: WorkActivity[], pauses: Row[] = []) {
  const started = new Set(activity.map((a) => a.author_id));
  const employment = new Map(employees.map((e) => [e.id, e]));
  const statuses = new Map(attendance.filter((a) => a.day === day).map((a) => [a.employee_id, a.status]));
  return profiles.filter((p) => {
    const e = employment.get(p.id);
    return p.role === "employee" && e &&
      e.joined_on <= day && (!e.ended_on || e.ended_on >= day) && !started.has(p.id);
  }).map<Row>((p) => ({ ...p, title: employment.get(p.id)?.title,
    suspended: accountPausedOn(pauses, p.id, day),
    attendance: accountPausedOn(pauses, p.id, day) ? "absent" : statuses.get(p.id) || "not_marked" }))
    .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
}

export type MerchantActivity = {
  first: WorkActivity; last: WorkActivity; counts: Record<ActivityKind, number>; authors: string[];
};
export function merchantActivity(rows: WorkActivity[], author = "") {
  const groups = new Map<string, MerchantActivity>();
  for (const row of [...rows].sort(compareActivity)) {
    if (author && row.author_id !== author) continue;
    let group = groups.get(row.business_id);
    if (!group) {
      group = { first: row, last: row, counts: { comment: 0, photo: 0, voice: 0, created: 0 }, authors: [] };
      groups.set(row.business_id, group);
    }
    group.last = row;
    group.counts[row.kind]++;
    if (!group.authors.includes(row.author_id)) group.authors.push(row.author_id);
  }
  return groups;
}

/** Each source row is one activity. Never join photo posts to their photos. */
export function activityFromSources(businesses: Row[], comments: Row[], posts: Row[], voices: Row[]): WorkActivity[] {
  const merchants = new Map(businesses.filter((b) => b.kind === "merchant").map((b) => [b.id, b]));
  const created: WorkActivity[] = [...merchants.values()].filter((b) => b.original_owner_id && b.created_at)
    .map((b) => ({ business_id: b.id, business_name: b.name, business_status: b.status,
      author_id: b.original_owner_id, kind: "created", created_at: b.created_at }));
  return created.concat(([[comments, "comment"], [posts, "photo"], [voices, "voice"]] as const).flatMap(([rows, kind]) =>
    rows.flatMap((row) => {
      const b = merchants.get(row.business_id);
      return b ? [{ business_id: b.id, business_name: b.name, business_status: b.status,
        author_id: row.author_id, kind, created_at: row.created_at }] : [];
    })));
}
