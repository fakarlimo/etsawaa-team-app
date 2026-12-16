// Copied from the website (src/lib/job-descriptions.ts at 6c1ad19), without sample data; keep the two the same.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { rpc } from "./api";

/**
 * Job descriptions: one per team; every member gets it automatically. An
 * administrator may give one person their own title, hide team sections that do
 * not apply to them, and add sections only for them.
 */
export const jobKinds = ["point", "paragraph", "kpi", "tag"] as const;
export type JobKind = (typeof jobKinds)[number];
export type JobItem = { id: string; kind: JobKind; text: string; value?: string };
export type JobSection = { id: string; title: string; items: JobItem[] };
export type TeamJob = { title: string; reports_to?: string; purpose?: string; sections: JobSection[] };
export type OwnJob = { title?: string; hidden?: string[]; sections?: JobSection[] };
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
export type TeamSummary = { id: string; name: string; name_en?: string | null; leader?: string | null; title?: string | null; sections: number; updated_at: string | null };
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

function cleanSections(sections: JobSection[]): { sections: JobSection[]; problem?: string } {
  const kept = sections
    .map((s) => ({ ...s, title: s.title.trim(), items: s.items.map((i) => ({ ...i, text: i.text.trim(), value: i.value?.trim() }))
      .filter((i) => i.text || i.value).map((i) => i.kind === "kpi" ? i : { id: i.id, kind: i.kind, text: i.text }) }))
    .filter((s) => s.title || s.items.length);
  if (kept.some((s) => !s.title)) return { sections: kept, problem: "Every section needs a title." };
  return { sections: kept };
}

/** Drops empty items and sections before saving; returns the first problem, if any. */
export function cleanTeamJob(doc: TeamJob): { doc: TeamJob; problem?: string } {
  if (!doc.title.trim()) return { doc, problem: "Enter the job title." };
  const { sections, problem } = cleanSections(doc.sections);
  return { doc: { title: doc.title.trim(), reports_to: doc.reports_to?.trim() || "", purpose: doc.purpose?.trim() || "", sections }, problem };
}

export function cleanOwnJob(doc: OwnJob, teamSections: JobSection[] = []): { doc: OwnJob; problem?: string } {
  const { sections, problem } = cleanSections(doc.sections ?? []);
  const known = new Set(teamSections.map((s) => s.id));
  return { doc: { title: doc.title?.trim() || "", hidden: (doc.hidden ?? []).filter((id) => known.has(id)), sections }, problem };
}

export type MergedSection = JobSection & { personal?: boolean };
export type MergedJob = { title: string; team: string | null; reports_to: string; purpose: string; sections: MergedSection[] };

/** What one person reads: the team's description, minus hidden sections, plus their own. */
export function mergeJob(state: Pick<JobState, "team" | "own" | "team_name" | "job_title">): MergedJob | null {
  const team = state.team?.content;
  const own = state.own?.content;
  const personal = (own?.sections ?? []).map((s) => ({ ...s, personal: true }));
  if (!team && !personal.length) return null;
  const hidden = new Set(own?.hidden ?? []);
  return {
    title: own?.title?.trim() || team?.title || state.job_title?.trim() || "",
    team: state.team_name,
    reports_to: team?.reports_to ?? "",
    purpose: team?.purpose ?? "",
    sections: [...(team?.sections ?? []).filter((s) => !hidden.has(s.id)), ...personal],
  };
}

/** True when the person has something added just for them (title, hidden or own sections). */
export function hasOwnChanges(own?: OwnJob | null) {
  return !!(own && (own.title?.trim() || own.hidden?.length || own.sections?.length));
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
