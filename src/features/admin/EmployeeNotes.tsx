import { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { AppModal } from '../../ui/AppModal';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, supabase, usePeopleNames } from '../../portal/lib/api';
import { dateText, type Row } from '../../portal/lib/domain';
import { uploadFile } from '../../portal/lib/media-store';
import { useTheme } from '../../theme/ThemeProvider';
import { Bone, Button, Card, Empty, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Field } from '../../ui/controls';
import { Popup, toast } from '../../ui/Overlays';
import { Player } from '../business/Media';

const BUCKET = 'employee-notes';
type Photo = { id: string; uri: string; width: number; height: number; size: number };

/** Private administrator notes about one employee: text, photos and one voice recording. */
export function EmployeeNotes({ employeeId, userId }: { employeeId: string; userId: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const cache = useQueryClient();
  const people = usePeopleNames().data ?? [];
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const rec = useAudioRecorderState(recorder, 250);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [voice, setVoice] = useState<{ uri: string; seconds: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [del, setDel] = useState<Row | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const noteId = useRef(randomUUID());
  const q = useQuery<Row[]>({ queryKey: ['employee-notes', employeeId], staleTime: 30 * 60_000, queryFn: async () => {
    const r = await supabase.from('employee_notes').select('*,employee_note_files(*)').eq('employee_id', employeeId).order('created_at', { ascending: false });
    if (r.error) throw r.error;
    const notes = (r.data ?? []) as Row[];
    let files = notes.flatMap((n) => n.employee_note_files as Row[]);
    if (files.length) {
      const play = await supabase.storage.from(BUCKET).createSignedUrls(files.map((f) => f.storage_path), 3600);
      if (play.error) throw play.error;
      files = files.map((f, i) => ({ ...f, url: play.data?.[i]?.signedUrl }));
    }
    return notes.map((n) => ({ ...n, files: files.filter((f) => f.note_id === n.id) }));
  } });
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 10 - photos.length, quality: 1 });
    if (r.canceled) return;
    const next: Photo[] = [];
    for (const a of r.assets) {
      const scale = Math.min(1, 2000 / Math.max(a.width, a.height));
      const ctx = ImageManipulator.manipulate(a.uri);
      if (scale < 1) ctx.resize({ width: Math.round(a.width * scale) });
      const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: 0.85 });
      next.push({ id: randomUUID(), uri: img.uri, width: img.width, height: img.height, size: 0 });
    }
    setPhotos((p) => [...p, ...next].slice(0, 10));
  };
  const startRec = async () => {
    const p = await requestRecordingPermissionsAsync();
    if (!p.granted) { toast(t('merchants.micDenied')); return; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync(); recorder.record();
  };
  const stopRec = async () => {
    const secs = Math.round((rec.durationMillis ?? 0) / 1000);
    await recorder.stop(); await setAudioModeAsync({ allowsRecording: false });
    if (recorder.uri) setVoice({ uri: recorder.uri, seconds: Math.max(1, secs) });
  };
  if (rec.isRecording && (rec.durationMillis ?? 0) >= 600_000) void stopRec();
  const save = async () => {
    if (saving || rec.isRecording || (!body.trim() && !photos.length && !voice)) return;
    setSaving(true);
    try {
      const files: Row[] = [];
      for (const ph of photos) {
        const path = `${employeeId}/${userId}/${noteId.current}/${ph.id}.webp`;
        await uploadFile(BUCKET, path, ph.uri, 'image/webp');
        files.push({ kind: 'photo', storage_path: path, mime_type: 'image/webp', size_bytes: ph.size || 1, width: ph.width, height: ph.height });
      }
      if (voice) {
        const path = `${employeeId}/${userId}/${noteId.current}/${randomUUID()}.m4a`;
        await uploadFile(BUCKET, path, voice.uri, 'audio/mp4');
        files.push({ kind: 'voice', storage_path: path, mime_type: 'audio/mp4', size_bytes: 1, duration_seconds: Math.min(600, Math.max(1, voice.seconds)) });
      }
      await rpc('add_employee_note', { p_id: noteId.current, p_employee: employeeId, p_body: body, p_files: files });
      setPhotos([]); setBody(''); setVoice(null); noteId.current = randomUUID();
      await cache.invalidateQueries({ queryKey: ['employee-notes', employeeId] }); toast(t('Note saved'));
    } catch (e) { toast(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Field label={t('Note text (optional)')} multiline maxLength={4000} editable={!saving} value={body} onChangeText={setBody} />
        {photos.length ? <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>{photos.map((p) => (
          <View key={p.id}><Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 10 }} />
            {!saving ? <Pressable onPress={() => setPhotos(photos.filter((x) => x.id !== p.id))} style={{ position: 'absolute', top: 3, end: 3, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, padding: 2 }}><Icon name="x" size={12} color="#fff" /></Pressable> : null}</View>
        ))}</ScrollView> : null}
        <HRow gap={8}>
          <Button small kind="soft" icon="image-plus" title={t('Add photos')} disabled={saving || photos.length >= 10} onPress={() => void pick()} />
          {rec.isRecording ? <Button small icon="square" title={`${Math.round((rec.durationMillis ?? 0) / 1000)}s`} onPress={() => void stopRec()} />
            : <Button small kind="soft" icon="mic" title={t('Record')} disabled={saving} onPress={() => void startRec()} />}
        </HRow>
        {voice ? <HRow gap={8}><View style={{ flex: 1 }}><Player uri={voice.uri} seconds={voice.seconds} /></View><Pressable onPress={() => setVoice(null)}><Icon name="trash-2" size={18} color={c.brand} /></Pressable></HRow> : null}
        <Button title={t(saving ? 'Saving…' : 'Save note')} disabled={saving || rec.isRecording || (!body.trim() && !photos.length && !voice)} onPress={() => void save()} />
      </Card>
      {q.isPending ? <Bone style={{ height: 120, borderRadius: 20 }} /> : !q.data?.length ? <Empty icon="notebook-pen" title={t('No employee notes yet')} text={t('Only administrators can see these notes.')} /> : q.data.map((n) => (
        <Card key={n.id}>
          <HRow style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}><Txt v="bodyBold">{people.find((p) => p.id === n.author_id)?.full_name || t('Administrator')}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(n.created_at, i18n.language, true)}</Txt></View>
            <Pressable hitSlop={8} onPress={() => setDel(n)}><Icon name="trash-2" size={17} color={c.brand} /></Pressable>
          </HRow>
          {n.body ? <Txt v="body" selectable>{n.body}</Txt> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(n.files as Row[]).filter((f) => f.kind === 'photo').map((f) => <Pressable key={f.id} onPress={() => setViewer(f.url)}><Image source={{ uri: f.url }} style={{ width: 90, height: 90, borderRadius: 12 }} contentFit="cover" /></Pressable>)}
          </View>
          {(n.files as Row[]).filter((f) => f.kind === 'voice').map((f) => <Player key={f.id} uri={f.url} seconds={f.duration_seconds} />)}
        </Card>
      ))}
      <AppModal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable onPress={() => setViewer(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}>{viewer ? <Image source={{ uri: viewer }} style={{ width: '100%', height: '80%' }} contentFit="contain" /> : null}</Pressable>
      </AppModal>
      <Popup visible={!!del} onClose={() => setDel(null)}>
        <Txt v="h2">{t('Delete employee note')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('This note and all its files will be deleted.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDel(null)} />
          <Button title={t('Delete')} style={{ flex: 1 }} onPress={async () => {
            const n = del!; setDel(null);
            try { const files = n.files as Row[]; if (files.length) { const r = await supabase.storage.from(BUCKET).remove(files.map((f) => f.storage_path)); if (r.error) throw r.error; } await rpc('delete_employee_note', { p_id: n.id }); await cache.invalidateQueries({ queryKey: ['employee-notes', employeeId] }); } catch (e) { toast(errorText(e)); }
          }} /></HRow>
      </Popup>
    </View>
  );
}
