import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { createVideoPlayer } from 'expo-video';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, useTeamDirectory } from '../../portal/lib/api';
import { dateText, today, type Row } from '../../portal/lib/domain';
import { uploadFile } from '../../portal/lib/media-store';
import { BUCKET, teamPath, VIDEO_BUCKET } from '../../portal/features/team/team-api';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Field, SearchField } from '../../ui/controls';
import { DateField } from '../../ui/DateField';
import { Sheet, toast } from '../../ui/Overlays';
import { PersonAvatar, useMediaUrls } from './parts';

export type Draft = { id: string; uri: string; width: number; height: number; video?: boolean; mime?: string; duration?: number; progress?: number };
const MAX_VIDEO = 50 * 1024 * 1024;
const VIDEO_EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };

export async function pickMedia(limit: number, t: (k: string) => string): Promise<Draft[]> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: limit, quality: 1 });
  if (r.canceled) return [];
  const out: Draft[] = [];
  for (const a of r.assets.slice(0, limit)) {
    if (a.type === 'video') {
      const mime = a.mimeType ?? 'video/mp4';
      if (!VIDEO_EXT[mime] || (a.fileSize ?? 0) > MAX_VIDEO) { toast(t('Choose a video up to 50 MB (MP4, WebM or MOV).')); continue; }
      out.push({ id: randomUUID(), uri: a.uri, width: a.width || 1200, height: a.height || 675, video: true, mime, duration: a.duration ? a.duration / 1000 : undefined });
      continue;
    }
    const scale = Math.min(1, 2000 / Math.max(a.width, a.height));
    const ctx = ImageManipulator.manipulate(a.uri);
    if (scale < 1) ctx.resize({ width: Math.round(a.width * scale), height: Math.round(a.height * scale) });
    const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: 0.85 });
    out.push({ id: randomUUID(), uri: img.uri, width: img.width, height: img.height });
  }
  return out;
}

/** A still frame (about one second in) saved as JPG, for the video's poster. Null when the phone cannot make one. */
async function videoPoster(uri: string): Promise<{ uri: string; width: number; height: number } | null> {
  const player = createVideoPlayer(uri);
  try {
    const [frame] = await Promise.race([
      player.generateThumbnailsAsync([1], { maxWidth: 1200 }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 15000)),
    ]);
    if (!frame) return null;
    const img = await (await ImageManipulator.manipulate(frame).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    return { uri: img.uri, width: img.width, height: img.height };
  } catch { return null; } finally { player.release(); }
}

export async function uploadMedia(eventId: string, userId: string, draft: Draft[], setDraft: (fn: (d: Draft[]) => Draft[]) => void) {
  const media: Row[] = [];
  for (const f of draft) {
    const id = randomUUID();
    const set = (progress: number) => setDraft((d) => d.map((x) => (x.id === f.id ? { ...x, progress } : x)));
    if (f.video) {
      const path = teamPath(eventId, userId, id, VIDEO_EXT[f.mime ?? ''] || 'mp4');
      await uploadFile(VIDEO_BUCKET, path, f.uri, f.mime ?? 'video/mp4', set);
      // The poster goes to team-photos under the same <item>/<me>/ folder, before the RPC checks it exists.
      const poster = await videoPoster(f.uri);
      let posterPath: string | null = null;
      if (poster) {
        posterPath = teamPath(eventId, userId, randomUUID(), 'jpg');
        try { await uploadFile(BUCKET, posterPath, poster.uri, 'image/jpeg', () => undefined); } catch { posterPath = null; }
      }
      media.push({ id, storage_path: path, width: poster?.width ?? f.width, height: poster?.height ?? f.height, media_type: 'video', duration_seconds: Math.min(3600, Math.max(1, Math.round(f.duration ?? 1))), poster_path: posterPath });
    } else {
      const path = teamPath(eventId, userId, id, 'webp');
      await uploadFile(BUCKET, path, f.uri, 'image/webp', set);
      media.push({ id, storage_path: path, width: f.width, height: f.height, media_type: 'photo' });
    }
  }
  return media;
}

export function DraftStrip({ draft, setDraft, busy }: { draft: Draft[]; setDraft: (d: Draft[]) => void; busy: boolean }) {
  const { c } = useTheme();
  if (!draft.length) return null;
  return (
    <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
      {draft.map((f) => (
        <View key={f.id} style={{ width: 86, height: 86, borderRadius: 12, overflow: 'hidden', backgroundColor: c.cardAlt }}>
          {f.video ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="video" size={26} color={c.inkMuted} /></View> : <Image source={{ uri: f.uri }} style={{ width: '100%', height: '100%' }} />}
          {busy && f.progress !== undefined ? <View style={{ position: 'absolute', bottom: 0, start: 0, height: 4, width: `${f.progress}%`, backgroundColor: c.brand }} /> : null}
          {!busy ? <Pressable onPress={() => setDraft(draft.filter((x) => x.id !== f.id))} style={{ position: 'absolute', top: 4, end: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 11, padding: 3 }}><Icon name="x" size={13} color="#fff" /></Pressable> : null}
        </View>
      ))}
    </ScrollView>
  );
}

