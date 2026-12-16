// Copied from the website (src/lib/job-descriptions.ts at fbc04e4), without sample data; keep the two the same.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { rpc } from "./api";

/**
 * Job descriptions: one per team; every member gets it automatically. An
 * administrator may give one person their own title, hide team sections that do
 * not apply to them, and add sections only for them.
 * Every text has an Arabic field and an optional English one (the same name
 * ending in _en); readers see their language, and Arabic when English is empty.
 */
export type JobLang = "ar" | "en";
export const jobKinds = ["point", "paragraph", "kpi", "tag"] as const;
export type JobKind = (typeof jobKinds)[number];
export type JobItem = { id: string; kind: JobKind; text: string; value?: string; text_en?: string; value_en?: string };
export type JobSection = { id: string; title: string; title_en?: string; items: JobItem[] };
export type TeamJob = { title: string; title_en?: string; reports_to?: string; reports_to_en?: string; purpose?: string; purpose_en?: string; sections: JobSection[] };
export type OwnJob = { title?: string; title_en?: string; hidden?: string[]; sections?: JobSection[] };

/** The field name for a language: "text" in Arabic, "text_en" in English. */
export const langKey = <K extends string>(key: K, lang: JobLang) => (lang === "en" ? `${key}_en` : key) as K;
/** One text in the reader's language, falling back to Arabic. */
export function pick(row: object | null | undefined, key: string, lang: JobLang): string {
  const r = (row ?? {}) as Record<string, unknown>;
  const en = typeof r[`${key}_en`] === "string" ? (r[`${key}_en`] as string).trim() : "";
  return lang === "en" && en ? en : typeof r[key] === "string" ? r[key] as string : "";
}
/** True when some text has an English version, so the editor can say so. */
export const hasEnglish = (doc: unknown) => /"[a-z_]+_en":"[^"]/.test(JSON.stringify(doc ?? {}));
type Stamped<T> = { content: T; updated_at: string; reread_at: string };

export type JobState = {
  employee_id: string;
  full_name: string;
  job_title?: string | null;
  team_id: string | null;
  team_name: string | null;
  team_name_en?: string | null;
  team: Stamped<TeamJob> | null;
  own: Stamped<OwnJob> | null;
  last_read: string | null;
  needs_read: boolean;
  active?: boolean;
  role?: string;
  reads?: string[];
};
export type TeamSummary = { id: string; name: string; name_en?: string | null; leader?: string | null; title?: string | null; title_en?: string | null; sections: number; updated_at: string | null };
export type JobOverview = { teams: TeamSummary[]; people: JobState[] };
export type TeamRecord = { team_id: string; team_name: string; content: TeamJob | null; updated_at: string | null; updated_by?: string | null };

export const newId = () => Math.random().toString(36).slice(2, 10);
export const newItem = (kind: JobKind): JobItem => kind === "kpi" ? { id: newId(), kind, text: "", value: "" } : { id: newId(), kind, text: "" };
export const newSection = (kind: JobKind = "point", title = ""): JobSection => ({ id: newId(), title, items: [newItem(kind)] });

/** The starting point for a team that has no description yet. */
export function blankTeamJob(teamName: string): TeamJob {
  return {
    title: teamName, reports_to: "", purpose: "",
    sections: [
      newSection("point", "المسؤوليات"),
      newSection("point", "المهام اليومية"),
      newSection("kpi", "كيف نقيس الأداء"),
      newSection("tag", "المهارات المطلوبة"),
    ],
  };
}

/** Moves one entry up (-1) or down (+1); out-of-range moves change nothing. */
export function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** Runs of the same kind render together (points as one list, tags as one row). */
export function groupJobItems(items: JobItem[]) {
  const groups: Array<{ kind: JobKind; items: JobItem[] }> = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.kind === item.kind && item.kind !== "paragraph") last.items.push(item);
    else groups.push({ kind: item.kind, items: [item] });
  }
  return groups;
}

const tidy = (value?: string) => value?.trim() || "";
/** Keeps a field's English text only when it has some; Arabic falls back to English. */
function both<T extends object>(base: T, key: string, ar?: string, en?: string): T {
  const a = tidy(ar), e = tidy(en);
  return { ...base, [key]: a || e, ...(e ? { [`${key}_en`]: e } : {}) };
}
function cleanItem(i: JobItem): JobItem {
  let item: JobItem = both({ id: i.id, kind: i.kind } as JobItem, "text", i.text, i.text_en);
  if (i.kind === "kpi") item = both(item, "value", i.value, i.value_en);
  return item;
}
function cleanSections(sections: JobSection[]): { sections: JobSection[]; problem?: string } {
  const kept = sections
    .map((s) => both({ id: s.id, items: s.items.map(cleanItem).filter((i) => i.text || i.value) } as unknown as JobSection, "title", s.title, s.title_en))
    .filter((s) => s.title || s.items.length);
  if (kept.some((s) => !s.title)) return { sections: kept, problem: "Every section needs a title." };
  return { sections: kept };
}

