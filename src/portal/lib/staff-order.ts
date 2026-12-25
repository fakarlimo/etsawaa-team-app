import type { Row } from "./domain";

/**
 * One order for people everywhere (owner, 2026-12-25): the staff number, which is the order they
 * joined the company. People without a number (they left) come last: the CEO, then administrators,
 * then the sales manager, then everyone else by name.
 */
let numbers: Record<string, number> = {};
/** From the server's profile_addresses: { profile id: staff number }. Most rows carry only the id. */
export function setStaffNumbers(map: Record<string, string | number>) {
  // Added to what is known: profile_addresses leaves out people whose account is suspended.
  numbers = { ...numbers, ...Object.fromEntries(Object.entries(map ?? {}).map(([id, n]) => [id, Number(n)])) };
}
/** Profile rows carry the number of everyone, former staff too. */
export function learnStaffNumbers(rows: Row[]) {
  setStaffNumbers(Object.fromEntries(rows.filter((p) => p.id && Number(p.staff_number)).map((p) => [String(p.id), Number(p.staff_number)])));
}
const numberOf = (p: Row) => numbers[String(p.id ?? p.user_id ?? "")] || Number(p.staff_number) || Infinity;
const rank = (p: Row) => {
  if (String(p.job_title || p.title || "").trim().toLowerCase() === "ceo") return 0;
  return p.role === "administrator" ? 1 : p.role === "team_leader" ? 2 : 3;
};
export function compareStaff(a: Row, b: Row) {
  const na = numberOf(a), nb = numberOf(b);
  if (na !== nb) return na - nb;
  const by = rank(a) - rank(b);
  if (by) return by;
  return String(a.full_name ?? a.name ?? "").localeCompare(String(b.full_name ?? b.name ?? ""));
}
/** `known`: rows with role and job title, for lists that carry only an id and a name. */
export function sortStaff<T extends Row>(rows: T[], known: Row[] = []): T[] {
  const byId = new Map(known.map((p) => [String(p.id), p]));
  const full = (r: T): Row => ({ ...byId.get(String(r.id ?? r.user_id)), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v != null)) });
  return rows.map((r) => [full(r), r] as const).sort((a, b) => compareStaff(a[0], b[0])).map(([, r]) => r);
}
