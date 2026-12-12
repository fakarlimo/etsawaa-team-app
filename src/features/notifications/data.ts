import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from '../../ui/Overlays';
import { supabase, command } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { openNotification } from './open';

type Page = { items: Row[]; count: number };
export function useNotes(me: string, unread = false) {
  return useInfiniteQuery({
    queryKey: ['notes', me, unread], enabled: !!me, initialPageParam: 0,
    queryFn: async ({ pageParam, signal }): Promise<Page> => {
      let query = supabase.from('notifications').select('id,title,body,href,created_at,read_at', { count: 'exact' }).eq('recipient_id', me);
      if (unread) query = query.is('read_at', null);
      const { data, count, error } = await query.order('created_at', { ascending: false }).order('id').range(pageParam, pageParam + 29).abortSignal(signal);
      if (error) throw error;
      return { items: data, count: count ?? 0 };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((total, page) => total + page.items.length, 0);
      return last.items.length && loaded < last.count ? loaded : undefined;
    },
  });
}

export function useOpenNotification() {
  const cache = useQueryClient();
  const { t } = useTranslation();
  return async (n: Row) => {
    const stamp = new Date().toISOString();
    openNotification(n);
    if (n.read_at) return;
    const filter = { queryKey: ['notes'] };
    await cache.cancelQueries(filter);
    const previous = cache.getQueriesData<InfiniteData<Page>>(filter);
    for (const [key, data] of previous) {
      if (!data) continue;
      cache.setQueryData(key, { ...data, pages: data.pages.map((page) => ({
        count: Math.max(0, page.count - (key[2] ? 1 : 0)),
        items: key[2] ? page.items.filter((item) => item.id !== n.id)
          : page.items.map((item) => item.id === n.id ? { ...item, read_at: stamp } : item),
      })) });
    }
    try { await command('read_notifications', { id: n.id }); }
    catch {
      for (const [key, data] of previous) if (cache.getQueryData(key)) cache.setQueryData(key, data);
      toast(t('Something went wrong'));
    } finally { await cache.invalidateQueries(filter); }
  };
}
