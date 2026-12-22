import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTeamDirectory } from '../../portal/lib/api';
import { sortStaff } from '../../portal/lib/staff-order';
import { useProfilePhoto } from '../../portal/lib/media-store';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Avatar, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { SearchField } from '../../ui/controls';
import { Popup } from '../../ui/Overlays';
import { chatFileUri, type Bucket, type ChatPerson, type ChatSummary } from './api';
import type { ChatMedia } from './crypto';
import { SuspendedToggle, useStaffPicker } from '../staff/SuspendedToggle';
import { StoryTap, useStoryState } from './storyRing';

export function useChatPeople(me: string): ChatPerson[] {
  const dir = useTeamDirectory().data ?? [];
  return sortStaff(dir.filter((p) => p.id !== me)).map((p) => ({ user_id: String(p.id), full_name: String(p.full_name), avatar_path: p.avatar_path, staff_number: p.staff_number }));
}

/** `story`: the person's id, to show their story ring and open their stories on tap. */
export function ChatAvatar({ person, ring, size = 46, story }: { person?: Pick<ChatPerson, 'full_name' | 'avatar_path'>; ring?: boolean; size?: number; story?: string | null }) {
  const { c } = useTheme();
  const uri = useProfilePhoto(person?.avatar_path);
  const state = useStoryState(story);
  const photo = <Avatar uri={uri} name={person?.full_name} size={size} ring={ring || state === 'new' ? c.brand : state === 'seen' ? c.inkFaint : undefined} />;
  return story ? <StoryTap personId={story} name={person?.full_name}>{photo}</StoryTap> : photo;
}

/** A decrypted chat file in the cache (or a plain chat file for group photos). */
export function useChatFile(bucket: Bucket, path?: string | null, media?: ChatMedia, enabled = true) {
  return useQuery({ queryKey: ['chat-file', bucket, path], enabled: !!path && enabled, staleTime: Infinity, gcTime: 10 * 60_000, queryFn: () => chatFileUri(bucket, path!, media) });
}

