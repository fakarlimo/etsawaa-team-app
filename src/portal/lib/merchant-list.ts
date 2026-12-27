import type { Row } from "./domain";

/** Mirrors business_list_meta; history is used only by the browser sample store. */
export function originalOwner(business: Row, history: Row[]): string | null {
  if (business.original_owner_id !== undefined) return business.original_owner_id;
  const first = history
    .filter((h) => h.business_id === business.id &&
      ["transferred", "ownership_transferred"].includes(h.action))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))[0];
  return first?.before_data?.owner_id ?? business.owner_id ?? null;
}

export function mergeBusinessMeta(businesses: Row[], meta: Row[]): Row[] {
  const byId = new Map(meta.map((m) => [m.business_id, m]));
  return businesses.map((b) => {
    const details = byId.get(b.id);
    return {
      ...b,
      original_owner_id: b.original_owner_id !== undefined ? b.original_owner_id : details ? details.original_owner_id : b.owner_id,
      last_activity_at: details?.last_activity_at ?? null,
      last_activity_kind: details?.last_activity_kind ?? null,
      voice_notes: Number(details?.voice_notes ?? 0),
      photos: Number(details?.photos ?? 0),
    };
  });
}

export const noOriginalOwner = "unowned";
/**
 * Owner rule (2026-12-05): under a status card a merchant counts for its current owner,
 * whoever changed its status. Whoever imported or assigned it gets no credit.
 */
export function statusCredit(b: Row): string {
  return b.owner_id || noOriginalOwner;
}

/** An absent category means all; category= explicitly selects uncategorized. */
export function filterBusinesses(rows: Row[], kind: string, params: URLSearchParams,
  except?: "status" | "category"): Row[] {
  return rows.filter((b) => b.kind === kind &&
    (params.get("archived") === "all" || !!b.archived === (params.get("archived") === "true")) &&
    ["status", "owner", "orig_owner", "added_by", "source", "category", "governorate"].every((key) => {
      if (key === except) return true;
      if (["orig_owner", "added_by"].includes(key) && kind !== "merchant") return true;
      if (key === "category") return (kind === "merchant" ? !params.has(key) : !params.get(key)) || (b.category || "") === params.get(key);
      const field = key === "owner" ? "owner_id" : ["orig_owner", "added_by"].includes(key) ? "original_owner_id" : key;
      const value = params.get(key);
      if (key === "added_by") return !value || statusCredit(b) === value;
      return !value || b[field] === value;
    }) &&
    (!params.get("from") || b.added_on >= params.get("from")!) &&
    (!params.get("to") || b.added_on <= params.get("to")!));
}

export function businessStatusScope(rows: Row[], kind: string, params: URLSearchParams) {
  const scope = new URLSearchParams(params);
  scope.delete("added_by");
  return filterBusinesses(rows, kind, scope, "status");
}

/**
 * Counts the same merchant rows as the selected status card. Active staff start at
 * zero; a suspended person who still owns merchants keeps a card through their
 * count, so an administrator can still see and reach them.
 */
export function statusOwnerCounts(rows: Row[], people: Row[]) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const counts = new Map<string, number>(
    people.filter((person) => person.role === "employee" && person.active).map((person) => [person.id, 0]),
  );
  for (const row of rows) {
    const id = statusCredit(row);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [...counts].map<Row>(([id, count]) => ({ ...byId.get(id), id, count }))
    .sort((a, b) => Number(a.id === noOriginalOwner) - Number(b.id === noOriginalOwner) ||
      String(a.full_name || a.id).localeCompare(String(b.full_name || b.id)));
}

export function categoryCounts(rows: Row[], kind: string, params: URLSearchParams) {
  const counts = new Map<string, number>();
  for (const b of filterBusinesses(rows, kind, params, "category")) {
    const category = b.category || "";
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  return [...counts].sort(([a, x], [b, y]) =>
    Number(!a) - Number(!b) || y - x || a.localeCompare(b));
}

export function mediaTone(count: number, status: string) {
  return count > 0 ? "success" : status === "lead" ? "muted" : "danger";
}

export const dayConflictKeys = ["status", "owner", "orig_owner", "added_by", "source", "category", "governorate", "archived", "website", "from", "to", "q"];
export function clearDayConflicts(params: URLSearchParams) {
  const next = new URLSearchParams(params);
  for (const key of dayConflictKeys) next.delete(key);
  return next;
}

/** Activity includes archived merchants; no explicit archive choice means both. */
export function activityListParams(params: URLSearchParams, active: boolean) {
  const next = new URLSearchParams(params);
  if (active && !next.has("archived")) next.set("archived", "all");
  return next;
}

/** Record list order chosen from the Sort menu; newest added first by default (owner, 2026-12-05). */
export type RecordSort = "added_desc" | "added_asc" | "activity_desc" | "activity_asc";
export const recordSorts: RecordSort[] = ["added_desc", "added_asc", "activity_desc", "activity_asc"];
export function recordSort(value: string | null): RecordSort {
  return recordSorts.includes(value as RecordSort) ? value as RecordSort : "added_desc";
}
/** Last work on a record; a record never worked on counts from when it was added. */
export const lastWorkedAt = (b: Row): string => b.last_activity_at || b.created_at || "";
export function sortRecords<T extends Row>(rows: T[], sort: RecordSort): T[] {
  const value = (b: Row) => sort.startsWith("activity") ? lastWorkedAt(b) : b.created_at || "";
  const direction = sort.endsWith("_asc") ? 1 : -1;
  return [...rows].sort((a, b) => direction * value(a).localeCompare(value(b)) || String(a.id).localeCompare(String(b.id)));
}

/** Merchant details the team should fill in (same rule as the website). Returns the missing ones. */
export function missingMerchantData(b: Row, hasPhone: boolean, hasLink: boolean): string[] {
  if (b.kind && b.kind !== "merchant") return [];
  const out: string[] = [];
  if (!String(b.category || "").trim()) out.push("Category");
  if (!String(b.governorate || "").trim()) out.push("Governorate");
  if (!hasPhone) out.push("Phone number");
  if (!hasLink && !String(b.store_url || "").trim()) out.push("Page or store link");
  if (!String(b.source || "").trim()) out.push("Source");
  return out;
}
