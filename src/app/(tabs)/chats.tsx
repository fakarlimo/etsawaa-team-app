import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { rpc } from '../../portal/lib/api';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { BAR_SPACE, Screen } from '../../ui/Screen';
import { SkeletonScope } from '../../ui/Skeleton';
import { Bone, Empty, HeaderButton, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Chips, Fab, SearchField } from '../../ui/controls';
import { chatHistory, chatSummaries, chatTitle, stillLive, type ChatSummary, type ChatUnread } from '../../features/chats/api';
import { decryptChatMessage, type ChatPayload, type ChatPrivateKey } from '../../features/chats/crypto';
import { useChatIdentity } from '../../features/chats/live';
import { ChatRoomAvatar } from '../../features/chats/parts';
import { StoriesStrip, useChatStories } from '../../features/chats/StoriesStrip';
import { StartChat } from '../../features/chats/StartChat';

function ChatRow({ room, me, count, keyed, ring }: { room: ChatSummary; me: string; count: number; keyed: ChatPrivateKey | null; ring: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['hug-chat', me, 'messages', room.id, 'preview'], enabled: !!keyed, queryFn: () => chatHistory(me, room.id, undefined, 1) });
  const [summary, setSummary] = useState<ChatPayload>();
  const last = q.data?.rows[0];
  const wrap = last && q.data?.keys[last.id];
  useEffect(() => {
    let cur = true; setSummary(undefined);
    if (last?.ciphertext && last.iv && last.ephemeral_public_key && wrap && keyed) {
      void decryptChatMessage(last.id, { ciphertext: last.ciphertext, iv: last.iv, ephemeral_public_key: last.ephemeral_public_key }, me, wrap, keyed).then((d) => { if (cur) setSummary(d); }).catch(() => {});
    }
    return () => { cur = false; };
  }, [last?.id, last?.edited_at, wrap, me, keyed]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = last && stillLive(last) ? last.deleted_at ? 'This message was deleted' : summary?.text || (last.kind === 'voice' ? 'Voice message' : last.kind === 'system' ? 'Group members' : last.kind === 'story_reply' ? 'Story reply' : last.kind === 'text' ? 'Encrypted message could not be opened' : 'Open media')
    : room.kind === 'direct' ? 'Messages are encrypted from device to device.' : room.description || 'Group members';
  return (
    <Pressable onPress={() => router.push(`/chats/${room.id}` as Href)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.cardAlt : 'transparent' })}>
      <ChatRoomAvatar room={room} me={me} ring={ring} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <HRow gap={6}>
          {room.membership.pinned ? <Icon name="pin" size={13} color={c.inkMuted} /> : null}
          <Txt v="bodyBold" lines={1} style={{ flex: 1 }}>{t(chatTitle(room, me))}</Txt>
          {last && stillLive(last) ? <Txt v="xs" color={count ? c.brand : c.inkMuted}>{new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(last.created_at))}</Txt> : null}
        </HRow>
        <HRow gap={6}>
          <Txt v="small" color={c.inkMuted} lines={1} style={{ flex: 1 }}>{summary?.text === label ? label : t(label)}</Txt>
          {room.membership.muted_until && Date.parse(room.membership.muted_until) > Date.now() ? <Icon name="bell-off" size={13} color={c.inkFaint} /> : null}
          {count ? <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><Txt v="xs" color="#fff" style={{ fontFamily: font.heavy }}>{count}</Txt></View> : null}
        </HRow>
      </View>
    </Pressable>
  );
}

