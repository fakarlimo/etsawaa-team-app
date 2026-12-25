import { SuspendedMark } from '../../ui/SuspendedMark';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { coverUrl } from '../../portal/lib/media-store';
import { useTranslation } from 'react-i18next';
import { useEmployeeAccountPauses, useRows } from '../../portal/lib/api';
import { isAdminRole } from '../../portal/lib/domain';
import { hideAway, staffSuspended } from '../../portal/lib/staff-visibility';
import { compareStaff } from '../../portal/lib/staff-order';
import { useCairoDay } from '../../portal/lib/use-cairo-day';
import { employeeStarts, workDate, workTime, type WorkActivity } from '../../portal/lib/work-activity';
import { useStaffGrowthBadges } from '../../portal/features/staff/StaffGrowthApi';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Card, Empty, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { LevelStars } from '../profile/parts';
import { useDayActivity } from '../home/TodayActivity';
import { SuspendedToggle, useStaffDirectory } from '../staff/SuspendedToggle';
import { PersonAvatar } from '../team/parts';

/**
 * "Activity on <date>" on the merchants list (same as the website's WorkActivitySummary):
 * one card per person active that day with their counts. Tapping a card shows only their merchants.
 */
export function ActivitySummary({ day, author, activity, prior, onboarded, onAuthor, onClear }: {
  day: string; author: string; activity: WorkActivity[]; prior: Set<string> | undefined;
  /** Merchants moved to "Onboarded" on this day, by who did it. Undefined while loading. */
  onboarded?: { business_id: string; author_id: string }[];
  onAuthor: (value: string) => void; onClear: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const admin = isAdminRole(useSession((s) => s.profile)?.role);
  const [show, setShow] = useState(false);
  const pauses = useEmployeeAccountPauses().data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const directory = useStaffDirectory().data ?? [];
  const today = useCairoDay();
  const byId = new Map(profiles.map((p) => [String(p.id), { ...p, ...directory.find((d) => d.id === p.id) }]));
  const suspended = (id: string) => { const p = byId.get(id); return !!p && staffSuspended(p, pauses, today, { starts_on: day, ends_on: day }); };
  // Website 5c83e30: products the store says each person's merchants added that day.
  const store = useDayActivity(day, today, admin);
  const starts = employeeStarts(activity).sort((a, b) => compareStaff(byId.get(a.author_id) ?? { id: a.author_id }, byId.get(b.author_id) ?? { id: b.author_id }));
  const { shown, count } = hideAway(starts, { show, away: (s) => suspended(s.author_id), keep: (s) => s.author_id === author, hasRecords: () => day < today });
  const growth = useStaffGrowthBadges(shown.map((s) => s.author_id), admin).data;
  const visibleIds = new Set(shown.map((s) => s.author_id));
  const merchants = new Set(activity.filter((a) => visibleIds.has(a.author_id)).map((a) => a.business_id)).size;
  return (
    <Card style={{ gap: 10 }}>
      <HRow gap={8} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="h3">{t('Activity on {{date}}', { date: workDate(day, i18n.language) })}</Txt>
          <Txt v="xs" color={c.inkMuted}>{t('{{count}} merchants with activity: new merchants, comments, photo posts or voice notes. Choose a person to see their merchants.', { count: merchants })}</Txt>
        </View>
        <Pressable onPress={onClear} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('Clear activity filter')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.cardAlt, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Txt v="small" style={{ fontFamily: font.bold }}>{t('Activity day')}</Txt><Icon name="x" size={14} color={c.ink} />
        </Pressable>
      </HRow>
      <View style={{ alignItems: 'flex-start' }}><SuspendedToggle count={count} show={show} onToggle={() => setShow(!show)} /></View>
      {!shown.length ? <Empty icon="activity" title={t('No work activity')} text={t('No merchant activity for this day.')} /> : shown.map((s) => {
        const p = byId.get(s.author_id);
        const selected = author === s.author_id;
        const worked = new Set(activity.filter((a) => a.author_id === s.author_id && a.kind !== 'created').map((a) => a.business_id));
        const firstTime = prior ? [...worked].filter((id) => !prior.has(id)).length : null;
        const joined = onboarded ? new Set(onboarded.filter((o) => o.author_id === s.author_id).map((o) => o.business_id)).size : null;
        const title = p ? String(p.job_title || p.title || '') : '';
        return (
          <Pressable key={s.author_id} onPress={() => onAuthor(selected ? '' : s.author_id)} accessibilityRole="button" accessibilityState={{ selected }}
            style={{ gap: 8, padding: 12, borderRadius: 18, overflow: 'hidden', backgroundColor: c.brand, borderWidth: 2, borderColor: selected ? c.blue : 'transparent' }}>
            {/* Website 6994e09: the person's cover fills the card under a dark layer; without one, the brand red. */}
            {p?.cover_path ? <Image source={{ uri: coverUrl(p.cover_path) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: p?.cover_path ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.18)' }]} />
            <HRow gap={10}>
              <PersonAvatar person={p ?? { full_name: '' }} size={44} story={s.author_id} />
              <View style={{ flex: 1 }}>
                <Txt v="bodyBold" color="#fff" lines={1}>{String(p?.full_name || t('Unknown person'))}</Txt>
                {title ? <Txt v="xs" color="rgba(255,255,255,0.85)" lines={1}>{t(title)}</Txt> : null}
                <Txt v="xs" color="rgba(255,255,255,0.85)">{t('From {{start}} to {{end}}', { start: workTime(s.first.created_at, i18n.language), end: workTime(s.last.created_at, i18n.language) })}</Txt>
              </View>
              {suspended(s.author_id) ? <SuspendedMark color="#fff" /> : null}
            </HRow>
            <LevelStars growth={growth?.[s.author_id]} onPhoto />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Tag tone="ok" text={t('Added: {{count}}', { count: s.createdIds.size })} />
              {firstTime !== null ? <Tag text={t('First work: {{count}}', { count: firstTime })} /> : null}
              {firstTime !== null ? <Tag text={t('Followed up: {{count}}', { count: worked.size - firstTime })} /> : null}
              {joined !== null ? <Tag tone="blue" text={t('Onboarded: {{count}}', { count: joined })} /> : null}
              <Tag tone="red" text={t('Worked on total: {{count}}', { count: worked.size })} />
              {admin ? <>
                <Tag text={t('Added, not worked on: {{count}}', { count: [...s.createdIds].filter((id) => !worked.has(id)).length })} />
                <Tag tone="red" text={t('Total in the table: {{count}}', { count: s.merchantIds.size })} />
                {store.data || store.isError ? <Tag tone="ok" text={t('Products added: {{value}}', { value: store.data ? store.data.staff.filter((x) => x.staff_key === s.author_id).reduce((n, x) => n + x.products_added, 0) : '—' })} /> : null}
              </> : null}
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}
