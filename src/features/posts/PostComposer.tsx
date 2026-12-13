import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, useTeamDirectory } from '../../portal/lib/api';
import { canPublish, feelings, type Feeling, type Post } from '../../portal/lib/posts';
import type { Row } from '../../portal/lib/domain';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Field, SearchField } from '../../ui/controls';
import { Sheet, toast } from '../../ui/Overlays';
import { Button, Row as HRow, Txt } from '../../ui/primitives';
import { useAwayToday } from '../staff/SuspendedToggle';
import { DraftStrip, pickMedia, uploadMedia, type Draft } from '../team/events';
import { PersonAvatar } from '../team/parts';
import { useRefreshPosts } from './api';

const MAX_MEDIA = 30, MAX_VIDEOS = 5;

/**
 * New post (text, feeling, photos or videos, mentions), or a share of `share` with an optional note.
 * The post id is made here so its files go to <post>/<me>/<file> before the post is created.
 */
export function PostComposer({ onClose, onSaved, share }: { onClose: () => void; onSaved?: () => void; share?: Post }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const me = useSession((s) => s.profile);
  const refresh = useRefreshPosts();
  const awayToday = useAwayToday();
  const people = (useTeamDirectory().data ?? []).filter((p) => p.id !== me?.id && !awayToday(p));
  const [body, setBody] = useState('');
  const [feeling, setFeeling] = useState<Feeling | null>(null);
  const [draft, setDraft] = useState<Draft[]>([]);
  const [mentions, setMentions] = useState<Row[]>([]);
  const [picking, setPicking] = useState<'' | 'mention' | 'feeling'>('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = canPublish(body, draft.length, 5000, !!share) && !busy;
  const addMedia = async () => {
    const picked = await pickMedia(MAX_MEDIA - draft.length, t);
    const videos = draft.filter((d) => d.video).length;
    let room = MAX_VIDEOS - videos;
    const kept = picked.filter((d) => !d.video || room-- > 0);
    if (kept.length < picked.length) toast(t('Add up to 30 attachments, including up to 5 videos.'));
    setDraft([...draft, ...kept].slice(0, MAX_MEDIA));
  };
  const publish = async () => {
    if (!me || !ready) return;
    setBusy(true);
    try {
      const id = randomUUID();
      const media = share ? [] : await uploadMedia(id, me.id, draft, setDraft);
      await rpc<string>('team_post_create', { p_id: id, p_body: body.trim(), p_feeling: share ? null : feeling, p_media: media, p_mentions: mentions.map((m) => m.id), p_original: share?.id ?? null });
      refresh(share?.id);
      onSaved?.(); onClose();
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={onClose} title={t(share ? 'Share post' : 'New post')}
      footer={<Button title={t(busy ? 'Saving…' : share ? 'Share' : 'Publish post')} style={{ flex: 1 }} disabled={!ready} onPress={() => void publish()} />}>
      <HRow gap={10}>
        <PersonAvatar person={me ?? undefined} size={36} />
        <View style={{ flex: 1 }}>
          <Txt v="bodyBold">{me?.full_name}</Txt>
          {feeling ? <Txt v="xs" color={c.inkMuted}>{t(feelings[feeling])}</Txt> : null}
          {mentions.length ? <Txt v="xs" color={c.inkMuted}>{t('with')} {mentions.map((m) => m.full_name).join(t('Mention separator'))}</Txt> : null}
        </View>
      </HRow>
      <Field label={t(share ? 'Add a note (optional)' : 'Write a post')} multiline value={body} onChangeText={setBody} maxLength={5000} placeholder={share ? undefined : t('Write a post…')} style={{ minHeight: 110, textAlignVertical: 'top' }} />
      {share ? (
        <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 16, padding: 12, gap: 4 }}>
          <Txt v="bodyBold">{share.author.full_name}</Txt>
          {share.title ? <Txt v="small" lines={2}>{share.title}</Txt> : null}
          {share.body ? <Txt v="small" lines={3} color={c.inkMuted}>{share.body}</Txt> : null}
        </View>
      ) : <>
        <HRow gap={8} style={{ flexWrap: 'wrap' }}>
          <Button small kind="soft" icon="image-plus" title={t('Photos or video')} disabled={busy || draft.length >= MAX_MEDIA} onPress={() => void addMedia()} />
          <Button small kind="soft" icon="smile" title={t('Feeling')} disabled={busy} onPress={() => setPicking('feeling')} />
          <Button small kind="soft" icon="at-sign" title={t('Mention colleagues')} disabled={busy} onPress={() => setPicking('mention')} />
        </HRow>
        <DraftStrip draft={draft} setDraft={setDraft} busy={busy} />
        <Txt v="xs" color={c.inkMuted}>{t('Add up to 30 attachments, including up to 5 videos.')} {t('Choose a video up to 50 MB and one hour.')}</Txt>
      </>}
      {mentions.length ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>{mentions.map((p) => <Button key={p.id} small kind="ghost" icon="x" title={p.full_name} onPress={() => setMentions(mentions.filter((x) => x.id !== p.id))} />)}</HRow> : null}
      {share ? <Button small kind="soft" icon="at-sign" title={t('Mention colleagues')} disabled={busy} onPress={() => setPicking('mention')} /> : null}
      <Sheet visible={picking === 'feeling'} onClose={() => setPicking('')} title={t('Feeling')}>
        <Pressable onPress={() => { setFeeling(null); setPicking(''); }} style={{ paddingVertical: 10 }}><Txt v="body" color={feeling ? c.ink : c.blue}>{t('No feeling')}</Txt></Pressable>
        {(Object.keys(feelings) as Feeling[]).map((f) => (
          <Pressable key={f} onPress={() => { setFeeling(f); setPicking(''); }} style={{ paddingVertical: 10 }}><Txt v="body" color={feeling === f ? c.blue : c.ink}>{t(feelings[f])}</Txt></Pressable>
        ))}
      </Sheet>
      <Sheet visible={picking === 'mention'} onClose={() => setPicking('')} title={t('Mention colleagues')}>
        <SearchField value={q} onChange={setQ} placeholder={t('Search colleagues')} />
        {people.filter((p) => !mentions.some((m) => m.id === p.id) && String(p.full_name).toLowerCase().includes(q.toLowerCase())).slice(0, 30).map((p) => (
          <Pressable key={p.id} onPress={() => { if (mentions.length < 30) setMentions([...mentions, p]); setPicking(''); setQ(''); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 }}>
            <PersonAvatar person={p} size={36} /><Txt v="body">{p.full_name}</Txt>
          </Pressable>
        ))}
      </Sheet>
    </Sheet>
  );
}
