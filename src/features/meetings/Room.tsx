import { useJoin } from './useJoin';
import { dirStyle } from '../../ui/textDir';
import { useEffect, useRef, useState } from 'react';
import { FlatList, NativeModules, PermissionsAndroid, Platform, Pressable, TextInput, View, findNodeHandle, useWindowDimensions } from 'react-native';
import { ScreenCapturePickerView } from '@livekit/react-native-webrtc';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AudioSession, AndroidAudioTypePresets, VideoTrack } from '@livekit/react-native';
import { Room as LiveRoom, RoomEvent, Track, VideoPresets, type Participant, type RemoteParticipant, type TrackPublication } from 'livekit-client';
import { bytesToUtf8, utf8ToBytes } from '@noble/ciphers/utils.js';
import { useTranslation } from 'react-i18next';
import { errorText, useCommand, useRows, useTeamDirectory } from '../../portal/lib/api';
import { dateText, isAdminRole, type Row } from '../../portal/lib/domain';
import { meetingControl, meetingRoomToken, sendMeetingChat, type RoomAccess } from '../../portal/features/meetings/api';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Empty, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Sheet, toast } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { PersonAvatar } from '../team/parts';

async function askDevices() {
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.CAMERA, PermissionsAndroid.PERMISSIONS.RECORD_AUDIO]);
  return r[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
}

export function MeetingRoomPage({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const command = useCommand();
  const meetings = useRows('meetings', { filter: { column: 'id', values: [id] }, refetchInterval: 5000 });
  const parts = useRows('meeting_parts', { filter: { column: 'meeting_id', values: [id] }, refetchInterval: 5000 }).data ?? [];
  const meeting = meetings.data?.[0];
  const join = useJoin(meeting);
  const latest = parts.reduce<Row | undefined>((p, r) => (!p || r.part_no > p.part_no ? r : p), undefined);
  const [access, setAccess] = useState<RoomAccess | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [joined, setJoined] = useState(false);
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const enter = async () => {
    if (!join.canEnter()) return;
    setJoining(true); setError('');
    try {
      const access = await meetingRoomToken(id);
      if (!join.silent && !(await askDevices())) throw new Error(t('Allow the microphone to join the meeting.'));
      setAccess(access);
      setJoined(true);
    } catch (e) { setError(errorText(e)); } finally { setJoining(false); }
  };
  if (meetings.isPending) return <Screen title={t('Meeting')} loading><View style={{ height: 300 }} /></Screen>;
  if (!meeting) return <Screen title={t('Meeting')}><Empty icon="video-off" title={t('Meeting not found')} text={t('It may have been cancelled, or you are not invited.')} /></Screen>;
  if (['ended', 'cancelled'].includes(meeting.status)) return (
    <Screen title={meeting.title}><Empty icon="video-off" title={t(meeting.status === 'ended' ? 'The meeting has ended' : 'Cancelled')} /><Button kind="soft" title={t('Open')} onPress={() => router.replace(`/meetings/${id}` as Href)} /></Screen>
  );
  if (join.silent && !joined) return (
    <Screen title={meeting.title} sub={`${dateText(meeting.starts_at, i18n.language, true)} · ${t('{{count}} minutes', { count: meeting.duration_minutes })}`}>
      <Empty icon="eye-off" title={t(meeting.status === 'live' ? 'Join silently' : 'You can join silently once the meeting starts.')} text={meeting.status === 'live' ? t('You join silently: nobody in the meeting sees or hears you, and you are not counted as attending. You can watch and listen only.') : undefined} />
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
      {meeting.status === 'live' ? <Button icon="eye-off" title={t(joining ? 'Connecting…' : 'Join silently')} disabled={joining} onPress={() => void enter()} /> : null}
      <Button kind="soft" title={t('Open')} onPress={() => router.replace(`/meetings/${id}` as Href)} />
    </Screen>
  );
  if (!joined && latest?.ended_at && (meeting.created_by === profile?.id || isAdminRole(profile?.role))) return (
    <Screen title={meeting.title}>
      <Empty icon="wifi-off" title={t('The connection stopped')} />
      <Button title={t('The connection dropped: resume')} disabled={command.isPending || joining} onPress={() => command.mutate({ action: 'restart_meeting', payload: { id } }, { onSuccess: () => void enter() })} />
      <Button kind="soft" title={t('It ended: finalize the recording')} disabled={command.isPending} onPress={() => command.mutate({ action: 'end_meeting', payload: { id } })} />
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
    </Screen>
  );
  if (!joined || !access) return (
    <Screen title={meeting.title} sub={`${dateText(meeting.starts_at, i18n.language, true)} · ${t('{{count}} minutes', { count: meeting.duration_minutes })}`}>
      <View style={{ aspectRatio: 3 / 4, borderRadius: 24, backgroundColor: '#1B1416', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <PersonAvatar person={profile ?? undefined} size={96} />
        <Txt v="small" color="rgba(255,255,255,0.8)">{camera ? t('The camera turns on when you join.') : t('The camera is off.')}</Txt>
        <HRow gap={14}>
          <RoundButton icon={mic ? 'mic' : 'mic-off'} off={!mic} onPress={() => setMic(!mic)} label={t(mic ? 'Mute the microphone' : 'Turn the microphone on')} />
          <RoundButton icon={camera ? 'video' : 'video-off'} off={!camera} onPress={() => setCamera(!camera)} label={t(camera ? 'Turn the camera off' : 'Turn the camera on')} />
        </HRow>
      </View>
      <HRow gap={6}><Icon name="circle" size={10} color={c.brand} /><Txt v="small">{t('This meeting is recorded')}</Txt></HRow>
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
      {join.wait ? <Txt>{join.wait}</Txt> : join.allowed ? <Button icon="video" title={t(joining ? 'Connecting…' : 'Join the meeting')} disabled={joining} onPress={() => void enter()} /> : null}
      <Txt v="xs" color={c.inkMuted}>{t('Joining is only from the portal. The merchant joins with their guest link.')}</Txt>
    </Screen>
  );
  return <LiveRoomView meeting={meeting} access={access} startMic={mic} startCamera={camera} onLeave={() => { setJoined(false); router.replace(`/meetings/${id}` as Href); }} onRejoin={() => void enter()} joining={joining} joinError={error} />;
}

function RoundButton({ icon, onPress, off, on, danger, label }: { icon: string; onPress: () => void; off?: boolean; on?: boolean; danger?: boolean; label: string }) {
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? '#E00505' : off ? '#fff' : on ? '#2563EB' : 'rgba(255,255,255,0.16)' }}>
      <Icon name={icon} size={22} color={off ? '#1B1416' : '#fff'} />
    </Pressable>
  );
}