/** Chats tab: stories, search, chats / archived, new chat and new group. Encrypted end to end like Hug. */
export default function ChatsTab() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const me = useSession((s) => s.profile?.id ?? '');
  const identity = useChatIdentity(me);
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [start, setStart] = useState<'direct' | 'group'>();
  const rooms = useQuery({ queryKey: ['hug-chat', me, 'rooms'], enabled: !!me, queryFn: () => chatSummaries(me), refetchInterval: 30_000 });
  const unread = useQuery({ queryKey: ['hug-chat', me, 'unread'], enabled: !!me, queryFn: () => rpc<ChatUnread>('chat_unread_counts', {}) });
  const stories = useChatStories(me);
  useEffect(() => { if (me) void rpc('chat_sync', {}).then(() => rooms.refetch()).catch(() => {}); }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = rooms.data ?? [];
  const ring = (r: ChatSummary) => r.kind === 'direct' && stories.some((s) => s.author_id !== me && [r.direct_first, r.direct_second].includes(s.author_id) && !s.seen && !s.muted);
  const items = all.filter((r) => !r.membership.hidden && r.membership.archived === archived && t(chatTitle(r, me)).toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
    .sort((a, b) => Number(b.membership.pinned) - Number(a.membership.pinned) || Number(!!unread.data?.chats[b.id]) - Number(!!unread.data?.chats[a.id]) || b.created_at.localeCompare(a.created_at));
  const archivedCount = all.filter((r) => r.membership.archived && !r.membership.hidden).length;
  const header = (
    <View style={{ gap: 12, padding: 16, paddingBottom: 6 }}>
      <StoriesStrip />
      <SearchField value={q} onChange={setQ} placeholder={t('Search chats')} />
      <Chips value={archived ? 'archived' : 'all'} onChange={(k) => setArchived(k === 'archived')} items={[{ key: 'all', label: t('Chats') }, { key: 'archived', label: t('Archived chats'), count: archivedCount || undefined }]} />
      {identity.loading && !identity.key ? <HRow gap={8}><Icon name="lock-keyhole" size={14} color={c.inkMuted} /><Txt v="xs" color={c.inkMuted}>{t('chat.preparing')}</Txt></HRow> : null}
      {identity.error ? <Txt v="small" color={c.brand}>{t('Chat encryption could not be opened on this device.')}</Txt> : null}
    </View>
  );
  const loading = rooms.isPending;
  return (
    <Screen title={t('Chats')} back={false} tabbed scroll={false}
      actions={<><HeaderButton icon="phone" label={t('Calls')} onPress={() => router.push('/calls' as Href)} /><HeaderButton icon="shield-check" label={t('Chat privacy')} onPress={() => router.push('/chat-privacy' as Href)} /><HeaderButton icon="users" label={t('New group')} onPress={() => setStart('group')} /></>}
      fab={<Fab icon="message-square-plus" label={t('New chat')} onPress={() => setStart('direct')} />}>
      <SkeletonScope loading={loading}>
        {loading ? (
          <View>{header}{Array.from({ length: 7 }, (_, i) => <HRow key={i} style={{ paddingHorizontal: 16, paddingVertical: 10 }}><Bone style={{ width: 52, height: 52, borderRadius: 26 }} /><View style={{ flex: 1, gap: 6 }}><Bone style={{ height: 14, width: '60%', borderRadius: 6 }} /><Bone style={{ height: 12, width: '85%', borderRadius: 6 }} /></View></HRow>)}</View>
        ) : (
          <FlashList data={items} keyExtractor={(r) => r.id} ListHeaderComponent={header} contentContainerStyle={{ paddingBottom: BAR_SPACE + 60 }}
            refreshControl={<RefreshControl refreshing={rooms.isRefetching} onRefresh={() => void rooms.refetch()} tintColor={c.brand} colors={[c.brand]} />}
            renderItem={({ item }) => <ChatRow room={item} me={me} count={unread.data?.chats[item.id] ?? 0} keyed={identity.key} ring={ring(item)} />}
            ListEmptyComponent={<Empty icon="message-circle" title={t('No chats found')} text={t('Choose a chat or start a new conversation.')} />} />
        )}
      </SkeletonScope>
      {start ? <StartChat me={me} group={start === 'group'} onClose={() => setStart(undefined)} onRoom={(id) => router.push(`/chats/${id}` as Href)} /> : null}
    </Screen>
  );
}
