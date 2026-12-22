import { PermissionsAndroid, Platform } from 'react-native';
import { router, type Href } from 'expo-router';
import { AudioSession, AndroidAudioTypePresets } from '@livekit/react-native';
import {
  ConnectionQuality, DisconnectReason, Room, RoomEvent, Track, TrackEvent, VideoPresets, VideoQuality,
  type LocalTrack, type Participant, type RemoteTrackPublication, type TrackPublication,
} from 'livekit-client';
import { create } from 'zustand';
import i18n from '../../portal/lib/i18n';
import { errorText } from '../../portal/lib/api';
import { useSession } from '../../state/session';
import { confirmAction } from '../../ui/confirm';
import { toast } from '../../ui/Overlays';
import { useMeetingCall } from '../meetings/meetingCall';
import { callsNative } from '../../../modules/etsawaa-calls';
import {
  callAdd, callJoin, callLeave, callRecord, callStart, callTimeout, RING_MS,
  type Call, type CallAccess, type CallKind,
} from './api';
import { ringer } from './ringer';

export type CallTile = {
  identity: string; name: string; avatar: string | null; speaking: boolean; muted: boolean;
  camera: boolean; screen: boolean; self: boolean; participant: Participant; video?: TrackPublication; screenPub?: TrackPublication;
};
export type CallPhase = 'starting' | 'ringing' | 'connecting' | 'in' | 'reconnecting' | 'ended' | 'failed';
export type ActiveCall = {
  call: Call | null;
  /** Shown before the server answers: who is being called and how. */
  label: string; kind: CallKind; outgoing: boolean;
  access: CallAccess | null; room: Room | null; phase: CallPhase;
  connectedAt: number | null; failure: string; endText: string;
  tiles: CallTile[]; mic: boolean; camera: boolean; front: boolean; sharing: boolean;
  speaker: boolean; saveData: boolean; recording: boolean; recordBusy: boolean; weak: boolean;
  /** One-to-one: the other person dropped; hang up if they do not return in 25 seconds. */
  peerAway: boolean;
};
type Target = { chat_id?: string; people?: string[]; label: string };

type Store = {
  active: ActiveCall | null;
  start: (target: Target, kind: CallKind, record?: boolean) => Promise<void>;
  answer: (call: Call | { id: string; kind?: CallKind; label?: string }, record?: boolean, voiceOnly?: boolean) => Promise<void>;
  hangup: () => void;
  sync: (calls: Call[]) => void;
  toggleMic: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  flip: () => void;
  toggleSpeaker: () => Promise<void>;
  toggleSaveData: () => void;
  toggleScreen: (showPicker: () => Promise<void>) => Promise<void>;
  toggleRecord: () => Promise<void>;
  add: (people: string[]) => Promise<void>;
  rejoin: () => Promise<void>;
  close: () => void;
};

const CALL_ROUTE = '/call' as Href;

export async function askCallDevices(video: boolean) {
  if (Platform.OS !== 'android') return true;
  const want = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, ...(video ? [PermissionsAndroid.PERMISSIONS.CAMERA] : [])];
  const r = await PermissionsAndroid.requestMultiple(want);
  return r[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
}

const hidden = (p: Participant) => p.identity.startsWith('EG_');

function tileOf(p: Participant, speaking: Set<string>, self: boolean, call: Call | null): CallTile {
  const cam = p.getTrackPublication(Track.Source.Camera);
  const scr = p.getTrackPublication(Track.Source.ScreenShare);
  const mic = p.getTrackPublication(Track.Source.Microphone);
  let avatar: string | null = null;
  try { avatar = p.metadata ? JSON.parse(p.metadata)?.avatar ?? null : null; } catch { avatar = null; }
  const member = call?.members.find((m) => m.user_id === p.identity);
  return {
    identity: p.identity, name: p.name || member?.full_name || '', avatar: avatar ?? member?.avatar_path ?? null,
    speaking: speaking.has(p.identity), muted: !mic || mic.isMuted, camera: !!cam?.track && !cam.isMuted, screen: !!scr?.track && !scr.isMuted,
    self, participant: p, video: cam, screenPub: scr,
  };
}

