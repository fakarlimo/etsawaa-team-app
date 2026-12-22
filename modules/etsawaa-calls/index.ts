import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export type CallAction = { action: 'answer' | 'show'; call_id: string; kind?: string | null };
export type CallPush = { type: 'call' | 'call_end' | 'token'; call_id?: string; kind?: string; caller?: string; caller_id?: string; title?: string; group?: string; sent_at?: string };

type Native = {
  getPushToken(): Promise<string | null>;
  takeLaunchAction(): CallAction | null;
  takePendingDeclines(): string[];
  setAuth(url: string | null, key: string | null, token: string | null, expiresAt: number | null): void;
  cancelCall(callId: string): void;
  canFullScreen(): boolean;
  openFullScreenSettings(): void;
  addListener(event: 'onCallAction', fn: (a: CallAction) => void): EventSubscription;
  addListener(event: 'onCallPush', fn: (p: CallPush) => void): EventSubscription;
};

/** Android only, and only in builds from 3.5.0 on; null elsewhere (iPhone rings while the app is open). */
export const callsNative: Native | null = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('EtsawaaCalls') : null;
