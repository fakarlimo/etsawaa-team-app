import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as DocumentPicker from 'expo-document-picker';
import { randomUUID } from 'expo-crypto';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, supabase } from '../../portal/lib/api';
import { dateText, type Row } from '../../portal/lib/domain';
import { uploadFile } from '../../portal/lib/media-store';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, Empty, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Field, Note } from '../../ui/controls';
import { Popup, toast } from '../../ui/Overlays';

const VOICE = 'voice-notes';
const PHOTOS = 'merchant-photos';
const MAX_SECONDS = 600;
const MAX_BYTES = 10 * 1024 * 1024;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* ---------------- voice notes ---------------- */
export function VoiceNotes({ businessId, people, userId, isAdmin }: { businessId: string; people: Row[]; userId?: string; isAdmin: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const qc = useQueryClient();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [draft, setDraft] = useState<{ uri: string; seconds: number; mime: string; name: string } | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Row | null>(null);
  const q = useQuery({
    queryKey: ['voice-notes', businessId],
    queryFn: async () => {
      const { data, error } = await supabase.from('business_voice_notes').select('*').eq('business_id', businessId).order('created_at', { ascending: false });
      if (error) throw error;
      const notes = (data ?? []) as Row[];
      if (!notes.length) return [] as Row[];
      const play = await supabase.storage.from(VOICE).createSignedUrls(notes.map((n) => n.storage_path), 3600);
      return notes.map((n, i): Row => ({ ...n, play_url: play.data?.[i]?.signedUrl }));
    },
  });
  const start = async () => {
    const p = await requestRecordingPermissionsAsync();
    if (!p.granted) { toast(t('merchants.micDenied')); return; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  };
  const stop = async () => {
    const secs = Math.round((state.durationMillis ?? 0) / 1000);
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    if (recorder.uri) setDraft({ uri: recorder.uri, seconds: Math.max(1, secs), mime: 'audio/mp4', name: 'voice.m4a' });
  };
  if (state.isRecording && (state.durationMillis ?? 0) / 1000 >= MAX_SECONDS) void stop();
  const pickFile = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
    if (r.canceled) return;
    const a = r.assets[0];
    if ((a.size ?? 0) > MAX_BYTES) { toast(t('merchants.voiceTooBig')); return; }
    setDraft({ uri: a.uri, seconds: 0, mime: a.mimeType ?? 'audio/mpeg', name: a.name });
  };
  const save = async () => {
    if (!draft || !userId) return;
    setBusy(true);
    try {
      const ext = draft.mime.includes('mp4') || draft.mime.includes('m4a') || draft.mime.includes('aac') ? 'm4a' : draft.mime.includes('ogg') ? 'ogg' : draft.mime.includes('mpeg') ? 'mp3' : draft.mime.includes('wav') ? 'wav' : 'webm';
      const path = `${businessId}/${userId}/${randomUUID()}.${ext}`;
      await uploadFile(VOICE, path, draft.uri, draft.mime);
      await rpc('add_voice_note', { p_business: businessId, p_path: path, p_duration: draft.seconds, p_comment: comment.trim() || null });
      toast(t('Voice note saved')); setDraft(null); setComment('');
      await qc.invalidateQueries({ queryKey: ['voice-notes', businessId] });
      await qc.invalidateQueries({ queryKey: ['rows', 'business_list_meta'] });
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  const remove = async (n: Row) => {
    try {
      const path = await rpc<string>('delete_voice_note', { p_id: n.id });
      await supabase.storage.from(VOICE).remove([String(path)]);
      toast(t('Voice note deleted'));
      await qc.invalidateQueries({ queryKey: ['voice-notes', businessId] });
    } catch (e) { toast(errorText(e)); }
  };
  const nameOf = (id: string) => people.find((p) => p.id === id)?.full_name || t('Administrator');
  return (
    <View style={{ gap: 10 }}>
      <Card>
        {state.isRecording ? (
          <HRow>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.brand }} />
            <Txt v="h3" style={{ flex: 1 }}>{clock((state.durationMillis ?? 0) / 1000)} / {clock(MAX_SECONDS)}</Txt>
            <Button icon="square" title={t('merchants.stop')} onPress={() => void stop()} />
          </HRow>
        ) : draft ? (
          <View style={{ gap: 10 }}>
            <Player uri={draft.uri} seconds={draft.seconds} />
            <Field label={t('Comment')} value={comment} onChangeText={setComment} multiline />
            <HRow><Button kind="ghost" title={t('Delete')} onPress={() => setDraft(null)} /><Button title={t(busy ? 'Saving…' : 'Save')} style={{ flex: 1 }} disabled={busy} onPress={() => void save()} /></HRow>
          </View>
        ) : (
          <HRow>
            <Button icon="mic" title={t('merchants.record')} style={{ flex: 1 }} onPress={() => void start()} />
            <Button kind="ghost" icon="upload" title={t('merchants.uploadAudio')} onPress={() => void pickFile()} />
          </HRow>
        )}
        <Txt v="xs" color={c.inkMuted}>{t('merchants.voiceRule')}</Txt>
      </Card>
      {(q.data ?? []).map((n) => (
        <Card key={n.id}>
          <HRow style={{ justifyContent: 'space-between' }}>
            <Txt v="small" style={{ fontFamily: font.bold }}>{nameOf(n.author_id)}</Txt>
            <Txt v="xs" color={c.inkMuted}>{dateText(n.created_at, i18n.language, true)}</Txt>
          </HRow>
          {n.play_url ? <Player uri={n.play_url} seconds={n.duration_seconds} /> : null}
          {n.comment ? <Txt v="small">{n.comment}</Txt> : null}
          {isAdmin ? <Button small kind="ghost" icon="trash" title={t('Delete')} onPress={() => setDel(n)} /> : null}
        </Card>
      ))}
      {!q.isLoading && !(q.data ?? []).length ? <Empty icon="mic" title={t('merchants.noVoice')} /> : null}
      <Popup visible={!!del} onClose={() => setDel(null)}>
        <Txt v="h2">{t('Delete voice note')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('The recording and its comment will be deleted for everyone.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDel(null)} /><Button title={t('Delete')} style={{ flex: 1 }} onPress={() => { const n = del!; setDel(null); void remove(n); }} /></HRow>
      </Popup>
    </View>
  );
}

export function Player({ uri, seconds }: { uri: string; seconds?: number }) {
  const { c } = useTheme();
  const player = useAudioPlayer(uri, { updateInterval: 250 });
  const st = useAudioPlayerStatus(player);
  const total = st.duration || seconds || 0;
  const pct = total ? Math.min(100, (st.currentTime / total) * 100) : 0;
  return (
    <HRow gap={10}>
      <Pressable onPress={() => { if (st.playing) player.pause(); else { if (st.didJustFinish || (total && st.currentTime >= total - 0.2)) void player.seekTo(0); player.play(); } }}
        style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.hero, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={st.playing ? 'pause' : 'play'} size={18} color="#fff" />
      </Pressable>
      <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.cardAlt, overflow: 'hidden' }}><View style={{ width: `${pct}%`, height: '100%', backgroundColor: c.brand }} /></View>
      <Txt v="xs" color={c.inkMuted}>{clock(st.playing ? st.currentTime : total)}</Txt>
    </HRow>
  );
}

/* ---------------- photo posts ---------------- */
type Draft = { id: string; uri: string; width: number; height: number; size: number; caption: string };
export function PhotoPosts({ businessId, people, userId, isAdmin }: { businessId: string; people: Row[]; userId?: string; isAdmin: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<string | null>(null);
  const [del, setDel] = useState<{ post: Row; photo?: Row } | null>(null);
  const q = useQuery({
    queryKey: ['photo-posts', businessId], staleTime: 30 * 60_000,
    queryFn: async () => {
      const posts = await rpc<Row[]>('list_photo_posts', { p_business: businessId });
      const paths = posts.flatMap((p) => p.photos.map((f: Row) => f.storage_path));
      const urls = paths.length ? await supabase.storage.from(PHOTOS).createSignedUrls(paths, 3600) : { data: [] };
      const map = new Map((urls.data ?? []).map((u) => [u.path, u.signedUrl]));
      return posts.map((p): Row => ({ ...p, photos: p.photos.map((f: Row) => ({ ...f, url: map.get(f.storage_path) })) }));
    },
  });
  const pick = async (camera: boolean) => {
    if (draft.length >= 10) { toast(t('Choose 1 to 10 photos.')); return; }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: !camera, selectionLimit: 10 - draft.length };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return;
    const next: Draft[] = [];
    for (const a of r.assets.slice(0, 10 - draft.length)) {
      const scale = Math.min(1, 2000 / Math.max(a.width, a.height));
      const ctx = ImageManipulator.manipulate(a.uri);
      if (scale < 1) ctx.resize({ width: Math.round(a.width * scale), height: Math.round(a.height * scale) });
      const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: 0.85 });
      next.push({ id: randomUUID(), uri: img.uri, width: img.width, height: img.height, size: 0, caption: '' });
    }
    setDraft((d) => [...d, ...next]);
  };
  const save = async () => {
    if (!draft.length || !userId) return;
    setBusy(true);
    try {
      const post = randomUUID();
      const photos: Row[] = [];
      for (const f of draft) {
        const path = `${businessId}/${userId}/${post}/${f.id}.webp`;
        await uploadFile(PHOTOS, path, f.uri, 'image/webp');
        photos.push({ storage_path: path, width: f.width, height: f.height, caption: f.caption, size_bytes: f.size || 1 });
      }
      await rpc('add_photo_post', { p_business: businessId, p_note: note, p_photos: photos });
      setDraft([]); setNote(''); toast(t('Photo post saved'));
      await qc.invalidateQueries({ queryKey: ['photo-posts', businessId] });
      await qc.invalidateQueries({ queryKey: ['rows', 'business_list_meta'] });
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  const remove = async (x: { post: Row; photo?: Row }) => {
    try {
      const paths = await rpc<string[]>(x.photo ? 'delete_photo' : 'delete_photo_post', { p_id: x.photo?.id || x.post.id });
      if (paths.length) await supabase.storage.from(PHOTOS).remove(paths);
      await qc.invalidateQueries({ queryKey: ['photo-posts', businessId] });
      toast(t('Saved successfully'));
    } catch (e) { toast(errorText(e)); }
  };
  const nameOf = (id: string) => people.find((p) => p.id === id)?.full_name || t('Administrator');
  return (
    <View style={{ gap: 10 }}>
      <Card>
        <HRow>
          <Button icon="image" title={t('merchants.choosePhotos')} style={{ flex: 1 }} onPress={() => void pick(false)} />
          <Button kind="ghost" icon="camera" title={t('merchants.camera')} onPress={() => void pick(true)} />
        </HRow>
        {draft.length ? <>
          <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
            {draft.map((f) => (
              <View key={f.id}>
                <Image source={{ uri: f.uri }} style={{ width: 96, height: 96, borderRadius: 14 }} />
                <Pressable onPress={() => setDraft((d) => d.filter((x) => x.id !== f.id))} style={{ position: 'absolute', top: 4, end: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, padding: 3 }}><Icon name="x" size={14} color="#fff" /></Pressable>
              </View>
            ))}
          </ScrollView>
          <Field label={t('Note')} value={note} onChangeText={setNote} multiline />
          <Button title={t(busy ? 'Saving…' : 'merchants.postPhotos')} disabled={busy} onPress={() => void save()} />
        </> : null}
        <Txt v="xs" color={c.inkMuted}>{t('Choose 1 to 10 photos.')}</Txt>
      </Card>
      {(q.data ?? []).map((p) => (
        <Card key={p.id}>
          <HRow style={{ justifyContent: 'space-between' }}>
            <Txt v="small" style={{ fontFamily: font.bold }}>{nameOf(p.author_id)}</Txt>
            <Txt v="xs" color={c.inkMuted}>{dateText(p.created_at, i18n.language, true)}</Txt>
          </HRow>
          {p.note ? <Txt v="small">{p.note}</Txt> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {p.photos.map((f: Row) => (
              <Pressable key={f.id} onPress={() => setView(f.url)} onLongPress={isAdmin || p.author_id === userId ? () => setDel({ post: p, photo: f }) : undefined}>
                <Image source={{ uri: f.url }} style={{ width: 98, height: 98, borderRadius: 12, backgroundColor: c.cardAlt }} contentFit="cover" />
              </Pressable>
            ))}
          </View>
          {isAdmin || p.author_id === userId ? <Button small kind="ghost" icon="trash" title={t('Delete photo post')} onPress={() => setDel({ post: p })} /> : null}
        </Card>
      ))}
      {!q.isLoading && !(q.data ?? []).length ? <Empty icon="image" title={t('merchants.noPhotos')} /> : null}
      <Popup visible={!!view} onClose={() => setView(null)}>
        {view ? <Image source={{ uri: view }} style={{ width: '100%', aspectRatio: 1, borderRadius: 16 }} contentFit="contain" /> : null}
        <Button kind="ghost" title={t('Close')} onPress={() => setView(null)} />
      </Popup>
      <Popup visible={!!del} onClose={() => setDel(null)}>
        <Txt v="h2">{t(del?.photo ? 'Delete photo' : 'Delete photo post')}</Txt>
        <Note tone="red">{t('The selected photos will be deleted for everyone.')}</Note>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDel(null)} /><Button title={t('Delete')} style={{ flex: 1 }} onPress={() => { const x = del!; setDel(null); void remove(x); }} /></HRow>
      </Popup>
    </View>
  );
}
