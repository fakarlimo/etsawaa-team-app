// Copied from the website (src/lib/posts.ts at 21cb618); keep the two the same.
import type { Reaction, ReactionRow } from "./team";

export const feelings = {
  happy: "Feeling happy", proud: "Feeling proud", grateful: "Feeling grateful", excited: "Feeling excited",
  loved: "Feeling loved", motivated: "Feeling motivated", tired: "Feeling tired", sad: "Feeling sad",
} as const;
export type Feeling = keyof typeof feelings;
/** The emoji shown with each feeling (website 8908b1c); code is the Noto animated emoji name, like the reactions. */
export const feelingEmoji: Record<Feeling, { emoji: string; code: string }> = {
  happy: { emoji: "\u{1F60A}", code: "1f60a" }, proud: { emoji: "\u{1F60C}", code: "1f60c" },
  grateful: { emoji: "\u{1F64F}", code: "1f64f" }, excited: { emoji: "\u{1F929}", code: "1f929" },
  loved: { emoji: "\u{1F970}", code: "1f970" }, motivated: { emoji: "\u{1F4AA}", code: "1f4aa" },
  tired: { emoji: "\u{1F634}", code: "1f634" }, sad: { emoji: "\u{1F622}", code: "1f622" },
};
export type PostPerson = { id: string; full_name: string; avatar_path?: string | null };
export type PostMedia = {
  id: string; storage_path: string; media_type: "photo" | "video"; width: number; height: number;
  url?: string; poster_path?: string | null; poster_url?: string | null; duration_seconds?: number;
};
export type Post = {
  id: string; author: PostPerson; created_at: string; title?: string | null; body: string; feeling?: Feeling | null;
  media: PostMedia[]; mentions: PostPerson[]; reactions: ReactionRow[]; mine: Reaction | null;
  comments_count: number; shares_count: number; is_share: boolean; original?: Post | null;
};
export type PostPage = { rows: Post[]; has_more: boolean; new_count: number };
export type PostCursor = { p_before: string; p_before_id: string };
export const postPath = (id: string) => `/posts/${id}`;

export function nextPostPage(page: PostPage): PostCursor | undefined {
  const last = page.rows.at(-1);
  return page.has_more && last ? { p_before: last.created_at, p_before_id: last.id } : undefined;
}

export function canPublish(body: string, mediaCount: number, max: number, sharing = false) {
  return body.trim().length <= max && (sharing || !!body.trim() || mediaCount > 0);
}

export function groupReplies<T extends { id: string; parent_id?: string | null }>(comments: T[]) {
  const replies = new Map<string, T[]>();
  for (const comment of comments) {
    if (!comment.parent_id) continue;
    const group = replies.get(comment.parent_id) ?? [];
    group.push(comment);
    replies.set(comment.parent_id, group);
  }
  return comments.filter((comment) => !comment.parent_id).map((comment) => ({
    comment, replies: replies.get(comment.id) ?? [],
  }));
}

const timeZone = "Africa/Cairo";
export function postDateTime(value: string, language: string, now = new Date()) {
  const date = new Date(value);
  const lang = language === "ar" ? "ar-EG" : "en-GB";
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone });
  const time = new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit", hourCycle: "h12", timeZone });
  const dayText = day.format(date) === day.format(now) ? (language === "ar" ? "اليوم" : "Today") : day.format(date);
  return dayText + (language === "ar" ? "، " : ", ") + time.format(date);
}

export function commentTime(value: string, language: string, now = Date.now()) {
  const seconds = Math.max(0, (now - Date.parse(value)) / 1000);
  const formatter = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  if (seconds < 60) return formatter.format(0, "second");
  if (seconds < 3600) return formatter.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86400) return formatter.format(-Math.floor(seconds / 3600), "hour");
  if (seconds < 604800) return formatter.format(-Math.floor(seconds / 86400), "day");
  return postDateTime(value, language, new Date(now));
}