/** Drops empty items and sections before saving; returns the first problem, if any. */
export function cleanTeamJob(doc: TeamJob): { doc: TeamJob; problem?: string } {
  if (!tidy(doc.title) && !tidy(doc.title_en)) return { doc, problem: "Enter the job title." };
  const { sections, problem } = cleanSections(doc.sections);
  let next = both({} as TeamJob, "title", doc.title, doc.title_en);
  next = both(next, "reports_to", doc.reports_to, doc.reports_to_en);
  next = both(next, "purpose", doc.purpose, doc.purpose_en);
  return { doc: { ...next, sections }, problem };
}

export function cleanOwnJob(doc: OwnJob, teamSections: JobSection[] = []): { doc: OwnJob; problem?: string } {
  const { sections, problem } = cleanSections(doc.sections ?? []);
  const known = new Set(teamSections.map((s) => s.id));
  return { doc: { ...both({} as OwnJob, "title", doc.title, doc.title_en), hidden: (doc.hidden ?? []).filter((id) => known.has(id)), sections }, problem };
}

export type MergedSection = JobSection & { personal?: boolean };
/** A section with every text already in one language. */
const localSection = (s: JobSection, lang: JobLang): JobSection => ({ id: s.id, title: pick(s, "title", lang),
  items: s.items.map((i) => ({ id: i.id, kind: i.kind, text: pick(i, "text", lang), ...(i.kind === "kpi" ? { value: pick(i, "value", lang) } : {}) })) });
export type MergedJob = { title: string; team: string | null; reports_to: string; purpose: string; sections: MergedSection[] };

/** What one person reads: the team's description, minus hidden sections, plus their own. */
export function mergeJob(state: Pick<JobState, "team" | "own" | "team_name" | "job_title"> & { team_name_en?: string | null }, lang: JobLang = "ar"): MergedJob | null {
  const team = state.team?.content;
  const own = state.own?.content;
  const personal = (own?.sections ?? []).map((s) => ({ ...localSection(s, lang), personal: true }));
  if (!team && !personal.length) return null;
  const hidden = new Set(own?.hidden ?? []);
  return {
    title: pick(own, "title", lang).trim() || pick(team, "title", lang) || state.job_title?.trim() || "",
    team: (lang === "en" && state.team_name_en) || state.team_name,
    reports_to: pick(team, "reports_to", lang),
    purpose: pick(team, "purpose", lang),
    sections: [...(team?.sections ?? []).filter((s) => !hidden.has(s.id)).map((s) => localSection(s, lang)), ...personal],
  };
}

/** True when the person has something added just for them (title, hidden or own sections). */
export function hasOwnChanges(own?: OwnJob | null) {
  return !!(own && (own.title?.trim() || own.title_en?.trim() || own.hidden?.length || own.sections?.length));
}

export function useMyJob(enabled = true) {
  return useQuery({ queryKey: ["job-description", "mine"], queryFn: () => rpc<JobState>("job_description_mine", {}), enabled, staleTime: 60000 });
}

export function useJobOverview() {
  return useQuery({ queryKey: ["job-description", "overview"], queryFn: () => rpc<JobOverview>("job_descriptions_overview", {}) });
}

export function useTeamJob(team: string | null) {
  return useQuery({ queryKey: ["job-description", "team", team], enabled: !!team,
    queryFn: () => rpc<TeamRecord>("job_description_team_get", { p_team: team }) });
}

export function useEmployeeJob(employee: string | null) {
  return useQuery({ queryKey: ["job-description", "employee", employee], enabled: !!employee,
    queryFn: () => rpc<JobState>("job_description_employee_get", { p_employee: employee }) });
}

function useJobMutation<T>(fn: (args: T) => Promise<unknown>) {
  const cache = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => cache.invalidateQueries({ queryKey: ["job-description"] }) });
}

export const useSaveTeamJob = () => useJobMutation((a: { team: string; content: TeamJob; expected: string | null; reread: boolean }) =>
  rpc<string>("job_description_team_save", { p_team: a.team, p_content: a.content, p_expected: a.expected, p_reread: a.reread }));
export const useSaveEmployeeJob = () => useJobMutation((a: { employee: string; content: OwnJob; expected: string | null; reread: boolean }) =>
  rpc<string>("job_description_employee_save", { p_employee: a.employee, p_content: a.content, p_expected: a.expected, p_reread: a.reread }));
export const useAcknowledgeJob = () => useJobMutation(() => rpc<string>("job_description_acknowledge", {}));
export const useRemindJob = () => useJobMutation((employee: string) => rpc<null>("job_description_remind", { p_employee: employee }));