/** Create an event with photos, videos and mentioned colleagues (my profile). */
export function NewEvent({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const profile = useSession((s) => s.profile);
  const people = useTeamDirectory().data ?? [];
  const [title, setTitle] = useState('');
  const [on, setOn] = useState(today());
  const [draft, setDraft] = useState<Draft[]>([]);
  const [mentions, setMentions] = useState<Row[]>([]);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!profile || !title.trim() || busy) return;
    setBusy(true);
    try {
      const eventId = await rpc<string>('team_event_create', { p_title: title.trim(), p_happened_on: on });
      const media = await uploadMedia(eventId, profile.id, draft, setDraft);
      if (media.length) await rpc('team_photo_add', { p_event: eventId, p_photos: media });
      if (mentions.length) await rpc('team_event_mentions_set', { p_event: eventId, p_profiles: mentions.map((p) => p.id) });
      toast(t('Saved successfully')); onSaved(); onClose();
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={onClose} title={t('New event')} footer={<Button title={t(busy ? 'Saving…' : 'Create event')} style={{ flex: 1 }} disabled={!title.trim() || busy} onPress={() => void save()} />}>
      <Field label={t('Event title')} required value={title} onChangeText={setTitle} maxLength={120} />
      <DateField label={t('Date')} value={on} onChange={setOn} max={today()} />
      <Button kind="soft" icon="image-plus" title={t('Add photos')} disabled={busy} onPress={async () => { const d = await pickMedia(30 - draft.length, t); setDraft([...draft, ...d].slice(0, 30)); }} />
      <DraftStrip draft={draft} setDraft={setDraft} busy={busy} />
      <Txt v="xs">{t('Choose a video up to 50 MB (MP4, WebM or MOV).')}</Txt>
      <Button kind="soft" icon="at-sign" title={t('Mention colleagues')} onPress={() => setPicking(true)} />
      {mentions.length ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>{mentions.map((p) => <Button key={p.id} small kind="ghost" icon="x" title={p.full_name} onPress={() => setMentions(mentions.filter((x) => x.id !== p.id))} />)}</HRow> : null}
      <Sheet visible={picking} onClose={() => setPicking(false)} title={t('Mention colleagues')}>
        <SearchField value={q} onChange={setQ} placeholder={t('Search colleagues')} />
        {people.filter((p) => !mentions.some((m) => m.id === p.id) && String(p.full_name).toLowerCase().includes(q.toLowerCase())).slice(0, 30).map((p) => (
          <Pressable key={p.id} onPress={() => { setMentions([...mentions, p]); setPicking(false); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 }}><PersonAvatar person={p} size={36} /><Txt v="body">{p.full_name}</Txt></Pressable>
        ))}
      </Sheet>
    </Sheet>
  );
}

/** Add photos and videos to an existing event. */
export function UploadMedia({ eventId, onClose, onSaved }: { eventId: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const profile = useSession((s) => s.profile);
  const [draft, setDraft] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible onClose={onClose} title={t('Add photos')}
      footer={<Button title={t(busy ? 'Uploading…' : 'Add photos')} style={{ flex: 1 }} disabled={!draft.length || busy} onPress={async () => {
        if (!profile) return; setBusy(true);
        try { const media = await uploadMedia(eventId, profile.id, draft, setDraft); await rpc('team_photo_add', { p_event: eventId, p_photos: media }); onSaved(); onClose(); } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
      }} />}>
      <Button kind="soft" icon="image-plus" title={t('Choose photos')} disabled={busy} onPress={async () => { const d = await pickMedia(30 - draft.length, t); setDraft([...draft, ...d].slice(0, 30)); }} />
      <DraftStrip draft={draft} setDraft={setDraft} busy={busy} />
      <Txt v="xs">{t('Choose a video up to 50 MB (MP4, WebM or MOV).')}</Txt>
    </Sheet>
  );
}

export type EventCard = { id: string; title: string; happened_on: string; created_by: string; created_at: string; creator_name?: string | null; media_count: number; cover?: string | null; media?: Array<{ storage_path: string; media_type: 'photo' | 'video'; url?: string | null }>; mentioned: Array<{ id: string; full_name: string }> };

export function EventFeedCard({ event }: { event: EventCard }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const items = event.media?.length ? event.media : event.cover ? [{ storage_path: event.cover, media_type: 'photo' as const }] : [];
  const urls = useMediaUrls(items.filter((m) => m.media_type === 'photo' && !('url' in m && m.url)).map((m) => m.storage_path));
  const open = () => router.push(`/events/${event.id}` as Href);
  return (
    <Card>
      <Pressable onPress={() => router.push(`/people/${event.created_by}` as Href)}>
        <Txt v="bodyBold">{event.creator_name || t('Unknown person')}</Txt>
        <Txt v="xs" color={c.inkMuted}>{dateText(event.created_at, i18n.language, true)}</Txt>
      </Pressable>
      {event.mentioned.length ? <Txt v="small" color={c.inkMuted}>{t('Mentioned: {{names}}', { names: event.mentioned.map((p) => p.full_name).join(i18n.language === 'ar' ? '، ' : ', ') })}</Txt> : null}
      <Pressable onPress={open}><Txt v="h3">{event.title}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(event.happened_on, i18n.language)}</Txt></Pressable>
      <Pressable onPress={open} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, borderRadius: 16, overflow: 'hidden' }}>
        {items.length ? items.slice(0, 4).map((m, i) => {
          const uri = ('url' in m && m.url) || urls[m.storage_path];
          return (
            <View key={m.storage_path} style={{ width: i === 0 && items.length > 1 ? '100%' : items.length === 1 ? '100%' : '32.5%', aspectRatio: i === 0 ? 16 / 9 : 1, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
              {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name={m.media_type === 'video' ? 'video' : 'image-plus'} size={22} color={c.inkMuted} />}
              {i === 3 && event.media_count > 4 ? <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><Txt v="h2" color="#fff">+{event.media_count - 4}</Txt></View> : null}
            </View>
          );
        }) : <View style={{ width: '100%', height: 120, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Icon name="image-plus" size={24} color={c.inkMuted} /></View>}
      </Pressable>
      <Button small kind="soft" title={t('Open the event')} onPress={open} />
    </Card>
  );
}
