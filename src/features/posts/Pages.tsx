import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { rpc } from '../../portal/lib/api';
import { postDateTime, postPath, type Post } from '../../portal/lib/posts';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Screen } from '../../ui/Screen';
import { Button, Card, Empty, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { PersonAvatar } from '../team/parts';
import { usePost, usePosts } from './api';
import { PostCard } from './PostCard';
import { PostComments } from './PostComments';
import { PostComposer } from './PostComposer';

/** The box that opens the post composer. */
export function ComposerButton({ onPosted }: { onPosted?: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const me = useSession((s) => s.profile);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderRadius: 20, padding: 12 }}>
        <PersonAvatar person={me ?? undefined} size={36} /><Txt v="body" color={c.inkMuted} style={{ flex: 1 }}>{t('Write a post…')}</Txt><Icon name="image-plus" size={20} color={c.brand} />
      </Pressable>
      {open ? <PostComposer onClose={() => setOpen(false)} onSaved={onPosted} /> : null}
    </>
  );
}

/** A paged list of posts: everyone's (the feed) or one person's (their profile). */
export function PostList({ author }: { author?: string }) {
  const { t } = useTranslation();
  const q = usePosts(author);
  const rows = (q.data?.pages ?? []).flatMap((p) => p.rows);
  return (
    <View style={{ gap: 12 }}>
      {!rows.length && !q.isPending ? <Empty icon="message-square" title={t('No posts yet')} /> : null}
      {rows.map((p) => <PostCard key={p.id} post={p} />)}
      {q.hasNextPage ? <Button kind="soft" title={t(q.isFetchingNextPage ? 'Loading' : 'Show older posts')} disabled={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} /> : null}
    </View>
  );
}

/** /feed: everyone's posts, newest first, with the composer on top. Opening it marks posts as seen. */
export function FeedPage() {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const q = usePosts();
  const newest = q.data?.pages[0]?.rows[0]?.created_at;
  useEffect(() => {
    if (!newest) return;
    const through = Date.parse(newest) > Date.now() ? new Date().toISOString() : newest;
    void rpc('team_post_seen', { p_through: through }).then(() => cache.invalidateQueries({ queryKey: ['posts', 'all', 3] })).catch(() => undefined);
  }, [newest, cache]);
  return (
    <Screen title={t('Posts')} onRefresh={() => void q.refetch()}>
      <ComposerButton />
      <PostList />
    </Screen>
  );
}

/** /posts/:id: the post, then its comments and the comment box. */
export function PostPage({ id, photo }: { id: string; photo?: string }) {
  const { t } = useTranslation();
  const q = usePost(id);
  return (
    <Screen title={t('Post')} loading={q.isPending} onRefresh={() => void q.refetch()}>
      {q.isError ? <Empty icon="message-square" title={t('Original post unavailable')} /> : null}
      {q.data ? <PostCard post={q.data} detail openPhoto={photo} onDeleted={() => router.back()} /> : null}
      {q.data ? <Card><PostComments postId={id} /></Card> : null}
    </Screen>
  );
}

/** Home: the three newest posts, how many are new since my last visit, and a way into the feed. */
export function LatestPosts() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const q = usePosts(undefined, 3);
  const page = q.data?.pages[0];
  const rows: Post[] = page?.rows ?? [];
  if (!q.isPending && !rows.length) return null;
  return (
    <Card style={{ gap: 10 }}>
      <HRow gap={8}>
        <Txt v="h3" style={{ flex: 1 }}>{t('Latest posts')}</Txt>
        {page?.new_count ? <View style={{ backgroundColor: c.badge, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}><Txt v="xs" color="#fff" style={{ fontFamily: font.bold }}>{t('{{count}} new posts', { count: page.new_count })}</Txt></View> : null}
      </HRow>
      {rows.map((p) => (
        <Pressable key={p.id} onPress={() => router.push(postPath(p.id) as Href)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <PersonAvatar person={p.author} size={36} story={p.author.id} />
          <View style={{ flex: 1 }}>
            <Txt v="small" style={{ fontFamily: font.bold }} lines={1}>{p.author.full_name}</Txt>
            <Txt v="xs" color={c.inkMuted} lines={2}>{p.title || p.body || (p.media.length ? t(p.media[0].media_type === 'video' ? 'Post video' : 'Post photo') : p.is_share ? t('Share') : '')}</Txt>
          </View>
          <Txt v="xs" color={c.inkMuted}>{postDateTime(p.created_at, i18n.language).split(/[،,] /)[0]}</Txt>
        </Pressable>
      ))}
      <Button kind="soft" icon="message-square" title={t('Open posts')} onPress={() => router.push('/feed' as Href)} />
    </Card>
  );
}
