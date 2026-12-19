import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { errorText, rpc } from '../../portal/lib/api';
import { feelingEmoji, feelings, postDateTime, postPath, type Post, type PostMedia } from '../../portal/lib/posts';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { confirmAction } from '../../ui/confirm';
import { Sheet, toast } from '../../ui/Overlays';
import { Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { PersonAvatar, PhotoView, useMediaUrls, type MediaItem } from '../team/parts';
import { removeMedia, useRefreshPosts } from './api';
import { PostComposer } from './PostComposer';
import { PostReactions } from './Reactions';

const profileOf = (id: string) => `/people/${id}` as Href;

/** Author, feeling and "with" names, then the date and time in Cairo. */
function PostHead({ post, menu }: { post: Post; menu?: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const sep = t('Mention separator');
  return (
    <HRow gap={10} style={{ alignItems: 'flex-start' }}>
      <Pressable onPress={() => router.push(profileOf(post.author.id))}><PersonAvatar person={post.author} size={40} story={post.author.id} /></Pressable>
      <View style={{ flex: 1, gap: 1 }}>
        <Txt v="body">
          <Txt v="bodyBold" onPress={() => router.push(profileOf(post.author.id))}>{post.author.full_name}</Txt>
          {post.feeling && feelings[post.feeling] ? <Txt v="body" color={c.inkMuted}> · {feelingEmoji[post.feeling]?.emoji} {t(feelings[post.feeling])}</Txt> : null}
          {post.mentions.length ? <Txt v="body" color={c.inkMuted}> {t('with')} {post.mentions.map((m, i) => (
            <Txt key={m.id} v="bodyBold" color={c.blue} onPress={() => router.push(profileOf(m.id))}>{i ? sep : ''}{m.full_name}</Txt>
          ))}</Txt> : null}
        </Txt>
        <Pressable onPress={() => router.push(postPath(post.id) as Href)}><Txt v="xs" color={c.inkMuted}>{postDateTime(post.created_at, i18n.language)}</Txt></Pressable>
      </View>
      {menu ? <Pressable accessibilityLabel={t('More')} onPress={menu} hitSlop={10} style={{ padding: 4 }}><Icon name="ellipsis-vertical" size={18} color={c.inkMuted} /></Pressable> : null}
    </HRow>
  );
}

/** Up to 4 tiles; the fourth shows how many more. A tap opens the full-screen viewer. */
export function PostMediaGrid({ media, onChanged, initial }: { media: PostMedia[]; onChanged?: () => void; initial?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState<string | null>(initial && media.some((m) => m.id === initial) ? initial : null);
  const photos = useMediaUrls(media.filter((m) => m.media_type === 'photo' && !m.url).map((m) => m.storage_path));
  const posters = useMediaUrls(media.map((m) => m.poster_path || '').filter(Boolean));
  if (!media.length) return null;
  const items = media.slice(0, 4);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, borderRadius: 14, overflow: 'hidden' }}>
      {items.map((m, i) => {
        const uri = m.media_type === 'video' ? m.poster_url || (m.poster_path ? posters[m.poster_path] : '') : m.url || photos[m.storage_path];
        const wide = items.length === 1 || (i === 0 && items.length !== 2);
        return (
          <Pressable key={m.id} onPress={() => setOpen(m.id)} style={{ width: wide ? '100%' : items.length === 2 ? '49.4%' : '32.6%', aspectRatio: wide ? (items.length === 1 ? Math.max(0.8, Math.min(1.8, m.width / Math.max(1, m.height))) : 16 / 9) : 1, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
            {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
            {m.media_type === 'video' ? <View style={{ position: 'absolute', backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 22, padding: 10 }}><Icon name="play" size={20} color="#fff" /></View> : null}
            {i === 3 && media.length > 4 ? <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><Txt v="h2" color="#fff">+{media.length - 4}</Txt></View> : null}
          </Pressable>
        );
      })}
      {open ? <PhotoView photoId={open} photos={media as unknown as MediaItem[]} onClose={() => setOpen(null)} onChanged={() => onChanged?.()}
        onMove={(by) => { const at = media.findIndex((p) => p.id === open); const n = media[(at + by + media.length) % media.length]; if (n) setOpen(n.id); }} /> : null}
    </View>
  );
}

function PostText({ post }: { post: Post }) {
  return (
    <>
      {post.title ? <Txt v="h3" selectable>{post.title}</Txt> : null}
      {post.body ? <Txt v="body" selectable style={{ lineHeight: 24 }}>{post.body}</Txt> : null}
    </>
  );
}

/** A post in a list or on its page: text, media, the shared original, reactions, comment and share. */
export function PostCard({ post, onChanged, onDeleted, detail, openPhoto }: { post: Post; onChanged?: () => void; onDeleted?: () => void; detail?: boolean; openPhoto?: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const me = useSession((s) => s.profile);
  const refresh = useRefreshPosts();
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const changed = () => { refresh(post.id); onChanged?.(); };
  const canDelete = post.author.id === me?.id || me?.role === 'administrator';
  const remove = async () => {
    setMenu(false);
    if (!(await confirmAction({ title: 'Delete post', message: 'The post will be deleted for everyone.', confirmLabel: 'Delete', danger: true }))) return;
    try { const paths = await rpc<{ storage_path: string; media_type: string; poster_path?: string | null }[]>('team_post_delete', { p_id: post.id }); await removeMedia(paths ?? []); refresh(post.id); onDeleted?.(); }
    catch (e) { toast(errorText(e)); }
  };
  const open = () => { if (!detail) router.push(postPath(post.id) as Href); };
  const original = post.original;
  return (
    <Card style={{ gap: 10 }}>
      <PostHead post={post} menu={canDelete ? () => setMenu(true) : undefined} />
      <Pressable disabled={detail} onPress={open} style={{ gap: 6 }}><PostText post={post} /></Pressable>
      <PostMediaGrid media={post.media} onChanged={changed} initial={openPhoto} />
      {post.is_share ? (
        original ? (
          <Pressable onPress={() => router.push(postPath(original.id) as Href)} style={{ gap: 8, borderWidth: 1, borderColor: c.line, borderRadius: 16, padding: 12 }}>
            <PostHead post={original} />
            <PostText post={original} />
            <PostMediaGrid media={original.media} />
          </Pressable>
        ) : <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 16, padding: 12 }}><Txt v="small" color={c.inkMuted}>{t('Original post unavailable')}</Txt></View>
      ) : null}
      {post.comments_count || post.shares_count ? (
        <HRow gap={12} style={{ justifyContent: 'flex-end' }}>
          {post.comments_count ? <Txt v="xs" color={c.inkMuted} onPress={open}>{t('{{count}} comments', { count: post.comments_count })}</Txt> : null}
          {post.shares_count ? <Txt v="xs" color={c.inkMuted}>{t('{{count}} shares', { count: post.shares_count })}</Txt> : null}
        </HRow>
      ) : null}
      <View style={{ height: 1, backgroundColor: c.line }} />
      <HRow gap={8} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flexShrink: 1 }}><PostReactions kind="post" itemId={post.id} reactions={post.reactions} mine={post.mine} onChanged={changed} /></View>
        <HRow gap={6}>
          {!detail ? <Pressable onPress={open} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: c.cardAlt }}>
            <Icon name="message-circle" size={16} color={c.inkMuted} /><Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{t('Comment')}</Txt>
          </Pressable> : null}
          <Pressable onPress={() => setSharing(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: c.cardAlt }}>
            <Icon name="share-2" size={16} color={c.inkMuted} /><Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{t('Share')}</Txt>
          </Pressable>
        </HRow>
      </HRow>
      <Sheet visible={menu} onClose={() => setMenu(false)} title={t('Post')}>
        <Pressable onPress={() => void remove()} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Icon name="trash" size={18} color={c.brand} /><Txt v="body" color={c.brand}>{t('Delete post')}</Txt>
        </Pressable>
      </Sheet>
      {sharing ? <PostComposer share={post.is_share && original ? original : post} onClose={() => setSharing(false)} onSaved={() => refresh(post.id)} /> : null}
    </Card>
  );
}
