import { useEffect, useRef, useState } from 'react';
import { FlatList, NativeModules, Platform, Pressable, ScrollView, View, findNodeHandle, useWindowDimensions } from 'react-native';
import { router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VideoTrack } from '@livekit/react-native';
import { ScreenCapturePickerView } from '@livekit/react-native-webrtc';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { clockText } from '../../portal/lib/meetings';
import { useSession } from '../../state/session';
import { OverCall } from '../../ui/AppModal';
import { Sheet } from '../../ui/Overlays';
import { Button, Icon, Row, Txt } from '../../ui/primitives';
import type { ChatUnread } from '../chats/api';
import { PeoplePicker, useChatPeople } from '../chats/parts';
import { PersonAvatar } from '../team/parts';
import { callName, MAX_PEOPLE } from './api';
import { useCalls, type ActiveCall, type CallTile } from './callStore';
import { useOpenChat } from './openChat';

/** The call itself. Minimise goes back to the app with a bar on top; the call keeps going. */
export function CallScreen() {
  const a = useCalls((s) => s.active);
  const gone = !a;
  useEffect(() => {
    if (gone) { if (router.canGoBack()) router.back(); else router.replace('/(tabs)' as Href); }
  }, [gone]);
  return a ? <OverCall.Provider value><CallView a={a} /></OverCall.Provider> : <View style={{ flex: 1, backgroundColor: '#140F10' }} />;
}

