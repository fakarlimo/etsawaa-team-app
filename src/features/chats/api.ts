import { randomUUID } from 'expo-crypto';
import { chatFiles as memo, privateDirectory } from '../../state/private-files';
import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { rpc, supabase } from '../../portal/lib/api';
import type { DatabaseRows } from '../../portal/types/database.generated';
import { decryptChatBytes, encryptChatMessage, encryptChatBytes, type ChatKeyBackup, type ChatMedia, type ChatPayload, type EncryptedChatMessage, type PublicChatKey } from './crypto';

export type Chat = DatabaseRows['chats'];
export type ChatMember = Omit<DatabaseRows['chat_members'], 'change_id'>;
export type ChatMessage = Omit<DatabaseRows['chat_messages'], 'ephemeral_public_key'> & { ephemeral_public_key: PublicChatKey | null };
export type ChatReaction = Omit<DatabaseRows['chat_reactions'], 'change_id'>;
export type ChatPrivacy = DatabaseRows['chat_privacy'];
export type ChatKey = Omit<DatabaseRows['chat_keys'], keyof ChatKeyBackup> & ChatKeyBackup;
export type ChatPerson = { user_id: string; full_name: string; avatar_path?: string | null; staff_number?: string | null };
export type ChatRoster = ChatPerson & Pick<ChatMember, 'role' | 'joined_at' | 'last_read_at' | 'last_delivered_at'> & { last_seen_at: string | null };
export type ChatUnread = { total: number; chats: Record<string, number>; expires_at?: string | null };
export type ChatSummary = Chat & { membership: ChatMember; roster: ChatRoster[] };
export type Story = DatabaseRows['stories'] & Omit<ChatPerson, 'user_id'> & { seen: boolean; muted: boolean };
export type ChatRecipients = { members: Record<string, { key: PublicChatKey; version: string }>; pending: number };
export const storyLifetime = 86_400_000;
export const maxChatMedia = 64 * 1024 * 1024;
export const defaultChatPrivacy = (id: string): ChatPrivacy => ({
  user_id: id, last_seen: 'all', read_receipts: true, profile_photo: 'all', who_can_message: 'all', who_can_add_to_groups: 'all',
  story_audience: 'all', story_except: [], story_only: [], default_disappearing_seconds: null, last_seen_at: null,
} as ChatPrivacy);

