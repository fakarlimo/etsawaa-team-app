import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useProfile, useIsAdmin } from '../../state/session';
import { canJoinMeeting, JOIN_EARLY_MINUTES } from '../../portal/lib/meetings';
import type { Row } from '../../portal/lib/domain';

export function useJoin(meeting?: Row) {
  const profile = useProfile();
  const admin = useIsAdmin();
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!meeting) return;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [meeting]);
  const host = meeting?.created_by === profile?.id;
  const allowed = !!meeting && canJoinMeeting(meeting, { host, admin, now });
  const minutes = Math.ceil((Date.parse(meeting?.starts_at) - now) / 60000 - JOIN_EARLY_MINUTES);
  const wait = !allowed && meeting?.status === 'scheduled' && minutes > 0 ? t('joinWait', { minutes }) : '';
  return { allowed, wait, canEnter: () => !!meeting && canJoinMeeting(meeting, { host, admin }) };
}
