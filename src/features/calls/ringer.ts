import { Platform, Vibration } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { callsNative } from '../../../modules/etsawaa-calls';

/* Our own ringtone (same on the website) for an incoming call, and the line tones the caller hears. */
const RINGTONE = require('../../../assets/sounds/ringtone.mp3');
const NOTICE = require('../../../assets/sounds/notice.mp3');
const RINGBACK = require('../../../assets/sounds/ringback.mp3');
const BUSY = require('../../../assets/sounds/busy.mp3');
const BUSY_MS = 2_400;

const android = Platform.OS === 'android';
let player: AudioPlayer | null = null;
/** iPhone: removing the ringback player switches the whole audio session off, so it waits until the call is over. */
let held: AudioPlayer[] = [];
let holds = false;
let buzzing = false;
let buzz: ReturnType<typeof setInterval> | undefined;
let watch: ReturnType<typeof setInterval> | undefined;
let toneEnd: ReturnType<typeof setTimeout> | undefined;
let toneDone: (() => void) | undefined;
let tone: Promise<void> = Promise.resolve();

function drop(p: AudioPlayer) { try { p.pause(); p.remove(); } catch { /* already gone */ } }

function play(source: number, volume: number, hold: boolean) {
  try {
    player = createAudioPlayer(source, { keepAudioSessionActive: hold });
    holds = hold;
    player.loop = true;
    player.volume = volume;
    player.play();
  } catch { player = null; }
}

function stop() {
  callsNative?.stopRing?.();
  callsNative?.stopTone?.();
  if (player) {
    if (holds) { try { player.pause(); } catch { /* already gone */ } held.push(player); }
    else drop(player);
    player = null;
  }
  if (buzz) { clearInterval(buzz); buzz = undefined; }
  if (watch) { clearInterval(watch); watch = undefined; }
  if (toneEnd) { clearTimeout(toneEnd); toneEnd = undefined; }
  toneDone?.();
  toneDone = undefined;
  // Only our own: it would also silence the vibration of the phone's call notification.
  if (buzzing) { buzzing = false; Vibration.cancel(); }
}

/** A tone inside the call. */
function line(source: number, name: 'ringback' | 'busy', check: number) {
  stop();
  if (callsNative?.playTone) { callsNative.playTone(name, true); return; }
  play(source, 0.8, !android);
  // The call starts or closes its own sound at the same time and may pause ours: start it again.
  watch = setInterval(() => { try { if (player && !player.playing) player.play(); } catch { /* already gone */ } }, check);
}

export const ringer = {
  /**
   * Android, before the call takes the sound: our tones play beside it. Without this the call stops them at once.
   * Never during a call: expo-audio also moves the sound to the loudspeaker here.
   */
  async prepare() {
    if (android && !callsNative?.playTone) await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers', shouldPlayInBackground: true }).catch(() => undefined);
  },
  /** Incoming: ringtone on repeat plus vibration, until answered, declined or stopped. */
  ring() {
    stop();
    // After 3.9.0 Android rings by itself, with the phone's ring volume and silent mode.
    if (callsNative?.startRing) { callsNative.startRing(); return; }
    void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: false }).catch(() => undefined);
    play(RINGTONE, 1, false);
    buzzing = true;
    if (android) Vibration.vibrate([0, 800, 600], true);
    else { Vibration.vibrate(); buzz = setInterval(() => Vibration.vibrate(), 1400); }
  },
  /**
   * Outgoing: the tone the caller hears while the other phone rings. The call's microphone is already on, so on
   * iPhone this must never change the audio session: another category silences the microphone.
   */
  ringback() {
    line(RINGBACK, 'ringback', 1_000);
  },
  /** Three short tones: the other person declined. */
  busy() {
    line(BUSY, 'busy', 300);
    tone = new Promise((done) => { toneDone = done; });
    toneEnd = setTimeout(stop, BUSY_MS);
  },
  /** Resolves when the busy tone is over (at once when there is none): the call's audio stays on until then. */
  quiet: () => tone,
  stop,
  /** A new notification while the app is open. */
  notice() {
    if (player) return;
    try {
      const p = createAudioPlayer(NOTICE);
      p.volume = 0.8;
      p.play();
      setTimeout(() => drop(p), 2500);
    } catch { /* no tone */ }
  },
  /** After the call has ended, never during one. */
  release() {
    held.forEach(drop);
    held = [];
    if (android && !callsNative?.playTone) void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: false }).catch(() => undefined);
  },
};
