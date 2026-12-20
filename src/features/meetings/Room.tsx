import * as ScreenOrientation from 'expo-screen-orientation';
import { useJoin } from './useJoin';
import { dirStyle } from '../../ui/textDir';
import { useEffect, useRef, useState } from 'react';
import { FlatList, NativeModules, ScrollView, PermissionsAndroid, Platform, Pressable, TextInput, View, findNodeHandle, useWindowDimensions } from 'react-native';
import { ScreenCapturePickerView } from '@livekit/react-native-webrtc';
import { router, usePathname, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VideoTrack } from '@livekit/react-native';
import { useTranslation } from 'react-i18next';
import { errorText, useCommand, useRows, useTeamDirectory } from '../../portal/lib/api';
import { dateText, type Row } from '../../portal/lib/domain';
import { isMeetingHost } from '../../portal/lib/meetings';
import { meetingControl, meetingRoomToken } from '../../portal/features/meetings/api';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Empty, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Sheet, toast } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { PersonAvatar } from '../team/parts';
import { requestMeetingJoin, useMeetingCall, type MeetingCall, type Tile } from './meetingCall';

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
  const callAccess = useMeetingCall((s) => s.call && s.call.meeting.id === id ? s.call.access : undefined);
  const meetings = useRows('meetings', { filter: { column: 'id', values: [id] }, enabled: !callAccess, refetchInterval: 5000 });
  const parts = useRows('meeting_parts', { filter: { column: 'meeting_id', values: [id] }, enabled: !callAccess, refetchInterval: 5000 }).data ?? [];
  const meeting = meetings.data?.[0];
  const join = useJoin(callAccess ? undefined : meeting);
  const latest = parts.reduce<Row | undefined>((p, r) => (!p || r.part_no > p.part_no ? r : p), undefined);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const enter = async () => {
    const currentMeeting = meeting ?? useMeetingCall.getState().call?.meeting;
    if (currentMeeting?.id !== id || (!callAccess && !join.canEnter())) return;
    const previous = useMeetingCall.getState().call;
    setJoining(true); setError('');
    try {
      await requestMeetingJoin(id, async (connect) => {
        const retry = previous?.meeting.id === id;
        const access = await meetingRoomToken(id, undefined, retry);
        if (!access.silent && !(await askDevices())) throw new Error(t('Allow the microphone to join the meeting.'));
        connect(currentMeeting, access, retry ? previous.mic : mic, retry ? previous.camera : camera);
      });
    } catch (e) { setError(errorText(e)); } finally { setJoining(false); }
  };
  if (callAccess) return <MeetingRoomSession id={id} onRejoin={() => void enter()} joining={joining} joinError={error} />;
  if (meetings.isPending) return <Screen title={t('Meeting')} loading><View style={{ height: 300 }} /></Screen>;
  if (!meeting) return <Screen title={t('Meeting')}><Empty icon="video-off" title={t('Meeting not found')} text={t('It may have been cancelled, or you are not invited.')} /></Screen>;
  if (['ended', 'cancelled'].includes(meeting.status)) return (
    <Screen title={meeting.title}><Empty icon="video-off" title={t(meeting.status === 'ended' ? 'The meeting has ended' : 'Cancelled')} /><Button kind="soft" title={t('Open')} onPress={() => router.replace(`/meetings/${id}` as Href)} /></Screen>
  );
  if (join.silent) return (
    <Screen title={meeting.title} sub={`${dateText(meeting.starts_at, i18n.language, true)} · ${t('{{count}} minutes', { count: meeting.duration_minutes })}`}>
      <Empty icon="eye-off" title={t(join.allowed ? 'Join silently' : join.empty ? 'Nobody is in the meeting right now. You can join silently when it continues.' : 'You can join silently once the meeting starts.')} text={join.allowed ? t('You join silently: nobody in the meeting sees or hears you, and you are not counted as attending. You can watch and listen only.') : undefined} />
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
      {join.allowed ? <Button icon="eye-off" title={t(joining ? 'Connecting…' : 'Join silently')} disabled={joining} onPress={() => void enter()} /> : null}
      <Button kind="soft" title={t('Open')} onPress={() => router.replace(`/meetings/${id}` as Href)} />
    </Screen>
  );
  if (latest?.ended_at && meeting.status !== 'on_hold' && isMeetingHost(meeting, profile?.id)) return (
    <Screen title={meeting.title}>
      <Empty icon="wifi-off" title={t('The connection stopped')} />
      <Button title={t('The connection dropped: resume')} disabled={command.isPending || joining} onPress={() => command.mutate({ action: 'restart_meeting', payload: { id } }, { onSuccess: () => void enter() })} />
      <Button kind="soft" title={t('It ended: finalize the recording')} disabled={command.isPending} onPress={() => command.mutate({ action: 'end_meeting', payload: { id } })} />
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
    </Screen>
  );
  return (
    <Screen title={meeting.title} sub={`${dateText(meeting.starts_at, i18n.language, true)} · ${t('{{count}} minutes', { count: meeting.duration_minutes })}`}>
      <View style={{ aspectRatio: 3 / 4, borderRadius: 24, backgroundColor: '#1B1416', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <PersonAvatar person={profile ?? undefined} size={96} />
        <Txt v="small" color="rgba(255,255,255,0.8)">{camera ? t('The camera turns on when you join.') : t('The camera is off.')}</Txt>
        <HRow gap={14}>
          <RoundButton icon={mic ? 'mic' : 'mic-off'} off={!mic} onPress={() => setMic(!mic)} label={t(mic ? 'Mute the microphone' : 'Turn the microphone on')} />
          <RoundButton icon={camera ? 'video' : 'video-off'} off={!camera} onPress={() => setCamera(!camera)} label={t(camera ? 'Turn the camera off' : 'Turn the camera on')} />
        </HRow>
      </View>
      {meeting.status === 'on_hold' ? <HRow gap={6}><Icon name="pause" size={14} color={c.inkMuted} /><Txt v="small">{t('On hold: join to open it again')}</Txt></HRow> : null}
      <HRow gap={6}><Icon name="circle" size={10} color={c.brand} /><Txt v="small">{t('This meeting is recorded')}</Txt></HRow>
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
      {join.wait ? <Txt>{join.wait}</Txt> : join.allowed ? <Button icon="video" title={t(joining ? 'Connecting…' : 'Join the meeting')} disabled={joining} onPress={() => void enter()} /> : null}
      <Txt v="xs" color={c.inkMuted}>{t('Joining is only from the portal. The merchant joins with their guest link.')}</Txt>
    </Screen>
  );
}

function RoundButton({ icon, onPress, off, on, danger, label, disabled }: { icon: string; onPress: () => void; off?: boolean; on?: boolean; danger?: boolean; label: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ width: 54, height: 54, borderRadius: 27, opacity: disabled ? 0.5 : 1, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? '#E00505' : off ? '#fff' : on ? '#2563EB' : 'rgba(255,255,255,0.16)' }}>
      <Icon name={icon} size={22} color={off ? '#1B1416' : '#fff'} />
    </Pressable>
  );
}

