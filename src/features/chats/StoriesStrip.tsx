import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { dirStyle } from '../../ui/textDir';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { AppModal } from '../../ui/AppModal';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { useVideoPlayer, VideoView } from 'expo-video';
import { randomUUID } from 'expo-crypto';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useRows } from '../../portal/lib/api';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Note } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { audienceChoices, chatDirect, chatError, chatPersonal, chatPrivacy, chatStories, chatStoryCreate, chatStoryView, chatStoryViewers, sendChatDraft, stillLive, sweepStories, uploadChatBytes, type Story } from './api';
import { useChatIdentity } from './live';
import { useStoryOpen } from './storyRing';
import { ChatAvatar, PeoplePicker, useChatFile, useChatPeople } from './parts';

const COLORS = { red: '#C81E1E', blue: '#1D4ED8', green: '#15803D', amber: '#B45309', ink: '#1F1A1B' } as const;
type Tone = keyof typeof COLORS;

export function useChatStories(user: string) {
  const q = useQuery({ queryKey: ['hug-chat', user, 'stories'], enabled: !!user, queryFn: chatStories, refetchInterval: 30_000 });
  return (q.data ?? []).filter(stillLive);
}

/** The one story viewer for profile photos anywhere in the app (see storyRing.tsx). */
export function StoryHost() {
  const me = useSession((s) => s.profile?.id ?? '');
  const author = useStoryOpen((s) => s.author);
  const close = useStoryOpen((s) => s.close);
  const stories = useChatStories(me);
  if (!me || !author) return null;
  const list = stories.filter((s) => s.author_id === author);
  if (!list.length) return null;
  const first = list.find((s) => !s.seen) ?? list[0];
  return <StoryViewer key={author} me={me} list={list} initial={first.id} onClose={close} />;
}

/** Small stories row (Home and chats): your story first, then colleagues with new stories ringed. */
export function StoriesStrip() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const me = profile?.id ?? '';
  const stories = useChatStories(me);
  const [make, setMake] = useState(false);
  const [view, setView] = useState<{ author: string; id?: string }>();
  const [menu, setMenu] = useState<Story>();
  const [showMuted, setShowMuted] = useState(false);
  useEffect(() => { if (me) sweepStories(); }, [me]);
  const people = Array.from(new Map(stories.filter((s) => s.author_id !== me).map((s) => [s.author_id, s])).values());
  const mine = stories.find((s) => s.author_id === me);
  const open = (author: string) => { const g = stories.filter((s) => s.author_id === author); const first = g.find((s) => !s.seen) ?? g[0]; if (first) setView({ author, id: first.id }); };
  if (!me) return null;
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 2, paddingVertical: 4 }}>
        <Pressable onPress={() => (mine ? open(me) : setMake(true))} onLongPress={() => setMake(true)} style={{ alignItems: 'center', gap: 4, width: 62 }}>
          <View>
            <ChatAvatar person={{ full_name: profile?.full_name ?? '', avatar_path: profile?.avatar_path }} ring={!!mine} size={54} />
            <Pressable onPress={() => setMake(true)} hitSlop={6} style={{ position: 'absolute', bottom: -2, end: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: c.brand, borderWidth: 2, borderColor: c.card, alignItems: 'center', justifyContent: 'center' }}><Icon name="plus" size={12} color="#fff" /></Pressable>
          </View>
          <Txt v="xs" lines={1}>{t('Your story')}</Txt>
        </Pressable>
        {people.filter((s) => !s.muted || showMuted).map((s) => (
          <Pressable key={s.author_id} onPress={() => open(s.author_id)} onLongPress={() => setMenu(s)} style={{ alignItems: 'center', gap: 4, width: 62, opacity: s.muted ? 0.55 : 1 }}>
            <ChatAvatar person={s} ring={stories.some((x) => x.author_id === s.author_id && !x.seen)} size={54} />
            <Txt v="xs" lines={1}>{s.full_name.split(/\s+/)[0]}</Txt>
          </Pressable>
        ))}
        {people.some((s) => s.muted) ? <Pressable onPress={() => setShowMuted(!showMuted)} style={{ alignItems: 'center', justifyContent: 'center', width: 44 }}><Icon name="bell-off" size={20} color={showMuted ? c.brand : c.inkMuted} /></Pressable> : null}
      </ScrollView>
      {make ? <StoryComposer me={me} onClose={() => setMake(false)} /> : null}
      {view ? <StoryViewer key={view.author} me={me} list={stories.filter((s) => s.author_id === view.author)} initial={view.id} onClose={() => setView(undefined)} /> : null}
      <Popup visible={!!menu} onClose={() => setMenu(undefined)}>
        <Txt v="h3">{menu?.full_name}</Txt>
        <Button kind="ghost" icon="bell-off" title={t(menu?.muted ? "Unmute this person's stories" : "Mute this person's stories")} onPress={async () => {
          try { await chatPersonal(menu!.author_id, 'mute_story', !menu!.muted); setMenu(undefined); } catch (e) { toast(t(chatError(e))); }
        }} />
        <Button kind="ghost" icon="user-round" title={t('Open profile')} onPress={() => { const id = menu!.author_id; setMenu(undefined); router.push(`/people/${id}` as Href); }} />
      </Popup>
    </View>
  );
}

