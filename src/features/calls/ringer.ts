import { Platform, Vibration } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/* Our own ringtone (same on the website) for an incoming call, and the ringback the caller hears. */
const RINGTONE = require('../../../assets/sounds/ringtone.mp3');
const RINGBACK = require('../../../assets/sounds/ringback.mp3');

let player: AudioPlayer | null = null;
let buzz: ReturnType<typeof setInterval> | undefined;

function play(source: number, loudly: boolean) {
  stop();
  void setAudioModeAsync({ playsInSilentMode: loudly, interruptionMode: 'duckOthers', shouldPlayInBackground: false }).catch(() => undefined);
  try {
    player = createAudioPlayer(source);
    player.loop = true;
    player.volume = loudly ? 1 : 0.6;
    player.play();
  } catch { player = null; }
}

function stop() {
  if (player) { try { player.pause(); player.remove(); } catch { /* already gone */ } player = null; }
  if (buzz) { clearInterval(buzz); buzz = undefined; }
  Vibration.cancel();
}

export const ringer = {
  /** Incoming: ringtone on repeat plus vibration, until answered, declined or stopped. */
  ring() {
    play(RINGTONE, true);
    if (Platform.OS === 'android') Vibration.vibrate([0, 800, 600], true);
    else { Vibration.vibrate(); buzz = setInterval(() => Vibration.vibrate(), 1400); }
  },
  /** Outgoing: the ringback tone while the other side rings. */
  ringback() { play(RINGBACK, false); },
  stop,
};
