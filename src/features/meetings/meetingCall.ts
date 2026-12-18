import { AudioSession, AndroidAudioTypePresets } from '@livekit/react-native';
import { DisconnectReason, Room, RoomEvent, Track, TrackEvent, VideoPresets, type LocalTrack, type Participant, type TrackPublication } from 'livekit-client';
import { bytesToUtf8, utf8ToBytes } from '@noble/ciphers/utils.js';
import { create } from 'zustand';
import i18n from '../../portal/lib/i18n';
import { errorText, readRows } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { meetingProfileId, meetingRoomToken, sendMeetingChat, type RoomAccess } from '../../portal/features/meetings/api';
import { useSession } from '../../state/session';
import { confirmAction } from '../../ui/confirm';
import { toast } from '../../ui/Overlays';

export type Tile = {
  /** The full device identity ("<user-id>:<device>"); mute targets it. */
  identity: string;
  /** The account behind it, for names, photos and removal. Null for guests. */
  profileId: string | null;
  name: string; avatar: string | null; speaking: boolean; muted: boolean;
  camera: boolean; screen: boolean; guest: boolean; self: boolean; hand: boolean;
  participant: Participant; video?: TrackPublication; screenPub?: TrackPublication;
};

type Message = { name: string; profileId?: string | null; body: string; at: string };
type Phase = 'connecting' | 'in' | 'reconnecting' | 'dropped' | 'ended' | 'removed' | 'failed';
type TerminalPhase = Extract<Phase, 'dropped' | 'ended' | 'removed' | 'failed'>;

export type MeetingCall = {
  meeting: Row;
  access: RoomAccess;
  room: Room | null;
  phase: Phase;
  connectedAt: number | null;
  failure: string;
  tiles: Tile[];
  mic: boolean;
  camera: boolean;
  front: boolean;
  sharing: boolean;
  hand: boolean;
  messages: Message[];
  unread: number;
  pinned: string;
  speakerMode: boolean;
  blur: boolean;
  ending: boolean;
  /** The connection dropped on its own: rejoin with a fresh token once the app is in front again. */
  recover: boolean;
};

type Join = (meeting: Row, access: RoomAccess, startMic: boolean, startCamera: boolean) => void;

type MeetingStore = {
  call: MeetingCall | null;
  join: Join;
  updateMeeting: (meeting: Row) => void;
  toggleMic: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  toggleScreen: (showPicker: () => Promise<void>) => Promise<void>;
  toggleHand: () => void;
  toggleBlur: () => void;
  flip: () => void;
  sendChat: (body: string) => Promise<void>;
  markChatRead: () => void;
  pin: (identity: string) => void;
  toggleSpeakerMode: () => void;
  leave: (access: RoomAccess) => boolean;
  end: (access: RoomAccess, submit: () => Promise<unknown>) => Promise<boolean>;
  recover: () => Promise<void>;
};

function tileOf(p: Participant, speaking: Set<string>, hand: boolean, self = false): Tile {
  const cam = p.getTrackPublication(Track.Source.Camera);
  const scr = p.getTrackPublication(Track.Source.ScreenShare);
  const mic = p.getTrackPublication(Track.Source.Microphone);
  let avatar: string | null = null;
  try { avatar = p.metadata ? JSON.parse(p.metadata)?.avatar ?? null : null; } catch { avatar = null; }
  return {
    identity: p.identity, profileId: meetingProfileId(p.identity, p.metadata), name: p.name || '', avatar, speaking: speaking.has(p.identity), muted: !mic || mic.isMuted,
    camera: !!cam?.track && !cam.isMuted, screen: !!scr?.track && !scr.isMuted, guest: p.identity.startsWith('guest:'),
    self, hand, participant: p, video: cam, screenPub: scr,
  };
}

const retryDelays = [300, 700, 1200];

