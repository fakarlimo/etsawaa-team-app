import { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from 'react-i18next';
import { command, errorText, useEmployeeAccountPauses, useRows } from '../../portal/lib/api';
import { hideAway, staffSuspended } from '../../portal/lib/staff-visibility';
import { sortStaff } from '../../portal/lib/staff-order';
import { SuspendedToggle, useStaffDirectory } from './SuspendedToggle';
import { cycleFor, dateText, today, type Row } from '../../portal/lib/domain';
import { ratingDays } from '../../portal/lib/ratings';
import { useCycleStars, useStaffCommand, useStarHistory, type StarCyclePerson } from '../../portal/features/staff/StaffGrowthApi';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Bone, Button, Card, Empty, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Field, SearchField } from '../../ui/controls';
import { CycleNav } from '../../ui/data';
import { Sheet, toast } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { localizedStars, Stars } from '../profile/parts';
import { PersonAvatar } from '../team/parts';

const quick = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const western = (v: string) => v.trim().replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) - (d >= '۰' ? '۰' : '٠').charCodeAt(0)));
const signed = (v: string, lang: string) => (v.startsWith('-') || v === '0' ? '' : '+') + localizedStars(v, lang);

/** Daily stars per person for the pay cycle; tap a day to add or deduct. */
export function StarsPage() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const cycles = useRows('work_cycles');
  const [chosen, setChosen] = useState('');
  const [search, setSearch] = useState('');
  const [cell, setCell] = useState<{ id: string; day: string } | null>(null);
  const now = today();
  const cycle: Row = cycles.data?.find((x) => x.id === chosen) || cycles.data?.find((x) => x.starts_on <= now && x.ends_on >= now) || cycleFor(now);
  const query = useCycleStars(cycle.id);
  const days = ratingDays(cycle.starts_on, cycle.ends_on);
  const pauses = useEmployeeAccountPauses().data ?? [];
  const staff = new Map((useStaffDirectory().data ?? []).map((p) => [String(p.id), p]));
  const [showAway, setShowAway] = useState(false);
  // Like the website: suspended in this cycle (status today for the current cycle, pauses for others) is hidden
  // unless they already have stars in it.
  const visible = hideAway(sortStaff(query.data ?? []), { show: showAway, hasRecords: (p) => p.rated_days > 0,
    away: (p) => staffSuspended({ ...staff.get(p.id), ...p, active: staff.get(p.id)?.active }, pauses, now, cycle) });
  const people = visible.shown.filter((p) => p.full_name.toLowerCase().includes(search.trim().toLowerCase()));
  const selected = cell && query.data?.find((p) => p.id === cell.id);
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const go = async (day: string) => { try { const next = await command('ensure_cycle', { day }); await cycles.refetch(); setChosen(next.id); } catch (e) { toast(errorText(e)); } };
  return (
    <Screen title={t('Stars')} sub={t('Give stars to each person for their work on the day. Select any cell to add or deduct stars, including earlier days of the cycle.')}
      loading={cycles.isPending} onRefresh={() => void query.refetch()}
      top={<View style={{ gap: 8 }}><CycleNav cycle={cycle} onGo={(d) => void go(d)} /><SearchField value={search} onChange={setSearch} placeholder={t('Search by name')} /><SuspendedToggle count={visible.count} show={showAway} onToggle={() => setShowAway(!showAway)} /></View>}>
      <HRow gap={6} style={{ flexWrap: 'wrap' }}>
        <Tag tone="ok" text={t('Stars added')} /><Tag tone="red" text={t('Stars deducted')} /><Tag tone="warn" text={t('Additions equal deductions')} /><Tag tone="gray" text={t('Empty: no stars can be given')} />
      </HRow>
      {!cycle.id || query.isPending ? [0, 1, 2].map((i) => <Bone key={i} style={{ height: 150, borderRadius: 20 }} />) : !people.length ? <Empty icon="star" title={t('No one to give stars to in this cycle.')} /> : people.map((person) => (
        <Card key={person.id}>
          <HRow gap={10}>
            <PersonAvatar person={person} size={40} story={person.id} />
            <View style={{ flex: 1 }}><Txt v="bodyBold">{person.full_name}</Txt>{person.job_title ? <Txt v="xs" color={c.inkMuted}>{person.job_title}</Txt> : null}</View>
            <View style={{ alignItems: 'flex-end' }}><Stars value={person.rated_days ? person.total : null} signed />
              <Txt v="xs" color={c.inkMuted}>{person.rated_days ? t('Average {{average}} over {{n}} days', { average: number.format(Number(person.total) / person.rated_days), n: number.format(person.rated_days) }) : t('No stars yet.')}</Txt></View>
          </HRow>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
            {days.map((day) => {
              const given = person.days[day];
              const open = person.open_days.includes(day);
              const tone = given ? (given.stars.startsWith('-') ? 'red' : given.stars === '0' ? 'amber' : 'green') : 'empty';
              const bg = tone === 'green' ? c.okSoft : tone === 'red' ? c.brandSoft : tone === 'amber' ? c.warnSoft : c.cardAlt;
              return (
                <Pressable key={day} disabled={!open && !given} onPress={() => setCell({ id: person.id, day })} style={{ width: 44, paddingVertical: 6, alignItems: 'center', borderRadius: 10, backgroundColor: bg, borderWidth: day === now ? 1.5 : 0, borderColor: c.brand, opacity: !open && !given ? 0.45 : 1 }}>
                  <Txt v="xs" color={c.inkMuted}>{day === now ? t('Today') : new Intl.NumberFormat(i18n.language).format(Number(day.slice(8)))}</Txt>
                  <Txt v="small" style={{ fontFamily: font.bold }}>{given ? signed(given.stars, i18n.language) : open ? '+' : ''}</Txt>
                </Pressable>
              );
            })}
          </ScrollView>
        </Card>
      ))}
      <Txt v="xs" color={c.inkMuted}>{t('Cycle average = net stars ÷ days with stars. Only people with a salary appear here.')}</Txt>
      {cell && selected ? <StarEditor key={`${cell.id}:${cell.day}`} person={selected} day={cell.day} onClose={() => setCell(null)} /> : null}
    </Screen>
  );
}

