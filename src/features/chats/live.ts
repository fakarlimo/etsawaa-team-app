import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { rpc, supabase } from '../../portal/lib/api';
import { useSession } from '../../state/session';
import { chatIdentity, chatSaveIdentity, onChatChange, type ChatKey, type ChatSummary, type ChatUnread } from './api';
import { createChatIdentity, decodeBytes, encodeBytes, unlockChatIdentity, type ChatKeyBackup, type ChatPrivateKey } from './crypto';

/* ---------- this device's chat key (kept in the phone's secure storage) ---------- */
const fingerprint = (k: ChatKeyBackup) => [k.public_key.x, k.public_key.y].join('.');
const slot = (user: string) => `hugchat_${user.replace(/[^a-zA-Z0-9]/g, '')}`;
async function deviceKey(user: string, fp: string): Promise<ChatPrivateKey | undefined> {
  const saved = await SecureStore.getItemAsync(slot(user));
  if (!saved) return undefined;
  const [f, k] = saved.split('|');
  return f === fp ? decodeBytes(k) : undefined;
}
const saveDeviceKey = (user: string, fp: string, key: ChatPrivateKey) =>
  SecureStore.setItemAsync(slot(user), `${fp}|${encodeBytes(key)}`, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });

/**
 * This device's chat key, prepared automatically like on the website: the server keeps a random
 * secret for each user that seals the key backup, so chats open with no extra password.
 * The first time on a phone, opening the backup takes a few seconds (600 000 rounds).
 */
/*
 * One unlock per account and key, shared by every screen (chat list, stories, the open chat).
 * Leaving a chat while the first unlock runs no longer throws the work away: the next screen
 * picks up the same promise, and later opens get the key at once.
 */
const unlocked = new Map<string, Promise<ChatPrivateKey | null>>();
export const forgetChatKeys = () => unlocked.clear();
// Drop unlocked keys from memory when the signed-in account changes or signs out.
useSession.subscribe((next, prev) => { if (next.profile?.id !== prev.profile?.id) forgetChatKeys(); });
function openIdentity(user: string, backup: ChatKey | null, onCreated: (saved: ChatKey) => void) {
  const id = `${user}:${backup ? fingerprint(backup) : 'none'}`;
  let job = unlocked.get(id);
  if (!job) {
    job = (async () => {
      const found = backup ? await deviceKey(user, fingerprint(backup)).catch(() => undefined) : undefined;
      if (found) return found;
      const secret = await rpc<string>('chat_key_secret', {});
      if (backup) {
        // A failed unlock must never authorize replacement of an existing identity.
        const recovered = await unlockChatIdentity(secret, backup);
        const persist = () => saveDeviceKey(user, fingerprint(backup), recovered);
        await persist().catch(persist).catch(() => undefined);
        return recovered;
      }
      const made = await createChatIdentity(secret);
      const saved = await chatSaveIdentity(made.backup, null, false);
      await saveDeviceKey(user, fingerprint(saved), made.privateKey);
      onCreated(saved);
      return null;
    })();
    unlocked.set(id, job);
    job.catch(() => unlocked.delete(id));
  }
  return job;
}

