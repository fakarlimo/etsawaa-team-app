import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { staysAwake } from '../../modules/etsawaa-calls';
import { secure } from '../state/storage';

/**
 * Hug portal (self-hosted Supabase at hug-api.etsawaa.com).
 * URL and publishable key come from the build environment (never committed).
 * Session is kept in the Keychain/Keystore, split into chunks (SecureStore holds ~2 KB per item).
 */
const URL = process.env.EXPO_PUBLIC_HUG_URL ?? 'https://hug-api.etsawaa.com';
const KEY = process.env.EXPO_PUBLIC_HUG_KEY ?? '';

const CHUNK = 1800;
const chunkedSecure = {
  async getItem(key: string) {
    const n = Number((await secure.get(`${key}.n`)) ?? 0);
    if (!n) return null;
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => secure.get(`${key}.${i}`)));
    return parts.some((p) => p == null) ? null : parts.join('');
  },
  async setItem(key: string, value: string) {
    const old = Number((await secure.get(`${key}.n`)) ?? 0);
    const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, 'g')) ?? [''];
    await Promise.all(parts.map((p, i) => secure.set(`${key}.${i}`, p)));
    await secure.set(`${key}.n`, String(parts.length));
    for (let i = parts.length; i < old; i++) await secure.del(`${key}.${i}`);
  },
  async removeItem(key: string) {
    const n = Number((await secure.get(`${key}.n`)) ?? 0);
    for (let i = 0; i < n; i++) await secure.del(`${key}.${i}`);
    await secure.del(`${key}.n`);
  },
};

// The server's database API answers 503 for about a second while it reloads after a
// database release; it has not run the request then, so retrying is safe.
const RETRY_WAITS = [400, 1000, 2000];
const fetchWithRetry: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
  if (!url.includes('/rest/v1/')) return fetch(input, init);
  for (let i = 0; ; i++) {
    const res = await fetch(input, init);
    if (res.status !== 503 || i >= RETRY_WAITS.length || init?.signal?.aborted) return res;
    await new Promise((r) => setTimeout(r, RETRY_WAITS[i]));
  }
};

export const hug = createClient(URL, KEY, {
  global: { fetch: fetchWithRetry },
  auth:{ storage: chunkedSecure, storageKey: 'hug.session', autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// Refresh tokens only while the app is open (saves battery and data). An iPhone version that stays awake
// for calls needs a valid session in the background too.
AppState.addEventListener('change', (s) => {
  if (s === 'active') hug.auth.startAutoRefresh();
  else if (!staysAwake) hug.auth.stopAutoRefresh();
});

export const hugConfigured = !!KEY;

/** Call the portal's `operations` edge function (same commands and errors as the website). */
export async function serverCommand<T = Record<string, unknown>>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await hug.functions.invoke('operations', { body: { action, payload } });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error || 'REQUEST_FAILED');
  }
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as T;
}