function CallView({ a }: { a: ActiveCall }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const me = useSession((s) => s.profile?.id) ?? '';
  const actions = useCalls.getState();
  const picker = useRef(null);
  const [adding, setAdding] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const chat = useOpenChat();
  // Read by the chats tab; here only the number for this call's chat is shown.
  const unread = useQuery<ChatUnread>({ queryKey: ['hug-chat', me, 'unread'], enabled: false }).data;
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  const name = a.call ? callName(a.call, me) : a.label;
  const ready = a.phase === 'in' || a.phase === 'ringing' || a.phase === 'reconnecting';
  const status = a.phase === 'ended' ? a.endText || t('Call ended')
    : a.phase === 'failed' ? a.failure || t('The connection stopped')
      : a.phase === 'reconnecting' || a.peerAway ? t('Reconnecting…')
        : a.phase === 'in' && a.connectedAt ? clockText(Math.floor((now - a.connectedAt) / 1000))
          : a.outgoing && a.call?.status !== 'live' ? t(a.rangFor && a.rangFor === a.call?.id ? 'calls.ringing' : 'Calling…') : t('Connecting…');
  const self = a.tiles.find((x) => x.self);
  const others = a.tiles.filter((x) => !x.self);
  const screens = a.tiles.filter((x) => x.screen);
  const group = !!a.call?.is_group || others.length > 1;
  const minimise = () => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)' as Href); };
  const share = () => actions.toggleScreen(async () => {
    if (Platform.OS !== 'ios') return;
    const tag = findNodeHandle(picker.current);
    if (tag != null) await NativeModules.LKRNScreenCapturePickerViewManager.show(tag);
  });

  const headH = 70, barH = 232;
  const stageH = height - insets.top - insets.bottom - headH - barH - (a.call?.recorded ? 36 : 0) - (a.weak ? 36 : 0);
  const members = a.call?.members.filter((m) => m.user_id !== me) ?? [];
  const waiting = !others.length;
  // One other person: their chat opens at once. More people: choose one first.
  const openChat = () => {
    if (members.length > 1) { setChoosing(true); return; }
    if (a.call?.chat_id && !a.call.is_group) chat.open(a.call.chat_id);
    else if (members[0]) void chat.withPerson(members[0].user_id);
  };
  const newMessage = !!a.call?.chat_id && !!unread?.chats[a.call.chat_id];

  let stage;
  if (screens.length) {
    stage = <View style={{ flex: 1, gap: 8 }}>
      {screens.map((x) => <TileView key={x.identity + ':s'} tile={x} height={(stageH - 112) / screens.length} screen front={a.front} />)}
      <ScrollView horizontal contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0, height: 104 }}>
        {a.tiles.map((x) => <View key={x.identity} style={{ width: 120 }}><TileView tile={x} height={104} front={a.front} /></View>)}
      </ScrollView>
    </View>;
  } else if (waiting) {
    // Nobody else yet: the people being called, with my camera small when it is on.
    stage = <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <Row style={{ justifyContent: 'center' }}>
        {(members.length ? members : [{ user_id: 'x', full_name: name, avatar_path: null }]).slice(0, 4).map((m, i) => <View key={m.user_id} style={{ marginStart: i ? -18 : 0, borderRadius: 999, borderWidth: 3, borderColor: '#140F10' }}><PersonAvatar person={{ full_name: m.full_name, avatar_path: m.avatar_path }} size={members.length > 1 ? 84 : 128} /></View>)}
      </Row>
      {self?.camera ? <View style={{ position: 'absolute', end: 0, bottom: 0, width: 110 }}><TileView tile={self} height={150} front={a.front} /></View> : null}
    </View>;
  } else if (!group) {
    const peer = others[0];
    stage = <View style={{ flex: 1 }}>
      <TileView tile={peer} height={stageH} big front={a.front} />
      {self && self.camera ? <View style={{ position: 'absolute', end: 12, top: 12, width: 104 }}><TileView tile={self} height={150} front={a.front} /></View> : null}
    </View>;
  } else {
    const cols = a.tiles.length <= 2 ? 1 : 2;
    const rows = Math.ceil(a.tiles.length / cols);
    const h = Math.max(140, (stageH - (rows - 1) * 8) / Math.min(rows, 3));
    stage = <FlatList key={cols} data={a.tiles} numColumns={cols} keyExtractor={(x) => x.identity} contentContainerStyle={{ gap: 8 }} columnWrapperStyle={cols > 1 ? { gap: 8 } : undefined}
      renderItem={({ item }) => <View style={{ flex: 1 }}><TileView tile={item} height={h} front={a.front} /></View>} />;
  }

  const inCall = new Set(a.call?.members.filter((m) => m.state === 'joined' || m.state === 'ringing').map((m) => m.user_id) ?? []);
  return (
    <View style={{ flex: 1, backgroundColor: '#140F10', paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <StatusBar style="light" />
      <Row gap={10} style={{ height: headH, paddingHorizontal: 14 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Minimise')} onPress={minimise} hitSlop={8} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chevron-down" size={22} color="#fff" />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          <Txt v="h3" color="#fff" lines={1}>{name}</Txt>
          <Txt v="small" color="rgba(255,255,255,0.8)" lines={1} style={{ fontVariant: ['tabular-nums'] }}>{status}</Txt>
        </View>
        {group ? <Txt v="small" color="rgba(255,255,255,0.8)">{others.length + 1}</Txt> : null}
        {a.camera ? <Pressable accessibilityRole="button" accessibilityLabel={t('Switch camera')} disabled={!ready} onPress={actions.flip} hitSlop={8} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center', opacity: ready ? 1 : 0.4 }}>
          <Icon name="switch-camera" size={20} color="#fff" />
        </Pressable> : null}
      </Row>
      {/* Shown to everybody while anybody records. It never says who. */}
      {a.call?.recorded ? <Row gap={6} style={{ height: 30, marginHorizontal: 14, marginBottom: 6, borderRadius: 10, backgroundColor: 'rgba(224,5,5,0.3)', paddingHorizontal: 10 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' }} /><Txt v="small" color="#fff">{t('This call is recorded')}</Txt>
      </Row> : null}
      {a.weak ? <Row gap={6} style={{ height: 30, marginHorizontal: 14, marginBottom: 6, borderRadius: 10, backgroundColor: 'rgba(245,158,11,0.3)', paddingHorizontal: 10 }}>
        <Icon name="wifi-low" size={14} color="#fff" /><Txt v="small" color="#fff">{t('Weak connection. Voice comes first.')}</Txt>
      </Row> : null}
      <View style={{ flex: 1, paddingHorizontal: 12 }}>{stage}</View>
      {Platform.OS === 'ios' ? <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none"><ScreenCapturePickerView ref={picker} /></View> : null}
      {a.phase === 'failed' ? (
        <View style={{ height: barH, paddingHorizontal: 20, gap: 10, justifyContent: 'center' }}>
          <Button icon="rotate-cw" title={t('Retry')} onPress={() => void actions.rejoin()} disabled={!a.call} />
          <Button kind="ghost" title={t('End call')} onPress={actions.hangup} />
        </View>
      ) : a.phase === 'ended' ? <View style={{ height: barH }} /> : (
        <View style={{ height: barH, justifyContent: 'center', gap: 14, paddingHorizontal: Math.max(10, width > 420 ? 30 : 10) }}>
          <Row gap={2} style={{ justifyContent: 'space-evenly', alignItems: 'flex-start' }}>
            <Round small icon="message-circle" disabled={!members.length} label={t('calls.chat')} dot={newMessage} onPress={openChat} />
            <Round small icon={a.sharing ? 'screen-share-off' : 'monitor-up'} on={a.sharing} disabled={!ready} label={t(a.sharing ? 'Stop sharing' : 'Share the screen')} onPress={() => void share()} />
            <Round small icon="user-plus" disabled={!a.call || inCall.size + 1 >= MAX_PEOPLE} label={t('Add people')} onPress={() => setAdding(true)} />
            <Round small icon="circle-dot" on={a.recording} disabled={!a.room || a.recordBusy} label={t(a.recording ? 'Stop recording' : 'Record the call')} onPress={() => void actions.toggleRecord()} red={a.recording} />
            <Round small icon="gauge" on={a.saveData} disabled={!ready} label={t('Save data')} onPress={actions.toggleSaveData} />
          </Row>
          <Row gap={2} style={{ justifyContent: 'space-evenly', alignItems: 'flex-start' }}>
            <Round icon={a.mic ? 'mic' : 'mic-off'} off={!a.mic} label={t(a.mic ? 'calls.micOn' : 'calls.micOff')} hint={t(a.mic ? 'Mute' : 'Unmute')} onPress={() => void actions.toggleMic()} />
            <Round icon="volume-2" on={a.speaker} label={t(a.speaker ? 'calls.speakerOn' : 'calls.speakerOff')} hint={t(a.speaker ? 'Phone earpiece' : 'Speaker')} onPress={() => void actions.toggleSpeaker()} />
            <Round icon={a.camera ? 'video' : 'video-off'} on={a.camera} disabled={!ready} label={t(a.camera ? 'Camera off' : 'Camera on')} onPress={() => void actions.toggleCamera()} />
            <Round icon="phone-off" danger label={t('End call')} onPress={actions.hangup} />
          </Row>
        </View>
      )}
      <Sheet visible={choosing} onClose={() => setChoosing(false)} title={t('calls.whoseChat')}>
        {members.map((m) => (
          <Pressable key={m.user_id} accessibilityRole="button" onPress={() => { setChoosing(false); void chat.withPerson(m.user_id); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
            <PersonAvatar person={{ full_name: m.full_name, avatar_path: m.avatar_path }} size={44} />
            <Txt v="bodyBold" style={{ flex: 1 }} lines={1}>{m.full_name}</Txt>
            <Icon name="message-circle" size={20} />
          </Pressable>
        ))}
        {a.call?.is_group && a.call.chat_id ? <Button kind="soft" icon="users" title={t('calls.groupChat')} onPress={() => { setChoosing(false); chat.open(a.call!.chat_id!); }} /> : null}
      </Sheet>
      {adding ? <AddPeople me={me} taken={inCall} onClose={() => setAdding(false)} onAdd={(ids) => { setAdding(false); void actions.add(ids); }} /> : null}
    </View>
  );
}

function AddPeople({ me, taken, onClose, onAdd }: { me: string; taken: Set<string>; onClose: () => void; onAdd: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const people = useChatPeople(me).filter((p) => !taken.has(p.user_id));
  const [ids, setIds] = useState<string[]>([]);
  const room = Math.max(0, MAX_PEOPLE - 1 - taken.size);
  return (
    <Sheet visible onClose={onClose} title={t('Add people')}
      footer={<Button title={t('Add people')} disabled={!ids.length} onPress={() => onAdd(ids)} />}>
      <PeoplePicker people={people} ids={ids} onChange={(next) => setIds(next.slice(0, room))} />
    </Sheet>
  );
}

function TileView({ tile, height, big, screen, front }: { tile: CallTile; height: number; big?: boolean; screen?: boolean; front: boolean }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.profile);
  const pub = screen ? tile.screenPub : tile.video;
  const show = !!pub?.track && (screen ? tile.screen : tile.camera);
  const avatar = tile.avatar || (tile.self ? me?.avatar_path : null) || null;
  const name = tile.name || (tile.self ? me?.full_name : '') || '';
  return (
    <View style={{ height, borderRadius: 20, overflow: 'hidden', backgroundColor: '#2A2224', borderWidth: tile.speaking && !big ? 2.5 : 0, borderColor: '#22C55E' }}>
      {show ? <VideoTrack trackRef={{ participant: tile.participant, publication: pub!, source: pub!.source }} style={{ flex: 1 }} objectFit={screen ? 'contain' : 'cover'} mirror={tile.self && front && !screen} />
        : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><PersonAvatar person={{ full_name: name, avatar_path: avatar }} size={Math.min(big ? 140 : 84, height / 2.4)} /></View>}
      <View style={{ position: 'absolute', bottom: 8, start: 8, end: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, flexShrink: 1 }}>
          <Txt v="xs" color="#fff" lines={1}>{name}{tile.self ? ` (${t('You')})` : ''}</Txt>
        </View>
        {tile.muted ? <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, padding: 4 }}><Icon name="mic-off" size={13} color="#fff" /></View> : null}
      </View>
    </View>
  );
}

/** White means on; a white button with a red icon means the microphone is closed. */
function Round({ icon, onPress, off, on, danger, red, label, hint, disabled, small, dot }: { dot?: boolean; icon: string; onPress: () => void; off?: boolean; on?: boolean; danger?: boolean; red?: boolean; label: string; hint?: string; disabled?: boolean; small?: boolean }) {
  const size = small ? 46 : 66;
  const solid = danger || red;
  return (
    <View style={{ alignItems: 'center', gap: 5, flex: 1, minWidth: 0 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={hint ?? label} accessibilityState={{ selected: !!on, disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={4}
        style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.4 : pressed ? 0.75 : 1, alignItems: 'center', justifyContent: 'center', backgroundColor: solid ? '#E00505' : on || off ? '#fff' : 'rgba(255,255,255,0.18)' })}>
        <Icon name={icon} size={small ? 20 : 29} color={solid ? '#fff' : off ? '#E00505' : on ? '#1B1416' : '#fff'} />
        {dot ? <View style={{ position: 'absolute', top: 1, end: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: '#E00505', borderWidth: 2, borderColor: '#140F10' }} /> : null}
      </Pressable>
      <Txt v="xs" color={small ? 'rgba(255,255,255,0.75)' : '#fff'} lines={2} center>{label}</Txt>
    </View>
  );
}