function StarEditor({ person, day, onClose }: { person: StarCyclePerson; day: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const history = useStarHistory(person.id, day);
  const mutation = useStaffCommand();
  const pending = useRef<{ payload: string; key: string } | null>(null);
  const [direction, setDirection] = useState<'add' | 'deduct'>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const digits = western(amount);
  const valid = /^[0-9]+$/.test(digits) && !/^0+$/.test(digits);
  const save = async () => {
    if (!valid || mutation.isPending) return;
    const payload = { profile_id: person.id, rated_on: day, stars: BigInt(digits).toString(), direction, reason: reason.trim() };
    const sig = JSON.stringify(payload);
    if (pending.current?.payload !== sig) pending.current = { payload: sig, key: randomUUID() };
    try { await mutation.mutateAsync({ action: 'adjust_stars', payload, key: pending.current.key }); onClose(); } catch { /* shown */ }
  };
  const given = person.days[day];
  const canAdjust = history.data?.can_adjust;
  return (
    <Sheet visible onClose={onClose} title={t('Stars for {{name}}', { name: person.full_name })}
      footer={canAdjust ? <Button icon="star" title={t('Save stars')} style={{ flex: 1 }} disabled={!valid || mutation.isPending} onPress={() => void save()} /> : undefined}>
      <HRow gap={8}><Txt v="body" color={c.inkMuted}>{dateText(day, i18n.language)}</Txt><Stars value={given?.stars ?? null} signed /></HRow>
      {history.isPending ? <Bone style={{ height: 160, borderRadius: 18 }} /> : history.isError ? <Button kind="soft" title={t('Retry')} onPress={() => void history.refetch()} /> : <>
        {canAdjust ? <>
          <HRow>
            <Button kind={direction === 'add' ? 'ok' : 'soft'} icon="plus" title={t('Add stars')} style={{ flex: 1 }} onPress={() => setDirection('add')} />
            <Button kind={direction === 'deduct' ? 'primary' : 'soft'} icon="minus" title={t('Deduct stars')} style={{ flex: 1 }} onPress={() => setDirection('deduct')} />
          </HRow>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {quick.map((n) => <Pressable key={n} onPress={() => setAmount(String(n))} style={{ width: 52, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: digits === String(n) ? c.red : c.cardAlt }}><Txt v="bodyBold" color={digits === String(n) ? '#fff' : c.ink}>{new Intl.NumberFormat(i18n.language).format(n)}</Txt></Pressable>)}
          </View>
          <Field label={t('Number of stars')} keyboardType="number-pad" maxLength={9} value={amount} onChangeText={setAmount} />
          <Field label={t('Reason (optional)')} multiline maxLength={500} value={reason} onChangeText={setReason} />
        </> : <Txt v="small" color={c.inkMuted}>{t('Stars cannot be changed on this day.')}</Txt>}
        {history.data.entries.length ? <View style={{ gap: 8 }}>
          <Txt v="h3">{t('Star history')}</Txt>
          {history.data.entries.map((e) => (
            <HRow key={e.id} style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}><Txt v="bodyBold">{e.created_by}</Txt><Txt v="xs" color={c.inkMuted}>{new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'numeric', year: '2-digit', hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(e.created_at))}</Txt>{e.reason ? <Txt v="small">{e.reason}</Txt> : null}</View>
              <Stars value={e.stars} signed />
            </HRow>
          ))}
        </View> : null}
      </>}
    </Sheet>
  );
}