type Tile = { identity: string; name: string; avatar?: string | null; speaking: boolean; muted: boolean; camera: boolean; screen: boolean; guest: boolean; self: boolean; hand: boolean; participant: Participant; video?: TrackPublication; screenPub?: TrackPublication };
function tileOf(p: Participant, speaking: Set<string>, hands: Set<string>, self = false): Tile {
  const cam = p.getTrackPublication(Track.Source.Camera);
  const scr = p.getTrackPublication(Track.Source.ScreenShare);
  const micPub = p.getTrackPublication(Track.Source.Microphone);
  let avatar: string | null = null;
  try { avatar = p.metadata ? JSON.parse(p.metadata)?.avatar ?? null : null; } catch { avatar = null; }
  return { identity: p.identity, name: p.name || p.identity, avatar, speaking: speaking.has(p.identity), muted: !micPub || micPub.isMuted, camera: !!cam?.track && !cam.isMuted, screen: !!scr?.track && !scr.isMuted, guest: p.identity.startsWith('guest:'), self, hand: hands.has(p.identity), participant: p, video: cam, screenPub: scr };
}

function TileView({ tile, height, pinned, onPin, host, meetingId }: { tile: Tile; height: number; pinned: boolean; onPin: () => void; host: boolean; meetingId: string }) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
  const me = useSession((s) => s.profile);
  const people = useTeamDirectory().data;
  // The room token carries no photo, so staff photos come from the team directory (identity = profile id).
  const avatar = tile.avatar || (tile.self ? me?.avatar_path : null) || people?.find((x) => x.id === tile.identity)?.avatar_path || null;
  const pub = tile.screen ? tile.screenPub : tile.video;
  const show = !!pub?.track && (tile.screen || tile.camera);
  return (
    <Pressable onPress={onPin} onLongPress={() => host && !tile.self && setMenu(true)} style={{ height, borderRadius: 18, overflow: 'hidden', backgroundColor: '#2A2224', borderWidth: tile.speaking ? 2.5 : pinned ? 2 : 0, borderColor: tile.speaking ? '#22C55E' : '#fff' }}>
      {show ? <VideoTrack trackRef={{ participant: tile.participant, publication: pub!, source: pub!.source }} style={{ flex: 1 }} objectFit={tile.screen ? 'contain' : 'cover'} mirror={tile.self && !tile.screen} />
        : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><PersonAvatar person={{ full_name: tile.name, avatar_path: avatar }} size={Math.min(84, height / 2.4)} /></View>}
      <View style={{ position: 'absolute', bottom: 8, start: 8, end: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, flexShrink: 1 }}>
          <Txt v="xs" color="#fff" lines={1}>{tile.name}{tile.self ? ` (${t('You')})` : ''}{tile.guest ? ` · ${t('Guest')}` : ''}</Txt>
        </View>
        {tile.hand ? <View style={{ backgroundColor: '#F59E0B', borderRadius: 10, padding: 4 }}><Icon name="hand" size={13} color="#fff" /></View> : null}
        {tile.muted ? <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, padding: 4 }}><Icon name="mic-off" size={13} color="#fff" /></View> : null}
        {tile.screen ? <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, padding: 4 }}><Icon name="monitor-up" size={13} color="#fff" /></View> : null}
      </View>
      <Sheet visible={menu} onClose={() => setMenu(false)} title={tile.name}>
        <Button kind="soft" icon="mic-off" title={t('Mute')} onPress={() => { setMenu(false); void meetingControl(meetingId, 'mute', tile.identity).then(() => toast(t('Muted'))).catch((e) => toast(errorText(e))); }} />
        <Button kind="ghost" icon="user-x" title={t('Remove from the meeting')} onPress={() => { setMenu(false); void meetingControl(meetingId, 'remove', tile.identity).then(() => toast(t('Removed'))).catch((e) => toast(errorText(e))); }} />
      </Sheet>
    </Pressable>
  );
}

