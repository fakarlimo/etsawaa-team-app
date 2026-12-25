import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { cairoDate } from '../../portal/lib/workspace';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { openPath } from '../../ui/nav';
import { Button, Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { useHasPay, usePayoutMethods } from '../profile/parts';
import { AnnouncementForm } from '../team/announcements';
import { SocialLinks } from './SocialLinks';
import type { useHome } from './data';

/* The dashboard parts of the home page (the website merged its dashboard into Home). */
type Home = ReturnType<typeof useHome>;

/** Administrators and the sales manager: the company's social accounts, and announce. */
export function HomeActions({ onAnnounced }: { onAnnounced: () => void }) {
  const { t } = useTranslation();
  const system = useSession((s) => s.profile?.role === 'administrator');
  const [announce, setAnnounce] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <SocialLinks />
      {system ? <Button kind="soft" icon="megaphone" title={t('Announce to the team')} onPress={() => setAnnounce(true)} /> : null}
      <AnnouncementForm visible={announce} onClose={() => setAnnounce(false)} onSaved={onAnnounced} />
    </View>
  );
}

export function PayoutNotice() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const hasPay = useHasPay();
  const profile = useSession((s) => s.profile);
  const q = usePayoutMethods(hasPay ? profile?.id : undefined);
  if (!hasPay || !q.isSuccess || q.data.some((m) => m.slot === 'primary')) return null;
  return (
    <Card style={{ backgroundColor: c.warnSoft }}>
      <HRow gap={10}><Icon name="wallet" size={22} color={c.warn} /><Txt v="small" style={{ flex: 1 }}>{t('Add your salary payout method so we can transfer your earnings.')}</Txt></HRow>
      <Button small kind="soft" title={t('Add now')} onPress={() => openPath('/(tabs)/account?tab=payout')} />
    </Card>
  );
}

/** Cycle end and the next salary and rewards paydays. */
export function UpcomingDates({ h }: { h: Home }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const { cycle, prev, day } = h;
  const next = (key: string) => [prev?.[key], cycle?.[key]].filter((d): d is string => !!d && d >= day).sort()[0];
  const rows = ([['Cycle ends', cycle?.ends_on], ['Salary payday', next('salary_due_on')], ['Rewards payday', next('incentive_due_on')]] as [string, string | undefined][]).filter(([, d]) => !!d) as [string, string][];
  if (!rows.length) return null;
  const locale = i18n.language === 'ar' ? 'ar-EG' : 'en-GB';
  const short = (d: string) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00Z`));
  const until = (d: string) => {
    const n = Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86400000);
    return n <= 0 ? t('Today') : n === 1 ? t('Tomorrow') : t('In {{count}} days', { count: n });
  };
  return (
    <Card>
      <Txt v="h3">{t('Upcoming dates')}</Txt>
      {rows.map(([label, d]) => (
        <HRow key={label} style={{ justifyContent: 'space-between' }}><Txt v="body" style={{ flex: 1 }}>{t(label)}</Txt><Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{short(d)} · {until(d)}</Txt></HRow>
      ))}
    </Card>
  );
}

/** Today's own work records: merchants added, comments, photo posts and voice notes. */
export function useMyEvents(me: string, day: string, enabled: boolean) {
  return useQuery({
    queryKey: ['rows', 'my-day', me, day], enabled: enabled && !!me, staleTime: 30000,
    queryFn: async ({ signal }) => {
      // A day and a half back covers the whole Cairo day; the exact day is checked below.
      const from = new Date(Date.now() - 36 * 3600000).toISOString();
      const parts = await Promise.all(([
        ['business_comments', 'comment'], ['business_photo_posts', 'photo'], ['business_voice_notes', 'voice'],
      ] as const).map(async ([table, kind]) => {
        const { data, error } = await supabase.from(table).select('business_id,created_at').eq('author_id', me).gte('created_at', from).abortSignal(signal);
        if (error) throw error;
        return (data as Row[]).map((r) => ({ business_id: String(r.business_id), created_at: String(r.created_at), kind: kind as string }));
      }));
      const { data, error } = await supabase.from('business_records').select('id,created_at,added_by,original_owner_id,owner_id').eq('kind', 'merchant').gte('created_at', from).abortSignal(signal);
      if (error) throw error;
      const created = (data as Row[]).filter((b) => (b.added_by || b.original_owner_id || b.owner_id) === me).map((b) => ({ business_id: String(b.id), created_at: String(b.created_at), kind: 'created' }));
      return [...parts.flat(), ...created].filter((e) => cairoDate(e.created_at) === day).sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
  });
}
