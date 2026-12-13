// Icons are lucide names, drawn with the app <Icon>.
type LucideIcon = string;
const Annoyed = "annoyed", HandHeart = "hand-heart", Heart = "heart", PartyPopper = "party-popper", Smile = "smile", ThumbsUp = "thumbs-up";

/** The five reactions, in the order the tray shows them. */
export const LEGACY_REACTIONS = ["like", "love", "care", "congrats", "haha"] as const;
export const REACTIONS = ["like", "love", "care", "haha", "wow", "congrats"] as const;
export type Reaction = (typeof REACTIONS)[number];
export const isReaction = (value: unknown): value is Reaction => REACTIONS.includes(value as Reaction);

/** Icon, label and tone for one reaction; the label goes through i18n. */
export const reactionMeta: Record<Reaction, { label: string; Icon: LucideIcon; tone: string; emoji: string; code: string }> = {
  like: { label: "Like", Icon: ThumbsUp, tone: "blue", emoji: "\u{1F44D}", code: "1f44d" },
  love: { label: "Love", Icon: Heart, tone: "brand", emoji: "\u{2764}\u{FE0F}", code: "2764_fe0f" },
  care: { label: "Care", Icon: HandHeart, tone: "amber", emoji: "\u{1F917}", code: "1f917" },
  congrats: { label: "Congrats", Icon: PartyPopper, tone: "green", emoji: "\u{1F44F}", code: "1f44f" },
  wow: { label: "Wow", Icon: Annoyed, tone: "amber", emoji: "\u{1F62E}", code: "1f62e" },
  haha: { label: "Laugh", Icon: Smile, tone: "muted", emoji: "\u{1F602}", code: "1f602" },
};

/** One reaction per person per item: the same reaction removes it. */
export function nextReaction(current: Reaction | null | undefined, chosen: Reaction): Reaction | null {
  return current === chosen ? null : chosen;
}

/** The main button: a tap likes, a second tap removes my reaction. */
export function tapReaction(current: Reaction | null | undefined): Reaction | null {
  return current === "like" ? null : "like";
}

export type ReactionRow = { profile_id: string; full_name: string; reaction: string };
/** Total and the strongest reactions first, for the summary line. */
export function summarizeReactions(rows: ReactionRow[]) {
  const counts = new Map<Reaction, number>();
  for (const row of rows) if (isReaction(row.reaction)) counts.set(row.reaction, (counts.get(row.reaction) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || REACTIONS.indexOf(a[0]) - REACTIONS.indexOf(b[0]));
  return { total: rows.length, top, mine: rows };
}

/** The text between @ and the caret, when the caret sits inside a mention being typed. */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (/[\s\n]/.test(query)) return null;
  return { start: at, query };
}

/** Replace the mention being typed with the chosen name, keeping the caret after it. */
export function applyMention(text: string, caret: number, name: string) {
  const found = mentionQuery(text, caret);
  if (!found) return { text, caret };
  const head = text.slice(0, found.start);
  const tail = text.slice(caret);
  const typed = `${head}@${name} `;
  return { text: typed + tail, caret: typed.length };
}

/** Ids of picked people whose @name is still in the text, so removing the name drops the mention. */
export function mentionedIds(text: string, picked: Array<{ id: string; name: string }>): string[] {
  return [...new Set(picked.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id))];
}

/** Comment text split into plain runs and mention links, longest name first. */
export function commentSegments(body: string, mentions: Array<{ id: string; full_name: string }>) {
  const names = [...mentions].sort((a, b) => b.full_name.length - a.full_name.length);
  const out: Array<{ text: string; id?: string }> = [];
  let rest = body;
  while (rest) {
    let hit: { index: number; person: { id: string; full_name: string } } | null = null;
    for (const person of names) {
      const token = `@${person.full_name}`;
      const index = rest.indexOf(token);
      if (index >= 0 && (!hit || index < hit.index)) hit = { index, person };
    }
    if (!hit) {
      out.push({ text: rest });
      break;
    }
    if (hit.index) out.push({ text: rest.slice(0, hit.index) });
    out.push({ text: `@${hit.person.full_name}`, id: hit.person.id });
    rest = rest.slice(hit.index + hit.person.full_name.length + 1);
  }
  return out;
}

/** Events grouped by the month they happened in, newest first. */
export function groupByMonth<T extends { happened_on: string }>(rows: T[]) {
  const groups: Array<{ key: string; rows: T[] }> = [];
  for (const row of [...rows].sort((a, b) => b.happened_on.localeCompare(a.happened_on))) {
    const key = row.happened_on.slice(0, 7);
    const last = groups.at(-1);
    if (last?.key === key) last.rows.push(row);
    else groups.push({ key, rows: [row] });
  }
  return groups;
}

/** Section heading for a month key (2026-11) in the interface language. */
export function monthLabel(key: string, language: string) {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, 1, 12)));
}