const tileKey = (x: Tile) => x.identity + (x.screen ? ':s' : '');

function TileView({ tile, height, pinned, onTap, onFull, full, bare, host, meetingId, creatorId, front }: { tile: Tile; height: number; pinned: boolean; onTap: () => void; onFull: () => void; full: boolean; bare: boolean; host: boolean; meetingId: string; creatorId?: string; front: boolean }) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
  const me = useSession((s) => s.profile);
  const people = useTeamDirectory().data;
  // Identities are per device ("<user-id>:<device>"), so names and photos come from the account behind them.
  const person = tile.profileId ? people?.find((x) => x.id === tile.profileId) : undefined;
  const avatar = tile.avatar || (tile.self ? me?.avatar_path : null) || person?.avatar_path || null;
  const name = tile.name || person?.full_name || t('Guest');
  // Removing takes the whole account out, so never the meeting's creator or my own other device.
  const canRemove = !tile.self && tile.profileId !== me?.id && tile.profileId !== creatorId;
  const pub = tile.screen ? tile.screenPub : tile.video;
  const show = !!pub?.track && (tile.screen || tile.camera);
  return (
    <Pressable onPress={onTap} onLongPress={() => host && !tile.self && setMenu(true)} style={{ height, borderRadius: full && bare ? 0 : 18, overflow: 'hidden', backgroundColor: full && bare ? '#000' : '#2A2224', borderWidth: full && bare ? 0 : tile.speaking ? 2.5 : pinned ? 2 : 0, borderColor: tile.speaking ? '#22C55E' : '#fff' }}>
      {show ? <VideoTrack trackRef={{ participant: tile.participant, publication: pub!, source: pub!.source }} style={{ flex: 1 }} objectFit={tile.screen ? 'contain' : 'cover'} mirror={tile.self && front && !tile.screen} />
        : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><PersonAvatar person={{ full_name: name, avatar_path: avatar }} size={Math.min(84, height / 2.4)} /></View>}
      <View style={{ position: 'absolute', bottom: 8, start: 8, end: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, flexShrink: 1 }}>
          <Txt v="xs" color="#fff" lines={1}>{name}{tile.self ? ` (${t('You')})` : ''}{tile.guest ? ` · ${t('Guest')}` : ''}</Txt>
        </View>
        {tile.hand ? <View style={{ backgroundColor: '#F59E0B', borderRadius: 10, padding: 4 }}><Icon name="hand" size={13} color="#fff" /></View> : null}
        {tile.muted ? <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, padding: 4 }}><Icon name="mic-off" size={13} color="#fff" /></View> : null}
        {tile.screen ? <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, padding: 4 }}><Icon name="monitor-up" size={13} color="#fff" /></View> : null}
      </View>
      {bare ? null : <Pressable accessibilityRole="button" accessibilityLabel={t(full ? 'Exit full screen' : 'Full screen')} onPress={onFull} hitSlop={8} style={{ position: 'absolute', top: 8, end: 8, padding: 7, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <Icon name={full ? 'minimize' : 'maximize'} size={16} color="#fff" />
      </Pressable>}
      <Sheet visible={menu} onClose={() => setMenu(false)} title={name}>
        <Button kind="soft" icon="mic-off" title={t('Mute')} onPress={() => { setMenu(false); void meetingControl(meetingId, 'mute', tile.identity).then(() => toast(t('Muted'))).catch((e) => toast(errorText(e))); }} />
        {canRemove ? <Button kind="ghost" icon="user-x" title={t('Remove from the meeting')} onPress={() => { setMenu(false); void meetingControl(meetingId, 'remove', tile.identity).then(() => toast(t('Removed'))).catch((e) => toast(errorText(e))); }} /> : null}
      </Sheet>
    </Pressable>
  );
}

