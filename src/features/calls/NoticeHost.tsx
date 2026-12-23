import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { usePathname } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import i18n from '../../portal/lib/i18n';
import { supabase } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { callsNative } from '../../../modules/etsawaa-calls';
import { noteBody } from '../notifications/open';
import { useCalls } from './callStore';
import { useMeetingCall } from '../meetings/meetingCall';
import { ringer } from './ringer';

/** New notifications: our own tone while the app is open; on iPhone also a phone notification while it is in the background. */
export function NoticeHost({ me }: { me: string }) {
  const qc = useQueryClient();
  const pathname = usePathname();
  const path = useRef(pathname);
  useEffect(() => { path.current = pathname; }, [pathname]);
  useEffect(() => {
    if (!me) return;
    const seen = new Set<string>();
    const channel = supabase.channel(`notices:${me}:${Math.random().toString(36).slice(2, 10)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }, ({ new: n }: { new: Row }) => {
        const id = String(n.id);
        if (seen.has(id)) return;
        seen.add(id);
        void qc.invalidateQueries({ queryKey: ['notes'] });
        if (AppState.currentState === 'active') {
          // Silent inside that very chat, and never over a call or a meeting.
          if (path.current === n.href || useCalls.getState().active || useMeetingCall.getState().call?.room) return;
          ringer.notice();
        } else callsNative?.showNotice?.(id, i18n.t(String(n.title ?? '')), noteBody(n));
      }).subscribe();
    const clear = () => callsNative?.clearNotices?.();
    clear();
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') clear(); });
    return () => { void supabase.removeChannel(channel); app.remove(); };
  }, [me, qc]);
  return null;
}