/** Same attempts as the meetings: Cloudflare first, then the direct server, with TURN when given. */
async function connect(room: Room, access: CallAccess, current: () => boolean) {
  const urls = [...new Set([access.url, access.fallback_url].filter((u): u is string => !!u))];
  if (!urls.length) throw new Error('MEET_NOT_CONFIGURED');
  const options = {
    autoSubscribe: true, websocketTimeout: 15_000, peerConnectionTimeout: 15_000, maxRetries: 0,
    ...(access.ice_servers?.length ? { rtcConfig: { iceServers: access.ice_servers } } : {}),
  };
  const delays = [0, 400, 900, 1600];
  for (const [i, delay] of delays.entries()) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    if (!current()) return;
    try { await room.connect(urls[i % urls.length], access.token, options); return; } catch (e) {
      if (!current() || i === delays.length - 1) throw e;
      await room.disconnect().catch(() => undefined);
    }
  }
}

let dispose: ((leaveRoom: boolean) => void) | undefined;
let audioWork = Promise.resolve();
let ringOutTimer: ReturnType<typeof setTimeout> | undefined;
let awayTimer: ReturnType<typeof setTimeout> | undefined;
let weakTimer: ReturnType<typeof setTimeout> | undefined;
let closeTimer: ReturnType<typeof setTimeout> | undefined;
let missing = 0;
let busy = false;

function clearTimers() {
  [ringOutTimer, awayTimer, weakTimer, closeTimer].forEach((x) => x && clearTimeout(x));
  ringOutTimer = awayTimer = weakTimer = closeTimer = undefined;
}

