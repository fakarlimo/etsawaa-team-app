import { useQuery, type QueryClient } from "@tanstack/react-query";
import { File } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";
import { supabase } from "./api";

/**
 * Phone version of the portal's media module: same buckets and paths.
 * Avatars are private (audience rule), so they are read through a short signed link.
 */
export type MediaBucket = "avatars" | "covers" | "team-photos" | "team-videos" | "meeting-recordings" | "meeting-media";

const HUG_URL = process.env.EXPO_PUBLIC_HUG_URL ?? "https://hug-api.etsawaa.com";
const HUG_KEY = process.env.EXPO_PUBLIC_HUG_KEY ?? "";

export function useProfilePhoto(path?: string | null) {
  // The avatars bucket only allows an authenticated download (storage rule
  // object.get_authenticated); signed links are refused. Download once and keep
  // the picture as a data URL in the query cache.
  const query = useQuery({
    queryKey: ["staff-avatar", path], enabled: !!path && !path.startsWith("http") && !path.startsWith("data:"),
    staleTime: 30 * 60_000, gcTime: 60 * 60_000, retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("avatars").download(path!);
      if (error || !data) return "";
      return await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : "");
        reader.onerror = () => resolve("");
        reader.readAsDataURL(data);
      });
    },
  });
  if (path?.startsWith("http") || path?.startsWith("data:")) return path;
  return query.data || "";
}

export function coverUrl(path?: string | null) {
  if (!path) return "";
  return supabase.storage.from("covers").getPublicUrl(path).data.publicUrl;
}

/** Upload a local file (file:// uri from the picker or camera) with progress. */
export async function uploadFile(bucket: MediaBucket | string, path: string, uri: string, contentType: string, progress: (n: number) => void = () => {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("NOT_ALLOWED");
  progress(5);
  const file = new File(uri);
  const res = await expoFetch(`${HUG_URL}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, apikey: HUG_KEY, "Content-Type": contentType },
    body: file,
  });
  if (!res.ok) throw new Error("UPLOAD_FAILED");
  progress(100);
}

export async function removeFiles(bucket: MediaBucket | string, paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return;
  const { error } = await supabase.storage.from(bucket).remove(unique);
  if (error) throw error;
}

export async function signedUrls(bucket: MediaBucket | string, paths: string[], seconds = 3600): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {};
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(unique, seconds);
  if (error) throw error;
  return Object.fromEntries(unique.map((path, i) => [path, data?.[i]?.signedUrl || ""]));
}

/** A short link that downloads a meeting's final recording as a file named after the meeting (website 35535c7). */
export async function meetingRecordingLink(meetingId: string, title: string): Promise<string> {
  const { data, error } = await supabase.from("meeting_recordings").select("storage_path")
    .eq("meeting_id", meetingId).eq("kind", "final").eq("status", "ready").limit(1).maybeSingle();
  if (error) throw error;
  if (!data?.storage_path) throw new Error("RECORD_NOT_FOUND");
  const name = `${(title || "meeting").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "meeting"}.mp4`;
  const signed = await supabase.storage.from("meeting-recordings").createSignedUrl(data.storage_path, 600, { download: name });
  if (signed.error) throw signed.error;
  return signed.data.signedUrl;
}

/**
 * After my profile photo changes (website dc5ba4a): show the new picture at once from the local file,
 * then refetch the lists that carry avatar paths so every screen picks up the new path.
 */
export function afterAvatarChange(client: QueryClient, path: string | null, localUri?: string) {
  if (path && localUri) client.setQueryData(["staff-avatar", path], localUri);
  const lists = new Set(["team-directory", "directory", "profile-colleagues", "team-profile", "staff-picker-directory", "meeting-eligible-people", "people-names", "team", "posts"]);
  void client.invalidateQueries({ predicate: (q) => {
    const [head, table] = q.queryKey as unknown[];
    return lists.has(String(head)) || String(head).startsWith("hug-chat") || (head === "rows" && table === "profiles");
  } });
}
