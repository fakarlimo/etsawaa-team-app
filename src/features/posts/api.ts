import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { rpc } from '../../portal/lib/api';
import { nextPostPage, type Post, type PostPage } from '../../portal/lib/posts';
import type { Row } from '../../portal/lib/domain';
import { removeFiles } from '../../portal/lib/media-store';
import { BUCKET, VIDEO_BUCKET } from '../../portal/features/team/team-api';

export type PostComment = {
  id: string; author_id: string; full_name: string; avatar_path?: string | null; body: string; created_at: string;
  parent_id?: string | null; deleted_at?: string | null; mentions: { id: string; full_name: string }[];
  media: Row[]; reactions: { profile_id: string; full_name: string; reaction: string }[]; mine: string | null;
};

/** Newest first, paged by time and id; `author` limits it to one person's posts (their profile). */
export function usePosts(author?: string, limit = 8, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['posts', author ?? 'all', limit],
    enabled,
    initialPageParam: undefined as undefined | { p_before: string; p_before_id: string },
    queryFn: ({ pageParam }) => rpc<PostPage>('team_posts_page', { p_author: author ?? null, p_limit: limit, ...(pageParam ?? {}) }),
    getNextPageParam: (page) => nextPostPage(page),
  });
}

export function usePost(id: string) {
  return useQuery({ queryKey: ['post', id], enabled: !!id, queryFn: () => rpc<Post>('team_post_get', { p_id: id }) });
}

export function usePostComments(id: string) {
  return useQuery({ queryKey: ['post-comments', id], enabled: !!id, queryFn: () => rpc<PostComment[]>('team_post_comments', { p_post: id }) });
}

/** Refresh every list and page that may show this post. */
export function useRefreshPosts() {
  const cache = useQueryClient();
  return (id?: string) => {
    void cache.invalidateQueries({ queryKey: ['posts'] });
    if (id) { void cache.invalidateQueries({ queryKey: ['post', id] }); void cache.invalidateQueries({ queryKey: ['post-comments', id] }); }
  };
}

/** Removes the files a deleted post or comment returns (photos, videos, video posters). */
export async function removeMedia(paths: { storage_path: string; media_type: string; poster_path?: string | null }[]) {
  const photos = paths.filter((p) => p.media_type !== 'video').map((p) => p.storage_path).concat(paths.map((p) => p.poster_path || '').filter(Boolean));
  const videos = paths.filter((p) => p.media_type === 'video').map((p) => p.storage_path);
  if (photos.length) await removeFiles(BUCKET, photos).catch(() => undefined);
  if (videos.length) await removeFiles(VIDEO_BUCKET, videos).catch(() => undefined);
}