function LiveRoomView({ meeting, access, startMic, startCamera, onLeave, onRejoin, joining, joinError }: { meeting: Row; access: RoomAccess; startMic: boolean; startCamera: boolean; onLeave: () => void; onRejoin: () => void; joining: boolean; joinError: string }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const command = useCommand();
  const roomRef = useRef<LiveRoom | null>(null);
  const [phase, setPhase] = useState<'connecting' | 'in' | 'dropped' | 'ended'>('connecting');
  const [failure, setFailure] = useState('');
  const [tiles, setTiles] = useState<Tile[]>([]);
  const speakingRef = useRef(new Set<string>());
  const handsRef = useRef(new Set<string>());
  const [mic, setMic] = useState(startMic);
  const [camera, setCamera] = useState(startCamera);
  const [front, setFront] = useState(true);
  const [hand, setHand] = useState(false);
  const [speakerMode, setSpeakerMode] = useState(false);
  const [pinned, setPinned] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<Array<{ from: string; name: string; body: string; at: string }>>([]);
  const [seen, setSeen] = useState(0);
  const [chatText, setChatText] = useState('');
  const [askStop, setAskStop] = useState(false);
  const pickerRef = useRef(null);
  const [blur, setBlur] = useState(false);

  const refresh = () => {
    const live = roomRef.current;
    if (!live) return;
    setTiles([...(access.silent ? [] : [tileOf(live.localParticipant, speakingRef.current, handsRef.current, true)]), ...[...live.remoteParticipants.values()].map((p: RemoteParticipant) => tileOf(p, speakingRef.current, handsRef.current))]);
  };

  useEffect(() => {
    let alive = true;
    const live = new LiveRoom({ videoCaptureDefaults: { resolution: VideoPresets.h720.resolution, facingMode: 'user' }, audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, publishDefaults: { simulcast: true }, adaptiveStream: true, dynacast: true });
    roomRef.current = live;
    live.on(RoomEvent.Connected, () => { setPhase('in'); refresh(); })
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, (who) => { handsRef.current.delete(who.identity); refresh(); })
      .on(RoomEvent.ParticipantPermissionsChanged, refresh)
      .on(RoomEvent.TrackSubscribed, refresh).on(RoomEvent.TrackUnsubscribed, refresh)
      .on(RoomEvent.TrackMuted, refresh).on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.LocalTrackPublished, refresh).on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.ActiveSpeakersChanged, (sp) => { speakingRef.current = new Set(sp.map((s) => s.identity)); refresh(); })
      .on(RoomEvent.DataReceived, (payload, participant) => {
        try {
          const msg = JSON.parse(bytesToUtf8(payload));
          if (msg?.type === 'chat' && typeof msg.body === 'string') setMessages((o) => [...o, { from: participant?.identity || '', name: participant?.name || '', body: msg.body, at: new Date().toISOString() }]);
          if (msg?.type === 'hand' && participant?.identity) { if (msg.hand) handsRef.current.add(participant.identity); else handsRef.current.delete(participant.identity); refresh(); }
        } catch { /* not ours */ }
      })
      .on(RoomEvent.Disconnected, () => { if (alive) setPhase((p) => (p === 'ended' ? p : 'dropped')); });
    (async () => {
      try {
        await AudioSession.configureAudio({ android: { audioTypeOptions: AndroidAudioTypePresets.communication }, ios: { defaultOutput: 'speaker' } });
        await AudioSession.startAudioSession();
        await live.connect(access.url || '', access.token);
        // A silent administrator only watches: nothing is published from this device.
        if (access.silent) { refresh(); return; }
        await live.localParticipant.setMicrophoneEnabled(startMic);
        await live.localParticipant.setCameraEnabled(startCamera).catch(() => setCamera(false));
        refresh();
      } catch (e) { setFailure(errorText(e)); setPhase('dropped'); }
    })();
    return () => { alive = false; live.removeAllListeners(); void live.disconnect(); roomRef.current = null; void AudioSession.stopAudioSession(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.token]);

  const host = access.host;
  const local = roomRef.current?.localParticipant;
  const toggleMic = async () => { const n = !mic; setMic(n); await local?.setMicrophoneEnabled(n); refresh(); };
  const toggleCamera = async () => { const n = !camera; setCamera(n); if (!n) setBlur(false); await local?.setCameraEnabled(n).catch(() => setCamera(false)); refresh(); };
  // Background blur runs on the phone (Vision on iPhone, ML Kit on Android) as a WebRTC video effect.
  const toggleBlur = () => {
    const media = local?.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack as unknown as { _setVideoEffects?: (names: string[]) => void } | undefined;
    if (!camera || !media?._setVideoEffects) { toast(t('Turn the camera on first.')); return; }
    try { media._setVideoEffects(blur ? [] : ['etsawaa-blur']); setBlur(!blur); } catch { toast(t('Background blur is not supported on this device.')); }
  };
  const flip = async () => {
    const track = local?.getTrackPublication(Track.Source.Camera)?.track as unknown as { mediaStreamTrack?: { _switchCamera?: () => void } } | undefined;
    track?.mediaStreamTrack?._switchCamera?.(); setFront(!front);
  };
  const sharing = !!local?.getTrackPublication(Track.Source.ScreenShare)?.track;
  const toggleScreen = async () => {
    try {
      if (sharing) { await local?.setScreenShareEnabled(false); refresh(); return; }
      if (Platform.OS === 'ios') {
        // iPhone shares the screen through the system broadcast sheet and the app's broadcast extension.
        const tag = findNodeHandle(pickerRef.current);
        if (tag != null) await NativeModules.LKRNScreenCapturePickerViewManager.show(tag);
      }
      await local?.setScreenShareEnabled(true);
    } catch { toast(t('Screen sharing did not start. Try again.')); }
    refresh();
  };
  const toggleHand = () => {
    const n = !hand; setHand(n);
    const me = local?.identity || '';
    if (n) handsRef.current.add(me); else handsRef.current.delete(me);
    refresh();
    void local?.publishData(utf8ToBytes(JSON.stringify({ type: 'hand', hand: n })), { reliable: true }).catch(() => {});
  };
  const sendChat = async () => {
    const body = chatText.trim(); if (!body) return;
    setChatText('');
    setMessages((o) => [...o, { from: profile?.id || '', name: profile?.full_name || '', body, at: new Date().toISOString() }]);
    try { await local?.publishData(utf8ToBytes(JSON.stringify({ type: 'chat', body })), { reliable: true }); await sendMeetingChat(meeting.id, access.part_no, body, profile?.id || ''); } catch { /* stays local */ }
  };

  if (phase === 'dropped') return (
    <Screen title={meeting.title}>
      <Empty icon="wifi-off" title={t('The connection stopped')} text={joinError || failure || t('Check your internet connection, then come back to the meeting.')} />
      <Button icon="video" title={t('Return to the meeting')} disabled={joining || command.isPending} onPress={onRejoin} />
      <Button kind="soft" title={t('Back to the meetings')} onPress={onLeave} />
      {host ? <Button kind="ghost" title={t('End the meeting')} onPress={() => setAskStop(true)} /> : null}
      {askStop ? <>
        <Txt v="body">{t('The meeting stopped without being ended. Did it end, or did the connection drop?')}</Txt>
        <Button title={t('It ended: finalize the recording')} disabled={command.isPending} onPress={() => command.mutate({ action: 'end_meeting', payload: { id: meeting.id } }, { onSuccess: () => setPhase('ended') })} />
        <Button kind="soft" title={t('The connection dropped: resume')} disabled={command.isPending || joining} onPress={() => command.mutate({ action: 'restart_meeting', payload: { id: meeting.id } }, { onSuccess: onRejoin })} />
      </> : null}
    </Screen>
  );
  if (phase === 'ended') return (
    <Screen title={meeting.title}><Empty icon="circle-check" title={t('The meeting has ended')} text={t('The recording is being prepared. It will appear here when it is ready.')} /><Button title={t('Back to the meetings')} onPress={onLeave} /></Screen>
  );

  const guests = tiles.filter((x) => x.guest);
  const shown = pinned && tiles.find((x) => x.identity === pinned) ? tiles.filter((x) => x.identity === pinned)
    : speakerMode ? [...tiles].sort((a, b) => Number(b.speaking) - Number(a.speaking)).slice(0, 1) : tiles;
  const areaH = height - insets.top - insets.bottom - 64 - 96 - (host && guests.length ? 64 : 0);
  const cols = shown.length <= 2 ? 1 : 2;
  const rows = Math.ceil(shown.length / cols);
  const tileH = Math.max(150, (areaH - (rows - 1) * 8) / Math.min(rows, 3));
  const unread = messages.length - seen;
  return (
    <View style={{ flex: 1, backgroundColor: '#140F10', paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <HRow style={{ paddingHorizontal: 14, height: 64, gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Txt v="bodyBold" color="#fff" lines={1}>{meeting.title}</Txt>
          <HRow gap={5}><Icon name="circle" size={9} color={meeting.recording_status === 'failed' ? '#9CA3AF' : '#EF4444'} /><Txt v="xs" color="rgba(255,255,255,0.8)">{t(meeting.recording_status === 'failed' ? 'Recording failed' : 'Recording')}</Txt>{phase === 'connecting' ? <Txt v="xs" color="rgba(255,255,255,0.8)"> · {t('Connecting…')}</Txt> : null}</HRow>
          {access.silent ? <HRow gap={5}><Icon name="eye-off" size={11} color="#fff" /><Txt v="xs" color="#fff">{t('Silent: nobody sees you')}</Txt></HRow> : null}
        </View>
        {!access.silent ? <Pressable accessibilityLabel={t('Background blur')} onPress={toggleBlur} style={{ padding: 8, borderRadius: 14, backgroundColor: blur ? '#2563EB' : 'rgba(255,255,255,0.12)' }}><Icon name="wand-sparkles" size={18} color="#fff" /></Pressable> : null}
        <Pressable onPress={() => setSpeakerMode(!speakerMode)} style={{ padding: 8, borderRadius: 14, backgroundColor: speakerMode ? '#2563EB' : 'rgba(255,255,255,0.12)' }}><Icon name="volume-2" size={18} color="#fff" /></Pressable>
        <Pressable onPress={() => { setChatOpen(true); setSeen(messages.length); }} style={{ padding: 8, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)' }}>
          <Icon name="message-square" size={18} color="#fff" />
          {unread > 0 ? <View style={{ position: 'absolute', top: -4, end: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#E00505', alignItems: 'center', justifyContent: 'center' }}><Txt v="xs" color="#fff">{unread}</Txt></View> : null}
        </Pressable>
      </HRow>
      {host && guests.length ? (
        <HRow style={{ marginHorizontal: 12, marginBottom: 8, padding: 10, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)', gap: 10 }}>
          <Icon name="door-open" size={18} color="#fff" />
          <Txt v="small" color="#fff" style={{ flex: 1 }} lines={1}>{t('In the waiting room')}: {guests.map((g) => g.name).join('، ')}</Txt>
          {guests.map((g) => <Button key={g.identity} small title={t('Admit')} onPress={() => void meetingControl(meeting.id, 'admit', g.identity).then(() => toast(t('Admitted'))).catch((e) => toast(errorText(e)))} />)}
        </HRow>
      ) : null}
      <FlatList key={cols} data={shown} numColumns={cols} keyExtractor={(x) => x.identity + (x.screen ? ':s' : '')} contentContainerStyle={{ paddingHorizontal: 10, gap: 8 }} columnWrapperStyle={cols > 1 ? { gap: 8 } : undefined}
        renderItem={({ item }) => <View style={{ flex: 1 }}><TileView tile={item} height={shown.length === 1 ? areaH : tileH} pinned={pinned === item.identity} onPin={() => setPinned(pinned === item.identity ? '' : item.identity)} host={host} meetingId={meeting.id} /></View>} />
      {Platform.OS === 'ios' && !access.silent ? <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none"><ScreenCapturePickerView ref={pickerRef} /></View> : null}
      {!access.silent && tiles.find((x) => x.self)?.speaking ? <Txt v="xs" color="rgba(255,255,255,0.8)" style={{ textAlign: 'center' }}>{t('You are speaking')}</Txt> : null}
      {access.silent ? <HRow style={{ justifyContent: 'center', height: 96 }}>
        <RoundButton icon="phone-off" danger label={t('Leave the meeting')} onPress={() => { void roomRef.current?.disconnect(); onLeave(); }} />
      </HRow> : <HRow style={{ justifyContent: 'space-evenly', height: 96, paddingHorizontal: 8 }}>
        <RoundButton icon={mic ? 'mic' : 'mic-off'} off={!mic} label={t(mic ? 'Mute' : 'Unmute')} onPress={() => void toggleMic()} />
        <RoundButton icon={camera ? 'video' : 'video-off'} off={!camera} label={t(camera ? 'Camera off' : 'Camera on')} onPress={() => void toggleCamera()} />
        {camera ? <RoundButton icon="switch-camera" label={t('Switch camera')} onPress={() => void flip()} /> : null}
        <RoundButton icon={sharing ? 'screen-share-off' : 'monitor-up'} on={sharing} label={t(sharing ? 'Stop sharing' : 'Share the screen')} onPress={() => void toggleScreen()} />
        <RoundButton icon="hand" on={hand} label={t(hand ? 'Hand raised' : 'Raise hand')} onPress={toggleHand} />
        <RoundButton icon="phone-off" danger label={t(host ? 'End the meeting for everyone' : 'Leave the meeting')} onPress={() => {
          if (host) command.mutate({ action: 'end_meeting', payload: { id: meeting.id } }, { onSuccess: () => { setPhase('ended'); void roomRef.current?.disconnect(); onLeave(); } });
          else { void roomRef.current?.disconnect(); onLeave(); }
        }} />
      </HRow>}
      <Sheet visible={chatOpen} onClose={() => { setChatOpen(false); setSeen(messages.length); }} title={t('Chat')}>
        {!messages.length ? <Txt v="small">{t('No messages yet.')}</Txt> : messages.map((m, i) => (
          <View key={`${m.at}-${i}`} style={{ gap: 2 }}><Txt v="small" style={{ fontFamily: font.bold }}>{m.name || t('Guest')}</Txt><Txt v="body" selectable>{m.body}</Txt></View>
        ))}
        {access.silent ? null : <HRow gap={8}>
          <TextInput value={chatText} onChangeText={setChatText} maxLength={1000} placeholder={t('Write a message')} style={{ flex: 1, minHeight: 44, borderRadius: 22, paddingHorizontal: 14, backgroundColor: c.cardAlt, color: c.ink, fontFamily: font.medium, ...dirStyle(chatText) }} placeholderTextColor={c.inkFaint} />
          <Button title={t('Send')} disabled={!chatText.trim()} onPress={() => void sendChat()} />
        </HRow>}
      </Sheet>
    </View>
  );
}
