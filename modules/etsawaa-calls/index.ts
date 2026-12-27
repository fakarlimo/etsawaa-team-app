import { requireOptionalNativeModule, type EventSubscription } from 'expo';

/** `open` carries a notification id in call_id; `return` only brings the running call back. */
export type CallAction = { action: 'answer' | 'show' | 'decline' | 'hangup' | 'open' | 'return'; call_id: string; kind?: string | null };
export type CallPush = { type: 'call' | 'call_end' | 'token'; call_id?: string; kind?: string; caller?: string; caller_id?: string; title?: string; group?: string; sent_at?: string };

/**
 * Android from 3.5.0, iPhone from 3.7.0. Parts that came later or exist on one system only are optional,
 * because the same JavaScript also runs in older installed versions.
 */
type Native = {
  takeLaunchAction(): CallAction | null;
  cancelCall(callId: string): void;
  addListener(event: 'onCallAction', fn: (a: CallAction) => void): EventSubscription;
  addListener(event: 'onCallPush', fn: (p: CallPush) => void): EventSubscription;
  // Android
  getPushToken?(): Promise<string | null>;
  takePendingDeclines?(): string[];
  setAuth?(url: string | null, key: string | null, token: string | null, expiresAt: number | null): void;
  canFullScreen?(): boolean;
  openFullScreenSettings?(): void;
  setWords?(arabic: boolean, json: string): void;
  // Both, from 3.7.0
  startCall?(callId: string, title: string, video: boolean): void;
  endCall?(): void;
  setProximity?(on: boolean): void;
  clearNotices?(): void;
  notificationsAllowed?(): Promise<boolean>;
  /** Android after 3.9.0: the ringtone at the phone's ring volume, and the caller's tones beside the call's own sound. */
  startRing?(): void;
  stopRing?(): void;
  playTone?(name: 'ringback' | 'busy', loop: boolean): void;
  stopTone?(): void;
  /** Rings again as a notification when the app leaves the screen while it rings. */
  showRing?(callId: string, kind: string, title: string, group: boolean, secondsLeft: number): void;
  /** Why this phone would not ring now: the calls channel is off, or the phone is silent. */
  ringBlocked?(): 'channel' | 'silent' | null;
  openCallSettings?(): void;
  /** After 3.9.0: a missed call stays in the phone's notifications, also when it came with the app open. */
  showMissed?(id: string, title: string, body: string): void;
  clearMissed?(): void;
  // iPhone
  askNotifications?(): Promise<boolean>;
  setKeepAlive?(on: boolean): void;
  ringCall?(id: string, title: string, text: string, answer: string, decline: string): void;
  showNotice?(id: string, title: string, body: string): void;
};

export const callsNative: Native | null = requireOptionalNativeModule<Native>('EtsawaaCalls');
/** iPhone only: this version stays awake in the background and rings by itself. */
export const staysAwake = !!callsNative?.setKeepAlive;
