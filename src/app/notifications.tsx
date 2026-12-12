import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { command, useRows } from '../portal/lib/api';
import { dateText } from '../portal/lib/domain';
import { useSession } from '../state/session';
import { Screen } from '../ui/Screen';
import { Card, Empty, HeaderButton, IconBox } from '../ui/primitives';
import { Chips, ListRow } from '../ui/controls';
import { toast } from '../ui/Overlays';
import { noteBody, openNotification } from '../features/notifications/open';

/** All my notifications, all or unread only; each opens its page. */
export default function Notifications() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const me = useSession((s) => s.profile?.id);
  const q = useRows('notifications');
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const mine = (q.data ?? []).filter((n) => n.recipient_id === me).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const shown = tab === 'unread' ? mine.filter((n) => !n.read_at) : mine;
  const readAll = async () => {
    try { await command('read_notifications', {}); await qc.invalidateQueries({ queryKey: ['rows', 'notifications'] }); toast(t('Saved successfully')); }
    catch { toast(t('Something went wrong')); }
  };
  return (
    <Screen title={t('Notifications')} loading={q.isLoading} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}
      actions={<HeaderButton icon="check-check" label={t('Mark all read')} onPress={() => void readAll()} />}>
      <Chips bleed={false} value={tab} onChange={setTab} items={[{ key: 'all', label: t('All'), count: mine.length }, { key: 'unread', label: t('notes.unread'), count: mine.filter((n) => !n.read_at).length }]} />
      <Card tight>
        {shown.length ? shown.map((n) => (
          <ListRow key={n.id} leading={<IconBox name="bell" tone={n.read_at ? 'gray' : 'brand'} size={40} />}
            title={t(String(n.title))} sub={[noteBody(n), dateText(n.created_at, i18n.language, true)].filter(Boolean).join('\n')}
            trailing={!n.read_at ? <IconBox name="dot" tone="brand" size={14} /> : undefined}
            onPress={() => openNotification(n)} />
        )) : <Empty icon="bell" title={t('No notifications yet')} />}
      </Card>
    </Screen>
  );
}
