import { merchantStatuses, supplierStatuses, today, type Row } from "./domain";

// ── Cairo day helpers ────────────────────────────────────────────────────────
/** The current Cairo date (YYYY-MM-DD). */
export const cairoToday = today;
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export type DayKind = "past" | "today" | "upcoming";
export function dayKind(day: string): DayKind {
  const now = today();
  return day < now ? "past" : day === now ? "today" : "upcoming";
}
/** The Saturday that starts the week containing this day (Cairo days). */
export function startOfWeek(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  // getUTCDay: Sunday 0 … Saturday 6 → days since Saturday
  const since = (d.getUTCDay() + 1) % 7;
  return addDays(day, -since);
}
/** "Sat 28 Nov" / "السبت 28 نوفمبر" using the portal date format. */
export function dayLabel(day: string, lang = "en", weekday = true): string {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo",
    weekday: weekday ? "long" : undefined,
    day: "numeric",
    month: "short",
  }).format(new Date(`${day}T12:00:00Z`));
}

// ── Admin filter conditions ──────────────────────────────────────────────────
// Fields and operators mirror app.admin_filter_matches in the database.
export type FilterCondition = { field: string; op: string; value: string | string[] };
export const CONDITION_FIELDS = [
  "status",
  "owner",
  "visible_to",
  "added_by",
  "source",
  "category",
  "governorate",
  "last_contact",
] as const;
export const CONDITION_OPS: Record<string, string[]> = {
  status: ["eq", "neq", "in"],
  owner: ["eq", "neq", "in"],
  visible_to: ["eq"],
  added_by: ["eq", "in"],
  source: ["eq", "neq", "in"],
  category: ["eq", "neq", "in"],
  governorate: ["eq", "neq", "in"],
  last_contact: ["none", "older_than_days"],
};
export const FILTER_KINDS = ["merchant", "shipping", "packaging"] as const;

const values = (c: FilterCondition): string[] =>
  Array.isArray(c.value) ? c.value : String(c.value ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/** Last contact of a business = its newest comment (the same rule the server uses). */
export function lastContactMap(comments: Row[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of comments) {
    const prev = map.get(c.business_id);
    if (!prev || prev < c.created_at) map.set(c.business_id, c.created_at);
  }
  return map;
}

/**
 * Browser-side application of one condition. The filter runs on rows the user
 * can already read, so an employee inside a shared filter still only sees the
 * merchants visible to them.
 */
export function matchesCondition(b: Row, c: FilterCondition, lastContact: Map<string, string>): boolean {
  const v = values(c);
  const has = (...x: (string | undefined)[]) => v.includes(x.find(Boolean) || "");
  switch (c.field) {
    case "status":
      if (c.op === "eq") return b.status === v[0];
      if (c.op === "neq") return b.status !== v[0];
      return v.includes(b.status);
    case "source":
      if (c.op === "eq") return b.source === v[0];
      if (c.op === "neq") return b.source !== v[0];
      return v.includes(b.source);
    case "category":
      if (c.op === "eq") return b.category === v[0];
      if (c.op === "neq") return b.category !== v[0];
      return v.includes(b.category);
    case "governorate":
      if (c.op === "eq") return b.governorate === v[0];
      if (c.op === "neq") return b.governorate !== v[0];
      return v.includes(b.governorate);
    case "owner":
      if (c.op === "eq") return b.owner_id === v[0];
      if (c.op === "neq") return b.owner_id !== v[0];
      return v.includes(b.owner_id);
    case "visible_to":
      if (v[0] === "owner") return !b.visible_to && !b.hidden;
      if (v[0] === "hidden") return !!b.hidden;
      return b.visible_to === v[0];
    case "added_by": {
      const name = b.added_by_name || "";
      if (c.op === "eq") return name === v[0];
      if (c.op === "neq") return name !== v[0];
      return v.includes(name);
    }
    case "last_contact": {
      const at = lastContact.get(b.id);
      if (c.op === "none") return !at;
      return !at || at < new Date(Date.now() - Number(v[0] || 0) * 86400000).toISOString();
    }
    default:
      return !has(c.field);
  }
}
export function matchesConditions(
  rows: Row[],
  conditions: FilterCondition[],
  lastContact: Map<string, string>,
): Row[] {
  return rows.filter((b) => conditions.every((c) => matchesCondition(b, c, lastContact)));
}
/** Normalizes a stored conditions jsonb into FilterCondition[]. */
export function parseConditions(raw: unknown): FilterCondition[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c === "object" && "field" in c)
    .map((c) => ({ field: String(c.field), op: String(c.op), value: c.value as string | string[] }));
}

