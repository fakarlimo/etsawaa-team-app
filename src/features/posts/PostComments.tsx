import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, useTeamDirectory } from '../../portal/lib/api';
import { commentTime, groupReplies, type PostMedia } from '../../portal/lib/posts';
import type { Row } from '../../portal/lib/domain';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { dirStyle } from '../../ui/textDir';
import { confirmAction } from '../../ui/confirm';
import { SearchField } from '../../ui/controls';
import { Sheet, toast } from '../../ui/Overlays';
import { Button, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { useAwayToday } from '../staff/SuspendedToggle';
import { DraftStrip, pickMedia, uploadMedia, type Draft } from '../team/events';
import { PersonAvatar } from '../team/parts';
import { removeMedia, usePostComments, useRefreshPosts, type PostComment } from './api';
import { PostMediaGrid } from './PostCard';
import { PostReactions } from './Reactions';

/** Comments under a post, one reply level, then the box to write one (or a reply). */
export function PostComments({ postId }: { postId: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = usePostComments(postId);
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const threads = groupReplies(q.data ?? []);
  return (
    <View style={{ gap: 12 }}>
      {q.isPending ? <Txt v="small" color={c.inkMuted}>{t('Loading')}</Txt> : null}
      {threads.map(({ comment, replies }) => (
        <View key={comment.id} style={{ gap: 8 }}>
          <CommentRow comment={comment} postId={postId} onReply={() => setReplyTo(comment)} />
          {replies.length ? <View style={{ gap: 8, paddingStart: 40 }}>
            {replies.map((r) => <CommentRow key={r.id} comment={r} postId={postId} onReply={() => setReplyTo(r)} />)}
          </View> : null}
        </View>
      ))}
      <CommentBox postId={postId} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} />
    </View>
  );
}

function CommentRow({ comment, postId, onReply }: { comment: PostComment; postId: string; onReply: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const me = useSession((s) => s.profile);
  const refresh = useRefreshPosts();
  if (comment.deleted_at) return <View style={{ padding: 10, borderRadius: 14, backgroundColor: c.cardAlt }}><Txt v="small" color={c.inkMuted}>{t('Comment deleted')}</Txt></View>;
  const canDelete = comment.author_id === me?.id || me?.role === 'administrator';
  const remove = async () => {
    if (!(await confirmAction({ title: 'Delete', message: 'Delete this comment?', confirmLabel: 'Delete', danger: true }))) return;
    try { const paths = await rpc<{ storage_path: string; media_type: string; poster_path?: string | null }[]>('team_post_comment_delete', { p_id: comment.id }); await removeMedia(paths ?? []); refresh(postId); }
    catch (e) { toast(errorText(e)); }
  };
  return (
    <HRow gap={8} style={{ alignItems: 'flex-start' }}>
      <Pressable onPress={() => router.push(`/people/${comment.author_id}` as Href)}><PersonAvatar person={comment} size={32} story={comment.author_id} /></Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ backgroundColor: c.cardAlt, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, gap: 2, alignSelf: 'flex-start', maxWidth: '100%' }}>
          <Txt v="small" style={{ fontFamily: font.bold }} onPress={() => router.push(`/people/${comment.author_id}` as Href)}>{comment.full_name}</Txt>
          {comment.mentions.length ? <Txt v="xs" color={c.blue}>{comment.mentions.map((m) => `@${m.full_name}`).join(t('Mention separator'))}</Txt> : null}
          {comment.body ? <Txt v="body" selectable>{comment.body}</Txt> : null}
        </View>
        {comment.media.length ? <View style={{ width: '85%' }}><PostMediaGrid media={comment.media as PostMedia[]} /></View> : null}
        <HRow gap={12}>
          <Txt v="xs" color={c.inkMuted}>{commentTime(comment.created_at, i18n.language)}</Txt>
          <PostReactions compact kind="comment" itemId={comment.id} reactions={comment.reactions} mine={comment.mine} onChanged={() => refresh(postId)} />
          <Txt v="xs" color={c.inkMuted} style={{ fontFamily: font.bold }} onPress={onReply}>{t('Reply')}</Txt>
          {canDelete ? <Txt v="xs" color={c.brand} onPress={() => void remove()}>{t('Delete')}</Txt> : null}
        </HRow>
      </View>
    </HRow>
  );
}

