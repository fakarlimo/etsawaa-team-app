import { supabase } from '../../portal/lib/api';

/*
 * "Ringing" on the caller's screen: the phone that rings says so on a live channel of that call.
 * The Android notification sends the same message by itself while the app is closed (CallMessagingService.kt).
 * No message (older app, no network) leaves the caller on "Calling…".
 */
const EVENT = 'ringing';
const topic = (callId: string) => `call-ring:${callId}`;
const REPEAT_MS = 3_000;

/** This phone is ringing: tell the caller now, and again in case they were not listening yet. */
export function tellRinging(callId: string) {
  const url = process.env.EXPO_PUBLIC_HUG_URL ?? 'https://hug-api.etsawaa.com';
  const key = process.env.EXPO_PUBLIC_HUG_KEY ?? '';
  // The public key is enough: the message only says that a call with this unguessable number is ringing.
  const send = async () => {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ messages: [{ topic: topic(callId), event: EVENT, payload: { call_id: callId } }] }),
    });
  };
  const run = () => void send().catch(() => undefined);
  run();
  const id = setInterval(run, REPEAT_MS);
  return () => clearInterval(id);
}

/** A phone that is on and online answers within a few seconds, also with the app closed. */
const REACH_MS = 14_000;

/**
 * The caller's side: `onRing` when a called phone says it rings, `onSilent` when none did in time, with the moment
 * our own line was up. A line that dropped may have missed the signal, so then the silence says nothing.
 */
export function listenRinging(callId: string, onRing: () => void, onSilent: (upAt: number) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let up = false;
  const channel = supabase.channel(topic(callId)).on('broadcast', { event: EVENT }, onRing).subscribe((state) => {
    if (timer) { clearTimeout(timer); timer = undefined; }
    if (state !== 'SUBSCRIBED' || up) return;
    up = true;
    const upAt = Date.now();
    timer = setTimeout(() => onSilent(upAt), REACH_MS);
  });
  return () => { if (timer) clearTimeout(timer); void supabase.removeChannel(channel); };
}