// ── Today marks ──────────────────────────────────────────────────────────────
/** A timestamp as its Cairo calendar day (YYYY-MM-DD). */
export const cairoDate = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date(iso));

// done today: a status change recorded today; in today's list: assigned but not done yet.
export type TodayMark = "done" | "pending" | "none";
export function todayMarks(
  changes: Row[],
  listItems: Row[],
  day: string,
): Map<string, TodayMark> {
  const marks = new Map<string, TodayMark>();
  for (const item of listItems.filter((x) => x.day === day))
    marks.set(item.business_id, "pending");
  for (const c of changes.filter((x) => cairoDate(x.created_at) === day))
    marks.set(c.business_id, "done");
  return marks;
}

export const statusesFor = (kind: string): readonly string[] => kind === "merchant" ? merchantStatuses : supplierStatuses;

export function merchantEmployee(b: Row): string | undefined {
  return b.hidden ? undefined : b.visible_to || b.owner_id;
}

export function filterVisibleTo(
  employee: string | undefined,
  kind: string,
  key: string,
  globallyVisible: boolean,
  employeeIds: string[],
  overrides: Row[],
): boolean {
  const override = overrides.find((row) => row.employee_id === employee && row.kind === kind && row.filter_key === key);
  return override?.visible ?? (globallyVisible || (!!employee && employeeIds.includes(employee)));
}

export function statusVisibleTo(employee: string | undefined, kind: string, status: string, visibility: Row[], overrides: Row[]) {
  const rule = visibility.find((row) => row.kind === kind && row.status === status);
  return filterVisibleTo(employee, kind, `status:${status}`, rule?.visible !== false, rule?.employee_ids || [], overrides);
}

export function customFilterVisibleTo(employee: string | undefined, filter: Row, overrides: Row[]) {
  return filterVisibleTo(employee, filter.kind, `filter:${filter.id}`, filter.active !== false && filter.audience === "all",
    filter.active !== false && filter.audience === "some" ? filter.employee_ids || [] : [], overrides);
}

export function sortStatuses(kind: string, visibility: Row[]): string[] {
  const position = (status: string, fallback: number) =>
    visibility.find((row) => row.kind === kind && row.status === status)?.position ?? fallback;
  return statusesFor(kind).map((status, index) => ({ status, position: position(status, index) }))
    .sort((a, b) => a.position - b.position).map(({ status }) => status);
}

export function filterMembers(rows: Row[], filter: Row, members: Row[], lastContact: Map<string, string>): Row[] {
  const ids = new Set(members.filter((m) => m.filter_id === filter.id).map((m) => m.business_id));
  const conditions = parseConditions(filter.conditions);
  return rows.filter((row) => row.kind === filter.kind &&
    (ids.has(row.id) || (conditions.length > 0 && conditions.every((c) => matchesCondition(row, c, lastContact)))));
}

export function employeeStatusOptions(kind: string, rules: Row[], admin: boolean): string[] {
  return sortStatuses(kind, rules).filter((status) => admin || !rules.some((rule) =>
    rule.kind === kind && rule.status === status && rule.usable === false));
}

/** People the workspace assigns work to: employees only. Administrators and team leaders (sales manager) never appear in its lists. */
export const workspaceStaff = <T extends { role?: string | null }>(people: T[]) => people.filter((person) => person.role === "employee");
