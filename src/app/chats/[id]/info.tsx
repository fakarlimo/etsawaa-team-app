import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../state/session';
import { Screen } from '../../../ui/Screen';
import { Empty } from '../../../ui/primitives';
import { chatSummaries } from '../../../features/chats/api';
import { ChatRoomInfo } from '../../../features/chats/StartChat';

export default function ChatInfo() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession((s) => s.profile?.id ?? '');
  const rooms = useQuery({ queryKey: ['hug-chat', me, 'rooms'], enabled: !!me, queryFn: () => chatSummaries(me) });
  const room = rooms.data?.find((r) => r.id === id);
  return (
    <Screen title={t(room?.kind === 'direct' ? 'Chat details' : 'Group info')} loading={rooms.isPending}>
      {room ? <ChatRoomInfo key={room.id + (room.title ?? '')} room={room} me={me} /> : <Empty icon="message-circle" title={t('No chats found')} />}
    </Screen>
  );
}
