import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import i18n from '../../portal/lib/i18n';
import { supabase } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { callsNative, staysAwake } from '../../../modules/etsawaa-calls';
import { noteBody } from '../notifications/open';
import { useCalls } from './callStore';
import { useMeetingCall } from '../meetings/meetingCall';
import { useBanner } from './Banner';
import { refreshMissed, showMissed, showMissedLater } from './missed';
import { useOpenChat } from './openChat';
import { ringer } from './ringer';

/** New notifications: our own tone while the app is open; on iPhone also a phone notification while it is in the background. Missed calls always reach the phone's notifications. */
export function NoticeHost({ me }: { me: string }) {
  const qc = useQueryClient();
  const pathname = usePathname();
  const path = useRef(pathname);
  useEffect(() => { path.current = pathname; }, [pathname]);
  const chat = useOpenChat();
  const openChat = useRef(chat.open);
  useEffect(() => { openChat.current = chat.open; });
  useEffect(() => {
    if (!me) return;
    const seen = new Set<string>();
    const channel = supabase.channel(`notices:${me}:${Math.random().toString(36).slice(2, 10)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }, ({ new: n }: { new: Row }) => {
        const id = String(n.id);
        if (seen.has(id)) return;
        seen.add(id);
        void qc.invalidateQueries({ queryKey: ['notes'] });
        const front = AppState.currentState === 'active';
        const title = i18n.t(String(n.title ?? ''));
        if (n.kind === 'missed_call') {
          refreshMissed(qc);
          // Android in the background: the server's push already put it there.
          if (front || staysAwake) showMissed(n, front);
          if (!front) return;
          useBanner.setState({ note: { id, icon: 'phone-missed', title, hint: i18n.t('calls.openHistory'), onPress: () => router.push('/calls?tab=history' as Href) } });
          if (!useCalls.getState().active && !useMeetingCall.getState().call?.room) ringer.notice();
          return;
        }
        if (front) {
          // In a call: no tone, but show who wrote, so the chat can be opened without ending the call.
          const room = String(n.href ?? '').match(/^\/chats\/([^/?]+)$/)?.[1];
          if (n.kind === 'chat_message' && room && path.current !== n.href && useCalls.getState().active) {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
            useBanner.setState({ note: { id, icon: 'message-circle', title, hint: i18n.t('calls.openChatHint'), onPress: () => openChat.current(room) } });
            return;
          }
          // Silent inside that very chat, and never over a call or a meeting.
          if (path.current === n.href || useCalls.getState().active || useMeetingCall.getState().call?.room) return;
          ringer.notice();
        } else callsNative?.showNotice?.(id, title, noteBody(n));
      }).subscribe();
    const clear = () => callsNative?.clearNotices?.();
    clear();
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') { clear(); refreshMissed(qc); }
      else if (s === 'background') void showMissedLater(me);
    });
    return () => { void supabase.removeChannel(channel); app.remove(); };
  }, [me, qc]);
  return null;
}
