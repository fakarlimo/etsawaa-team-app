import { useQuery } from "@tanstack/react-query";
import { rpc, supabase } from "../../lib/api";
import { isDemo } from "../../lib/demo";
import type { Row } from "../../lib/domain";

/** One server call that returns a JSON document (the team functions all do). */
export function useTeam<T = Row>(name: string, args: Row = {}, enabled = true) {
  // The arguments are part of the key as a stable string, so two renders with
  // the same values share one cached document.
  const key = JSON.stringify(args);
  return useQuery<T>({
    queryKey: ["team", name, key, isDemo()],
    queryFn: () => rpc<T>(name, args),
    enabled,
    // Team documents change from other people's actions too, and a command may
    // just have changed this one: always read it again.
    staleTime: 0,
  });
}

export const BUCKET = "team-photos";
export const VIDEO_BUCKET = "team-videos";

/** Signed links for the private team pictures bucket (a sample image in sample mode). */
export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {};
  
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unique, 3600);
  if (error) throw error;
  return Object.fromEntries(unique.map((path, i) => [path, data?.[i]?.signedUrl || ""]));
}

/** Signed links for the private team videos bucket; every path is its own signed URL. */
export async function videoUrls(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {};
  
  const { data, error } = await supabase.storage.from(VIDEO_BUCKET).createSignedUrls(unique, 3600);
  if (error) throw error;
  return Object.fromEntries(unique.map((path, i) => [path, data?.[i]?.signedUrl || ""]));
}

/** Path of a photo or video in the private team bucket. */
export const teamPath = (eventId: string, userId: string, id: string, extension: string) =>
  `${eventId}/${userId}/${id}.${extension}`;
