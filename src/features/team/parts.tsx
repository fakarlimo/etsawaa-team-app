import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { dirStyle } from '../../ui/textDir';
import { Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { AppModal } from '../../ui/AppModal';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as Haptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, supabase, useCommand, useTeamDirectory } from '../../portal/lib/api';
import { dateText, type Row } from '../../portal/lib/domain';
import { useProfilePhoto } from '../../portal/lib/media-store';
import { BUCKET, photoUrls, useTeam, videoUrls } from '../../portal/features/team/team-api';
import { useAwayToday } from '../staff/SuspendedToggle';
import { StoryTap, useStoryState } from '../chats/storyRing';
import { commentSegments, LEGACY_REACTIONS, mentionedIds, reactionMeta, summarizeReactions, type Reaction, type ReactionRow } from '../../portal/lib/team';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Avatar, Button, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { SearchField } from '../../ui/controls';
import { Popup, Sheet, toast } from '../../ui/Overlays';

export type MediaItem = { id: string; storage_path: string; url?: string; width: number; height: number; uploaded_by?: string; created_at?: string; me?: boolean; media_type?: 'photo' | 'video'; duration_seconds?: number | null; poster_path?: string | null; poster_url?: string | null; event_id?: string; event_title?: string };
export type TeamComment = { id: string; author_id: string; full_name: string; avatar_path?: string | null; body: string; created_at: string; mentions: Array<{ id: string; full_name: string }> };

/** `story`: the person's id, to show their story ring and open their stories on tap (WhatsApp style). */
export function PersonAvatar({ person, size = 40, ring, story }: { person?: { full_name?: string; avatar_path?: string | null }; size?: number; ring?: string; story?: string | null }) {
  const { c } = useTheme();
  const uri = useProfilePhoto(person?.avatar_path);
  const state = useStoryState(story);
  const photo = <Avatar uri={uri} name={person?.full_name} size={size} ring={state === 'new' ? c.brand : state === 'seen' ? c.inkFaint : ring} />;
  return story ? <StoryTap personId={story} name={person?.full_name}>{photo}</StoryTap> : photo;
}

/** Signed links for team photos/posters/videos, cached. */
export function useMediaUrls(paths: string[], video = false) {
  const key = [...new Set(paths.filter(Boolean))].sort();
  return useQuery({ queryKey: ['team-media-urls', video, key], enabled: key.length > 0, staleTime: 50 * 60_000, queryFn: () => (video ? videoUrls(key) : photoUrls(key)) }).data ?? {};
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export function MediaGrid({ items, onOpen, columns = 3, owner }: { items: MediaItem[]; onOpen: (id: string) => void; columns?: number; owner?: (m: MediaItem) => React.ReactNode }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const size = (width - 32 - (columns - 1) * 4) / columns;
  const urls = useMediaUrls(items.filter((p) => (p.media_type ?? 'photo') === 'photo' && !p.url).map((p) => p.storage_path));
  const posters = useMediaUrls(items.map((p) => p.poster_path ?? '').filter(Boolean));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {items.map((m) => {
        const uri = m.media_type === 'video' ? m.poster_url || (m.poster_path ? posters[m.poster_path] : '') : m.url || urls[m.storage_path];
        return (
          <View key={m.id} style={{ width: size }}>
            <Pressable onPress={() => onOpen(m.id)} style={{ width: size, height: size, borderRadius: 10, overflow: 'hidden', backgroundColor: c.cardAlt }}>
              {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={120} /> : null}
              {m.media_type === 'video' ? <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}><View style={{ backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 20, padding: 8 }}><Icon name="play" size={20} color="#fff" /></View>
                {m.duration_seconds ? <Text style={{ position: 'absolute', bottom: 4, end: 6, color: '#fff', fontFamily: font.bold, fontSize: 11 }}>{clock(m.duration_seconds)}</Text> : null}</View> : null}
              {m.me ? <View style={{ position: 'absolute', top: 4, start: 4, backgroundColor: c.ok, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 }}><Text style={{ color: '#fff', fontFamily: font.bold, fontSize: 10 }}>{t('You')}</Text></View> : null}
            </Pressable>
            {owner?.(m)}
          </View>
        );
      })}
    </View>
  );
}