function MeetingRoomSession({ id, ...props }: { id: string; onRejoin: () => void; joining: boolean; joinError: string }) {
  const call = useMeetingCall((s) => s.call?.meeting.id === id ? s.call : null);
  return call ? <LiveRoomView call={call} {...props} /> : null;
}

function LiveRoomView({ call, onRejoin, joining, joinError }: { call: MeetingCall; onRejoin: () => void; joining: boolean; joinError: string }) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Only the meeting room follows the phone's rotation (to watch a shared screen sideways); the rest of the app stays upright.
  useEffect(() => {
    void ScreenOrientation.unlockAsync().catch(() => undefined);
    return () => { void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined); };
  }, []);
  const land = width > height;
  const headH = land ? 48 : 64;
  const barH = land ? 68 : 96;
  const { c } = useTheme();
  const command = useCommand();
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [askStop, setAskStop] = useState(false);
  const [askEnd, setAskEnd] = useState(false);
  // A tap on the meeting hides the header and the controls so the video fills the screen; another tap brings them back.
  const [bare, setBare] = useState(false);
  // One tile (camera or shared screen) shown on its own, edge to edge.
  const [focus, setFocus] = useState('');
  const me = useSession((s) => s.profile?.id);
  const people = useTeamDirectory().data;
  const pickerRef = useRef(null);
  const { meeting, access, phase, failure, tiles, mic, camera, front, sharing, hand, messages, unread, pinned, speakerMode, blur, ending } = call;
  const { host } = access;
  // Everyone can leave; only the meeting's creator can end it for everyone.
  const creator = isMeetingHost(meeting, me);
  const ready = phase === 'in';
  const chatVisible = chatOpen && pathname === `/meetings/${meeting.id}/room`;
  const actions = useMeetingCall.getState();
  const { markChatRead } = actions;

  useEffect(() => {
    if (chatVisible && unread && call.room) markChatRead();
  }, [chatVisible, unread, call.room, markChatRead]);

  const openDetails = () => router.replace(`/meetings/${meeting.id}` as Href);
  const onLeave = () => { if (actions.leave(access)) openDetails(); };
  const onEnd = () => actions.end(access, () => command.mutateAsync({ action: 'end_meeting', payload: { id: meeting.id } }));
  const toggleScreen = () => actions.toggleScreen(async () => {
    if (Platform.OS !== 'ios') return;
    // iOS starts screen sharing through the broadcast extension's system picker.
    const tag = findNodeHandle(pickerRef.current);
    if (tag != null) await NativeModules.LKRNScreenCapturePickerViewManager.show(tag);
  });

  if (phase === 'dropped' || phase === 'failed') return (
    <Screen title={meeting.title}>
      <Empty icon="wifi-off" title={t(phase === 'dropped' ? 'The connection stopped' : 'Could not join the meeting')} text={joinError || failure || (meeting.status === 'on_hold' ? t('The meeting is on hold because nobody was in it. Join again to open it.') : t('Check your internet connection, then come back to the meeting.'))} />
      <Button icon="video" title={t(joining ? 'Connecting…' : 'Retry')} disabled={ending || joining || command.isPending} onPress={onRejoin} />
      <Button kind="soft" title={t('Back to the meetings')} disabled={ending} onPress={onLeave} />
      {creator && phase === 'dropped' ? <Button kind="ghost" title={t('End the meeting')} onPress={() => setAskStop(true)} /> : null}
      {askStop && phase === 'dropped' ? <>
        <Txt v="body">{t('The meeting stopped without being ended. Did it end, or did the connection drop?')}</Txt>
        <Button title={t('It ended: finalize the recording')} disabled={ending || command.isPending} onPress={() => void onEnd()} />
        <Button kind="soft" title={t('The connection dropped: resume')} disabled={ending || command.isPending || joining} onPress={() => command.mutate({ action: 'restart_meeting', payload: { id: meeting.id } }, { onSuccess: onRejoin })} />
      </> : null}
    </Screen>
  );
  if (phase === 'removed') return (
    <Screen title={meeting.title}><Empty icon="user-x" title={t('You were removed from the meeting')} /><Button title={t('Back to the meetings')} onPress={onLeave} /></Screen>
  );
  if (phase === 'ended') return (
    <Screen title={meeting.title}><Empty icon="circle-check" title={t('The meeting has ended')} text={t('The recording is being prepared. It will appear here when it is ready.')} /><Button title={t('Back to the meetings')} disabled={ending} onPress={onLeave} /></Screen>
  );

  const guests = tiles.filter((x) => x.guest);
  const focused = focus ? tiles.find((x) => tileKey(x) === focus) : undefined;
  const full = !!focused;
  const shown = focused ? [focused] : pinned && tiles.find((x) => x.identity === pinned) ? tiles.filter((x) => x.identity === pinned)
    : speakerMode ? [...tiles].sort((a, b) => Number(b.speaking) - Number(a.speaking)).slice(0, 1) : tiles;
  const edge = full && bare;
  const padTop = edge ? 0 : insets.top;
  const padBottom = edge ? 0 : insets.bottom;
  const banner = host && guests.length ? 64 : 0;
  const areaH = height - padTop - padBottom - (bare ? 0 : headH + barH) - banner - (bare && !edge ? 8 : 0);
  const toggleFull = (x: Tile) => {
    if (full && focus === tileKey(x)) { setFocus(''); setBare(false); } else { setFocus(tileKey(x)); setBare(true); }
  };
  const cols = land ? Math.max(1, Math.min(shown.length, 3)) : shown.length <= 2 ? 1 : 2;
  const rows = Math.ceil(shown.length / cols);
  const tileH = Math.max(land ? 100 : 150, (areaH - (rows - 1) * 8) / Math.min(rows, 3));
  // As on the website: while someone shares a screen, the shared screens fill the stage
  // and the people sit in a strip (under the screen upright, at the side when sideways).
  const screens = tiles.filter((x) => x.screen);
  const stage = !focused && !(pinned && tiles.some((x) => x.identity === pinned)) && !speakerMode && screens.length > 0;
  const crowd = tiles.filter((x) => !x.screen);
  const stripH = land ? 0 : crowd.length ? 104 : 0;
  const stripW = land && crowd.length ? 150 : 0;
  const stageH = areaH - (stripH ? stripH + 8 : 0);
  const screenH = land ? stageH : (stageH - (screens.length - 1) * 8) / screens.length;
  const tileOf = (item: Tile, h: number) => <TileView tile={item} height={h} pinned={pinned === item.identity} onTap={() => setBare(!bare)} onFull={() => toggleFull(item)} full={full} bare={bare} host={host} meetingId={meeting.id} creatorId={meeting.created_by} front={front} />;
  const sidePad = Math.max(10, insets.left, insets.right);
  return (
    <View style={{ flex: 1, backgroundColor: edge ? '#000' : '#140F10', paddingTop: padTop, paddingBottom: padBottom }}>
      <StatusBar hidden={bare} style="light" />
      {bare ? null : <HRow style={{ paddingHorizontal: Math.max(14, insets.left, insets.right), height: headH, gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Txt v="bodyBold" color="#fff" lines={1}>{meeting.title}</Txt>
          {phase === 'reconnecting' ? <Txt v="xs" color="#fff">{t('Reconnecting…')}</Txt> : (
            <>
              <HRow gap={5}><Icon name="circle" size={9} color={meeting.recording_status === 'failed' ? '#9CA3AF' : '#EF4444'} /><Txt v="xs" color="rgba(255,255,255,0.8)">{t(meeting.recording_status === 'failed' ? 'Recording failed' : 'Recording')}</Txt>{phase === 'connecting' ? <Txt v="xs" color="rgba(255,255,255,0.8)"> · {t('Connecting…')}</Txt> : null}</HRow>
              {access.silent ? <HRow gap={5}><Icon name="eye-off" size={11} color="#fff" /><Txt v="xs" color="#fff">{t('Silent: nobody sees you')}</Txt></HRow> : null}
            </>
          )}
        </View>
        {!access.silent ? <Pressable accessibilityLabel={t('Background blur')} onPress={actions.toggleBlur} disabled={!ready} style={{ padding: 8, borderRadius: 14, backgroundColor: blur && camera ? '#2563EB' : 'rgba(255,255,255,0.12)' }}><Icon name="wand-sparkles" size={18} color="#fff" /></Pressable> : null}
        <Pressable accessibilityLabel={t('Speaker view')} onPress={actions.toggleSpeakerMode} style={{ padding: 8, borderRadius: 14, backgroundColor: speakerMode ? '#2563EB' : 'rgba(255,255,255,0.12)' }}><Icon name="volume-2" size={18} color="#fff" /></Pressable>
        <Pressable accessibilityLabel={t('Chat')} onPress={() => setChatOpen(true)} style={{ padding: 8, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)' }}>
          <Icon name="message-square" size={18} color="#fff" />
          {unread > 0 ? <View style={{ position: 'absolute', top: -4, end: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#E00505', alignItems: 'center', justifyContent: 'center' }}><Txt v="xs" color="#fff">{unread}</Txt></View> : null}
        </Pressable>
      </HRow>}
      {host && guests.length ? (
        <HRow style={{ marginHorizontal: 12, marginBottom: 8, padding: 10, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)', gap: 10 }}>
          <Icon name="door-open" size={18} color="#fff" />
          <Txt v="small" color="#fff" style={{ flex: 1 }} lines={1}>{t('In the waiting room')}: {guests.map((g) => g.name).join('، ')}</Txt>
          {guests.map((g) => <Button key={g.identity} small title={t('Admit')} onPress={() => void meetingControl(meeting.id, 'admit', g.identity).then(() => toast(t('Admitted'))).catch((e) => toast(errorText(e)))} />)}
        </HRow>
      ) : null}
      {stage ? (
        <View style={{ flex: 1, flexDirection: land ? 'row' : 'column', gap: 8, paddingHorizontal: sidePad, paddingTop: bare ? 8 : 0 }}>
          <View style={{ flex: 1, flexDirection: land ? 'row' : 'column', gap: 8 }}>
            {screens.map((x) => <View key={tileKey(x)} style={{ flex: 1 }}>{tileOf(x, screenH)}</View>)}
          </View>
          {crowd.length ? (
            <ScrollView horizontal={!land} accessibilityLabel={t('People in the meeting')} style={land ? { width: stripW, flexGrow: 0 } : { height: stripH, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }} showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
              {crowd.map((x) => <View key={tileKey(x)} style={land ? { width: stripW } : { width: 132 }}>{tileOf(x, land ? 96 : stripH)}</View>)}
            </ScrollView>
          ) : null}
        </View>
      ) : <FlatList key={cols} style={{ flex: 1 }} data={shown} numColumns={cols} keyExtractor={tileKey} contentContainerStyle={{ paddingHorizontal: edge ? 0 : sidePad, paddingTop: bare && !edge ? 8 : 0, gap: 8 }} columnWrapperStyle={cols > 1 ? { gap: 8 } : undefined}
        renderItem={({ item }) => <View style={{ flex: 1 }}>{tileOf(item, shown.length === 1 ? areaH : tileH)}</View>} />}
      {Platform.OS === 'ios' && !access.silent ? <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none"><ScreenCapturePickerView ref={pickerRef} /></View> : null}
      {/* The hint floats above the controls so the buttons never move. */}
      {!access.silent && !bare && tiles.find((x) => x.self)?.speaking ? <View pointerEvents="none" style={{ position: 'absolute', start: 0, end: 0, bottom: insets.bottom + barH + 4, alignItems: 'center' }}>
        <View style={{ backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}><Txt v="xs" color="#fff">{t('You are speaking')}</Txt></View>
      </View> : null}
      {bare ? null : access.silent ? <HRow style={{ justifyContent: 'center', height: barH }}>
        <RoundButton icon="log-out" danger label={t('Leave the meeting')} onPress={onLeave} />
      </HRow> : <HRow style={{ justifyContent: 'space-evenly', height: barH, paddingHorizontal: Math.max(8, insets.left, insets.right) }}>
        <RoundButton icon={mic ? 'mic' : 'mic-off'} off={!mic} disabled={!ready} label={t(mic ? 'Mute' : 'Unmute')} onPress={() => void actions.toggleMic()} />
        <RoundButton icon={camera ? 'video' : 'video-off'} off={!camera} disabled={!ready} label={t(camera ? 'Camera off' : 'Camera on')} onPress={() => void actions.toggleCamera()} />
        {camera ? <RoundButton icon="switch-camera" disabled={!ready} label={t('Switch camera')} onPress={actions.flip} /> : null}
        <RoundButton icon={sharing ? 'screen-share-off' : 'monitor-up'} on={sharing} disabled={!ready} label={t(sharing ? 'Stop sharing' : 'Share the screen')} onPress={() => void toggleScreen()} />
        <RoundButton icon="hand" on={hand} disabled={!ready} label={t(hand ? 'Hand raised' : 'Raise hand')} onPress={actions.toggleHand} />
        {/* One button keeps the row on narrow phones: the creator's asks "end for everyone" or "leave". */}
        {creator ? <RoundButton icon="phone-off" danger disabled={ending} label={t('End the meeting')} onPress={() => setAskEnd(true)} />
          : <RoundButton icon="log-out" danger disabled={ending} label={t('Leave the meeting')} onPress={onLeave} />}
      </HRow>}
      <Sheet visible={askEnd} onClose={() => setAskEnd(false)} title={t('End the meeting')}>
        <Button title={t('End the meeting for everyone')} disabled={ending} onPress={() => { setAskEnd(false); void onEnd(); }} />
        <Button kind="soft" title={t('Leave the meeting')} disabled={ending} onPress={() => { setAskEnd(false); onLeave(); }} />
        <Button kind="ghost" title={t('Cancel')} onPress={() => setAskEnd(false)} />
      </Sheet>
      <Sheet visible={chatVisible} onClose={() => setChatOpen(false)} title={t('Chat')}>
        {!messages.length ? <Txt v="small">{t('No messages yet.')}</Txt> : messages.map((m, i) => (
          <View key={`${m.at}-${i}`} style={{ gap: 2 }}><Txt v="small" style={{ fontFamily: font.bold }}>{m.name || people?.find((x) => x.id === m.profileId)?.full_name || t('Guest')}</Txt><Txt v="body" selectable>{m.body}</Txt></View>
        ))}
        {access.silent ? null : <HRow gap={8}>
          <TextInput value={chatText} onChangeText={setChatText} maxLength={1000} placeholder={t('Write a message')} style={{ flex: 1, minHeight: 44, borderRadius: 22, paddingHorizontal: 14, backgroundColor: c.cardAlt, color: c.ink, fontFamily: font.medium, ...dirStyle(chatText) }} placeholderTextColor={c.inkFaint} />
          <Button title={t('Send')} disabled={!ready || !chatText.trim()} onPress={() => { void actions.sendChat(chatText); setChatText(''); }} />
        </HRow>}
      </Sheet>
    </View>
  );
}
