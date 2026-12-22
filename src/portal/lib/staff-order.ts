import type { Row } from "./domain";

/**
 * One order for people everywhere: the CEO, then administrators, then the sales manager,
 * then everyone else; inside a group by staff number when both have one, then by name.
 */
const rank = (p: Row) => {
  if (String(p.job_title || p.title || "").trim().toLowerCase() === "ceo") return 0;
  return p.role === "administrator" ? 1 : p.role === "team_leader" ? 2 : 3;
};
export function compareStaff(a: Row, b: Row) {
  const by = rank(a) - rank(b);
  if (by) return by;
  const na = Number(a.staff_number), nb = Number(b.staff_number);
  if (na && nb && na !== nb) return na - nb;
  return String(a.full_name ?? a.name ?? "").localeCompare(String(b.full_name ?? b.name ?? ""));
}
/** `known`: rows with role and job title, for lists that carry only an id and a name. */
export function sortStaff<T extends Row>(rows: T[], known: Row[] = []): T[] {
  const byId = new Map(known.map((p) => [String(p.id), p]));
  const full = (r: T): Row => ({ ...byId.get(String(r.id ?? r.user_id)), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v != null)) });
  return rows.map((r) => [full(r), r] as const).sort((a, b) => compareStaff(a[0], b[0])).map(([, r]) => r);
}
