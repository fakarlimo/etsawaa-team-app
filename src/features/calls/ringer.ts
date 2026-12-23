import { Platform, Vibration } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/* Our own ringtone (same on the website) for an incoming call, and the ringback the caller hears. */
const RINGTONE = require('../../../assets/sounds/ringtone.mp3');
const NOTICE = require('../../../assets/sounds/notice.mp3');
const RINGBACK = require('../../../assets/sounds/ringback.mp3');

let player: AudioPlayer | null = null;
/** iPhone: removing the ringback player switches the whole audio session off, so it waits until the call is over. */
let held: AudioPlayer | null = null;
let holds = false;
let buzz: ReturnType<typeof setInterval> | undefined;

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
  if (player) {
    if (holds) { try { player.pause(); } catch { /* already gone */ } if (held) drop(held); held = player; }
    else drop(player);
    player = null;
  }
  if (buzz) { clearInterval(buzz); buzz = undefined; }
  Vibration.cancel();
}

export const ringer = {
  /** Incoming: ringtone on repeat plus vibration, until answered, declined or stopped. */
  ring() {
    stop();
    void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: false }).catch(() => undefined);
    play(RINGTONE, 1, false);
    if (Platform.OS === 'android') Vibration.vibrate([0, 800, 600], true);
    else { Vibration.vibrate(); buzz = setInterval(() => Vibration.vibrate(), 1400); }
  },
  /**
   * Outgoing: the ringback tone while the other side rings. The call's microphone is already on, so on
   * iPhone this must never change the audio session: another category silences the microphone.
   */
  ringback() {
    stop();
    play(RINGBACK, 0.6, Platform.OS === 'ios');
  },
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
  /** After the call has ended. */
  release() { if (held) { drop(held); held = null; } },
};