/**
 * One attempt and up to three retries with the same token, as on the website. Attempts alternate
 * between Cloudflare (url, first) and the direct server (fallback_url); TURN servers, when given,
 * relay media for lines that cannot reach the meeting server directly.
 */
async function connectWithRetries(room: Room, access: RoomAccess, current: () => boolean) {
  const urls = [...new Set([access.url, access.fallback_url].filter((u): u is string => !!u))];
  if (!urls.length) throw new Error('MEET_NOT_CONFIGURED');
  const options = {
    autoSubscribe: true, websocketTimeout: 15_000, peerConnectionTimeout: 15_000, maxRetries: 0,
    ...(access.ice_servers?.length ? { rtcConfig: { iceServers: access.ice_servers } } : {}),
  };
  void room.prepareConnection(urls[0], access.token).catch(() => undefined);
  for (const [attempt, delay] of [0, ...retryDelays].entries()) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (!current()) return;
    try {
      await room.connect(urls[attempt % urls.length], access.token, options);
      return;
    } catch (error) {
      if (!current() || delay === retryDelays[retryDelays.length - 1]) throw error;
      await room.disconnect().catch(() => undefined);
    }
  }
}

let joinRequest: symbol | null = null;
let audioWork = Promise.resolve();
let disposeRoom: ((disconnect: boolean) => void) | undefined;

function closeCall(call: MeetingCall, phase?: TerminalPhase, disconnect = true) {
  disposeRoom?.(disconnect);
  disposeRoom = undefined;
  useMeetingCall.setState({
    call: phase ? { ...call, phase, room: null, tiles: [], sharing: false, blur: false } : null,
  });
}

/** Cancel pending joins and release the call when the shell session changes. */
export function clearMeetingCall() {
  joinRequest = null;
  const { call } = useMeetingCall.getState();
  if (call) closeCall(call);
}

/** Confirm a switch before asking the server for access. Only one join request can run at a time. */
export async function requestMeetingJoin(id: string, enter: (join: Join) => Promise<void>) {
  if (joinRequest) return;
  const request = Symbol();
  joinRequest = request;
  try {
    const { call } = useMeetingCall.getState();
    if (call?.ending) return;
    if (call?.room) {
      if (call.meeting.id === id) return;
      const confirmed = await confirmAction({
        title: 'Leave the current meeting?',
        message: 'Leave {{title}} to join this meeting?',
        values: { title: call.meeting.title },
        confirmLabel: 'Leave',
      });
      if (!confirmed) return;
    }
    if (joinRequest !== request) return;
    await enter((meeting, access, startMic, startCamera) => {
      if (joinRequest === request) useMeetingCall.getState().join(meeting, access, startMic, startCamera);
    });
  } finally {
    if (joinRequest === request) joinRequest = null;
  }
}

