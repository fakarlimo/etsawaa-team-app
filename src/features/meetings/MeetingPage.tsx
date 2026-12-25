import { StatusBar } from 'expo-status-bar';
import { useJoin } from './useJoin';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { AppModal } from '../../ui/AppModal';
import { router, type Href } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { DownloadRecording } from './DownloadRecording';
import { errorText, useCommand, usePeopleNames, useRows, useTeamDirectory } from '../../portal/lib/api';
import { dateText, isAdminRole, type Row } from '../../portal/lib/domain';
import { attendanceSummary, clockText, personSessions, recordingText, timeText } from '../../portal/lib/meetings';
import { removeFiles, signedUrls, uploadFile } from '../../portal/lib/media-store';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, Empty, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Field } from '../../ui/controls';
import { Popup, toast } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { PersonAvatar } from '../team/parts';
import { useMeetingCall } from './meetingCall';

const MEDIA = 'meeting-media';

function VideoBox({ uri, ratio = 16 / 9 }: { uri: string; ratio?: number }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} nativeControls contentFit="contain" style={{ width: '100%', aspectRatio: ratio, borderRadius: 16, backgroundColor: '#000' }} />;
}
const durationText = (s: number) => clockText(s);

export function MeetingPage({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const returnToRoom = useMeetingCall((s) => !!s.call && s.call.meeting.id === id && (!!s.call.room || s.call.phase === 'dropped' || s.call.phase === 'failed'));
  const only = { column: 'meeting_id', values: id ? [id] : [] };
  const meetings = useRows('meetings', { filter: { column: 'id', values: [id] }, enabled: !!id, refetchInterval: 5000 });
  const meeting = meetings.data?.[0];
  const join = useJoin(meeting);
  const invites = useRows('meeting_invitees', { filter: only }).data ?? [];
  const parts = useRows('meeting_parts', { filter: only }).data ?? [];
  const sessions = useRows('meeting_sessions', { filter: only }).data ?? [];
  const recordings = useRows('meeting_recordings', { filter: only, refetchInterval: meeting?.status === 'ended' && meeting.recording_status !== 'failed' && meeting.recording_status !== 'ready' ? 5000 : undefined }).data ?? [];
  const notes = useRows('meeting_notes', { filter: only }).data ?? [];
  const media = useRows('meeting_media', { filter: only });
  const comments = useRows('meeting_comments', { filter: only });
  const chat = useRows('meeting_chat', { filter: only }).data ?? [];
  const people = useTeamDirectory().data ?? [];
  const business = useRows('business_records', { enabled: meeting?.kind === 'merchant' && !!meeting.business_id, columns: 'id,name', filter: { column: 'id', values: [meeting?.business_id] } }).data ?? [];
  const names = usePeopleNames().data ?? [];
  const admin = isAdminRole(profile?.role);
  if (!meetings.isPending && !meeting) return <Screen title={t('Meeting')}><Empty icon="video-off" title={t('Meeting not found')} text={t('It may have been cancelled, or you are not invited.')} /></Screen>;
  const m = meeting ?? {};
  const host = admin || m.created_by === profile?.id || invites.some((i) => i.profile_id === profile?.id && i.role === 'host');
  const shop = m.kind === 'merchant' ? business.find((b) => b.id === m.business_id) : null;
  const ended = ['ended', 'cancelled'].includes(m.status);
  const final = recordings.find((r) => r.kind === 'final' && r.status === 'ready');
  const processing = ['recording', 'processing', 'composing'].includes(m.recording_status) || m.status === 'live';
  const nameOf = (pid?: string, guest?: string) => guest || people.find((p) => p.id === pid)?.full_name || names.find((n) => n.id === pid)?.full_name || '—';
  const lastPart = (parts.at(-1)?.part_no as number) || 1;
  const sortedMedia = [...(media.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));

  const recordingTab = (
    <View style={{ gap: 12 }}>
      {final ? <><RecordingPlayer path={final.storage_path} duration={final.duration_seconds} /><DownloadRecording meetingId={m.id} title={m.title} /></> : (
        <Card style={{ alignItems: 'center' }}>
          <Icon name="file-video" size={28} color={c.inkMuted} />
          <Txt v="body" center>{m.recording_status === 'failed' ? t('The recording could not be made. The parts are listed below.') : processing && m.status !== 'ended' ? t('The recording is made while the meeting runs. It appears here after the meeting ends.') : ended ? t('The recording is being prepared. It will appear here when it is ready.') : t('The recording will appear here after the meeting.')}</Txt>
          <Tag tone="gray" text={t(recordingText(m.recording_status))} />
        </Card>
      )}
      {parts.length > 1 ? <Card>
        <Txt v="h3">{t('Parts')}</Txt>
        {parts.map((p) => <HRow key={p.part_no} style={{ justifyContent: 'space-between' }}><Txt v="bodyBold">{t('Part')} {p.part_no}</Txt><Txt v="small" color={c.inkMuted}>{p.started_at ? timeText(p.started_at, i18n.language) : '—'} – {p.ended_at ? timeText(p.ended_at, i18n.language) : '—'}{p.end_reason ? ` · ${t(p.end_reason === 'dropped' ? 'Dropped' : p.end_reason === 'idle' ? 'Paused: nobody was in the meeting' : 'Ended')}` : ''}</Txt></HRow>)}
      </Card> : null}
    </View>
  );
  const summary = attendanceSummary(invites, sessions, Date.now());
  const guests = sessions.filter((s) => s.guest_label && (s.admitted_at || s.admitted_at === undefined));
  const attendanceTab = (
    <Card>
      {!invites.length && !guests.length ? <Txt v="small" color={c.inkMuted}>{t('Nobody was invited.')}</Txt> : null}
      {summary.map((row) => {
        const person = people.find((p) => p.id === row.profile_id);
        const runs = personSessions(sessions, row.profile_id);
        return (
          <HRow key={row.profile_id} gap={10} style={{ opacity: row.joined ? 1 : 0.6 }}>
            <PersonAvatar person={{ full_name: nameOf(row.profile_id), avatar_path: person?.avatar_path }} size={36} />
            <View style={{ flex: 1 }}>
              <Txt v="bodyBold">{nameOf(row.profile_id)}{row.role === 'host' ? <Txt v="xs" color={c.inkMuted}> · {t('Host')}</Txt> : null}</Txt>
              <Txt v="xs" color={c.inkMuted}>{row.joined ? runs.map((s) => `${timeText(s.joined_at, i18n.language)} – ${s.left_at ? timeText(s.left_at, i18n.language) : t('still in')}`).join('  ') : t('Never joined')}</Txt>
            </View>
            {row.joined ? <Txt v="small" style={{ fontFamily: font.bold }}>{clockText(row.seconds)}</Txt> : <Icon name="x" size={16} color={c.brand} />}
          </HRow>
        );
      })}
      {guests.map((g) => (
        <HRow key={g.id} gap={10}>
          <PersonAvatar person={{ full_name: g.guest_label }} size={36} />
          <View style={{ flex: 1 }}><Txt v="bodyBold">{g.guest_label} <Txt v="xs" color={c.inkMuted}>· {t('Guest')}</Txt></Txt><Txt v="xs" color={c.inkMuted}>{timeText(g.joined_at, i18n.language)} – {g.left_at ? timeText(g.left_at, i18n.language) : t('still in')}</Txt></View>
          <Txt v="small" style={{ fontFamily: font.bold }}>{clockText(((g.left_at ? Date.parse(g.left_at) : Date.now()) - Date.parse(g.joined_at)) / 1000)}</Txt>
        </HRow>
      ))}
    </Card>
  );
  const chatTab = (
    <Card>
      {!chat.length ? <Txt v="small" color={c.inkMuted}>{t('No messages in this meeting.')}</Txt> : [...chat].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r) => (
        <View key={r.id} style={{ gap: 2 }}>
          <HRow style={{ justifyContent: 'space-between' }}><Txt v="small" style={{ fontFamily: font.bold }}>{nameOf(r.profile_id, r.guest_label)}{r.part_no !== lastPart ? ` · ${t('Part')} ${r.part_no}` : ''}</Txt><Txt v="xs" color={c.inkMuted}>{timeText(r.created_at, i18n.language)}</Txt></HRow>
          <Txt v="body" selectable>{r.body}</Txt>
        </View>
      ))}
    </Card>
  );
  return (
    <Screen title={m.title ?? t('Meeting')} sub={meeting ? `${dateText(m.starts_at, i18n.language, true)} · ${t('{{count}} minutes', { count: m.duration_minutes })}${shop ? ` · ${shop.name}` : ''}` : undefined}
      loading={meetings.isPending} onRefresh={() => { void meetings.refetch(); void media.refetch(); void comments.refetch(); }}
      hero={meeting ? <View style={{ gap: 10 }}>
        <HRow gap={6}>
          <Tag tone={m.kind === 'merchant' ? 'warn' : 'blue'} text={t(m.kind === 'merchant' ? 'With a merchant' : 'With employees')} />
          {m.status === 'cancelled' ? <Tag tone="gray" text={t('Cancelled')} /> : null}
          {m.status === 'live' ? <Tag icon="circle" tone="red" text={t('Live now')} /> : null}
          {m.status === 'on_hold' ? <Tag icon="pause" tone="warn" text={t('On hold: join to open it again')} /> : null}
        </HRow>
        {returnToRoom && !ended ? <Button icon="video" title={t('Return to the meeting')} onPress={() => router.navigate(`/meetings/${id}/room` as Href)} />
          : join.wait ? <Txt>{join.wait}</Txt> : join.empty ? <Txt v="small">{t('Nobody is in the meeting right now. You can join silently when it continues.')}</Txt> : join.allowed ? <Button icon={join.silent ? 'eye-off' : 'play'} title={t(join.silent ? 'Join silently' : 'Join')} onPress={() => router.push(`/meetings/${id}/room` as Href)} /> : null}
      </View> : undefined}>
      {meeting ? <SwipeTabs items={[
        { key: 'recording', label: t('The recording'), render: () => recordingTab },
        { key: 'attendance', label: t('Attendance'), render: () => attendanceTab },
        { key: 'notes', label: t('Notes'), render: () => <Notes meetingId={id} note={notes[0]} canEdit={host && m.status !== 'cancelled'} /> },
        { key: 'chat', label: t('Chat'), count: chat.length || undefined, render: () => chatTab },
        { key: 'media', label: t('Photos and videos'), render: () => <MediaSection meetingId={id} media={sortedMedia} admin={admin} people={people} onChanged={() => void media.refetch()} /> },
        { key: 'comments', label: t('Comments'), count: (comments.data ?? []).length || undefined, render: () => <MeetingComments meetingId={id} comments={comments.data ?? []} admin={admin} people={people} onChanged={() => void comments.refetch()} /> },
      ]} /> : <View style={{ height: 300 }} />}
    </Screen>
  );
}

