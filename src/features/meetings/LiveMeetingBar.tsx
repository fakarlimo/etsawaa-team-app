import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useRows } from '../../portal/lib/api';
import { isAdminRole } from '../../portal/lib/domain';
import { meetingState, visibleMeetings } from '../../portal/lib/meetings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Icon, Row as HRow, Txt } from '../../ui/primitives';

/**
 * Same rule as the website sidebar's live bar: meetings I can see (invited, or all for admins),
 * read every 30 seconds; when one is live, "Live now: <title>" with a Join button. The earliest started wins.
 */
export function LiveMeetingBar() {
  const { c } = useTheme();
  const { t } = useTranslation();
  const profile = useSession((s) => s.profile);
  const meetings = useRows('meetings', { columns: 'id,title,starts_at,duration_minutes,status,created_by', filter: { column: 'status', values: ['live'] }, refetchInterval: 30000, enabled: !!profile });
  const invites = useRows('meeting_invitees', { refetchInterval: 30000, enabled: !!profile });
  const live = visibleMeetings(meetings.data ?? [], invites.data ?? [], profile?.id || '', isAdminRole(profile?.role))
    .filter((m) => meetingState(m) === 'live')
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))[0];
  if (!live) return null;
  return (
    <HRow gap={10} style={{ marginTop: 10, backgroundColor: c.onHeroSoft, borderRadius: 16, paddingVertical: 8, paddingStart: 12, paddingEnd: 8 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.badge }} />
      <Icon name="video" size={18} color={c.onHero} />
      <Txt v="small" color={c.onHero} lines={1} style={{ flex: 1, fontFamily: font.bold }}>{t('Live now')}: {live.title}</Txt>
      <Button small kind="soft" title={t('Join')} onPress={() => router.push(`/meetings/${live.id}/room` as Href)} />
    </HRow>
  );
}
