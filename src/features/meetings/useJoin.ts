import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useProfile, useIsAdmin } from '../../state/session';
import { useRows } from '../../portal/lib/api';
import { canJoinMeeting, JOIN_EARLY_MINUTES, meetingRoomOpen, silentWatcher } from '../../portal/lib/meetings';
import type { Row } from '../../portal/lib/domain';

export function useJoin(meeting?: Row) {
  const profile = useProfile();
  const admin = useIsAdmin();
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const invites = useRows('meeting_invitees', { filter: { column: 'meeting_id', values: [meeting?.id ?? ''] }, enabled: !!meeting?.id && admin }).data ?? [];
  useEffect(() => {
    if (!meeting) return;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [meeting]);
  const host = meeting?.created_by === profile?.id;
  // A non-invited administrator only watches, hidden, and only while the meeting is live.
  const silent = !!meeting && admin && silentWatcher(meeting, invites, profile);
  // Website f31f11a: a meeting can stay live after its last part closed; a silent watcher can't reopen it.
  const parts = useRows('meeting_parts', { filter: { column: 'meeting_id', values: [meeting?.id ?? ''] }, enabled: silent && meeting?.status === 'live', refetchInterval: 15000 }).data ?? [];
  const open = !!meeting && meetingRoomOpen(meeting.id, parts);
  const can = (at?: number) => !!meeting && (silent ? meeting.status === 'live' && open : canJoinMeeting(meeting, { host, admin, now: at }));
  const allowed = can(now);
  const minutes = Math.ceil((Date.parse(meeting?.starts_at) - now) / 60000 - JOIN_EARLY_MINUTES);
  const wait = !allowed && !silent && meeting?.status === 'scheduled' && minutes > 0 ? t('joinWait', { minutes }) : '';
  const empty = silent && meeting?.status === 'live' && !open;
  return { allowed, wait, silent, empty, canEnter: () => can() };
}
