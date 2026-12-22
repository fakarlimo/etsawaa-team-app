import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { clockText } from '../../portal/lib/meetings';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Txt } from '../../ui/primitives';
import { callOutcome, callSeconds, callsHistory, type Call } from './api';
import { useCalls } from './callStore';

/** The call log of one conversation, shown between its messages by time. */
export function useChatCalls(me: string, chatId: string) {
  return useQuery({ queryKey: ['calls-history', me, chatId], queryFn: () => callsHistory(chatId), staleTime: 15_000, refetchInterval: 30_000 }).data ?? [];
}

/** Calls after `from` (exclusive) and before `to` (exclusive, or open), oldest first. */
export const callsBetween = (calls: Call[], from: string | null, to: string | null) =>
  calls.filter((c) => (!from || c.created_at > from) && (!to || c.created_at < to)).sort((a, b) => a.created_at.localeCompare(b.created_at));

export function CallLogRow({ call, me, label }: { call: Call; me: string; label: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const out = callOutcome(call, me);
  const missed = out.tone === 'red';
  const time = new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(call.created_at));
  const text = `${t(out.key === 'Missed call' ? 'Missed call' : call.kind === 'video' ? 'Video call' : 'Voice call')}${out.key && out.key !== 'Missed call' ? ` · ${t(out.key)}` : !out.key ? ` · ${clockText(callSeconds(call))}` : ''}`;
  const live = call.status !== 'ended';
  return (
    <View style={{ alignItems: 'center', marginVertical: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${text}. ${t(live ? 'Join the call' : call.kind === 'video' ? 'Video call' : 'Voice call')}`}
        onPress={() => live ? void useCalls.getState().answer(call) : void useCalls.getState().start({ chat_id: call.chat_id ?? undefined, label }, call.kind)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: missed ? c.brandSoft : c.card, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: c.line }}>
        <Icon name={missed ? 'phone-missed' : call.kind === 'video' ? 'video' : call.started_by === me ? 'phone-outgoing' : 'phone-incoming'} size={15} color={missed ? c.brand : live ? c.ok : c.inkMuted} />
        <Txt v="small" color={missed ? c.brand : c.ink}>{live ? t('Ongoing call') : text}</Txt>
        <Txt v="xs" color={c.inkMuted}>{time}</Txt>
        {live ? <Txt v="xs" color={c.ok}>{t('Join the call')}</Txt> : null}
      </Pressable>
    </View>
  );
}