function CommentBox({ postId, replyTo, onCancelReply }: { postId: string; replyTo: PostComment | null; onCancelReply: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const me = useSession((s) => s.profile);
  const refresh = useRefreshPosts();
  const awayToday = useAwayToday();
  const people = (useTeamDirectory().data ?? []).filter((p) => p.id !== me?.id && !awayToday(p));
  const [body, setBody] = useState('');
  const [draft, setDraft] = useState<Draft[]>([]);
  const [mentions, setMentions] = useState<Row[]>([]);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = (!!body.trim() || draft.length > 0) && body.trim().length <= 1000 && !busy;
  const send = async () => {
    if (!me || !ready) return;
    setBusy(true);
    try {
      const id = randomUUID();
      // Comment files live under the comment's own id: <comment>/<me>/<file>.
      const media = await uploadMedia(id, me.id, draft, setDraft);
      await rpc('team_post_comment', { p_id: id, p_post: postId, p_body: body.trim(), p_reply_to: replyTo?.id ?? null, p_media: media, p_mentions: mentions.map((m) => m.id) });
      setBody(''); setDraft([]); setMentions([]); onCancelReply(); refresh(postId);
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 8 }}>
      {replyTo ? <HRow gap={8}><Txt v="xs" color={c.inkMuted} style={{ flex: 1 }}>{t('Replying to {{name}}', { name: replyTo.full_name })}</Txt><Txt v="xs" color={c.blue} onPress={onCancelReply}>{t('Cancel reply')}</Txt></HRow> : null}
      {mentions.length ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>{mentions.map((p) => <Button key={p.id} small kind="ghost" icon="x" title={p.full_name} onPress={() => setMentions(mentions.filter((x) => x.id !== p.id))} />)}</HRow> : null}
      <DraftStrip draft={draft} setDraft={setDraft} busy={busy} />
      <HRow gap={6}>
        <Pressable accessibilityLabel={t('Photos or video')} disabled={busy} onPress={async () => { const d = await pickMedia(30 - draft.length, t); setDraft([...draft, ...d].slice(0, 30)); }} style={{ padding: 8 }}><Icon name="image-plus" size={20} color={c.inkMuted} /></Pressable>
        <Pressable accessibilityLabel={t('Mention colleagues')} disabled={busy} onPress={() => setPicking(true)} style={{ padding: 8 }}><Icon name="at-sign" size={20} color={c.inkMuted} /></Pressable>
        <TextInput value={body} onChangeText={setBody} maxLength={1000} multiline placeholder={t('Write a comment')} placeholderTextColor={c.inkFaint}
          style={{ flex: 1, minHeight: 42, maxHeight: 120, borderRadius: 21, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: c.cardAlt, color: c.ink, fontFamily: font.medium, ...dirStyle(body) }} />
        <Pressable accessibilityLabel={t('Send')} disabled={!ready} onPress={() => void send()} style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: ready ? c.hero : c.cardAlt }}>
          <Icon name="send" size={18} color={ready ? '#fff' : c.inkFaint} />
        </Pressable>
      </HRow>
      <Sheet visible={picking} onClose={() => setPicking(false)} title={t('Mention colleagues')}>
        <SearchField value={q} onChange={setQ} placeholder={t('Search colleagues')} />
        {people.filter((p) => !mentions.some((m) => m.id === p.id) && String(p.full_name).toLowerCase().includes(q.toLowerCase())).slice(0, 30).map((p) => (
          <Pressable key={p.id} onPress={() => { setMentions([...mentions, p]); setPicking(false); setQ(''); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 }}>
            <PersonAvatar person={p} size={36} /><Txt v="body">{p.full_name}</Txt>
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}