export const useMeetingCall = create<MeetingStore>((set, get) => {
  const updateCall = (changes: Partial<MeetingCall>) => {
    const { call } = get();
    if (call) set({ call: { ...call, ...changes } });
  };

  const publishableCall = () => {
    const { call } = get();
    return call?.room && call.phase === 'in' && !call.access.silent ? { call, room: call.room } : null;
  };

  const mediaChanges = new Map<Track.Source, Room>();
  const changeMedia = async (
    source: Track.Source,
    change: (local: Room['localParticipant'], call: MeetingCall) => Promise<unknown>,
    showError = (e: unknown) => toast(errorText(e)),
  ) => {
    const active = publishableCall();
    if (!active || mediaChanges.get(source) === active.room) return;
    const { room, call } = active;
    mediaChanges.set(source, room);
    try {
      await change(room.localParticipant, call);
    } catch (e) {
      if (get().call?.room === room) showError(e);
    } finally {
      if (mediaChanges.get(source) === room) mediaChanges.delete(source);
    }
  };

  return {
    call: null,
    join: (meeting, access, startMic, startCamera) => {
      const previous = get().call;
      if ((previous?.room && previous.meeting.id === meeting.id) || previous?.ending) return;
      if (previous) closeCall(previous);

      const live = new Room({
        videoCaptureDefaults: { resolution: VideoPresets.h720.resolution, facingMode: 'user' },
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        publishDefaults: { simulcast: true, stopMicTrackOnMute: false },
        adaptiveStream: true,
        dynacast: true,
      });
      const local = live.localParticipant;
      const current = () => get().call?.room === live;
      const hands = new Set<string>();
      let speaking = new Set<string>();
      let screenTrack: LocalTrack | undefined;
      let ready = false;

      const refresh = () => {
        const { call } = get();
        if (call?.room !== live) return;
        const tiles = [
          ...(access.silent ? [] : [tileOf(local, speaking, call.hand, true)]),
          // "EG_" is the hidden recorder (LiveKit egress): never a tile, a count or a host target.
          ...Array.from(live.remoteParticipants.values()).filter((p) => !p.identity.startsWith('EG_') && !p.identity.startsWith('observer:'))
            .map((p) => tileOf(p, speaking, hands.has(p.identity))),
        ];
        updateCall({ tiles, ...(ready ? { mic: local.isMicrophoneEnabled, camera: local.isCameraEnabled } : {}) });
      };

      const screenEnded = () => {
        if (current()) updateCall({ sharing: false });
      };
      const watchScreen = () => {
        if (!current()) return;
        const track = local.getTrackPublication(Track.Source.ScreenShare)?.track;
        if (screenTrack === track) return;
        screenTrack?.off(TrackEvent.Ended, screenEnded);
        screenTrack = track;
        screenTrack?.on(TrackEvent.Ended, screenEnded);
        updateCall({ sharing: !!track && track.mediaStreamTrack.readyState !== 'ended' });
      };

      const reconnecting = () => { if (current()) updateCall({ phase: 'reconnecting' }); };
      live.on(RoomEvent.Connected, () => {
        if (current()) updateCall({ connectedAt: Date.now() });
        refresh();
      })
        .on(RoomEvent.Reconnecting, reconnecting)
        .on(RoomEvent.SignalReconnecting, reconnecting)
        .on(RoomEvent.Reconnected, () => {
          if (!current()) return;
          updateCall({ phase: ready ? 'in' : 'connecting' });
          watchScreen();
          refresh();
        })
        .on(RoomEvent.Disconnected, (reason) => {
          const { call } = get();
          if (call?.room !== live) return;
          const phase = reason === DisconnectReason.PARTICIPANT_REMOVED ? 'removed'
            : reason === DisconnectReason.ROOM_DELETED ? 'ended' : 'dropped';
          // Only a drop after a real join is recovered; a refused or failed join waits for the person.
          const recover = phase === 'dropped' && ready && reason !== DisconnectReason.CLIENT_INITIATED;
          closeCall({ ...call, recover }, phase, false);
        })
        .on(RoomEvent.ParticipantConnected, refresh)
        .on(RoomEvent.ParticipantDisconnected, (who) => { hands.delete(who.identity); refresh(); })
        .on(RoomEvent.ParticipantPermissionsChanged, refresh)
        .on(RoomEvent.TrackSubscribed, refresh)
        .on(RoomEvent.TrackUnsubscribed, refresh)
        .on(RoomEvent.TrackMuted, refresh)
        .on(RoomEvent.TrackUnmuted, refresh)
        .on(RoomEvent.LocalTrackPublished, (pub) => {
          if (pub.source === Track.Source.ScreenShare) watchScreen();
          refresh();
        })
        .on(RoomEvent.LocalTrackUnpublished, (pub) => {
          if (pub.source === Track.Source.ScreenShare) watchScreen();
          refresh();
        })
        .on(RoomEvent.ActiveSpeakersChanged, (people) => {
          speaking = new Set(people.map((p) => p.identity));
          refresh();
        })
        .on(RoomEvent.DataReceived, (payload, participant) => {
          const { call } = get();
          if (call?.room !== live) return;
          try {
            const msg = JSON.parse(bytesToUtf8(payload));
            if (msg?.type === 'chat' && typeof msg.body === 'string') {
              const message = { name: participant?.name || '', profileId: participant ? meetingProfileId(participant.identity, participant.metadata) : null, body: msg.body, at: new Date().toISOString() };
              updateCall({ messages: [...call.messages, message], unread: call.unread + 1 });
            }
            if (msg?.type === 'hand' && participant?.identity) {
              if (msg.hand) hands.add(participant.identity); else hands.delete(participant.identity);
              refresh();
            }
          } catch { /* Other data messages are ignored. */ }
        });

      disposeRoom = (disconnect) => {
        screenTrack?.off(TrackEvent.Ended, screenEnded);
        live.removeAllListeners();
        // Wait for native audio startup and the old room's shutdown before the next call starts audio.
        const leaving = disconnect ? live.disconnect() : Promise.resolve();
        audioWork = Promise.allSettled([audioWork, leaving])
          .then(() => AudioSession.stopAudioSession()).catch(() => undefined);
      };

      const startingAudio = audioWork.then(async () => {
        if (!current()) return;
        await AudioSession.configureAudio({ android: { audioTypeOptions: AndroidAudioTypePresets.communication }, ios: { defaultOutput: 'speaker' } });
        if (current()) await AudioSession.startAudioSession();
      });
      audioWork = startingAudio.catch(() => undefined);
      set({ call: {
        meeting, access, room: live, phase: 'connecting', connectedAt: null, failure: '', tiles: [],
        mic: !access.silent && startMic, camera: !access.silent && startCamera, front: true, sharing: false, hand: false, messages: [], unread: 0,
        pinned: '', speakerMode: false, blur: false, ending: false, recover: false,
      } });

      void (async () => {
        try {
          await startingAudio;
          if (!current()) return;
          await connectWithRetries(live, access, current);
        } catch (e) {
          const { call } = get();
          if (call?.access !== access) return;
          if (current()) closeCall({ ...call, failure: errorText(e) }, 'failed');
          else if (call.phase === 'dropped') updateCall({ failure: errorText(e) });
          return;
        }
        if (!current()) return;
        if (!access.silent) {
          const report = (e: unknown) => { if (current()) toast(errorText(e)); };
          await local.setMicrophoneEnabled(startMic).catch(report);
          if (current()) await local.setCameraEnabled(startCamera).catch(report);
        }
        if (!current()) return;
        ready = true;
        if (get().call?.phase === 'connecting') updateCall({ phase: 'in' });
        refresh();
      })();
    },
    updateMeeting: (meeting) => {
      const { call } = get();
      if (!call || call.meeting.id !== meeting.id || call.meeting === meeting) return;
      const ended = meeting.status === 'ended' || meeting.status === 'cancelled';
      if (ended && (call.room || call.phase === 'dropped')) closeCall({ ...call, meeting }, 'ended');
      // A paused meeting (nobody in it) only reopens when someone taps Join, never by itself.
      else if (meeting.status === 'on_hold' && call.phase === 'dropped') updateCall({ meeting, recover: false });
      else updateCall({ meeting });
    },
    toggleMic: () => changeMedia(Track.Source.Microphone, (local) => local.setMicrophoneEnabled(!local.isMicrophoneEnabled)),
    toggleCamera: () => changeMedia(Track.Source.Camera, (local) => local.setCameraEnabled(!local.isCameraEnabled)),
    toggleScreen: (showPicker) => changeMedia(Track.Source.ScreenShare, async (local, call) => {
      if (!call.sharing) await showPicker();
      if (get().call?.room === call.room) await local.setScreenShareEnabled(!call.sharing);
    }, () => toast(i18n.t('Screen sharing did not start. Try again.'))),
    toggleHand: () => {
      const active = publishableCall();
      if (!active) return;
      const hand = !active.call.hand;
      updateCall({ hand, tiles: active.call.tiles.map((tile) => tile.self ? { ...tile, hand } : tile) });
      void active.room.localParticipant.publishData(utf8ToBytes(JSON.stringify({ type: 'hand', hand })), { reliable: true }).catch(() => undefined);
    },
    toggleBlur: () => {
      const active = publishableCall();
      if (!active) return;
      const { room, call } = active;
      // The app's WebRTC effects run on the device (Vision on iOS, ML Kit on Android).
      const media = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack as unknown as { _setVideoEffects?: (names: string[]) => void } | undefined;
      if (!call.camera || !media?._setVideoEffects) { toast(i18n.t('Turn the camera on first.')); return; }
      try { media._setVideoEffects(call.blur ? [] : ['etsawaa-blur']); updateCall({ blur: !call.blur }); }
      catch { toast(i18n.t('Background blur is not supported on this device.')); }
    },
    flip: () => {
      const active = publishableCall();
      if (!active) return;
      const media = active.room.localParticipant.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack as unknown as { _switchCamera?: () => void } | undefined;
      if (!media?._switchCamera) return;
      media._switchCamera();
      updateCall({ front: !active.call.front });
    },
    sendChat: async (text) => {
      const body = text.trim();
      const active = publishableCall();
      if (!active || !body) return;
      const { call, room } = active;
      const { profile } = useSession.getState();
      updateCall({ messages: [...call.messages, { name: profile?.full_name || '', profileId: profile?.id ?? null, body, at: new Date().toISOString() }] });
      try {
        await room.localParticipant.publishData(utf8ToBytes(JSON.stringify({ type: 'chat', body })), { reliable: true });
        const session = useSession.getState();
        if (session.mailIn && session.profile?.id === profile?.id) await sendMeetingChat(call.meeting.id, call.access.part_no, body, profile?.id || '');
      } catch { /* The message stays visible locally. */ }
    },
    markChatRead: () => updateCall({ unread: 0 }),
    pin: (identity) => updateCall({ pinned: get().call?.pinned === identity ? '' : identity }),
    toggleSpeakerMode: () => updateCall({ speakerMode: !get().call?.speakerMode }),
    leave: (access) => {
      const { call } = get();
      if (!call || call.access !== access || call.ending) return false;
      closeCall(call);
      return true;
    },
    recover: async () => {
      const { call } = get();
      if (!call?.recover || call.phase !== 'dropped' || joinRequest) return;
      updateCall({ recover: false });
      const { meeting, mic, camera } = call;
      try {
        // Joining a paused meeting would open it again, so an automatic rejoin stops there.
        const fresh = (await readRows('meetings', undefined, { column: 'id', values: [meeting.id] }))[0];
        if (fresh?.status === 'on_hold') { const now = get().call; if (now?.meeting.id === meeting.id) updateCall({ meeting: fresh }); return; }
        if (fresh && ['ended', 'cancelled'].includes(fresh.status)) throw new Error('MEETING_ENDED');
        await requestMeetingJoin(meeting.id, async (connect) => {
          const access = await meetingRoomToken(meeting.id, undefined, true);
          connect(meeting, access, mic, camera);
        });
      } catch (e) {
        const latest = get().call;
        if (!latest || latest.meeting.id !== meeting.id || latest.phase !== 'dropped') return;
        if (e instanceof Error && e.message === 'MEETING_ENDED') closeCall(latest, 'ended');
        else updateCall({ failure: errorText(e) });
      }
    },
    end: async (access, submit) => {
      const { call } = get();
      if (!call || call.access !== access || !access.host || call.ending) return false;
      updateCall({ ending: true });
      try {
        await submit();
        const sameCall = get().call;
        if (sameCall?.access !== access) return false;
        closeCall({ ...sameCall, ending: false }, 'ended');
        return true;
      } catch {
        if (get().call?.access === access) updateCall({ ending: false });
        return false;
      }
    },
  };
});