function RecordingPlayer({ path, duration }: { path: string; duration: number | null }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['meeting-recording', path], staleTime: 50 * 60_000, queryFn: async () => (await signedUrls('meeting-recordings', [path]))[path] || '' });
  if (q.isError) return <Txt v="small" color={c.brand}>{t('The recording could not be loaded. Try again.')}</Txt>;
  if (!q.data) return <Txt v="small" color={c.inkMuted}>{t('Loading the recording…')}</Txt>;
  return <View style={{ gap: 4 }}><VideoBox uri={q.data} />{duration ? <Txt v="xs" color={c.inkMuted}>{durationText(duration)}</Txt> : null}</View>;
}

function Notes({ meetingId, note, canEdit }: { meetingId: string; note?: Row; canEdit: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const command = useCommand();
  const [draft, setDraft] = useState(String(note?.body || ''));
  const [editing, setEditing] = useState(false);
  useEffect(() => setDraft(String(note?.body || '')), [note?.body]);
  if (editing) return (
    <Card>
      <Field label={t('Notes about the meeting')} multiline value={draft} onChangeText={setDraft} maxLength={4000} placeholder={t('Write what was agreed and who does what.')} />
      <HRow><Button title={t('Save notes')} style={{ flex: 1 }} disabled={command.isPending} onPress={() => command.mutate({ action: 'meeting_note_save', payload: { id: meetingId, body: draft } }, { onSuccess: () => setEditing(false), onError: (e) => toast(errorText(e)) })} />
        <Button kind="ghost" title={t('Cancel')} onPress={() => { setDraft(String(note?.body || '')); setEditing(false); }} /></HRow>
    </Card>
  );
  return (
    <Card>
      {note?.body ? <Txt v="body" selectable>{note.body}</Txt> : <Txt v="small" color={c.inkMuted}>{t('No notes yet.')}</Txt>}
      {note && canEdit ? <Txt v="xs" color={c.inkMuted}>{t('Last updated {{when}}', { when: dateText(note.updated_at, i18n.language, true) })}</Txt> : null}
      {canEdit ? <Button kind="soft" icon="pencil" title={t(note?.body ? 'Edit notes' : 'Write notes')} onPress={() => setEditing(true)} /> : null}
    </Card>
  );
}

function MediaSection({ meetingId, media, admin, people, onChanged }: { meetingId: string; media: Row[]; admin: boolean; people: Row[]; onChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const profile = useSession((s) => s.profile);
  const command = useCommand();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Row | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const paths = useMemo(() => media.flatMap((m) => [m.storage_path, m.poster_path]).filter(Boolean) as string[], [media]);
  const urls = useQuery({ queryKey: ['meeting-media', paths], enabled: paths.length > 0, staleTime: 50 * 60_000, queryFn: () => signedUrls(MEDIA, paths) }).data ?? {};
  const size = (width - 40) / 2;
  const add = async (video: boolean) => {
    if (!profile) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [video ? 'videos' : 'images'], allowsMultipleSelection: !video, selectionLimit: 10, quality: 1 });
    if (r.canceled) return;
    setBusy(true);
    try {
      const files: Row[] = [];
      for (const a of r.assets) {
        const stamp = randomUUID();
        if (video) {
          if ((a.fileSize ?? 0) > 50 * 1024 * 1024) { toast(t('Choose a video up to 50 MB.')); continue; }
          const ext = a.mimeType === 'video/webm' ? 'webm' : 'mp4';
          const path = `${meetingId}/${profile.id}/${stamp}.${ext}`;
          await uploadFile(MEDIA, path, a.uri, a.mimeType ?? 'video/mp4');
          files.push({ id: stamp, kind: 'video', storage_path: path, width: a.width || null, height: a.height || null, duration_seconds: a.duration ? a.duration / 1000 : null, poster_path: null });
        } else {
          const scale = Math.min(1, 2000 / Math.max(a.width, a.height));
          const ctx = ImageManipulator.manipulate(a.uri);
          if (scale < 1) ctx.resize({ width: Math.round(a.width * scale) });
          const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: 0.85 });
          const path = `${meetingId}/${profile.id}/${stamp}.webp`;
          await uploadFile(MEDIA, path, img.uri, 'image/webp');
          files.push({ id: stamp, kind: 'photo', storage_path: path, width: img.width, height: img.height });
        }
      }
      if (files.length) await command.mutateAsync({ action: 'meeting_media_add', payload: { id: meetingId, files } });
      onChanged();
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      <HRow>
        <Button kind="soft" icon="image-plus" title={t('Add photos')} style={{ flex: 1 }} disabled={busy} onPress={() => void add(false)} />
        <Button kind="soft" icon="video" title={t('Add a video')} style={{ flex: 1 }} disabled={busy} onPress={() => void add(true)} />
      </HRow>
      <Txt v="xs" color={c.inkMuted}>{t('Anyone invited may add photos and videos. Photos up to 10 MB, videos up to 50 MB.')}</Txt>
      {!media.length ? <Empty icon="images" title={t('No photos or videos yet.')} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {media.map((row) => {
          const src = urls[row.storage_path];
          const poster = row.poster_path ? urls[row.poster_path] : '';
          return (
            <View key={row.id} style={{ width: size, gap: 4 }}>
              <Pressable onPress={() => src && setOpen(row)} style={{ width: size, height: size, borderRadius: 14, overflow: 'hidden', backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                {row.kind === 'photo' && src ? <Image source={{ uri: src }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : poster ? <Image source={{ uri: poster }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
                {row.kind === 'video' ? <View style={{ position: 'absolute', backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 20, padding: 8 }}><Icon name="play" size={20} color="#fff" /></View> : null}
              </Pressable>
              <HRow style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}><Txt v="xs" lines={1}>{people.find((p) => p.id === row.uploaded_by)?.full_name || ''}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(row.created_at, i18n.language)}{row.duration_seconds ? ` · ${durationText(row.duration_seconds)}` : ''}</Txt></View>
                {admin || row.uploaded_by === profile?.id ? <Pressable hitSlop={8} onPress={() => setDel(row)}><Icon name="trash-2" size={15} color={c.brand} /></Pressable> : null}
              </HRow>
            </View>
          );
        })}
      </View>
      <AppModal visible={!!open} animationType="fade" onRequestClose={() => setOpen(null)}>
        {open ? <StatusBar style="light" /> : null}
        <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>
          {open?.kind === 'video' ? <VideoBox uri={urls[open.storage_path]} ratio={open.width && open.height ? open.width / open.height : 16 / 9} /> : open ? <Image source={{ uri: urls[open.storage_path] }} style={{ width: '100%', height: '80%' }} contentFit="contain" /> : null}
          <Pressable onPress={() => setOpen(null)} style={{ position: 'absolute', top: 50, end: 16, padding: 8 }}><Icon name="x" size={26} color="#fff" /></Pressable>
        </View>
      </AppModal>
      <Popup visible={!!del} onClose={() => setDel(null)}>
        <Txt v="h2">{t('Delete this file?')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('The file is removed from the meeting for everyone.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDel(null)} />
          <Button title={t('Delete')} style={{ flex: 1 }} onPress={async () => { const row = del!; setDel(null); try { await command.mutateAsync({ action: 'meeting_media_delete', payload: { id: row.id } }); await removeFiles(MEDIA, [row.storage_path, row.poster_path].filter(Boolean)); onChanged(); } catch (e) { toast(errorText(e)); } }} /></HRow>
      </Popup>
    </View>
  );
}

function MeetingComments({ meetingId, comments, admin, people, onChanged }: { meetingId: string; comments: Row[]; admin: boolean; people: Row[]; onChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const command = useCommand();
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<Row | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const person = (id: string) => people.find((p) => p.id === id);
  const roots = comments.filter((x) => !x.parent_id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const send = () => {
    const text = body.trim(); if (!text) return;
    command.mutate({ action: 'meeting_comment_add', payload: { id: meetingId, parent_id: replyTo?.id || null, body: text } }, { onSuccess: () => { setBody(''); setReplyTo(null); onChanged(); }, onError: (e) => toast(errorText(e)) });
  };
  const one = (x: Row, reply = false) => (
    <HRow key={x.id} gap={8} style={{ alignItems: 'flex-start', marginStart: reply ? 40 : 0 }}>
      <Pressable onPress={() => router.push(`/people/${x.author_id}` as Href)}><PersonAvatar person={person(x.author_id) ?? { full_name: '—' }} size={reply ? 28 : 34} /></Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ backgroundColor: c.cardAlt, borderRadius: 14, padding: 10 }}><Txt v="small" style={{ fontFamily: font.bold }}>{person(x.author_id)?.full_name || '—'}</Txt><Txt v="body" selectable>{x.body}</Txt></View>
        <HRow gap={12}>
          <Txt v="xs" color={c.inkMuted}>{dateText(x.created_at, i18n.language, true)}</Txt>
          {!reply ? <Pressable onPress={() => { setReplyTo(x); setBody(''); }}><Txt v="xs" color={c.blue}>{t('Reply')}</Txt></Pressable> : null}
          {admin || x.author_id === profile?.id ? <Pressable onPress={() => setDel(x)}><Txt v="xs" color={c.brand}>{t('Delete')}</Txt></Pressable> : null}
        </HRow>
      </View>
    </HRow>
  );
  return (
    <View style={{ gap: 12 }}>
      {!roots.length ? <Txt v="small" color={c.inkMuted}>{t('No comments yet.')}</Txt> : null}
      {roots.map((r) => <View key={r.id} style={{ gap: 8 }}>{one(r)}{comments.filter((x) => x.parent_id === r.id).map((x) => one(x, true))}</View>)}
      <Card>
        {replyTo ? <HRow style={{ justifyContent: 'space-between' }}><Txt v="small">{t('Replying to {{name}}', { name: person(replyTo.author_id)?.full_name || '—' })}</Txt><Pressable onPress={() => setReplyTo(null)}><Txt v="small" color={c.brand}>{t('Cancel reply')}</Txt></Pressable></HRow> : null}
        <Field label={t('Write a comment')} multiline value={body} onChangeText={setBody} maxLength={2000} placeholder={t('Share a thought with the attendees.')} />
        <Button title={t(replyTo ? 'Reply' : 'Post')} disabled={!body.trim() || command.isPending} onPress={send} />
      </Card>
      <Popup visible={!!del} onClose={() => setDel(null)}>
        <Txt v="h2">{t('Delete this comment?')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('The comment and its replies are removed for everyone.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDel(null)} />
          <Button title={t('Delete')} style={{ flex: 1 }} onPress={() => { const x = del!; setDel(null); command.mutate({ action: 'meeting_comment_delete', payload: { id: x.id } }, { onSuccess: onChanged }); }} /></HRow>
      </Popup>
    </View>
  );
}
