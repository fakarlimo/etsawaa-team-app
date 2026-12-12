import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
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

export const hug = createClient(URL, KEY, {
  auth: { storage: chunkedSecure, storageKey: 'hug.session', autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// Refresh tokens only while the app is open (saves battery and data).
AppState.addEventListener('change', (s) => {
  if (s === 'active') hug.auth.startAutoRefresh();
  else hug.auth.stopAutoRefresh();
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
