import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { supabase, usePeopleNames, useRows } from '../../portal/lib/api';
import { isAdminRole, today, type Row } from '../../portal/lib/domain';
import { outcomeFor, scoreTone } from '../../portal/lib/ratings';
import { workTime } from '../../portal/lib/work-activity';
import { cairoDate } from '../../portal/lib/workspace';
import { useRatings } from '../../portal/features/ratings/useRatings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { openPath } from '../../ui/nav';
import { rowsOf } from '../../ui/controls';
import { Button, Card, Icon, IconBox, Row as HRow, Section, Txt } from '../../ui/primitives';
import { BusinessForm } from '../business/BusinessForm';
import { RatingOutcome, useHasPay, usePayoutMethods } from '../profile/parts';
import { AnnouncementForm } from '../team/announcements';
import type { useHome } from './data';

/* The dashboard parts of the home page (the website merged its dashboard into Home). */
// Same digits as the header cards; the Arabic zero reads as a dot.
const nf = new Intl.NumberFormat('en-GB');
type Home = ReturnType<typeof useHome>;

/** Administrators and the sales manager: attendance, announce, add merchant. */
export function HomeActions({ onAnnounced }: { onAnnounced: () => void }) {
  const { t } = useTranslation();
  const system = useSession((s) => s.profile?.role === 'administrator');
  const [adding, setAdding] = useState(false);
  const [announce, setAnnounce] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <HRow gap={8}>
        <Button icon="plus" title={t('Add merchant')} style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => setAdding(true)} />
        <Button kind="soft" icon="clipboard-check" title={t('Attendance')} style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => openPath('/attendance')} />
      </HRow>
      {system ? <Button kind="soft" icon="megaphone" title={t('Announce to the team')} onPress={() => setAnnounce(true)} /> : null}
      <BusinessForm kind="merchant" visible={adding} onClose={() => setAdding(false)} />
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

/** An employee's own rating this cycle. */
function MyRatingTiles() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const data = useRatings();
  const profile = useSession((s) => s.profile);
  const { settings } = data;
  const mine = data.summary.data?.find((s) => s.employee_id === profile?.id);
  if (!mine || isAdminRole(profile?.role)) return null;
  const latest = (data.ratings.data ?? []).filter((r) => r.employee_id === profile?.id && r.day <= today()).sort((a, b) => b.day.localeCompare(a.day))[0];
  const outcome = mine.review || mine.pct === mine.pct_to_date ? mine : outcomeFor(mine.pct_to_date ?? null, settings);
  const bg = (tone: string) => (tone === 'green' || tone === 'over' ? c.okSoft : tone === 'amber' ? c.warnSoft : tone === 'red' ? c.brandSoft : c.card);
  const tile = (label: string, value: string, tone: string) => (
    <Pressable key={label} onPress={() => openPath('/(tabs)/account?tab=ratings')} style={{ flex: 1, backgroundColor: bg(tone), borderRadius: 18, padding: 12, gap: 2 }}><Txt v="xs" color={c.inkMuted}>{t(label)}</Txt><Txt v="h3">{value}</Txt></Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      <RatingOutcome outcome={outcome.outcome} amount={outcome.amount} expected={!mine.review} />
      <HRow gap={8} style={{ alignItems: 'stretch' }}>
        {tile('Cycle rating so far', mine.pct_to_date == null ? '—' : `${mine.pct_to_date}%`, mine.pct_to_date == null ? 'muted' : scoreTone(mine.pct_to_date, 100))}
        {tile('Latest rating', latest ? `${latest.score} / ${settings.normal_max}` : '—', latest ? scoreTone(latest.score, settings.normal_max) : 'muted')}
        {tile('Rated days', String(mine.counted_days), 'muted')}
      </HRow>
    </View>
  );
}

const LEAVE = ['paid_leave', 'unpaid_leave'];

