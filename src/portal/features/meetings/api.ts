import { supabase, rpc } from "../../lib/api";
import { isDemo } from "../../lib/demo";
import type { Row } from "../../lib/domain";

export type RoomAccess = {
  ok?: boolean;
  sample?: boolean;
  token: string;
  url?: string;
  room: string;
  /** An administrator watching without being seen: no camera, microphone or chat. */
  silent?: boolean;
  part_no: number;
  host: boolean;
  recording: boolean;
  meeting_id?: string;
  title?: string;
  business_name?: string | null;
  participants?: Array<{ identity: string; name: string; avatar_path?: string | null }>;
};

async function invoke<T>(name: string, body: Row): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const parsed = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(parsed?.error || "REQUEST_FAILED");
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

/** A join token for the signed-in person; sample mode returns the fake room. */
export function meetingRoomToken(meetingId: string, partNo?: number): Promise<RoomAccess> {
  
  return invoke<RoomAccess>("meet-token", { meeting_id: meetingId, part_no: partNo });
}

/** The public guest page: a merchant code becomes a waiting-room token. */
export function meetingGuestEnter(code: string, name: string): Promise<RoomAccess> {
  
  return invoke<RoomAccess>("meet-guest", { code, name });
}

/** Host controls: admit a waiting merchant, mute or remove someone. */
export async function meetingControl(meetingId: string, action: "admit" | "mute" | "remove", identity: string, muted = true) {
  
  return invoke<{ ok: boolean }>("meet-room", { meeting_id: meetingId, action, identity, muted });
}

/** Chat lives in the meeting so the page shows it after the call. */
export async function sendMeetingChat(meetingId: string, partNo: number, body: string, profileId: string) {
  
  const { error } = await supabase.from("meeting_chat").insert({ meeting_id: meetingId, part_no: partNo, body, profile_id: profileId });
  if (error) throw error;
}
