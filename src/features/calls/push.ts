import { PermissionsAndroid, Platform } from 'react-native';
import Constants from 'expo-constants';
import { rpc, supabase } from '../../portal/lib/api';
import { callsNative } from '../../../modules/etsawaa-calls';
import { callDecline } from './api';

let registered: string | null = null;

/** Ask once for notifications (Android 13+), then register this phone's Firebase token for call rings. */
export async function registerPush() {
  if (!callsNative) return;
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => undefined);
    }
    const token = await callsNative.getPushToken();
    if (!token) return;
    await rpc('register_push_device', { p_token: token, p_platform: 'android', p_app_version: Constants.expoConfig?.version ?? '' });
    registered = token;
  } catch { /* the phone then only rings while the app is open */ }
}

/** Before signing out: stop rings for this account on this phone. */
export async function unregisterPush() {
  callsNative?.setAuth(null, null, null, null);
  const token = registered;
  registered = null;
  if (!token) return;
  await Promise.race([rpc('unregister_push_device', { p_token: token }).catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
}

/** Decline from the notification works without the app while the session is fresh. */
export function shareAuthWithNative() {
  if (!callsNative) return () => undefined;
  const url = process.env.EXPO_PUBLIC_HUG_URL ?? 'https://hug-api.etsawaa.com';
  const key = process.env.EXPO_PUBLIC_HUG_KEY ?? '';
  const put = (s: { access_token: string; expires_at?: number } | null) => callsNative?.setAuth(s ? url : null, s ? key : null, s?.access_token ?? null, s?.expires_at ?? null);
  void supabase.auth.getSession().then(({ data }) => put(data.session));
  const { data } = supabase.auth.onAuthStateChange((_e, s) => put(s));
  return () => data.subscription.unsubscribe();
}

/** Declines pressed on the notification that could not reach the server at the time. */
export function sendPendingDeclines() {
  for (const id of callsNative?.takePendingDeclines() ?? []) void callDecline(id).catch(() => undefined);
}
