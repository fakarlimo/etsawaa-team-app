import { SuspendedMark } from '../../ui/SuspendedMark';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRatingMutation } from '../../portal/lib/api';
import { dateText, isAdminRole, money, today, type Row } from '../../portal/lib/domain';
import { accountPauseOverlaps, accountPausedOn } from '../../portal/lib/account-pauses';
import { hideAway } from '../../portal/lib/staff-visibility';
import { compareStaff } from '../../portal/lib/staff-order';
import { SuspendedToggle } from '../staff/SuspendedToggle';
import { ratingDays, scoreTone, type RatingSummary } from '../../portal/lib/ratings';
import { useRatings } from '../../portal/features/ratings/useRatings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, Empty, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { StatTile, Field, KV, SearchField } from '../../ui/controls';
import { CycleNav } from '../../ui/data';
import { Popup, Sheet } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { RatingOutcome, RatingPct } from '../profile/parts';
import { PayModeSheet } from '../payroll/Earnings';
import { PersonAvatar } from '../team/parts';
import { StaffGroupIcon } from './People';

type Person = Row & { summary: RatingSummary; suspended: boolean };
type Data = ReturnType<typeof useRatings>;

function useTones() {
  const { c } = useTheme();
  return {
    over: { bg: c.blueSoft, fg: c.blue }, green: { bg: c.okSoft, fg: c.ok }, amber: { bg: c.warnSoft, fg: c.warn }, red: { bg: c.brandSoft, fg: c.brand },
    missing: { bg: c.warnSoft, fg: c.warn }, muted: { bg: c.cardAlt, fg: c.inkFaint }, today: { bg: c.card, fg: c.blue }, empty: { bg: c.cardAlt, fg: c.inkMuted },
  } as Record<string, { bg: string; fg: string }>;
}