/** One reaction per person; tap = like (again removes), long press = the five. */
export function ReactionBar({ kind, itemId, reactions, mine, onChanged, dark }: { kind: 'photo' | 'announcement'; itemId: string; reactions: ReactionRow[]; mine: Reaction | null; onChanged: () => void; dark?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState(false);
  const fg = dark ? '#fff' : c.ink;
  const react = (v: Reaction) => { setOpen(false); void Haptics.selectionAsync(); void rpc('team_react', { p_kind: kind, p_id: itemId, p_reaction: v }).then(onChanged).catch((e) => toast(errorText(e))); };
  const sum = summarizeReactions(reactions);
  return (
    <View style={{ gap: 6 }}>
      <HRow gap={10}>
        <Pressable onPress={() => react(mine ?? 'like')} onLongPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: mine ? c.brandSoft : dark ? 'rgba(255,255,255,0.12)' : c.cardAlt }}>
          <Icon name={mine ? reactionMeta[mine].Icon : 'thumbs-up'} size={18} color={mine ? c.brand : fg} />
          <Txt v="small" color={mine ? c.brand : fg} style={{ fontFamily: font.bold }}>{t(mine ? reactionMeta[mine].label : 'Like')}</Txt>
        </Pressable>
        {reactions.length ? <Pressable onPress={() => setWho(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {sum.top.slice(0, 3).map(([r]) => <Icon key={r} name={reactionMeta[r].Icon} size={16} color={fg} />)}<Txt v="small" color={fg}>{reactions.length}</Txt>
        </Pressable> : null}
      </HRow>
      {open ? <HRow gap={8} style={{ backgroundColor: c.card, borderRadius: 24, padding: 8, alignSelf: 'flex-start' }}>
        {LEGACY_REACTIONS.map((r) => <Pressable key={r} accessibilityLabel={t(reactionMeta[r].label)} onPress={() => react(r)} style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: mine === r ? c.brandSoft : c.cardAlt }}><Icon name={reactionMeta[r].Icon} size={22} color={c.ink} /></Pressable>)}
      </HRow> : null}
      <Sheet visible={who} onClose={() => setWho(false)} title={t('Reactions')}>
        {reactions.map((r) => <HRow key={r.profile_id}><Icon name={reactionMeta[r.reaction as Reaction]?.Icon ?? 'thumbs-up'} size={18} color={c.brand} /><Txt v="body" style={{ flex: 1 }}>{r.full_name}</Txt></HRow>)}
      </Sheet>
    </View>
  );
}

