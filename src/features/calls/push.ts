import { PermissionsAndroid, Platform } from 'react-native';
import Constants from 'expo-constants';
import i18n from '../../portal/lib/i18n';
import { rpc, supabase } from '../../portal/lib/api';
import { callsNative } from '../../../modules/etsawaa-calls';
import { callDecline } from './api';

let registered: string | null = null;
let working = false;

/** Android: this phone rings through Firebase, also while the app is closed. */
export const pushReady = () => !!registered;

/** Ask for notifications, then (Android) register this phone's Firebase token for call rings. */
export async function registerPush(again = false) {
  if (!callsNative || working || (registered && !again)) return;
  working = true;
  try {
    if (Platform.OS === 'ios') { await callsNative.askNotifications?.(); return; }
    if (Number(Platform.Version) >= 33) {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => undefined);
    }
    const token = await callsNative.getPushToken?.();
    if (!token) return;
    await rpc('register_push_device', { p_token: token, p_platform: 'android', p_app_version: Constants.expoConfig?.version ?? '' });
    registered = token;
  } catch { /* tried again when the app comes back to the front */ } finally { working = false; }
}

/** Before signing out: stop rings for this account on this phone. */
export async function unregisterPush() {
  callsNative?.setAuth?.(null, null, null, null);
  callsNative?.setKeepAlive?.(false);
  const token = registered;
  registered = null;
  if (!token) return;
  await Promise.race([rpc('unregister_push_device', { p_token: token }).catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
}

/** Decline from the notification works without the app while the session is fresh. */
export function shareAuthWithNative() {
  if (!callsNative?.setAuth) return () => undefined;
  const url = process.env.EXPO_PUBLIC_HUG_URL ?? 'https://hug-api.etsawaa.com';
  const key = process.env.EXPO_PUBLIC_HUG_KEY ?? '';
  const put = (s: { access_token: string; expires_at?: number } | null) => callsNative?.setAuth?.(s ? url : null, s ? key : null, s?.access_token ?? null, s?.expires_at ?? null);
  void supabase.auth.getSession().then(({ data }) => put(data.session));
  const { data } = supabase.auth.onAuthStateChange((_e, s) => put(s));
  return () => data.subscription.unsubscribe();
}

/** Declines pressed on the notification that could not reach the server at the time. */
export function sendPendingDeclines() {
  for (const id of callsNative?.takePendingDeclines?.() ?? []) void callDecline(id).catch(() => undefined);
}

/** Titles the portal stores in English; the phone needs their Arabic while the app is closed. */
const FIXED_TITLES = [
  'An appointment needs your outcome', 'Your merchant appointment reminder', 'A bonus you requested was approved', 'A penalty was added to your salary',
  'A penalty you requested was approved', 'Attendance you recorded was approved', 'Your attendance was approved', 'Your bonus was approved',
  'Your request has been approved', 'Your team request has been approved', 'An employee was absent three days in a row', 'Review today’s unmarked attendance',
  'The work cycle ends soon', 'Your duplicate review has been processed', 'Your earnings have been approved', 'A payment is due',
  'Salaries were fixed automatically', 'Your job description was updated', 'You are invited to a meeting', 'A colleague commented on a meeting',
  'Upcoming meeting reminder', 'Your payment has been recorded', 'Your pay was adjusted before payment', 'An employee is far from the target at mid-cycle', 'Subscription renewal due',
  'A colleague mentioned you in a post', 'A colleague reacted to your post', 'Records were assigned to you', 'Records were moved to another employee',
  'Approve the cycle ratings so salaries can be fixed', 'Salaries are not fixed for payment yet',
];
export function shareWords() {
  const arabic = i18n.language !== 'en';
  callsNative?.setWords?.(arabic, JSON.stringify(arabic ? Object.fromEntries(FIXED_TITLES.map((x) => [x, i18n.t(x)]).filter(([a, b]) => a !== b)) : {}));
}
