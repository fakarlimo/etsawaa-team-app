import { View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../state/session';
import { useTheme } from '../../../theme/ThemeProvider';
import { Screen } from '../../../ui/Screen';
import { Bone, Empty, Txt } from '../../../ui/primitives';
import { chatSummaries } from '../../../features/chats/api';
import { useChatIdentity } from '../../../features/chats/live';
import { Conversation } from '../../../features/chats/Conversation';
import { useChatStories } from '../../../features/chats/StoriesStrip';

export default function ChatRoute() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession((s) => s.profile?.id ?? '');
  const identity = useChatIdentity(me);
  const rooms = useQuery({ queryKey: ['hug-chat', me, 'rooms'], enabled: !!me, queryFn: () => chatSummaries(me), refetchInterval: 30_000 });
  const stories = useChatStories(me);
  const room = rooms.data?.find((r) => r.id === id);
  if (room && identity.key) {
    const ring = room.kind === 'direct' && stories.some((s) => s.author_id !== me && [room.direct_first, room.direct_second].includes(s.author_id) && !s.seen && !s.muted);
    return <><Stack.Screen options={{ headerShown: false }} /><Conversation key={room.id} me={me} room={room} rooms={rooms.data ?? []} identity={identity.key} ring={ring} /></>;
  }
  return (
    <Screen title={t('Chats')} loading={rooms.isPending || identity.loading}>
      {!rooms.isPending && !room ? <Empty icon="message-circle" title={t('No chats found')} />
        : identity.error ? <Txt v="body" color={c.brand}>{t('Chat encryption could not be opened on this device.')}</Txt>
          : <View style={{ gap: 12 }}><Txt v="small" color={c.inkMuted}>{t('chat.preparing')}</Txt>{Array.from({ length: 6 }, (_, i) => <Bone key={i} style={{ height: 52, width: i % 2 ? '70%' : '55%', borderRadius: 18, alignSelf: i % 2 ? 'flex-end' : 'flex-start' }} />)}</View>}
    </Screen>
  );
}
