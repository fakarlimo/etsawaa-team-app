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

/** The caller's side: runs `onRing` once when a called phone says it rings. */
export function listenRinging(callId: string, onRing: () => void) {
  const channel = supabase.channel(topic(callId)).on('broadcast', { event: EVENT }, onRing).subscribe();
  return () => { void supabase.removeChannel(channel); };
}
