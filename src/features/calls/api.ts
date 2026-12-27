import { rpc, supabase } from '../../portal/lib/api';
import type { RoomAccess } from '../../portal/features/meetings/api';

/** Calls contract (side notes calls-contract.md, 2026-12-22). */
export type CallKind = 'audio' | 'video';
export type CallMemberState = 'ringing' | 'joined' | 'left' | 'declined' | 'missed';
export type CallMember = { user_id: string; full_name: string; avatar_path: string | null; state: CallMemberState; rang_at: string | null; joined_at: string | null };
export type Call = {
  id: string; chat_id: string | null; kind: CallKind; is_group: boolean; title: string | null;
  status: 'ringing' | 'live' | 'ended';
  started_by: string; created_at: string; answered_at: string | null; ended_at: string | null;
  end_reason: 'completed' | 'missed' | 'declined' | 'cancelled' | 'failed' | null;
  /** Somebody records; stays true until the call ends. Never says who. */
  recorded: boolean;
  members: CallMember[];
};
export type CallRecording = {
  id: string; call_id: string; status: 'recording' | 'processing' | 'ready' | 'failed'; media: 'audio' | 'video' | null;
  storage_path: string | null; started_at: string; ended_at: string | null; duration_seconds: number | null; size_bytes: number | null; call: Call;
};
export type CallAccess = RoomAccess;

/** How long a ring lasts before it counts as missed. */
export const RING_MS = 45_000;
export const MAX_PEOPLE = 12;

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('call', { body });
  if (error) {
    const parsed = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(parsed?.error || 'CALL_FAILED');
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export const callStart = (args: { chat_id?: string; people?: string[]; kind: CallKind; record?: boolean }) =>
  invoke<{ call: Call; access: CallAccess }>({ action: 'start', ...args });
export const callJoin = (call_id: string, record?: boolean) => invoke<{ call: Call; access: CallAccess }>({ action: 'join', call_id, record });
export const callDecline = (call_id: string) => invoke<{ call: Call }>({ action: 'decline', call_id });
export const callLeave = (call_id: string) => invoke<{ call: Call }>({ action: 'leave', call_id });
export const callTimeout = (call_id: string) => invoke<{ call: Call }>({ action: 'timeout', call_id });
export const callAdd = (call_id: string, people: string[]) => invoke<{ call: Call }>({ action: 'add', call_id, people });
export const callRecord = (call_id: string, on: boolean) => invoke<{ call: Call; recording: CallRecording | null }>({ action: 'record', call_id, on });
export const callRecordingDelete = (id: string) => invoke<{ ok: true }>({ action: 'recording_delete', id });

export const callsActive = () => rpc<Call[]>('calls_active', {}).then((x) => x ?? []);
/** How a call ended: the active list drops it at once and never says why. Null while it still runs. */
export async function callEndReason(id: string): Promise<Call['end_reason']> {
  const { data, error } = await supabase.from('calls').select('status,end_reason').eq('id', id).maybeSingle();
  if (error) throw error;
  return data?.status === 'ended' ? (data.end_reason as Call['end_reason']) : null;
}
export const callsHistory = (chat?: string | null, before?: string | null) => rpc<Call[]>('calls_history', { p_chat: chat ?? null, p_before: before ?? null }).then((x) => x ?? []);
export const callRecordingsMine = () => rpc<CallRecording[]>('call_recordings_mine', {}).then((x) => x ?? []);

/** A short signed link to my own recording (only its owner can create it). */
export async function recordingLink(r: CallRecording, download?: string) {
  if (!r.storage_path) throw new Error('RECORD_NOT_FOUND');
  const { data, error } = await supabase.storage.from('call-recordings').createSignedUrl(r.storage_path, 600, download ? { download } : undefined);
  if (error) throw error;
  return data.signedUrl;
}

/** I ring when my own member row is ringing and was rung less than 45 seconds ago. */
export function ringsMe(call: Call, me: string, now = Date.now()) {
  const m = call.members.find((x) => x.user_id === me);
  return call.status !== 'ended' && m?.state === 'ringing' && !!m.rang_at && now - Date.parse(m.rang_at) < RING_MS;
}

/** The other people, for names and photos (never the recorder). */
export const othersOf = (call: Call, me: string) => call.members.filter((m) => m.user_id !== me);

/** Group title, or the other person's name, or the first names of an ad hoc group. */
export function callName(call: Call, me: string) {
  if (call.title) return call.title;
  const others = othersOf(call, me);
  if (others.length === 1) return others[0].full_name;
  return others.map((m) => m.full_name.split(' ')[0]).join('، ');
}

export function callSeconds(call: Call) {
  if (!call.answered_at) return 0;
  const end = call.ended_at ? Date.parse(call.ended_at) : Date.now();
  return Math.max(0, Math.round((end - Date.parse(call.answered_at)) / 1000));
}

/** The history line: missed, declined, no answer, cancelled, or the length. */
export function callOutcome(call: Call, me: string): { key: string; tone: 'red' | 'gray' | 'ok' } {
  const mine = call.started_by === me;
  const member = call.members.find((m) => m.user_id === me);
  if (call.status !== 'ended') return { key: 'Ongoing call', tone: 'ok' };
  if (call.answered_at && (mine || member?.joined_at)) return { key: '', tone: 'ok' };
  if (call.end_reason === 'cancelled') return { key: 'Call cancelled', tone: 'gray' };
  if (call.end_reason === 'declined') return { key: mine ? 'calls.busy' : 'Call declined', tone: 'gray' };
  if (mine) return { key: 'No answer', tone: 'gray' };
  return { key: 'Missed call', tone: 'red' };
}