export function CommentList({ comments, onChange }: { comments: TeamComment[]; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const command = useCommand();
  return (
    <View style={{ gap: 10 }}>
      {comments.map((cm) => (
        <HRow key={cm.id} gap={8} style={{ alignItems: 'flex-start' }}>
          <PersonAvatar person={cm} size={34} story={cm.author_id} />
          <View style={{ flex: 1, backgroundColor: c.cardAlt, borderRadius: 14, padding: 10, gap: 2 }}>
            <HRow style={{ justifyContent: 'space-between' }}><Txt v="small" style={{ fontFamily: font.bold }}>{cm.full_name}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(cm.created_at, i18n.language, true)}</Txt></HRow>
            <Text selectable style={{ fontFamily: font.medium, color: c.ink, fontSize: 14, lineHeight: 20 }}>
              {commentSegments(cm.body, cm.mentions).map((s, i) => (s.id ? <Text key={i} style={{ color: c.blue, fontFamily: font.bold }} onPress={() => router.push(`/people/${s.id}` as Href)}>{s.text}</Text> : s.text))}
            </Text>
            {cm.author_id === profile?.id || profile?.role === 'administrator' ? <Pressable onPress={() => command.mutate({ action: 'team_comment_delete', payload: { p_id: cm.id } }, { onSuccess: onChange })}><Txt v="xs" color={c.brand}>{t('Delete')}</Txt></Pressable> : null}
          </View>
        </HRow>
      ))}
    </View>
  );
}
export function CommentBox({ kind, itemId, onSaved, dark }: { kind: 'photo' | 'announcement'; itemId: string; onSaved: () => void; dark?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const command = useCommand();
  const people = useTeamDirectory().data ?? [];
  const awayToday = useAwayToday();
  const [value, setValue] = useState('');
  const [picked, setPicked] = useState<Row[]>([]);
  const q = value.match(/@([^@\n]{0,40})$/)?.[1];
  const options = q !== undefined ? people.filter((p) => !awayToday(p) && String(p.full_name).toLowerCase().includes(q.toLowerCase())).slice(0, 5) : [];
  const send = () => {
    const body = value.trim();
    if (!body || body.length > 1000) return;
    command.mutate({ action: 'team_comment_add', payload: { p_kind: kind, p_id: itemId, p_body: body, p_mentions: mentionedIds(body, picked.map((p) => ({ id: p.id, name: p.full_name }))) } },
      { onSuccess: () => { setValue(''); setPicked([]); onSaved(); }, onError: (e) => toast(errorText(e)) });
  };
  return (
    <View style={{ gap: 6 }}>
      {options.length ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>{options.map((p) => <Pressable key={p.id} onPress={() => { setValue(value.slice(0, value.lastIndexOf('@')) + '@' + p.full_name + ' '); setPicked([...picked, p]); }} style={{ backgroundColor: c.blueSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 }}><Txt v="small" color={c.blue}>{p.full_name}</Txt></Pressable>)}</HRow> : null}
      <HRow gap={8}>
        <TextInput value={value} onChangeText={setValue} placeholder={t('Write a comment')} placeholderTextColor={dark ? 'rgba(255,255,255,0.6)' : c.inkFaint} multiline maxLength={1000}
          style={{ flex: 1, minHeight: 44, maxHeight: 110, borderRadius: 22, backgroundColor: dark ? 'rgba(255,255,255,0.12)' : c.cardAlt, paddingHorizontal: 14, paddingVertical: 10, color: dark ? '#fff' : c.ink, fontFamily: font.medium, ...dirStyle(value) }} />
        <Pressable disabled={!value.trim() || command.isPending} onPress={send} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.red, alignItems: 'center', justifyContent: 'center', opacity: value.trim() ? 1 : 0.5 }}><Icon name="send" size={18} color="#fff" /></Pressable>
      </HRow>
    </View>
  );
}

function ViewerVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} nativeControls contentFit="contain" />;
}