export const useCalls = create<Store>((set, get) => {
  const update = (changes: Partial<ActiveCall>) => { const a = get().active; if (a) set({ active: { ...a, ...changes } }); };
  const live = () => { const a = get().active; return a?.room && (a.phase === 'in' || a.phase === 'ringing' || a.phase === 'reconnecting') ? { a, room: a.room } : null; };

  /** Stop media and show the end state for a moment, then close the call screen. */
  const finish = (endText = '', leaveRoom = true) => {
    const a = get().active;
    clearTimers();
    ringer.stop();
    dispose?.(leaveRoom);
    dispose = undefined;
    if (!a) return;
    set({ active: { ...a, phase: 'ended', endText, room: null, tiles: [], sharing: false } });
    closeTimer = setTimeout(() => get().close(), 1600);
  };

  const join = (call: Call, access: CallAccess, outgoing: boolean, startMic = true, voiceOnly = false) => {
    const before = get().active;
    const kind = call.kind;
    const saveData = before?.saveData ?? false;
    const camOn = before?.room ? before.camera : kind === 'video' && !saveData && !voiceOnly;
    dispose?.(true);
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: { resolution: { ...VideoPresets.h360.resolution, frameRate: 20 }, facingMode: 'user' },
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      publishDefaults: {
        // Weak connection settings, same on the website (calls contract).
        audioPreset: { maxBitrate: 20_000, priority: 'high' },
        dtx: true, red: true,
        simulcast: true,
        videoEncoding: { maxBitrate: 350_000, maxFramerate: 20 },
        videoSimulcastLayers: [VideoPresets.h180],
        screenShareEncoding: { maxBitrate: 800_000, maxFramerate: 5 },
        stopMicTrackOnMute: false,
      },
    });
    const local = room.localParticipant;
    const current = () => get().active?.room === room;
    let speaking = new Set<string>();
    let screenTrack: LocalTrack | undefined;
    let ready = false;
    let metPeer = false;

    const others = () => Array.from(room.remoteParticipants.values()).filter((p) => !hidden(p));
    const refresh = () => {
      const a = get().active;
      if (a?.room !== room) return;
      const tiles = [tileOf(local, speaking, true, a.call), ...others().map((p) => tileOf(p, speaking, false, a.call))];
      update({ tiles, ...(ready ? { mic: local.isMicrophoneEnabled, camera: local.isCameraEnabled } : {}) });
    };
    const lowLayers = (on: boolean) => {
      for (const p of room.remoteParticipants.values()) {
        const pub = p.getTrackPublication(Track.Source.Camera) as RemoteTrackPublication | undefined;
        pub?.setVideoQuality(on ? VideoQuality.LOW : VideoQuality.HIGH);
      }
    };
    const someoneHere = () => {
      if (!current()) return;
      metPeer = true;
      if (awayTimer) { clearTimeout(awayTimer); awayTimer = undefined; }
      if (ringOutTimer) { clearTimeout(ringOutTimer); ringOutTimer = undefined; }
      ringer.stop();
      const a = get().active;
      update({ peerAway: false, ...(a && (a.phase === 'ringing' || a.phase === 'connecting') && ready ? { phase: 'in', connectedAt: a.connectedAt ?? Date.now() } : {}) });
    };
    const screenEnded = () => { if (current()) update({ sharing: false }); };
    const watchScreen = () => {
      if (!current()) return;
      const track = local.getTrackPublication(Track.Source.ScreenShare)?.track;
      if (screenTrack === track) return;
      screenTrack?.off(TrackEvent.Ended, screenEnded);
      screenTrack = track;
      screenTrack?.on(TrackEvent.Ended, screenEnded);
      update({ sharing: !!track && track.mediaStreamTrack.readyState !== 'ended' });
    };

    room
      .on(RoomEvent.Reconnecting, () => { if (current()) update({ phase: 'reconnecting' }); })
      .on(RoomEvent.Reconnected, () => { if (current()) { update({ phase: metPeer || !get().active?.outgoing ? 'in' : 'ringing' }); watchScreen(); refresh(); } })
      .on(RoomEvent.Disconnected, (reason) => {
        if (!current()) return;
        // Answered on another device of mine: this one closes quietly.
        if (reason === DisconnectReason.DUPLICATE_IDENTITY) { clearTimers(); ringer.stop(); dispose?.(false); dispose = undefined; set({ active: null }); return; }
        if (reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.CLIENT_INITIATED) { finish(i18n.t('Call ended'), false); return; }
        clearTimers(); ringer.stop(); dispose?.(false); dispose = undefined;
        update({ phase: 'failed', room: null, tiles: [], failure: i18n.t('The connection stopped') });
      })
      .on(RoomEvent.ParticipantConnected, (p) => { if (!hidden(p)) someoneHere(); refresh(); })
      .on(RoomEvent.ParticipantDisconnected, (p) => {
        refresh();
        const a = get().active;
        if (hidden(p) || !a?.call || a.call.is_group || others().length) return;
        update({ peerAway: true });
        if (!awayTimer) awayTimer = setTimeout(() => { awayTimer = undefined; if (current() && !others().length) get().hangup(); }, 25_000);
      })
      .on(RoomEvent.TrackSubscribed, (_track, pub) => {
        const a = get().active;
        if (pub.source === Track.Source.Camera && a?.saveData) (pub as RemoteTrackPublication).setSubscribed(false);
        else if (pub.source === Track.Source.Camera && a?.weak) (pub as RemoteTrackPublication).setVideoQuality(VideoQuality.LOW);
        refresh();
      })
      .on(RoomEvent.TrackUnsubscribed, refresh)
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.TrackPublished, refresh)
      .on(RoomEvent.LocalTrackPublished, (pub) => { if (pub.source === Track.Source.ScreenShare) watchScreen(); refresh(); })
      .on(RoomEvent.LocalTrackUnpublished, (pub) => { if (pub.source === Track.Source.ScreenShare) watchScreen(); refresh(); })
      .on(RoomEvent.ActiveSpeakersChanged, (people) => { speaking = new Set(people.map((p) => p.identity)); refresh(); })
      .on(RoomEvent.ConnectionQualityChanged, (quality, p) => {
        if (p.identity !== local.identity || !current()) return;
        if (quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost) {
          if (!weakTimer && !get().active?.weak) weakTimer = setTimeout(() => { weakTimer = undefined; if (!current()) return; update({ weak: true }); lowLayers(true); }, 6_000);
        } else {
          if (weakTimer) { clearTimeout(weakTimer); weakTimer = undefined; }
          if (get().active?.weak) { update({ weak: false }); lowLayers(false); }
        }
      });

    dispose = (leaveRoom) => {
      screenTrack?.off(TrackEvent.Ended, screenEnded);
      room.removeAllListeners();
      const leaving = leaveRoom ? room.disconnect() : Promise.resolve();
      audioWork = Promise.allSettled([audioWork, leaving]).then(() => AudioSession.stopAudioSession()).catch(() => undefined);
    };

    const speaker = before?.room ? before.speaker : kind === 'video';
    const startingAudio = audioWork.then(async () => {
      if (!current()) return;
      await AudioSession.configureAudio({ android: { audioTypeOptions: AndroidAudioTypePresets.communication }, ios: { defaultOutput: speaker ? 'speaker' : 'earpiece' } });
      if (current()) await AudioSession.startAudioSession();
    });
    audioWork = startingAudio.catch(() => undefined);

    set({ active: {
      call, label: before?.label ?? '', kind, outgoing, access, room, phase: 'connecting', connectedAt: null, failure: '', endText: '',
      tiles: [], mic: startMic, camera: camOn, front: true, sharing: false, speaker, saveData, recording: before?.recording ?? false,
      recordBusy: false, weak: false, peerAway: false,
    } });
    missing = 0;

    if (outgoing && call.status === 'ringing') {
      ringer.ringback();
      ringOutTimer = setTimeout(() => {
        ringOutTimer = undefined;
        const a = get().active;
        if (!current() || metPeer || a?.call?.status !== 'ringing') return;
        void callTimeout(call.id).catch(() => undefined);
        finish(i18n.t('No answer'));
      }, Math.max(5_000, RING_MS - (Date.now() - Date.parse(call.created_at || new Date().toISOString()))));
    }

    void (async () => {
      try {
        await startingAudio;
        if (!current()) return;
        await connect(room, access, current);
      } catch (e) {
        if (!current()) return;
        clearTimers(); ringer.stop(); dispose?.(false); dispose = undefined;
        update({ phase: 'failed', room: null, failure: errorText(e) });
        return;
      }
      if (!current()) return;
      const report = (e: unknown) => { if (current()) toast(errorText(e)); };
      await local.setMicrophoneEnabled(startMic).catch(report);
      if (current() && camOn) await local.setCameraEnabled(true).catch(report);
      if (current()) await AudioSession.selectAudioOutput(Platform.OS === 'ios' ? (speaker ? 'force_speaker' : 'default') : speaker ? 'speaker' : 'earpiece').catch(() => undefined);
      if (!current()) return;
      ready = true;
      const here = others().length > 0;
      if (here) someoneHere();
      update({ phase: here || !outgoing ? 'in' : 'ringing', connectedAt: here || !outgoing ? Date.now() : null });
      refresh();
    })();
  };

  /** A meeting and a call cannot run together. */
  const freeLine = async () => {
    const meeting = useMeetingCall.getState().call;
    if (meeting?.room) {
      const ok = await confirmAction({ title: 'Leave the current meeting?', message: 'Leave {{title}} to join this meeting?', values: { title: meeting.meeting.title }, confirmLabel: 'Leave' });
      if (!ok) return false;
      useMeetingCall.getState().leave(meeting.access);
    }
    const a = get().active;
    if (a && a.phase !== 'ended' && a.phase !== 'failed') get().hangup();
    else if (a) get().close();
    return true;
  };

  return {
    active: null,

    start: async (target, kind, record = false) => {
      if (busy) return;
      busy = true;
      try {
        const a = get().active;
        if (a && a.phase !== 'ended' && a.phase !== 'failed') { router.navigate(CALL_ROUTE); return; }
        if (!(await askCallDevices(kind === 'video'))) { toast(i18n.t('Allow the microphone to join the meeting.')); return; }
        if (!(await freeLine())) return;
        set({ active: {
          call: null, label: target.label, kind, outgoing: true, access: null, room: null, phase: 'starting', connectedAt: null, failure: '', endText: '',
          tiles: [], mic: true, camera: kind === 'video', front: true, sharing: false, speaker: kind === 'video', saveData: false, recording: record,
          recordBusy: false, weak: false, peerAway: false,
        } });
        router.navigate(CALL_ROUTE);
        try {
          const { call, access } = await callStart({ chat_id: target.chat_id, people: target.people, kind, record });
          if (get().active?.phase !== 'starting') { void callLeave(call.id).catch(() => undefined); return; }
          join(call, access, call.started_by === useSession.getState().profile?.id && call.status === 'ringing');
        } catch (e) {
          update({ phase: 'failed', failure: errorText(e) });
        }
      } finally { busy = false; }
    },

    answer: async (incoming, record = false, voiceOnly = false) => {
      if (busy) return;
      busy = true;
      ringer.stop();
      callsNative?.cancelCall(incoming.id);
      try {
        const kind = ('kind' in incoming && incoming.kind) || 'audio';
        if (!(await askCallDevices(kind === 'video' && !voiceOnly))) { toast(i18n.t('Allow the microphone to join the meeting.')); return; }
        const a = get().active;
        if (a?.call?.id === incoming.id && a.room) { router.navigate(CALL_ROUTE); return; }
        if (!(await freeLine())) return;
        const label = 'members' in incoming ? '' : incoming.label ?? '';
        set({ active: {
          call: 'members' in incoming ? incoming : null, label, kind, outgoing: false, access: null, room: null, phase: 'starting', connectedAt: null, failure: '', endText: '',
          tiles: [], mic: true, camera: kind === 'video', front: true, sharing: false, speaker: kind === 'video', saveData: false, recording: record,
          recordBusy: false, weak: false, peerAway: false,
        } });
        router.navigate(CALL_ROUTE);
        try {
          const { call, access } = await callJoin(incoming.id, record);
          if (get().active?.phase !== 'starting') { void callLeave(call.id).catch(() => undefined); return; }
          join(call, access, false, true, voiceOnly);
        } catch (e) {
          const code = (e as Error)?.message;
          if (code === 'CALL_ENDED') finish(i18n.t('Call ended'));
          else update({ phase: 'failed', failure: errorText(e) });
        }
      } finally { busy = false; }
    },

    hangup: () => {
      const a = get().active;
      if (!a) return;
      if (a.call?.id) void callLeave(a.call.id).catch(() => undefined);
      finish(a.phase === 'in' || a.phase === 'reconnecting' ? i18n.t('Call ended') : a.outgoing ? i18n.t('Call cancelled') : '');
    },

    sync: (calls) => {
      const a = get().active;
      if (!a?.call || a.phase === 'ended' || a.phase === 'starting') return;
      const fresh = calls.find((x) => x.id === a.call!.id);
      if (!fresh) {
        // Gone from the active list twice in a row: the call is over.
        if (++missing >= 2 && a.phase !== 'failed') finish(i18n.t('Call ended'));
        return;
      }
      missing = 0;
      if (fresh.status === 'ended') { finish(fresh.end_reason === 'declined' ? i18n.t('Call declined') : i18n.t('Call ended')); return; }
      // One-to-one: the other person declined.
      if (!fresh.is_group && a.outgoing && fresh.members.some((m) => m.user_id !== fresh.started_by && m.state === 'declined')) {
        void callLeave(fresh.id).catch(() => undefined);
        finish(i18n.t('Call declined'));
        return;
      }
      update({ call: fresh });
    },

    toggleMic: async () => {
      const l = live(); if (!l) return;
      await l.room.localParticipant.setMicrophoneEnabled(!l.room.localParticipant.isMicrophoneEnabled).catch((e) => toast(errorText(e)));
      update({ mic: l.room.localParticipant.isMicrophoneEnabled });
    },
    toggleCamera: async () => {
      const l = live(); if (!l) return;
      const on = !l.room.localParticipant.isCameraEnabled;
      if (on && !(await askCallDevices(true))) return;
      await l.room.localParticipant.setCameraEnabled(on).catch((e) => toast(errorText(e)));
      update({ camera: l.room.localParticipant.isCameraEnabled, ...(on ? { saveData: false } : {}) });
    },
    flip: () => {
      const l = live(); if (!l) return;
      const media = l.room.localParticipant.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack as unknown as { _switchCamera?: () => void } | undefined;
      if (!media?._switchCamera) return;
      media._switchCamera();
      update({ front: !l.a.front });
    },
    toggleSpeaker: async () => {
      const a = get().active; if (!a?.room) return;
      const speaker = !a.speaker;
      update({ speaker });
      await AudioSession.selectAudioOutput(Platform.OS === 'ios' ? (speaker ? 'force_speaker' : 'default') : speaker ? 'speaker' : 'earpiece').catch(() => undefined);
    },
    toggleSaveData: () => {
      const l = live(); if (!l) return;
      const saveData = !l.a.saveData;
      // Save data: stop other people's cameras (not their screens) and turn mine off.
      for (const p of l.room.remoteParticipants.values()) {
        const pub = p.getTrackPublication(Track.Source.Camera) as RemoteTrackPublication | undefined;
        pub?.setSubscribed(!saveData);
      }
      if (saveData && l.room.localParticipant.isCameraEnabled) void l.room.localParticipant.setCameraEnabled(false).catch(() => undefined);
      update({ saveData, ...(saveData ? { camera: false } : {}) });
    },
    toggleScreen: async (showPicker) => {
      const l = live(); if (!l) return;
      try {
        if (!l.a.sharing) await showPicker();
        if (get().active?.room !== l.room) return;
        await l.room.localParticipant.setScreenShareEnabled(!l.a.sharing, { resolution: { width: 1920, height: 1080, frameRate: 5 } });
      } catch { toast(i18n.t('Screen sharing did not start. Try again.')); }
    },
    toggleRecord: async () => {
      const a = get().active; if (!a?.call || a.recordBusy || !a.room) return;
      const on = !a.recording;
      update({ recordBusy: true });
      try {
        const r = await callRecord(a.call.id, on);
        update({ call: r.call, recording: on, recordBusy: false });
      } catch (e) { update({ recordBusy: false }); toast(errorText(e)); }
    },
    add: async (people) => {
      const a = get().active; if (!a?.call || !people.length) return;
      try { const r = await callAdd(a.call.id, people); update({ call: r.call }); } catch (e) { toast(errorText(e)); }
    },
    rejoin: async () => {
      const a = get().active; if (!a?.call || busy) return;
      busy = true;
      try {
        update({ phase: 'starting', failure: '' });
        const { call, access } = await callJoin(a.call.id, a.recording);
        join(call, access, false, a.mic);
      } catch (e) {
        if ((e as Error)?.message === 'CALL_ENDED') finish(i18n.t('Call ended'));
        else update({ phase: 'failed', failure: errorText(e) });
      } finally { busy = false; }
    },
    close: () => {
      clearTimers();
      ringer.stop();
      dispose?.(true);
      dispose = undefined;
      set({ active: null });
    },
  };
});

/** Release the call when the signed-in person changes. */
export function clearCalls() {
  const a = useCalls.getState().active;
  if (a?.call?.id && a.room) void callLeave(a.call.id).catch(() => undefined);
  useCalls.getState().close();
}