export function RatingsPage({ initialCycle }: { initialCycle?: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const data = useRatings(initialCycle || '');
  const { cycle, settings, summary } = data;
  const [search, setSearch] = useState('');
  const [cell, setCell] = useState<{ employee: Row; day: string } | null>(null);
  const [convert, setConvert] = useState('');
  const [showAway, setShowAway] = useState(false);
  const mutation = useRatingMutation();
  const admin = isAdminRole(profile?.role);
  const tones = useTones();
  const now = today();
  const days = ratingDays(cycle.starts_on, cycle.ends_on);
  const everyone: Person[] = (summary.data ?? []).map((s: RatingSummary) => {
    const p = data.profiles.data?.find((x) => x.id === s.employee_id);
    return { ...data.employees.data?.find((e) => e.id === s.employee_id), ...p, id: s.employee_id, full_name: p?.full_name || '—', summary: s,
      suspended: p?.active === false || accountPauseOverlaps(data.pauses.data ?? [], s.employee_id, cycle.starts_on, cycle.ends_on) };
  }).filter((e: Person) => e.full_name.toLowerCase().includes(search.trim().toLowerCase())).sort(compareStaff);
  // Suspended people with no ratings and no approved review in this cycle stay hidden unless asked for.
  const awayList = hideAway(everyone, { show: showAway, away: (e) => e.suspended,
    hasRecords: (e) => !!e.summary.review || (data.ratings.data ?? []).some((r) => r.employee_id === e.id && r.day >= cycle.starts_on && r.day <= cycle.ends_on) });
  const people = awayList.shown;
  const write = async (name: string, employee: string) => { try { await mutation.mutateAsync({ name, args: { p_employee: employee, p_cycle: cycle.id } }); } catch { /* toast shown */ } };
  const loading = summary.isPending || data.employees.isPending || data.pauses.isPending;
  const normal = Array.from({ length: settings.normal_max }, (_, i) => i + 1);
  const rating = (
    <View style={{ gap: 10 }}>
      <Txt v="small" color={c.inkMuted}>{t('Rate each person on their work for the day. Select any cell to add or change a rating, including earlier days of the cycle.')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {settings.over_max > settings.normal_max ? <Chip tone={tones.over} text={`${settings.normal_max + 1}–${settings.over_max} ${t('Above target')}`} /> : null}
        {(['green', 'amber', 'red'] as const).filter((tone) => normal.some((n) => scoreTone(n, settings.normal_max) === tone)).map((tone) => <Chip key={tone} tone={tones[tone]} text={normal.filter((n) => scoreTone(n, settings.normal_max) === tone).join(' · ')} />)}
        <Chip tone={tones.missing} text={t('Present day without a rating')} />
        <Chip tone={tones.muted} text={t('Leave or absence: not counted')} />
      </View>
      <SearchField value={search} onChange={setSearch} placeholder={t('Search by name')} />
      <SuspendedToggle count={awayList.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
      {!people.length ? <Empty icon="star" title={t('No employees in this cycle.')} /> : people.map((e) => (
        <Card key={e.id} style={{ gap: 8 }}>
          <HRow gap={10}>
            <PersonAvatar person={{ full_name: e.full_name, avatar_path: e.avatar_path }} size={40} story={e.id} />
            <View style={{ flex: 1 }}>
              <HRow gap={6}><Txt v="bodyBold">{e.full_name}</Txt><StaffGroupIcon profileId={e.id} />{e.suspended ? <SuspendedMark /> : null}{e.summary.review ? <Icon name="lock-keyhole" size={14} color={c.inkMuted} /> : null}</HRow>
              {e.job_title ? <Txt v="xs" color={c.inkMuted}>{e.job_title}</Txt> : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <RatingPct pct={e.summary.pct_to_date} settings={settings} />
              <Txt v="xs" color={e.summary.missing_days ? c.warn : c.inkMuted}>{t(e.summary.missing_days ? '{{n}} days without a rating' : '{{n}} rated days', { n: e.summary.missing_days || e.summary.counted_days })}</Txt>
            </View>
          </HRow>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5 }}>
            {days.map((day) => {
              const r = data.ratings.data?.find((x) => x.employee_id === e.id && x.day === day);
              const att = data.attendance.data?.find((a) => a.employee_id === e.id && a.day === day);
              const paused = accountPausedOn(data.pauses.data ?? [], e.id, day);
              const off = paused || (data.tracks(e.id) && att && att.status !== 'present');
              const unavailable = day > now || (!paused && !data.rated(e, day));
              const missing = data.tracks(e.id) && att?.status === 'present' && !r;
              const tone = tones[off ? 'muted' : r ? scoreTone(r.score, settings.normal_max) : missing ? 'missing' : day === now ? 'today' : 'empty'];
              const disabled = unavailable || !!e.summary.review || e.id === profile?.id || !!off;
              return (
                <View key={day} style={{ alignItems: 'center', gap: 2 }}>
                  <Txt v="xs" color={day === now ? c.blue : c.inkFaint}>{day === now ? t('Today') : new Intl.DateTimeFormat(i18n.language, { day: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))}</Txt>
                  <Pressable disabled={disabled} onPress={() => setCell({ employee: e, day })} accessibilityLabel={`${e.full_name} · ${dateText(day, i18n.language)} · ${r?.score || t('Not rated yet')}`}
                    style={{ width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: unavailable ? 'transparent' : tone.bg, borderWidth: day === now ? 1.5 : 0, borderColor: c.blue, opacity: unavailable ? 0.4 : 1 }}>
                    <Txt v="small" color={tone.fg} style={{ fontFamily: font.bold }}>{unavailable ? '' : off ? t(paused || att?.status === 'absent' ? 'Absent' : 'Leave') : r?.score ?? '+'}</Txt>
                    {!unavailable && !off && r && data.tracks(e.id) && !att ? <View accessibilityLabel={t('Attendance not recorded')} style={{ position: 'absolute', top: 3, end: 3, width: 6, height: 6, borderRadius: 3, backgroundColor: c.warn }} /> : null}
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </Card>
      ))}
      <Txt v="xs" color={c.inkMuted}>{t('Cycle rating = total scores ÷ (rated attendance days × {{max}}) × 100. A score above {{max}} makes up for weaker days.', { max: settings.normal_max })}</Txt>
    </View>
  );
  return (
    <Screen title={t('Daily rating')} loading={loading} tabbed={admin} onRefresh={() => void summary.refetch()} below={<CycleNav cycle={cycle} onGo={(day) => void data.go(day).catch(() => {})} />}>
      {admin ? <SwipeTabs items={[
        { key: 'rating', label: t('Rating'), render: () => rating },
        { key: 'review', label: t('Cycle result'), render: () => <RatingReview people={people} data={data} busy={mutation.isPending} onWrite={write} onConvert={setConvert} /> },
      ]} /> : rating}
      {cell ? <RatingEditor key={`${cell.employee.id}:${cell.day}`} {...cell} data={data} onClose={() => setCell(null)} /> : null}
      {convert ? <PayModeSheet employeeId={convert} onClose={() => setConvert('')} /> : null}
    </Screen>
  );
}

function Chip({ tone, text }: { tone: { bg: string; fg: string }; text: string }) {
  return <View style={{ backgroundColor: tone.bg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}><Txt v="xs" color={tone.fg}>{text}</Txt></View>;
}

function RatingEditor({ employee, day, data, onClose }: { employee: Row; day: string; data: Data; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const old = data.ratings.data?.find((r) => r.employee_id === employee.id && r.day === day);
  const att = data.attendance.data?.find((a) => a.employee_id === employee.id && a.day === day);
  const [score, setScore] = useState<number>(old?.score || 0);
  const [note, setNote] = useState(old?.note || '');
  const mutation = useRatingMutation();
  const save = async (clear = false) => {
    try { await mutation.mutateAsync({ name: clear ? 'clear_daily_rating' : 'save_daily_rating', args: { p_employee: employee.id, p_day: day, ...(!clear ? { p_score: score, p_note: note } : {}) } }); onClose(); } catch { /* toast shown */ }
  };
  const btn = (n: number, over = false) => (
    <Pressable key={n} onPress={() => setScore(n)} accessibilityState={{ selected: score === n }}
      style={{ minWidth: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: score === n ? (over ? c.ok : c.red) : c.cardAlt, borderWidth: 1, borderColor: c.line }}>
      <Txt v="bodyBold" color={score === n ? '#fff' : c.ink}>{n}</Txt>
    </Pressable>
  );
  return (
    <Sheet visible onClose={onClose} title={t('Rate {{name}}', { name: employee.full_name })}
      footer={<HRow>
        <Button title={t('Save rating')} style={{ flex: 1 }} disabled={!score || mutation.isPending} onPress={() => void save()} />
        {old ? <Button kind="ghost" title={t('Delete rating')} disabled={mutation.isPending} onPress={() => void save(true)} /> : null}
      </HRow>}>
      <Txt v="small" color={c.inkMuted}>{dateText(day, i18n.language)} · {t(att ? (att.status === 'present' ? 'Present' : att.status === 'absent' ? 'Absent' : 'Leave') : 'Attendance not recorded')}</Txt>
      <Txt v="bodyBold">{t('Score')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{Array.from({ length: data.settings.normal_max }, (_, i) => btn(i + 1))}</View>
      {data.settings.over_max > data.settings.normal_max ? <>
        <Txt v="bodyBold" color={c.ok}>{t('Above target (did more than required)')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{Array.from({ length: data.settings.over_max - data.settings.normal_max }, (_, i) => btn(data.settings.normal_max + i + 1, true))}</View>
      </> : null}
      <Field label={t('Note (optional, visible to the employee)')} multiline maxLength={500} value={note} onChangeText={setNote} />
    </Sheet>
  );
}

function RatingReview({ people, data, busy, onWrite, onConvert }: { people: Person[]; data: Data; busy: boolean; onWrite: (name: string, id: string) => Promise<void>; onConvert: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const { settings, cycle } = data;
  const [ask, setAsk] = useState(false);
  const ready = people.filter((e) => e.summary.ready && !e.summary.review);
  const missing = people.filter((e) => e.summary.missing_days > 0);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {([['People in the cycle', String(people.length)], ['Proposed deductions', money(people.reduce((n, e) => n + Number(e.summary.amount || 0), 0), 'EGP', i18n.language)],
          ['Suggested for commission', String(people.filter((e) => e.summary.outcome === 'commission').length)], ['Approved', `${people.filter((e) => e.summary.review).length} / ${people.length}`]] as const).map(([k, v]) => (
          <StatTile key={k} label={t(k)} value={v} />
        ))}
      </View>
      {missing.length ? <Card style={{ backgroundColor: c.warnSoft }}>
        <HRow gap={8}><Icon name="triangle-alert" size={18} color={c.warn} /><Txt v="bodyBold" color={c.warn}>{t('Has days without a rating')}</Txt></HRow>
        {missing.map((e) => <Txt key={e.id} v="small"><Txt v="small" style={{ fontFamily: font.bold }}>{e.full_name}</Txt>: {e.summary.missing_dates?.map((d) => dateText(d, i18n.language)).join('، ')}</Txt>)}
      </Card> : null}
      {people.map((e) => (
        <Card key={e.id}>
          <Txt v="bodyBold">{e.full_name}</Txt>
          <KV rows={[
            [t('{{n}} rated days', { n: '' }).trim(), String(e.summary.counted_days)],
            [t('Cycle rating'), <RatingPct key="p" pct={e.summary.pct} settings={settings} />],
            [t('Result'), <RatingOutcome key="o" outcome={e.summary.review?.outcome || e.summary.outcome} amount={e.summary.amount} />],
            [t('Status'), t(e.summary.review ? 'Approved' : cycle.ends_on >= today() ? 'The cycle has not ended' : e.summary.missing_days ? 'Has days without a rating' : e.summary.ready ? 'Applied automatically' : 'No ratings yet')],
          ]} />
          <HRow gap={8} style={{ flexWrap: 'wrap' }}>
            {e.summary.review ? <Button small kind="ghost" title={t('Undo to correct ratings')} disabled={busy} onPress={() => void onWrite('undo_rating_review', e.id)} />
              : e.summary.ready ? <Button small kind="soft" title={t('Apply now')} disabled={busy} onPress={() => void onWrite('approve_rating_review', e.id)} /> : null}
            {e.summary.outcome === 'commission' ? <Button small kind="ghost" title={t('Move to commission…')} onPress={() => onConvert(e.id)} /> : null}
          </HRow>
        </Card>
      ))}
      <Txt v="small" color={c.inkMuted}>{t("When the cycle ends and every work day has a rating, the result and its deduction are applied automatically, without approval. To give up a deduction, edit the salary before paying it. Rating bonuses are still reviewed in Approvals, and moving to commission is still an administrator's choice.")}</Txt>
      <Button title={t('Apply ready ratings now ({{n}})', { n: ready.length })} disabled={!ready.length || busy} onPress={() => setAsk(true)} />
      <Popup visible={ask} onClose={() => setAsk(false)}>
        <Txt v="h2">{t('Apply ready ratings now ({{n}})', { n: String(ready.length) })}</Txt>
        <Txt v="body" color={c.inkMuted}>{t("The deductions are added to this cycle's salaries now instead of waiting for the automatic step.")}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setAsk(false)} />
          <Button title={t('Apply now')} style={{ flex: 1 }} onPress={async () => { setAsk(false); for (const e of ready) await onWrite('approve_rating_review', e.id); }} /></HRow>
      </Popup>
    </View>
  );
}