/** Employees: status, stores, hours and target for today, from what an employee may read. */
export function MyDay({ h }: { h: Home }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const attendance = useRows('attendance_records', { filter: { column: 'employee_id', values: [h.profile?.id ?? ''] } }).data ?? [];
  const events = h.myEvents;
  const started = events.length > 0;
  const minutes = started ? Math.max(0, Math.round((Date.parse(events[events.length - 1].created_at) - Date.parse(events[0].created_at)) / 60000)) : 0;
  const off = LEAVE.includes(attendance.find((a) => a.day === h.day)?.status);
  const added = events.filter((e) => e.kind === 'created').length;
  const approved = Number(h.reward?.approved_merchants) || 0, target = Number(h.reward?.target) || 0;
  const tiles: [string, string, string, string, string][] = [
    ['activity', 'My status today', t(started ? 'Working' : off ? 'Day off' : 'Not started'), started ? t('First start {{time}}', { time: workTime(events[0].created_at, i18n.language) }) : t(off ? 'On leave today' : 'No activity yet today'), ''],
    ['store', 'Stores added today', nf.format(added), t('Added by you'), '/merchants'],
    ['clock-3', 'Hours worked today', started ? t('{{hours}} h {{minutes}} m', { hours: nf.format(Math.floor(minutes / 60)), minutes: nf.format(minutes % 60) }) : '—', t(started ? 'Your activity today' : 'No activity yet today'), ''],
    ['target', 'Target this cycle', target ? `${nf.format(Math.round((approved / target) * 100))}%` : '—', target ? t('{{approved}} of {{target}} merchants', { approved: nf.format(approved), target: nf.format(target) }) : t('No target set'), '/performance'],
  ];
  return (
    <View style={{ gap: 12 }}>
      <MyRatingTiles />
      <View style={{ gap: 8 }}>
        {rowsOf(tiles, 2).map((row) => (
          <HRow key={row[0][1]} gap={8} style={{ alignItems: 'stretch' }}>
            {row.map(([icon, label, value, sub, to]) => (
              <Pressable key={label} disabled={!to} onPress={() => openPath(to)} style={{ flex: 1, backgroundColor: c.card, borderRadius: 20, padding: 14, gap: 4 }}>
                <HRow gap={6}><Icon name={icon} size={16} color={c.brand} /><Txt v="xs" color={c.inkMuted} style={{ flex: 1 }}>{t(label)}</Txt></HRow>
                <Txt v="h2" style={{ alignSelf: 'flex-start' }}>{value}</Txt>
                <Txt v="xs" color={c.inkMuted}>{sub}</Txt>
              </Pressable>
            ))}
          </HRow>
        ))}
      </View>
    </View>
  );
}

/** Administrators: what waits for a decision, each with its count. */
export function Attention({ h, attendanceLeft }: { h: Home; attendanceLeft: number }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const rows: [string, 'brand' | 'warn' | 'blue', string, number, string][] = [
    ['target', 'brand', 'Merchants waiting for target review', h.waitingReview, '/reward-run'],
    ['shield-check', 'warn', 'Employee requests', h.pendingRequests, '/approvals'],
    ['clipboard-check', 'blue', 'Attendance not recorded today', attendanceLeft, '/attendance'],
  ];
  return (
    <Card>
      <Txt v="h3">{t('Needs your attention')}</Txt>
      {rows.map(([icon, tone, label, count, to]) => (
        <Pressable key={to} accessibilityRole="button" onPress={() => openPath(to)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: count ? 1 : 0.6 }}>
          <IconBox name={icon} tone={count ? tone : 'gray'} size={38} />
          <Txt v="body" style={{ flex: 1 }}>{t(label)}</Txt>
          <Txt v="h3" color={count ? c.brand : c.inkMuted}>{nf.format(count)}</Txt>
          <Icon name="chevron-forward" size={16} color={c.inkFaint} />
        </Pressable>
      ))}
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

/** Administrators: the stores added today and who added each one. */
export function AddedToday({ day }: { day: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const rows = (useRows('business_records').data ?? []).filter((b) => b.kind === 'merchant' && !b.archived && b.created_at && cairoDate(b.created_at) === day)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const names = usePeopleNames().data ?? [];
  const by = (b: Row) => b.added_by_name || names.find((p) => p.id === (b.added_by || b.original_owner_id || b.owner_id))?.full_name || t('Unknown person');
  return (
    <>
      <Section title={t('Added today')} action={t('View all')} onAction={() => openPath('/merchants')} />
      <Card style={{ gap: 12 }}>
        {rows.length ? rows.slice(0, 6).map((b) => (
          <Pressable key={b.id} accessibilityRole="button" onPress={() => openPath(`/merchants/${b.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <IconBox name="store" size={38} />
            <View style={{ flex: 1 }}><Txt v="bodyBold" lines={1}>{b.name}</Txt><Txt v="xs" color={c.inkMuted}>{t('by {{name}} · {{time}}', { name: by(b), time: workTime(b.created_at, i18n.language) })}</Txt></View>
          </Pressable>
        )) : <Txt v="small" color={c.inkMuted}>{t('Nothing added today yet')}</Txt>}
      </Card>
    </>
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