// Local change signal (the website used window events).
type Area = 'rooms' | 'messages' | 'stories' | 'privacy' | 'unread' | 'keys';
const listeners = new Set<(areas: Area[]) => void>();
export const onChatChange = (fn: (areas: Area[]) => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const signalChatChange = (areas: Area[] = ['rooms', 'messages', 'stories', 'privacy', 'unread', 'keys']) => listeners.forEach((fn) => fn(areas));

function result<T>(r: { data: unknown; error: unknown }): T { if (r.error) throw r.error; return r.data as T; }
function changed<T>(v: T) { signalChatChange(); return v; }

export async function chatSummaries(me: string): Promise<ChatSummary[]> {
  const [rooms, memberships] = await Promise.all([supabase.from('chats').select('*'), supabase.from('chat_members').select('*').eq('user_id', me).is('left_at', null)]);
  const mine = result<ChatMember[]>(memberships);
  return Promise.all(result<Chat[]>(rooms).filter((room) => mine.some((m) => m.chat_id === room.id)).map(async (room) => ({
    ...room, membership: mine.find((m) => m.chat_id === room.id)!, roster: await rpc<ChatRoster[]>('chat_roster', { p_chat: room.id }),
  })));
}
export async function chatHistory(me: string, room: string, before?: ChatMessage, limit = 35) {
  let q = supabase.from('chat_messages').select('*').eq('chat_id', room).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit);
  if (before) q = q.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
  const rows = result<ChatMessage[]>(await q);
  if (!rows.length) return { rows, keys: {} as Record<string, string>, reactions: [] as ChatReaction[] };
  const ids = rows.map((r) => r.id);
  const [wraps, reactions] = await Promise.all([
    supabase.from('chat_message_keys').select('message_id,wrapped_key').eq('user_id', me).in('message_id', ids),
    supabase.from('chat_reactions').select('*').in('message_id', ids),
  ]);
  return { rows, keys: Object.fromEntries(result<{ message_id: string; wrapped_key: string }[]>(wraps).map((r) => [r.message_id, r.wrapped_key])), reactions: result<ChatReaction[]>(reactions) };
}
export const chatIdentity = async (me: string): Promise<ChatKey | null> => result(await supabase.from('chat_keys').select('*').eq('user_id', me).maybeSingle());
export const chatSaveIdentity = async (backup: ChatKeyBackup, expected: string | null, reset: boolean) => changed(await rpc<ChatKey>('chat_save_key', { p_backup: backup, p_expected: expected, p_reset: reset }));
export const chatDirect = async (peer: string) => changed(await rpc<string>('chat_direct', { p_peer: peer }));
export const chatGroup = async (title: string, users: string[], policy: string, photo: string | null) => changed(await rpc<string>('chat_group', { p_title: title, p_users: users, p_send: policy, p_photo: photo }));
export const chatRecipients = (room: string, edit?: string) => rpc<ChatRecipients>('chat_recipients', { p_chat: room, p_edit: edit ?? null });
export async function chatEnsureKeys() {
  const { error } = await supabase.functions.invoke('operations', { body: { action: 'chat_ensure_keys', payload: {} } });
  if (error) throw new Error('CHAT_PENDING');
}
type Draft = { id: string; chat_id: string; kind: string; reply_to: string | null; size: number; forwarded: boolean };
export const chatSend = async (d: Draft, envelope: EncryptedChatMessage, versions: Record<string, string>, edit: boolean) => changed(await rpc<string>('chat_send', {
  p_chat: d.chat_id, p_id: d.id, p_kind: d.kind, p_reply: d.reply_to, p_size: d.size, p_forwarded: d.forwarded, p_envelope: envelope, p_versions: versions, p_edit: edit,
}));
export const chatUpdate = async (room: string, action: string, args: Record<string, unknown> = {}) => changed(await rpc('chat_update', { p_chat: room, p_action: action, p_value: args }));
export const chatMessageAction = async (id: string, action: string, reaction?: string) => changed(await rpc('chat_message_action', { p_id: id, p_action: action, p_reaction: reaction ?? null }));
export const chatMark = (room: string, id: string, read: boolean) => rpc('chat_mark', { p_chat: room, p_message: id, p_read: read });
export async function chatPrivacy(me: string) {
  const [settings, blocks, mutes] = await Promise.all([
    supabase.from('chat_privacy').select('*').eq('user_id', me).maybeSingle(),
    supabase.from('chat_blocks').select('blocked_id').eq('blocker_id', me),
    supabase.from('chat_story_mutes').select('muted_user_id').eq('user_id', me),
  ]);
  return {
    settings: result<ChatPrivacy | null>(settings) ?? defaultChatPrivacy(me),
    blocks: result<{ blocked_id: string }[]>(blocks).map((r) => r.blocked_id),
    mutes: result<{ muted_user_id: string }[]>(mutes).map((r) => r.muted_user_id),
  };
}
export const chatPrivacySave = async (edit: Partial<ChatPrivacy>) => changed(await rpc('chat_privacy_save', { p_settings: edit }));
export const chatPersonal = async (person: string, action: string, enabled: boolean) => changed(await rpc('chat_personal', { p_person: person, p_action: action, p_enable: enabled }));
export const chatStories = () => rpc<Story[]>('stories_strip', {});
export const chatStoryCreate = async (story: Record<string, unknown>) => changed(await rpc<string>('story_create', { p_story: story }));
export const chatStoryView = async (id: string) => changed(await rpc('story_view', { p_id: id }));
export async function chatStoryViewers(id: string): Promise<DatabaseRows['story_views'][]> {
  return result(await supabase.from('story_views').select('*').eq('story_id', id).order('viewed_at', { ascending: false }));
}
export function sweepStories(room?: string) {
  void supabase.functions.invoke('operations', { body: { action: room ? 'chat_sweep' : 'stories_sweep', payload: { chat_id: room } } }).catch(() => {});
}

export type Bucket = 'chat-media' | 'chat-photos' | 'story-media';
export async function uploadChatBytes(bucket: Bucket, path: string, bytes: Uint8Array, type: string) {
  const { data } = await supabase.auth.getSession();
  if (!data.session?.access_token) throw new Error('NOT_ALLOWED');
  const url = `${process.env.EXPO_PUBLIC_HUG_URL ?? 'https://hug-api.etsawaa.com'}/storage/v1/object/${bucket}/${path}`;
  const res = await expoFetch(url, {
    method: 'POST', body: bytes as unknown as BodyInit,
    headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: process.env.EXPO_PUBLIC_HUG_KEY ?? '', 'Content-Type': type },
  });
  if (!res.ok) throw new Error('UPLOAD_FAILED');
}
export async function downloadChatBytes(bucket: Bucket, path: string): Promise<Uint8Array> {
  const blob = result<Blob>(await supabase.storage.from(bucket).download(path));
  return new Uint8Array(await blob.arrayBuffer());
}

