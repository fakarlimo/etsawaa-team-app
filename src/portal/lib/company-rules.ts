// Copied from the website (src/lib/company-rules.ts at 93bf036); keep the two the same.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { rpc } from "./api";

/** The company rules document: sections of items that administrators shape freely. */
export const ruleKinds = ["point", "paragraph", "amount", "stat", "note"] as const;
export type RuleKind = (typeof ruleKinds)[number];
export const ruleTones = ["neutral", "red", "green", "blue", "amber"] as const;
export type RuleTone = (typeof ruleTones)[number];
export const ruleIcons = ["book", "graduation", "clock", "alert", "calendar", "logout", "wallet", "shield", "users", "star", "briefcase", "phone"] as const;
export type RuleIcon = (typeof ruleIcons)[number];

// The *_en fields are the optional English text (website f6e883b); Arabic is the fallback.
export type RuleItem = { id: string; kind: RuleKind; text: string; value?: string; note?: string; tone?: RuleTone; text_en?: string; value_en?: string; note_en?: string };
export type RuleSection = { id: string; title: string; icon?: RuleIcon; items: RuleItem[]; title_en?: string };
export type RulesDoc = { title: string; intro?: string; sections: RuleSection[]; title_en?: string; intro_en?: string };

/** The document in the reader's language: English where it is written, Arabic otherwise. */
export function localizeRules(doc: RulesDoc, lang: string): RulesDoc {
  if (lang === "ar") return doc;
  const en = (v: string | undefined, fallback: string | undefined) => v?.trim() || fallback;
  return {
    ...doc,
    title: en(doc.title_en, doc.title) || "",
    intro: en(doc.intro_en, doc.intro),
    sections: doc.sections.map((s) => ({
      ...s,
      title: en(s.title_en, s.title) || "",
      items: s.items.map((i) => ({ ...i, text: en(i.text_en, i.text) || "", value: en(i.value_en, i.value), note: en(i.note_en, i.note) })),
    })),
  };
}
export type RulesRecord = { content: RulesDoc; updated_at: string; updated_by?: string | null };

export const newId = () => Math.random().toString(36).slice(2, 10);

export function newItem(kind: RuleKind): RuleItem {
  if (kind === "amount") return { id: newId(), kind, text: "", value: "", tone: "red" };
  if (kind === "stat") return { id: newId(), kind, text: "", value: "", note: "", tone: "neutral" };
  if (kind === "note") return { id: newId(), kind, text: "", tone: "amber" };
  return { id: newId(), kind, text: "" };
}
export const newSection = (): RuleSection => ({ id: newId(), title: "", icon: "book", items: [newItem("point")] });

/** Moves one entry up (-1) or down (+1); out-of-range moves change nothing. */
export function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** Runs of the same kind render together (points as one list, cards as one grid). */
export function groupItems(items: RuleItem[]) {
  const groups: Array<{ kind: RuleKind; items: RuleItem[] }> = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.kind === item.kind && (item.kind === "point" || item.kind === "stat" || item.kind === "amount")) last.items.push(item);
    else groups.push({ kind: item.kind, items: [item] });
  }
  return groups;
}

/** Drops empty items and sections before saving; returns the first problem, if any. */
export function cleanRules(doc: RulesDoc): { doc: RulesDoc; problem?: string } {
  const sections = doc.sections
    .map((s) => ({ ...s, title: s.title.trim(), items: s.items.filter((i) => i.text.trim() || i.value?.trim()) }))
    .filter((s) => s.title || s.items.length);
  if (!doc.title.trim()) return { doc, problem: "Enter the page title." };
  if (sections.some((s) => !s.title)) return { doc, problem: "Every section needs a title." };
  return { doc: { ...doc, title: doc.title.trim(), intro: doc.intro?.trim() || "", sections } };
}

export function useCompanyRules() {
  return useQuery({
    queryKey: ["company-rules"],
    queryFn: () => rpc<RulesRecord>("company_rules_get", {}),
    staleTime: 60000,
  });
}

export function useSaveRules() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (args: { content: RulesDoc; expected: string; notify: boolean }) =>
      rpc<string>("company_rules_save", { p_content: args.content, p_expected: args.expected, p_notify: args.notify }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["company-rules"] }),
  });
}