/** Full screen photo / video with who is in it, reactions and comments. Swipe or arrows to move. */
export function PhotoView({ photoId, photos, onClose, onMove, onChanged }: { photoId: string; photos: MediaItem[]; onClose: () => void; onMove: (by: number) => void; onChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const photo = photos.find((p) => p.id === photoId);
  const index = photos.findIndex((p) => p.id === photoId);
  const item = useTeam<Row>('team_item', { p_kind: 'photo', p_id: photoId }, !!photoId);
  const tags = (item.data?.people ?? []) as Row[];
  const people = useTeamDirectory().data ?? [];
  const awayToday = useAwayToday();
  const [tagging, setTagging] = useState(false);
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState(false);
  const cache = useQueryClient();
  useEffect(() => { if (photoId) void rpc('team_photos_seen', { p_photos: [photoId] }).catch(() => {}); }, [photoId]);
  const urlQ = useQuery({ queryKey: ['team-media-one', photo?.storage_path, photo?.media_type], enabled: !!photo && !photo.url, staleTime: 50 * 60_000,
    queryFn: async () => (photo!.media_type === 'video' ? (await videoUrls([photo!.storage_path]))[photo!.storage_path] : (await photoUrls([photo!.storage_path]))[photo!.storage_path]) || '' });
  const url = photo?.url || urlQ.data || '';
  const uploader = useQuery({ queryKey: ['team-profile', item.data?.photo?.uploaded_by], enabled: !!item.data?.photo?.uploaded_by, queryFn: () => rpc<Row | null>('team_profile', { p_id: item.data!.photo.uploaded_by }) }).data;
  if (!photo) return null;
  const reload = () => { void item.refetch(); onChanged(); };
  const meTagged = !!profile && tags.some((p) => p.id === profile.id);
  const canDelete = photo.uploaded_by === profile?.id || item.data?.photo?.uploaded_by === profile?.id || profile?.role === 'administrator';
  const run = async (fn: () => Promise<unknown>, done?: string) => { try { await fn(); if (done) toast(t(done)); reload(); } catch (e) { toast(errorText(e)); } };
  const download = async () => {
    if (!url) return;
    try {
      const f = new File(Paths.cache, `team-${photo.id}.${photo.media_type === 'video' ? 'mp4' : 'jpg'}`);
      if (!f.exists) { const res = await fetch(url); f.create({ overwrite: true }); f.write(new Uint8Array(await res.arrayBuffer())); }
      await Sharing.shareAsync(f.uri);
    } catch (e) { toast(errorText(e)); }
  };
  return (
    <AppModal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
        <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <HRow style={{ paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: 8 }}>
          <Pressable hitSlop={10} onPress={onClose}><Icon name="x" size={26} color="#fff" /></Pressable>
          <Txt v="small" color="#fff" style={{ flex: 1 }} center>{index + 1} / {photos.length}</Txt>
          <Pressable hitSlop={10} onPress={() => void download()}><Icon name="download" size={22} color="#fff" /></Pressable>
        </HRow>
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 20 }} keyboardShouldPersistTaps="handled">
          <View style={{ width: '100%', aspectRatio: photo.width && photo.height ? Math.max(0.6, photo.width / photo.height) : 1, backgroundColor: '#111' }}>
            {photo.media_type === 'video' ? (url ? <ViewerVideo uri={url} /> : null) : url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} contentFit="contain" /> : null}
            {photos.length > 1 ? <>
              <Pressable onPress={() => onMove(i18n.dir() === 'rtl' ? 1 : -1)} style={{ position: 'absolute', start: 6, top: '45%', backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 18, padding: 6 }}><Icon name={i18n.dir() === 'rtl' ? 'chevron-right' : 'chevron-left'} size={22} color="#fff" /></Pressable>
              <Pressable onPress={() => onMove(i18n.dir() === 'rtl' ? -1 : 1)} style={{ position: 'absolute', end: 6, top: '45%', backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 18, padding: 6 }}><Icon name={i18n.dir() === 'rtl' ? 'chevron-left' : 'chevron-right'} size={22} color="#fff" /></Pressable>
            </> : null}
          </View>
          <View style={{ padding: 14, gap: 12 }}>
            {item.data?.photo?.event_title ? <Pressable onPress={() => { onClose(); router.push(`/posts/${item.data!.photo.event_id}` as Href); }}><Txt v="h3" color="#fff">{item.data.photo.event_title}</Txt></Pressable> : null}
            {uploader ? <Pressable onPress={() => { onClose(); router.push(`/people/${uploader.id}` as Href); }}><HRow gap={8}><PersonAvatar person={uploader} size={30} /><Txt v="small" color="rgba(255,255,255,0.85)">{t('Uploader')}: {uploader.full_name}{item.data?.photo?.created_at ? ` · ${t('Uploaded {{when}}', { when: dateText(item.data.photo.created_at, i18n.language) })}` : ''}</Txt></HRow></Pressable> : null}
            <ReactionBar kind="photo" itemId={photoId} reactions={(item.data?.reactions ?? []) as ReactionRow[]} mine={(item.data?.mine ?? null) as Reaction | null} onChanged={() => void item.refetch()} dark />
            <Txt v="bodyBold" color="#fff">{t('Who is in the photo')}</Txt>
            {tags.length ? <HRow gap={8} style={{ flexWrap: 'wrap' }}>{tags.map((p) => (
              <Pressable key={p.id} onPress={() => { onClose(); router.push(`/people/${p.id}` as Href); }} onLongPress={() => void run(() => rpc('team_photo_untag', { p_photo: photoId, p_profile: p.id }))}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 14, paddingEnd: 10, padding: 3 }}>
                <PersonAvatar person={p} size={26} story={p.id} /><Txt v="small" color="#fff">{p.full_name}</Txt>
              </Pressable>
            ))}</HRow> : <Txt v="small" color="rgba(255,255,255,0.7)">{t('No one is tagged yet')}</Txt>}
            <HRow gap={8} style={{ flexWrap: 'wrap' }}>
              <Button small kind="soft" icon={meTagged ? 'user-minus' : 'user-check'} title={t(meTagged ? 'Remove me from the photo' : 'I am in the photo')} onPress={() => void run(() => rpc(meTagged ? 'team_photo_untag' : 'team_photo_tag', { p_photo: photoId, p_profile: profile!.id }))} />
              <Button small kind="soft" icon="user-plus" title={t('Tag a colleague')} onPress={() => setTagging(true)} />
              {meTagged ? <Button small kind="soft" icon="eye-off" title={t('Hide from my profile')} onPress={() => void run(() => rpc('team_photo_hide', { p_photo: photoId, p_hidden: true }), 'Hidden from your profile')} /> : null}
              {canDelete ? <Button small kind="ghost" icon="trash" title={t('Delete photo')} onPress={() => setConfirm(true)} /> : null}
            </HRow>
            <Txt v="xs" color="rgba(255,255,255,0.6)">{t('Anyone in a photo sees it on their profile and can hide it at any time.')}</Txt>
            <CommentList comments={(item.data?.comments ?? []) as TeamComment[]} onChange={() => void item.refetch()} />
            <CommentBox kind="photo" itemId={photoId} onSaved={() => void item.refetch()} dark />
          </View>
        </ScrollView>
      </View>
      <Sheet visible={tagging} onClose={() => setTagging(false)} title={t('Tag a colleague')}>
        <SearchField value={q} onChange={setQ} placeholder={t('Search colleagues')} />
        {people.filter((p) => !tags.some((x) => x.id === p.id) && !awayToday(p) && String(p.full_name).toLowerCase().includes(q.toLowerCase())).slice(0, 30).map((p) => (
          <Pressable key={p.id} onPress={() => { setTagging(false); void run(() => rpc('team_photo_tag', { p_photo: photoId, p_profile: p.id })); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 }}>
            <PersonAvatar person={p} size={36} /><Txt v="body">{p.full_name}</Txt>
          </Pressable>
        ))}
      </Sheet>
      <Popup visible={confirm} onClose={() => setConfirm(false)}>
        <Txt v="h2">{t('Delete photo')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setConfirm(false)} />
          <Button title={t('Delete')} style={{ flex: 1 }} onPress={async () => {
            setConfirm(false);
            try {
              const path = await rpc<string>('team_photo_delete', { p_id: photoId });
              if (path) await supabase.storage.from(photo.media_type === 'video' ? 'team-videos' : BUCKET).remove([path]);
              void cache.invalidateQueries(); onChanged(); onClose(); toast(t('Saved successfully'));
            } catch (e) { toast(errorText(e)); }
          }} /></HRow>
      </Popup>
    </AppModal>
  );
}