function StoryComposer({ me, onClose }: { me: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const businesses = useRows('business_records').data ?? [];
  const people = useChatPeople(me);
  const privacy = useQuery({ queryKey: ['hug-chat', me, 'privacy'], queryFn: () => chatPrivacy(me) });
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ uri: string; mime: string; video: boolean }>();
  const [tone, setTone] = useState<Tone>('red');
  const [merchant, setMerchant] = useState('');
  const [audience, setAudience] = useState<string>('');
  const [ids, setIds] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const chosen = ids ?? (audience === 'only' ? privacy.data?.settings.story_only : privacy.data?.settings.story_except) ?? [];
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 1 });
    if (r.canceled) return;
    const a = r.assets[0];
    if (a.type === 'video') { setFile({ uri: a.uri, mime: a.mimeType ?? 'video/mp4', video: true }); return; }
    const scale = Math.min(1, 1600 / Math.max(a.width, a.height));
    const ctx = ImageManipulator.manipulate(a.uri);
    if (scale < 1) ctx.resize({ width: Math.round(a.width * scale), height: Math.round(a.height * scale) });
    const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: 0.8 });
    setFile({ uri: img.uri, mime: 'image/webp', video: false });
  };
  const post = async () => {
    if ((!file && !text.trim()) || busy) return;
    setBusy(true); setFailure('');
    const id = randomUUID();
    try {
      const path = file ? `${me}/${id}/${randomUUID()}` : null;
      if (file && path) await uploadChatBytes('story-media', path, await new File(file.uri).bytes(), file.mime);
      await chatStoryCreate({
        id, kind: file ? (file.video ? 'video' : 'image') : 'text', text: file ? null : text.trim(), background: file ? null : tone, media_path: path, media_mime: file?.mime ?? null,
        merchant_id: merchant || null, audience: audience || null, ...(audience === 'only' || audience === 'except' ? { audience_people: chosen } : {}),
      });
      sweepStories(); toast(t('Story posted')); onClose();
    } catch (e) { setFailure(chatError(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={onClose} title={t('New story')} footer={<Button icon="send" title={t(busy ? 'Sending…' : 'Post story')} style={{ flex: 1 }} disabled={busy || (!file && !text.trim())} onPress={() => void post()} />}>
      <HRow><Button kind={!file ? 'primary' : 'soft'} icon="type" title={t('Text story')} style={{ flex: 1 }} onPress={() => setFile(undefined)} /><Button kind={file ? 'primary' : 'soft'} icon="image-plus" title={t('Photo or video')} style={{ flex: 1 }} onPress={() => void pick()} /></HRow>
      <View style={{ height: 260, borderRadius: 22, overflow: 'hidden', backgroundColor: file ? '#000' : COLORS[tone], alignItems: 'center', justifyContent: 'center' }}>
        {file ? (file.video ? <Txt v="h3" color="#fff">{t('Open media')}</Txt> : <Image source={{ uri: file.uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" />)
          : <TextInput value={text} onChangeText={setText} placeholder={t('Write a story')} placeholderTextColor="rgba(255,255,255,0.7)" multiline maxLength={1500} style={{ color: '#fff', fontFamily: font.heavy, fontSize: 22, textAlign: 'center', padding: 20, width: '100%' }} />}
      </View>
      {!file ? <HRow style={{ justifyContent: 'center' }}>{(Object.keys(COLORS) as Tone[]).map((k) => <Pressable key={k} onPress={() => setTone(k)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: COLORS[k], borderWidth: tone === k ? 3 : 0, borderColor: c.ink }} />)}</HRow> : null}
      <Picker label={t('Story audience')} value={audience} onChange={(v) => { setAudience(v); setIds(undefined); }} options={[{ value: '', label: t('Use privacy setting') }, ...audienceChoices.map(([v, l]) => ({ value: v, label: t(l) }))]} />
      {audience === 'except' || audience === 'only' ? <PeoplePicker people={people} ids={chosen} onChange={setIds} /> : null}
      <Picker label={t('Optional merchant link')} value={merchant} onChange={setMerchant} options={[{ value: '', label: '—' }, ...businesses.filter((b) => b.kind === 'merchant' && !b.archived).map((b) => ({ value: b.id, label: b.name }))]} />
      <Txt v="small" color={c.inkMuted}>{t('This story expires after 24 hours.')}</Txt>
      {failure ? <Note tone="red" icon="circle-alert">{t(failure)}</Note> : null}
    </Sheet>
  );
}

function StoryVideo({ uri, paused, onDuration }: { uri: string; paused: boolean; onDuration: (s: number) => void }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; p.play(); });
  useEffect(() => { if (paused) player.pause(); else player.play(); }, [paused, player]);
  useEffect(() => { const sub = player.addListener('sourceLoad', (e) => onDuration(e.duration)); return () => sub.remove(); }, [player, onDuration]);
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls={false} />;
}

function StoryViewer({ me, list, initial, onClose }: { me: string; list: Story[]; initial?: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const identity = useChatIdentity(me);
  const [id, setId] = useState(initial);
  const [paused, setPaused] = useState(false);
  const [viewers, setViewers] = useState(false);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const duration = useRef(7000);
  const index = list.findIndex((s) => s.id === id);
  const current = list[index] && stillLive(list[index]) ? list[index] : undefined;
  const media = useChatFile('story-media', current?.media_path);
  const eye = useQuery({ queryKey: ['hug-chat', me, 'stories', 'viewers', id], enabled: !!current && current.author_id === me && viewers, queryFn: () => chatStoryViewers(id!) });
  const people = useChatPeople(me);
  const move = (d: number) => { const next = list[index + d]; if (!next) { if (d > 0) onClose(); return; } setViewers(false); setPaused(false); setReply(''); setId(next.id); setProgress(0); duration.current = 7000; };
  useEffect(() => { if (!current) onClose(); else void chatStoryView(current.id).catch(() => {}); }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!current || paused || viewers || (current.kind !== 'text' && !media.data && !media.isError)) return;
    const tick = setInterval(() => setProgress((p) => Math.min(1, p + 50 / duration.current)), 50);
    return () => clearInterval(tick);
  }, [current?.id, current?.kind, media.data, media.isError, paused, viewers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (progress >= 1) move(1); }, [progress]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!current) return null;
  const send = async () => {
    if (!reply.trim() || busy) return;
    setBusy(true);
    try {
      const room = await chatDirect(current.author_id);
      const payload = { story: { id: current.id, author: current.author_id }, reply_preview: current.text?.slice(0, 160) || t('Story reply'), text: reply.trim() };
      if (identity.key) await sendChatDraft(me, { room, id: randomUUID(), payload, kind: 'story_reply' });
      onClose(); router.push(`/chats/${room}` as Href);
    } catch (e) { toast(t(chatError(e))); } finally { setBusy(false); }
  };
  const rtl = i18n.dir() === 'rtl';
  return (
    <AppModal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
        <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#000' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 10, gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>{list.map((s, i) => <View key={s.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' }}><View style={{ height: 3, width: `${(i < index ? 1 : i === index ? progress : 0) * 100}%`, backgroundColor: '#fff' }} /></View>)}</View>
          <HRow gap={10}>
            <ChatAvatar person={current} size={36} />
            <View style={{ flex: 1 }}><Txt v="bodyBold" color="#fff">{current.full_name}</Txt><Txt v="xs" color="rgba(255,255,255,0.75)">{new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(current.created_at))}</Txt></View>
            <Pressable hitSlop={10} onPress={onClose}><Icon name="x" size={26} color="#fff" /></Pressable>
          </HRow>
        </View>
        <Pressable style={{ flex: 1, backgroundColor: current.kind === 'text' ? COLORS[(current.background as Tone) ?? 'ink'] ?? COLORS.ink : '#000', alignItems: 'center', justifyContent: 'center', marginTop: 10 }}
          onPressIn={() => setPaused(true)} onPressOut={() => setPaused(false)}
          onPress={(e) => { const right = e.nativeEvent.locationX > width / 2; move(right !== rtl ? 1 : -1); }}>
          {current.kind === 'text' ? <Txt v="h2" color="#fff" center style={{ padding: 24 }}>{current.text}</Txt>
            : current.kind === 'video' ? (media.data ? <StoryVideo uri={media.data} paused={paused || viewers} onDuration={(s) => { duration.current = (s || 7) * 1000; }} /> : null)
              : media.data ? <Image source={{ uri: media.data }} style={{ width: '100%', height: '100%' }} contentFit="contain" /> : null}
        </Pressable>
        <View style={{ padding: 12, paddingBottom: insets.bottom + 12, gap: 10 }}>
          {current.merchant_id ? <Button kind="soft" icon="link-2" title={t('Merchant')} onPress={() => { onClose(); router.push(`/merchants/${current.merchant_id}` as Href); }} /> : null}
          {current.author_id === me ? <>
            <Button kind="soft" icon="eye" title={t('Story viewers')} onPress={() => setViewers(!viewers)} />
            {viewers ? <View style={{ backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, padding: 10, gap: 6 }}>{eye.data?.length ? eye.data.map((r) => <Txt key={r.viewer_id} v="body" color="#fff">{people.find((p) => p.user_id === r.viewer_id)?.full_name}</Txt>) : <Txt v="small" color="#fff">{t('No viewers yet')}</Txt>}</View> : null}
          </> : (
            <HRow gap={8}>
              <TextInput value={reply} onChangeText={setReply} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} placeholder={t('Reply to story')} placeholderTextColor="rgba(255,255,255,0.6)" maxLength={4000}
                style={{ flex: 1, height: 46, borderRadius: 23, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', paddingHorizontal: 16, color: '#fff', fontFamily: font.medium, ...dirStyle(reply) }} />
              <Pressable disabled={!reply.trim() || busy} onPress={() => void send()} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#D3121B', alignItems: 'center', justifyContent: 'center', opacity: reply.trim() ? 1 : 0.5 }}><Icon name="send" size={20} color="#fff" /></Pressable>
            </HRow>
          )}
        </View>
      </KeyboardAvoidingView>
    </AppModal>
  );
}
