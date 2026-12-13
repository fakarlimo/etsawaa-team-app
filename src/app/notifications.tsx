import { FlatList } from 'react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { command } from '../portal/lib/api';
import { dateText } from '../portal/lib/domain';
import { useSession } from '../state/session';
import { Screen } from '../ui/Screen';
import { Button, Empty, HeaderButton, IconBox } from '../ui/primitives';
import { Chips, ListRow } from '../ui/controls';
import { toast } from '../ui/Overlays';
import { useNotes, useOpenNotification } from '../features/notifications/data';
import { noteBody } from '../features/notifications/open';

/** All my notifications, all or unread only; each opens its page. */
export default function Notifications() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const me = useSession((s) => s.profile?.id);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const all = useNotes(me ?? '');
  const unread = useNotes(me ?? '', true);
  const openNotification = useOpenNotification();
  const q = tab === 'all' ? all : unread;
  const shown = useMemo(() => q.data?.pages.flatMap((page) => page.items) ?? [], [q.data]);
  const readAll = async () => {
    try { await command('read_notifications', {}); await qc.invalidateQueries({ queryKey: ['notes'] }); toast(t('Saved successfully')); }
    catch { toast(t('Something went wrong')); }
  };
  return (
    <Screen title={t('Notifications')} scroll={false}
      actions={<HeaderButton icon="check-check" label={t('Mark all read')} onPress={() => void readAll()} />}>
      <Chips bleed={false} value={tab} onChange={setTab} items={[{ key: 'all', label: t('All'), count: all.data?.pages[0]?.count }, { key: 'unread', label: t('notes.unread'), count: unread.data?.pages[0]?.count }]} />
      <FlatList style={{ flex: 1 }} data={shown} keyExtractor={(n) => n.id} refreshing={q.isRefetching} onRefresh={() => void q.refetch()}
        onEndReached={() => { if (q.hasNextPage && !q.isFetching && !q.isError) void q.fetchNextPage(); }}
        ListFooterComponent={q.isError ? <Button title={t('Retry')} onPress={() => void q.refetch()} /> : undefined}
        ListEmptyComponent={q.isError ? undefined : <Empty icon="bell" title={q.isLoading ? t('Loading') : t('No notifications yet')} />}
        renderItem={({ item: n }) => (
          <ListRow key={n.id} leading={<IconBox name="bell" tone={n.read_at ? 'gray' : 'brand'} size={40} />}
            title={t(String(n.title))} sub={[noteBody(n), dateText(n.created_at, i18n.language, true)].filter(Boolean).join('\n')}
            trailing={!n.read_at ? <IconBox name="dot" tone="brand" size={14} /> : undefined}
            onPress={() => openNotification(n)} />
        )} />
    </Screen>
  );
}