/** Download, decrypt and keep a chat file in the cache; returns a file:// address for images, audio and video. */
export function chatFileUri(bucket: Bucket, path: string, media?: Pick<ChatMedia, 'key' | 'iv' | 'path' | 'mime' | 'name'>) {
  const directory = privateDirectory();
  const key = `${bucket}/${path}`;
  if (!memo.has(key)) {
    memo.set(key, (async () => {
      const ext = (media?.name?.split('.').pop() || media?.mime?.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 5);
      const file = new File(directory(), `chat-${path.replace(/[^a-z0-9]/gi, '_').slice(-80)}.${ext}`);
      if (!file.exists) {
        const bytes = await downloadChatBytes(bucket, path);
        directory();
        file.create({ overwrite: true });
        file.write(media ? decryptChatBytes(bytes, media) : bytes);
      }
      return file.uri;
    })().catch((e) => { memo.delete(key); throw e; }));
  }
  return memo.get(key)!;
}

export type Prepared = { uri: string; mime: string; name?: string; width?: number; height?: number; duration?: number; thumb?: string; peaks?: number[] };
export type SendDraft = { room: string; id: string; payload: ChatPayload; kind: string; reply?: string; forwarded?: boolean; edit?: boolean; attachments?: Prepared[]; sourceMedia?: ChatMedia[] };

/** Encrypt attachments, upload them, encrypt the message for every member, send. */
export async function sendChatDraft(user: string, draft: SendDraft, progress: (n: number) => void = () => {}) {
  let { members, pending } = await chatRecipients(draft.room, draft.edit ? draft.id : undefined);
  if (pending && !draft.edit) { await chatEnsureKeys(); ({ members, pending } = await chatRecipients(draft.room)); }
  if (pending || !members[user]) throw new Error('CHAT_PENDING');
  const payload: ChatPayload = { ...draft.payload };
  const files: { bytes: Uint8Array; meta: Omit<Prepared, 'uri'> }[] = [];
  for (const a of draft.attachments ?? []) files.push({ bytes: await new File(a.uri).bytes(), meta: a });
  for (const m of draft.sourceMedia ?? []) files.push({ bytes: decryptChatBytes(await downloadChatBytes('chat-media', m.path), m), meta: m });
  const total = files.reduce((s, f) => s + f.bytes.length, 0);
  if (total > maxChatMedia || files.length > 10) throw new Error('CHAT_MEDIA_SIZE');
  if (files.length && !payload.media) {
    const sealed: ChatMedia[] = [];
    for (const [i, f] of files.entries()) {
      const path = `${draft.room}/${draft.id}/${randomUUID()}`;
      const enc = encryptChatBytes(f.bytes, path);
      await uploadChatBytes('chat-media', path, enc.bytes, 'application/octet-stream');
      progress((i + 1) / files.length);
      const { name, width, height, duration, thumb, peaks } = f.meta;
      sealed.push({ ...enc.secret, path, name, width, height, duration, thumb, peaks, mime: f.meta.mime || 'application/octet-stream', size: f.bytes.length });
    }
    payload.media = sealed.length === 1 ? sealed[0] : sealed;
  }
  const envelope = await encryptChatMessage(draft.id, payload, Object.fromEntries(Object.entries(members).map(([id, m]) => [id, m.key])));
  return chatSend({ chat_id: draft.room, id: draft.id, kind: draft.kind, reply_to: draft.reply ?? null, size: total, forwarded: !!draft.forwarded }, envelope,
    Object.fromEntries(Object.entries(members).map(([id, m]) => [id, m.version])), !!draft.edit);
}

export function chatError(error: unknown) {
  const code = typeof error === 'object' && error && 'message' in error ? String((error as Error).message) : '';
  if (/CHAT_KEYS_CHANGED|CHAT_PENDING/.test(code)) return 'The message could not be sent now. Try again.';
  if (/CHAT_MEDIA_SIZE/.test(code)) return 'Attachments must be 64 MB or smaller after compression.';
  return code || 'Something went wrong. Try again.';
}
export const chatTitle = (room: ChatSummary, me: string) => room.kind === 'direct' ? room.roster.find((p) => p.user_id !== me)?.full_name || 'Direct messages' : room.title || 'Announcements';
export const stillLive = (s: { expires_at: string | null }) => !s.expires_at || Date.parse(s.expires_at) > Date.now();
export const audienceChoices = [['all', 'Everyone on Hug'], ['team', 'My team'], ['except', 'Everyone except…'], ['only', 'Only selected people']] as const;
export const timerChoices = [['', 'Off'], ['86400', '24 hours'], ['604800', '7 days'], ['7776000', '90 days']] as const;