export function useChatIdentity(user: string) {
  const cache = useQueryClient();
  const key = useQuery({ queryKey: ['hug-chat', user, 'keys'], enabled: !!user, queryFn: () => chatIdentity(user), staleTime: 5 * 60_000 });
  const [device, setDevice] = useState<{ label: string; key: ChatPrivateKey | null; error?: boolean }>();
  const label = key.isSuccess ? `${user}:${key.data ? fingerprint(key.data) : 'none'}` : '';
  useEffect(() => {
    if (!label) return;
    let alive = true;
    openIdentity(user, key.data as ChatKey | null, (saved) => cache.setQueryData(['hug-chat', user, 'keys'], saved))
      .then((found) => { if (alive && found) setDevice({ label, key: found }); })
      .catch(() => { if (alive) setDevice({ label, key: null, error: true }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [label, user]);
  const ready = device?.label === label;
  return { key: ready ? device!.key : null, loading: key.isPending || (!key.error && !ready), error: key.error ?? (ready && device?.error ? new Error('CHAT_DEVICE') : null) };
}

/* ---------- realtime: one subscription for the signed-in user ---------- */
type Area = 'rooms' | 'messages' | 'stories' | 'privacy' | 'unread' | 'keys';
function subscribe(user: string, refresh: (areas: Area[]) => void) {
  const all: Area[] = ['rooms', 'messages', 'stories', 'privacy', 'unread', 'keys'];
  const off = onChatChange(refresh);
  // A unique name each time: supabase.channel() returns an existing channel with the same name, and adding
  // callbacks to one that is already subscribed throws (and crashes the app). That happened when a second
  // copy of the tabs layout mounted (Home photo / Menu card -> /profile). Postgres changes ignore the name.
  const channel = supabase.channel(`hug-chat-changes:${user}:${Math.random().toString(36).slice(2, 10)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chats' }, () => refresh(['rooms']))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_members', filter: 'user_id=eq.' + user }, () => refresh(['rooms', 'unread']))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, (e) => {
      refresh(['messages', 'unread']);
      const row = e.new as { sender_id?: string; kind?: string; chat_id?: string; id?: string };
      if (e.eventType === 'INSERT' && row.sender_id !== user && row.kind !== 'system') void rpc('chat_mark', { p_chat: row.chat_id, p_message: row.id, p_read: false }).catch(() => {});
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_receipt_updates' }, () => refresh(['rooms']))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_keys', filter: 'user_id=eq.' + user }, () => refresh(['keys']))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_message_keys', filter: 'user_id=eq.' + user }, () => refresh(['messages']))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_reactions' }, () => refresh(['messages']))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, () => refresh(['stories']))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'story_views' }, () => refresh(['stories']))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_privacy', filter: 'user_id=eq.' + user }, () => refresh(['privacy', 'stories']))
    .subscribe((status) => { if (status === 'SUBSCRIBED') { refresh(all); void rpc('chat_deliver_pending', {}).catch(() => {}); } });
  return () => { off(); void supabase.removeChannel(channel); };
}

const empty: ChatUnread = { chats: {}, total: 0 };
/** Unread counts + live updates + "online" heartbeat. Mounted once in the tabs layout. */
export function useChatUnread(user: string) {
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ['hug-chat', user, 'unread'], enabled: !!user, refetchInterval: 30_000, queryFn: () => rpc<ChatUnread>('chat_unread_counts', {}) });
  useEffect(() => {
    if (!user) return;
    return subscribe(user, (areas) => { for (const a of areas) void cache.invalidateQueries({ queryKey: ['hug-chat', user, a] }); });
  }, [cache, user]);
  const expiresAt = query.data?.expires_at;
  useEffect(() => {
    if (!expiresAt) return;
    const id = setTimeout(() => void query.refetch(), Math.min(2_147_483_647, Math.max(100, Date.parse(expiresAt) - Date.now())));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt]);
  useEffect(() => {
    if (!user) return;
    const beat = () => { if (AppState.currentState === 'active') void rpc('chat_heartbeat', {}).catch(() => {}); };
    beat();
    const id = setInterval(beat, 25_000);
    const sub = AppState.addEventListener('change', beat);
    return () => { clearInterval(id); sub.remove(); };
  }, [user]);
  return query.data ?? empty;
}

/* ---------- typing / recording / online inside one chat ---------- */
type Presence = 'typing' | 'recording' | 'idle';
export function useRoomActivity(room: ChatSummary | undefined, me: string, allowed: boolean, onReceipt: () => void) {
  const [incoming, setIncoming] = useState<Record<string, { user: string; mode: Presence; at: number }>>({});
  const [, setTick] = useState(0);
  const [online, setOnline] = useState<string[]>([]);
  const channel = useRef<RealtimeChannel | null>(null);
  const sent = useRef(0);
  const refresh = useRef(onReceipt);
  refresh.current = onReceipt;
  const id = room?.id;
  useEffect(() => {
    if (!allowed || !id) return;
    const tick = setInterval(() => setTick((n) => n + 1), 900);
    // Opening the same chat twice (chat -> profile -> "Send a message") used to reuse the already
    // subscribed channel and crash when adding callbacks to it. Drop any older copy first.
    for (const name of ['chat:' + id, 'hug-chat-activity:' + id]) {
      for (const old of supabase.getChannels().filter((ch) => ch.topic === `realtime:${name}`)) void supabase.removeChannel(old);
    }
    const topic = supabase.channel('chat:' + id, { config: { private: true, presence: { key: me } } })
      .on('broadcast', { event: 'activity' }, () => refresh.current())
      .on('presence', { event: 'sync' }, () => setOnline(Object.keys(topic.presenceState())))
      .subscribe((s) => { if (s === 'SUBSCRIBED') void topic.track({ user: me }); });
    channel.current = topic;
    const activity = supabase.channel('hug-chat-activity:' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_live_activity', filter: 'chat_id=eq.' + id }, (e) => {
        const row = e.new as { user_id?: string; mode?: Presence };
        if (e.eventType !== 'DELETE' && row.user_id && row.user_id !== me && row.mode) setIncoming((p) => ({ ...p, [row.user_id!]: { user: row.user_id!, mode: row.mode!, at: Date.now() } }));
      }).subscribe();
    return () => { channel.current = null; void supabase.removeChannel(topic); void supabase.removeChannel(activity); clearInterval(tick); };
  }, [id, me, allowed]);
  return {
    sync(mode: Presence) {
      if (!allowed || !id) return;
      if (mode === 'typing' && Date.now() - sent.current < 1400) return;
      sent.current = Date.now();
      void rpc('chat_activity', { p_chat: id, p_mode: mode }).catch(() => {});
    },
    receipt() { void channel.current?.send({ type: 'broadcast', event: 'activity', payload: {} }); },
    online: allowed ? online : [],
    activity: allowed && room ? Object.values(incoming).filter((e) => Date.now() - e.at < 4500 && e.mode !== 'idle' && room.roster.some((m) => m.user_id === e.user)) : [],
  };
}
