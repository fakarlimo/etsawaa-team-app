import { PermissionsAndroid, Platform } from 'react-native';
import { router, type Href } from 'expo-router';
import { AudioSession, AndroidAudioTypePresets, setupIOSAudioManagement } from '@livekit/react-native';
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
  callAdd, callEndReason, callJoin, callLeave, callRecord, callStart, callTimeout, RING_MS,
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
  /** The call whose other phone said it is ringing. */
  rangFor?: string;
  /** The call for which no phone answered that it rings: off, or without internet. */
  silentFor?: string;
};
type Target = { chat_id?: string; people?: string[]; label: string };

type Store = {
  active: ActiveCall | null;
  start: (target: Target, kind: CallKind, record?: boolean) => Promise<void>;
  answer: (call: Call | { id: string; kind?: CallKind; label?: string }, record?: boolean, voiceOnly?: boolean) => Promise<boolean>;
  hangup: () => void;
  sync: (calls: Call[]) => void;
  rang: (callId: string) => void;
  silent: (callId: string, upAt: number) => void;
  toggleMic: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  flip: () => void;
  toggleSpeaker: () => Promise<void>;
  toggleSaveData: () => void;
  toggleScreen: (showPicker: () => Promise<void>) => Promise<void>;
  toggleRecord: () => Promise<void>;
  add: (people: string[]) => Promise<void>;
  rejoin: (auto?: boolean) => Promise<void>;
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
let missingSince = 0;
let busy = false;
/** Each start, answer, retry or hang up takes a new number, so a late server answer cannot touch a newer call. */
let turn = 0;
let autoRetries = 0;

/**
 * Where the other people are heard. iPhone: LiveKit's own session setup always prefers the loudspeaker,
 * so its setup is replaced on every change. Android: a connected headset or Bluetooth always comes first.
 */
async function routeAudio(speaker: boolean, running: boolean) {
  if (Platform.OS === 'ios') {
    setupIOSAudioManagement(speaker);
    if (!running) return;
    await AudioSession.setAppleAudioConfiguration({
      audioCategory: 'playAndRecord',
      audioCategoryOptions: ['mixWithOthers', 'allowBluetooth', 'allowBluetoothA2DP', 'allowAirPlay', ...(speaker ? ['defaultToSpeaker' as const] : [])],
      audioMode: speaker ? 'videoChat' : 'voiceChat',
    }).catch(() => undefined);
    await AudioSession.selectAudioOutput(speaker ? 'force_speaker' : 'default').catch(() => undefined);
    return;
  }
  if (!running) return;
  const outputs = await AudioSession.getAudioOutputs().catch(() => [] as string[]);
  const quiet = ['bluetooth', 'headset', 'earpiece'].find((x) => outputs.includes(x)) ?? 'earpiece';
  await AudioSession.selectAudioOutput(speaker ? 'speaker' : quiet).catch(() => undefined);
}

function clearTimers() {
  [ringOutTimer, awayTimer, weakTimer, closeTimer].forEach((x) => x && clearTimeout(x));
  ringOutTimer = awayTimer = weakTimer = closeTimer = undefined;
}

/** Up to 3.9.0 a closed app says only twice that it rings, 2.5 seconds apart: a line that was up later may have missed both. */
const HEARD_MS = 4_000;
let pressedAt = 0;

/** The line under the name before anybody answered. */
export function waitingText(a: ActiveCall) {
  if (!a.outgoing || a.call?.status === 'live') return 'Connecting…';
  if (!a.call) return 'Calling…';
  return a.rangFor === a.call.id ? 'calls.ringing' : a.silentFor === a.call.id ? 'calls.offline' : 'Calling…';
}

export const useCalls = create<Store>((set, get) => {
  const update = (changes: Partial<ActiveCall>) => { const a = get().active; if (a) set({ active: { ...a, ...changes } }); };
  const live = () => { const a = get().active; return a?.room && (a.phase === 'in' || a.phase === 'ringing' || a.phase === 'reconnecting') ? { a, room: a.room } : null; };

  /** Stop media and show the end state for a moment, then close the call screen. */
  const finish = (endText = '', leaveRoom = true, stay = 1600, busyTone = false) => {
    const a = get().active;
    turn++;
    clearTimers();
    ringer.stop();
    if (busyTone) ringer.busy();
    dispose?.(leaveRoom);
    dispose = undefined;
    if (!a) return;
    set({ active: { ...a, phase: 'ended', endText, room: null, tiles: [], sharing: false } });
    closeTimer = setTimeout(() => get().close(), stay);
  };

  /** My call, and nobody has answered it yet. */
  const unanswered = (a: ActiveCall | null) => !!a?.outgoing && !a.connectedAt && a.call?.status === 'ringing';
  const noAnswer = (a: ActiveCall | null) => i18n.t(a?.call && a.silentFor === a.call.id ? 'calls.offline' : 'No answer');
  const finishBusy = (leaveRoom: boolean) => finish(i18n.t('calls.busy'), leaveRoom, 3_000, true);
  let asking = '';
  /** An unanswered call of mine seems to be over: ask the server why. `closed`: its room is gone, so it ends in any case. */
  const askWhy = async (id: string, closed: boolean) => {
    if (asking === id && !closed) return;
    asking = id;
    const reason = await Promise.race([callEndReason(id).catch(() => null), new Promise<null>((r) => setTimeout(r, 4_000, null))]);
    asking = '';
    const a = get().active;
    // No reason: it still runs (the list was older than the call), or there is no internet.
    if (a?.call?.id !== id || !unanswered(a) || a.phase === 'ended' || (!reason && !closed)) return;
    if (reason === 'declined') finishBusy(!closed);
    else finish(reason === 'missed' ? noAnswer(a) : i18n.t('Call ended'), !closed, 3_000);
  };

  const join = (call: Call, access: CallAccess, outgoing: boolean) => {
    const before = get().active;
    const kind = call.kind;
    const saveData = before?.saveData ?? false;
    // start, answer and retry all put the wanted microphone, camera and speaker in the store first.
    const camOn = !!before?.camera && !saveData;
    clearTimers();
    ringer.stop();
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
      update({ tiles, ...(ready ? { camera: local.isCameraEnabled } : {}) });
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
      if (!ready || !a) return;
      update({ peerAway: false, connectedAt: a.connectedAt ?? Date.now(), ...(a.phase === 'ringing' || a.phase === 'connecting' ? { phase: 'in' as const } : {}) });
    };
    /** One to one: the other person is not in the room. Give them 25 seconds, then end the call. */
    const waitForPeer = () => {
      if (awayTimer) return;
      awayTimer = setTimeout(() => { awayTimer = undefined; if (current() && !others().length) get().hangup(); }, 25_000);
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
        if (reason === DisconnectReason.DUPLICATE_IDENTITY) { turn++; clearTimers(); ringer.stop(); dispose?.(false); dispose = undefined; set({ active: null }); return; }
        if (reason === DisconnectReason.ROOM_DELETED && unanswered(get().active)) { ringer.stop(); void askWhy(call.id, true); return; }
        if (reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.CLIENT_INITIATED) { finish(i18n.t('Call ended'), false); return; }
        clearTimers(); ringer.stop(); dispose?.(false); dispose = undefined;
        // Weak internet: go back into the same call by itself before asking the person to retry.
        if (autoRetries < 3) { autoRetries++; void get().rejoin(true); return; }
        update({ phase: 'failed', room: null, tiles: [], failure: i18n.t('The connection stopped') });
      })
      .on(RoomEvent.ParticipantConnected, (p) => { if (!hidden(p)) someoneHere(); refresh(); })
      .on(RoomEvent.ParticipantDisconnected, (p) => {
        refresh();
        const a = get().active;
        if (hidden(p) || !a?.call || a.call.is_group || others().length) return;
        update({ peerAway: true });
        waitForPeer();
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
      audioWork = Promise.allSettled([audioWork, leaving]).then(async () => {
        await ringer.quiet();
        await AudioSession.stopAudioSession();
        if (get().active?.room) return;
        ringer.release();
        // Meetings use the loudspeaker; do not leave them the earpiece of this call.
        setupIOSAudioManagement(true);
        await AudioSession.configureAudio({ android: { audioTypeOptions: AndroidAudioTypePresets.communication, preferredOutputList: ['bluetooth', 'headset', 'speaker', 'earpiece'] } });
      }).catch(() => undefined);
    };

    const speaker = before?.speaker ?? kind === 'video';
    const startingAudio = audioWork.then(async () => {
      if (!current()) return;
      await ringer.prepare();
      await routeAudio(speaker, false);
      await AudioSession.configureAudio({ android: { audioTypeOptions: AndroidAudioTypePresets.communication, preferredOutputList: speaker ? ['bluetooth', 'headset', 'speaker', 'earpiece'] : ['bluetooth', 'headset', 'earpiece', 'speaker'] }, ios: { defaultOutput: speaker ? 'speaker' : 'earpiece' } });
      if (current()) await AudioSession.startAudioSession();
    });
    audioWork = startingAudio.catch(() => undefined);

    set({ active: {
      call, label: before?.label ?? '', kind, outgoing, access, room, phase: 'connecting', connectedAt: before?.connectedAt ?? null, failure: '', endText: '',
      tiles: [], mic: before?.mic ?? true, camera: camOn, front: true, sharing: false, speaker, saveData, recording: before?.recording ?? false,
      recordBusy: false, weak: false, peerAway: false, rangFor: before?.rangFor, silentFor: before?.silentFor,
    } });
    missing = 0; missingSince = 0;

    if (outgoing && call.status === 'ringing') {
      // The tone starts when the other phone says it rings (rang); after a reconnect it goes on.
      if (before?.rangFor === call.id) ringer.ringback();
      ringOutTimer = setTimeout(() => {
        ringOutTimer = undefined;
        const a = get().active;
        if (!current() || metPeer) return;
        // Answered, but their phone is still connecting.
        if (a?.call?.status !== 'ringing') { if (!a?.call?.is_group) waitForPeer(); return; }
        void callTimeout(call.id).catch(() => undefined);
        finish(noAnswer(a), true, 3_000);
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
      await local.setMicrophoneEnabled(get().active?.mic ?? true).catch(report);
      if (current() && camOn) await local.setCameraEnabled(true).catch(report);
      // iPhone needs the route again once the microphone runs; Android already follows the preferred order.
      if (current() && Platform.OS === 'ios') await routeAudio(get().active?.speaker ?? speaker, true);
      if (!current()) return;
      ready = true;
      // Pressed while the call was still connecting.
      const wanted = get().active;
      if (wanted && wanted.mic !== local.isMicrophoneEnabled) void local.setMicrophoneEnabled(wanted.mic).catch(report);
      if (wanted && Platform.OS === 'android' && wanted.speaker !== speaker) void routeAudio(wanted.speaker, true);
      const here = others().length > 0;
      if (here) someoneHere();
      update({ phase: here || !outgoing ? 'in' : 'ringing', ...(call.is_group && !outgoing ? { connectedAt: wanted?.connectedAt ?? Date.now() } : {}) });
      if (!here && !outgoing && !call.is_group) waitForPeer();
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
    if (a?.call?.id && a.phase !== 'ended') void callLeave(a.call.id).catch(() => undefined);
    // The caller of freeLine replaces `active` at once; a leftover close timer would end the new call.
    clearTimers();
    ringer.stop();
    dispose?.(true);
    dispose = undefined;
    autoRetries = 0;
    return true;
  };

  return {
    active: null,

    start: async (target, kind, record = false) => {
      if (busy) return;
      busy = true;
      let mine = 0;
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
        mine = ++turn;
        busy = false;
        pressedAt = Date.now();
        router.navigate(CALL_ROUTE);
        try {
          const { call, access } = await callStart({ chat_id: target.chat_id, people: target.people, kind, record });
          if (turn !== mine) { void callLeave(call.id).catch(() => undefined); return; }
          join(call, access, call.started_by === useSession.getState().profile?.id && call.status === 'ringing');
        } catch (e) {
          if (turn === mine) update({ phase: 'failed', failure: errorText(e) });
        }
      } finally { if (!mine) busy = false; }
    },

    answer: async (incoming, record = false, voiceOnly = false) => {
      if (busy) return false;
      busy = true;
      let mine = 0;
      ringer.stop();
      callsNative?.cancelCall(incoming.id);
      try {
        const kind = ('kind' in incoming && incoming.kind) || 'audio';
        if (!(await askCallDevices(kind === 'video' && !voiceOnly))) { toast(i18n.t('Allow the microphone to answer the call.')); return false; }
        const a = get().active;
        if (a?.call?.id === incoming.id && a.room) { router.navigate(CALL_ROUTE); return true; }
        if (!(await freeLine())) return false;
        const label = 'members' in incoming ? '' : incoming.label ?? '';
        set({ active: {
          call: 'members' in incoming ? incoming : null, label, kind, outgoing: false, access: null, room: null, phase: 'starting', connectedAt: null, failure: '', endText: '',
          tiles: [], mic: true, camera: kind === 'video' && !voiceOnly, front: true, sharing: false, speaker: kind === 'video' && !voiceOnly, saveData: false, recording: record,
          recordBusy: false, weak: false, peerAway: false,
        } });
        mine = ++turn;
        busy = false;
        router.navigate(CALL_ROUTE);
        try {
          const { call, access } = await callJoin(incoming.id, record);
          if (turn !== mine) { void callLeave(call.id).catch(() => undefined); return true; }
          join(call, access, false);
        } catch (e) {
          if (turn !== mine) return true;
          const code = (e as Error)?.message;
          if (code === 'CALL_ENDED') finish(i18n.t('Call ended'));
          else update({ phase: 'failed', failure: errorText(e) });
        }
        return true;
      } finally { if (!mine) busy = false; }
    },

    hangup: () => {
      const a = get().active;
      if (!a) return;
      if (a.call?.id) void callLeave(a.call.id).catch(() => undefined);
      finish(a.phase === 'in' || a.phase === 'reconnecting' ? i18n.t('Call ended') : a.outgoing ? i18n.t('Call cancelled') : '');
    },

    rang: (callId) => {
      const a = get().active;
      if (a?.call?.id !== callId || a.rangFor === callId || !unanswered(a) || !a.room) return;
      update({ rangFor: callId, silentFor: undefined });
      ringer.ringback();
    },
    silent: (callId, upAt) => {
      const a = get().active;
      if (a?.call?.id === callId && a.rangFor !== callId && unanswered(a) && upAt - pressedAt <= HEARD_MS) update({ silentFor: callId });
    },
    sync: (calls) => {
      const a = get().active;
      if (!a?.call || a.phase === 'ended' || a.phase === 'starting' || !a.room) return;
      const fresh = calls.find((x) => x.id === a.call!.id);
      if (!fresh) {
        if (unanswered(a)) void askWhy(a.call.id, false);
        // Gone from the active list twice, some seconds apart: the call is over.
        if (!missing++) missingSince = Date.now();
        if (missing >= 2 && Date.now() - missingSince >= 4_000 && a.phase !== 'failed') finish(i18n.t('Call ended'));
        return;
      }
      missing = 0; missingSince = 0;
      if (fresh.status === 'ended') { finish(i18n.t('Call ended')); return; }
      // One-to-one: the other person declined.
      if (!fresh.is_group && a.outgoing && fresh.members.some((m) => m.user_id !== fresh.started_by && m.state === 'declined')) {
        void callLeave(fresh.id).catch(() => undefined);
        finishBusy(true);
        return;
      }
      // Answered: no more ringback while their phone connects.
      if (fresh.status === 'live' && a.call.status === 'ringing') ringer.stop();
      update({ call: fresh });
    },

    toggleMic: async () => {
      const a = get().active; if (!a || a.phase === 'ended' || a.phase === 'failed') return;
      const mic = !a.mic;
      // The button answers at once; while the call is still connecting, join() applies it.
      update({ mic });
      const l = live(); if (!l) return;
      const local = l.room.localParticipant;
      await local.setMicrophoneEnabled(mic).catch((e) => toast(errorText(e)));
      const now = get().active;
      if (now?.room === l.room && now.mic === mic && local.isMicrophoneEnabled !== mic) update({ mic: local.isMicrophoneEnabled });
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
      const a = get().active; if (!a || a.phase === 'ended' || a.phase === 'failed') return;
      const speaker = !a.speaker;
      update({ speaker });
      if (live()) await routeAudio(speaker, true);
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
    rejoin: async (auto = false) => {
      const a = get().active; if (!a?.call) return;
      if (!auto) autoRetries = 0;
      const mine = ++turn;
      try {
        update({ phase: auto ? 'reconnecting' : 'starting', failure: '', room: null, tiles: [], sharing: false });
        const { call, access } = await callJoin(a.call.id, a.recording);
        if (turn !== mine) return;
        join(call, access, call.started_by === useSession.getState().profile?.id && call.status === 'ringing');
      } catch (e) {
        if (turn !== mine) return;
        if ((e as Error)?.message === 'CALL_ENDED') finish(i18n.t('Call ended'));
        else update({ phase: 'failed', failure: errorText(e) });
      }
    },
    close: () => {
      turn++;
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