export function ChatRoomAvatar({ room, me, ring, size = 46 }: { room: ChatSummary; me: string; ring?: boolean; size?: number }) {
  const { c } = useTheme();
  const photo = useChatFile('chat-photos', room.kind === 'direct' ? null : room.photo_path);
  if (room.kind === 'direct') { const other = room.roster.find((p) => p.user_id !== me); return <ChatAvatar person={other} ring={ring} size={size} story={other?.user_id} />; }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: c.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
      {photo.data ? <Image source={{ uri: photo.data }} style={{ width: '100%', height: '100%' }} /> : <Icon name="users" size={size * 0.45} color={c.blue} />}
    </View>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Voice message like WhatsApp: play/pause, a waveform that fills as it plays, and a dot you can
 * press and drag along the waveform to any moment (or tap a spot to jump there). Speed 1x/1.5x/2x.
 */
function VoiceBubble({ media, own }: { media: ChatMedia; own: boolean }) {
  const { c } = useTheme();
  const [want, setWant] = useState(false);
  const file = useChatFile('chat-media', media.path, media, want);
  const player = useAudioPlayer(file.data ?? null, { updateInterval: 100 });
  const st = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState(1);
  const [scrub, setScrub] = useState<number | null>(null);
  const pending = useRef<number | null>(null);
  const width = useRef(1);
  useEffect(() => {
    if (!file.data || !want) return;
    const total = media.duration ?? player.duration ?? 0;
    if (pending.current != null && total) { void player.seekTo(pending.current * total); pending.current = null; }
    player.play();
  }, [file.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { player.setPlaybackRate(speed); }, [speed, player]);
  const peaks = media.peaks?.length ? media.peaks : Array.from({ length: 40 }, () => 0.15);
  const total = media.duration ?? st.duration ?? 0;
  const played = scrub ?? (total ? Math.min(1, st.currentTime / total) : 0);
  const tint = own ? '#fff' : c.brand;
  const rest = own ? 'rgba(255,255,255,0.4)' : c.inkFaint;
  const seekTo = (ratio: number) => {
    const r = Math.max(0, Math.min(1, ratio));
    setScrub(null);
    if (!file.data) { pending.current = r; setWant(true); return; }
    if (total) void player.seekTo(r * total);
    if (!st.playing) player.play();
  };
  const move = (x: number) => setScrub(Math.max(0, Math.min(1, x / width.current)));
  // Callbacks run on the JS thread (runOnJS(true)), so they can read the measured width.
  const pan = Gesture.Pan().runOnJS(true).minDistance(0).activateAfterLongPress(120)
    .onStart((e) => { void Haptics.selectionAsync(); move(e.x); })
    .onUpdate((e) => move(e.x))
    .onEnd((e) => seekTo(e.x / Math.max(1, width.current)));
  const tap = Gesture.Tap().runOnJS(true).onEnd((e) => seekTo(e.x / Math.max(1, width.current)));
  const bars = peaks.slice(0, 48);
  const shown = scrub != null ? scrub * total : st.playing || st.currentTime ? st.currentTime : total;
  return (
    <HRow gap={8} style={{ minWidth: 230 }}>
      <Pressable hitSlop={6} onPress={() => { if (!want) setWant(true); else if (st.playing) player.pause(); else { if (st.didJustFinish) void player.seekTo(0); player.play(); } }}
        style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: own ? 'rgba(255,255,255,0.22)' : c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={file.isFetching ? 'loader' : st.playing ? 'pause' : 'play'} size={19} color={tint} />
      </Pressable>
      <View style={{ flex: 1, gap: 3 }}>
        <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
          <View collapsable={false} onLayout={(e) => { width.current = e.nativeEvent.layout.width; }} style={{ height: 30, justifyContent: 'center', direction: 'ltr' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', height: 26, gap: 1.5 }}>
              {bars.map((n, i) => <View key={i} style={{ flex: 1, height: `${Math.max(14, n * 100)}%`, borderRadius: 2, backgroundColor: (i + 0.5) / bars.length <= played ? tint : rest }} />)}
            </View>
            <View pointerEvents="none" style={{ position: 'absolute', left: `${played * 100}%`, marginLeft: scrub != null ? -8 : -6, width: scrub != null ? 16 : 12, height: scrub != null ? 16 : 12, borderRadius: 8, backgroundColor: tint, borderWidth: 2, borderColor: own ? c.red : c.card }} />
          </View>
        </GestureDetector>
        <Txt v="xs" color={own ? 'rgba(255,255,255,0.85)' : c.inkMuted}>{clock(shown)}</Txt>
      </View>
      <Pressable onPress={() => setSpeed(speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1)} style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 10, backgroundColor: own ? 'rgba(255,255,255,0.22)' : c.cardAlt }}>
        <Txt v="xs" color={tint} style={{ fontFamily: font.bold }}>{speed}x</Txt>
      </Pressable>
    </HRow>
  );
}

function ImageTile({ media, single }: { media: ChatMedia; single: boolean }) {
  const { c } = useTheme();
  const file = useChatFile('chat-media', media.path, media);
  const [open, setOpen] = useState(false);
  const ratio = media.width && media.height ? media.width / media.height : 1;
  const w = single ? 230 : 112;
  return (
    <>
      <Pressable onPress={() => setOpen(true)}>
        <Image source={{ uri: file.data ?? media.thumb }} placeholder={media.thumb ? { uri: media.thumb } : undefined} style={{ width: w, height: single ? Math.min(300, w / ratio) : 112, borderRadius: 14, backgroundColor: c.cardAlt }} contentFit="cover" transition={150} />
      </Pressable>
      <Popup visible={open} onClose={() => setOpen(false)}>
        <Image source={{ uri: file.data ?? media.thumb }} style={{ width: '100%', aspectRatio: ratio }} contentFit="contain" />
        <HRow style={{ justifyContent: 'center' }}>
          {file.data ? <Pressable onPress={() => void Sharing.shareAsync(file.data!)} style={{ padding: 10 }}><Icon name="share-2" size={22} color={c.blue} /></Pressable> : null}
          <Pressable onPress={() => setOpen(false)} style={{ padding: 10 }}><Icon name="x" size={22} color={c.ink} /></Pressable>
        </HRow>
      </Popup>
    </>
  );
}

function VideoTile({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={{ width: 240, height: 180, borderRadius: 14 }} nativeControls contentFit="contain" />;
}

function FileTile({ media, video, own }: { media: ChatMedia; video: boolean; own: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [want, setWant] = useState(false);
  const file = useChatFile('chat-media', media.path, media, want);
  useEffect(() => { if (file.data && !video) void Sharing.shareAsync(file.data, { mimeType: media.mime }); }, [file.data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (video && file.data) return <VideoTile uri={file.data} />;
  const tint = own ? '#fff' : c.ink;
  return (
    <Pressable onPress={() => (file.data ? void Sharing.shareAsync(file.data, { mimeType: media.mime }) : setWant(true))} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 8, borderRadius: 12, backgroundColor: own ? 'rgba(255,255,255,0.15)' : c.cardAlt, minWidth: 200 }}>
      <Icon name={video ? 'play-circle' : 'file-text'} size={24} color={tint} />
      <View style={{ flex: 1 }}>
        <Txt v="small" color={tint} lines={1} style={{ fontFamily: font.bold }}>{media.name || t(video ? 'Open media' : 'Download file')}</Txt>
        <Txt v="xs" color={own ? 'rgba(255,255,255,0.8)' : c.inkMuted}>{file.isError ? t('Encrypted message could not be opened') : file.isFetching ? t('Loading') : `${(media.size / 1024 / 1024).toFixed(1)} MB`}</Txt>
      </View>
    </Pressable>
  );
}

export function MessageMedia({ media, voice, own }: { media: ChatMedia | ChatMedia[]; voice: boolean; own: boolean }) {
  const all = Array.isArray(media) ? media : [media];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, maxWidth: 240 }}>
      {all.map((m) => voice ? <VoiceBubble key={m.path} media={m} own={own} />
        : m.mime.startsWith('image/') ? <ImageTile key={m.path} media={m} single={all.length === 1} />
          : <FileTile key={m.path} media={m} video={m.mime.startsWith('video/')} own={own} />)}
    </View>
  );
}

export function PeoplePicker({ people, ids, onChange, single }: { people: ChatPerson[]; ids: string[]; onChange: (ids: string[]) => void; single?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [q, setQ] = useState('');
  // Suspended colleagues are hidden until "Show suspended" is pressed; chosen people stay.
  const picker = useStaffPicker(people, ids, (p) => p.user_id);
  const options = picker.people.filter((p) => p.full_name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())).slice(0, 40);
  return (
    <View style={{ gap: 8 }}>
      {ids.length && !single ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {people.filter((p) => ids.includes(p.user_id)).map((p) => (
            <Pressable key={p.user_id} onPress={() => onChange(ids.filter((x) => x !== p.user_id))} style={{ flexDirection: 'row', gap: 4, alignItems: 'center', backgroundColor: c.brandSoft, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Txt v="small" color={c.brand}>{p.full_name}</Txt><Icon name="x" size={14} color={c.brand} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <SearchField value={q} onChange={setQ} placeholder={t('Search colleagues')} />
      <SuspendedToggle count={picker.count} show={picker.show} onToggle={picker.onToggle} />
      {options.map((p) => {
        const on = ids.includes(p.user_id);
        return (
          <Pressable key={p.user_id} onPress={() => onChange(single ? [p.user_id] : on ? ids.filter((x) => x !== p.user_id) : [...ids, p.user_id])}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 14, backgroundColor: on ? c.brandSoft : 'transparent' }}>
            <ChatAvatar person={p} size={40} />
            <Txt v="body" style={{ flex: 1 }}>{p.full_name}</Txt>
            <Icon name={on ? 'circle-check' : 'user-round-plus'} size={20} color={on ? c.brand : c.inkMuted} />
          </Pressable>
        );
      })}
    </View>
  );
}
