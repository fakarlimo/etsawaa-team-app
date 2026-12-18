import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { meetingEligiblePeople } from '../../portal/features/meetings/api';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { fromZonedTime } from 'date-fns-tz';
import { useTranslation } from 'react-i18next';
import { errorText, useCommand, useRows, useTeamDirectory } from '../../portal/lib/api';
import { dateText, isAdminRole, type Row } from '../../portal/lib/domain';
import { canJoinMeeting, meetingState, recordingText, silentWatcher, untilParts, visibleMeetings } from '../../portal/lib/meetings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Card, Empty, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { CheckCircle, Chips, Fab, Field, Note, SearchField } from '../../ui/controls';
import { DateField } from '../../ui/DateField';
import { Picker } from '../../ui/Picker';
import { Sheet } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { PersonAvatar } from '../team/parts';

export function StateBadge({ state, startsAt }: { state: string; startsAt: string }) {
  const { t } = useTranslation();
  if (state === 'live') return <Tag icon="circle-dot" tone="red" text={t('Live now')} />;
  if (state === 'on_hold') return <Tag icon="pause" tone="warn" text={t('On hold: join to open it again')} />;
  if (state === 'cancelled') return <Tag icon="circle-x" tone="gray" text={t('Cancelled')} />;
  if (state === 'past') return <Tag icon="circle-check" tone="gray" text={t('Past')} />;
  const left = untilParts(startsAt);
  return <Tag icon="calendar-clock" tone="blue" text={left.unit === 'now' ? t('Meeting is open') : t(`In {{count}} ${left.unit}`, { count: left.count })} />;
}

const toLocal = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(' ', 'T');

/** Book a staff meeting, or a meeting with a merchant (which also creates an appointment). */
export function MeetingForm({ visible, onClose, businessId }: { visible: boolean; onClose: () => void; businessId?: string }) {
  return visible ? <NewMeeting key={businessId} visible onClose={onClose} businessId={businessId} /> : null;
}

function NewMeeting({ visible, onClose, businessId }: { visible: boolean; onClose: () => void; businessId?: string }) {
  const { t } = useTranslation();
  const profile = useSession((s) => s.profile);
  const mutation = useCommand();
  // The server decides who can be invited (admins without an employee record included).
  const eligible = useQuery({ queryKey: ['meeting-eligible-people', profile?.id], queryFn: meetingEligiblePeople, enabled: visible && !!profile?.id, staleTime: 30000 });
  const people = useMemo(() => eligible.data ?? [], [eligible.data]);
  const business = useRows('business_records', { enabled: visible }).data ?? [];
  const [kind, setKind] = useState<'staff' | 'merchant'>(businessId ? 'merchant' : 'staff');
  const [title, setTitle] = useState('');
  const [shop, setShop] = useState(businessId || '');
  const [date, setDate] = useState(() => toLocal(new Date(Date.now() + 3600000).toISOString()));
  const [duration, setDuration] = useState('30');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const staff = useMemo(() => people.filter((p) => p.id !== profile?.id).filter((p) => !query || String(p.full_name).toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name))).slice(0, 30), [people, profile?.id, query]);
  const merchants = business.filter((b) => b.kind === 'merchant' && !b.archived).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const toggle = (id: string) => setPicked((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const valid = !!title.trim() && (kind === 'merchant' ? !!shop : picked.length > 0);
  const submit = async () => {
    setBusy(true); setFailure('');
    try {
      const saved = await mutation.mutateAsync({ action: 'create_meeting', payload: { title, kind, ...(kind === 'merchant' ? { business_id: shop } : {}), starts_at: fromZonedTime(date, 'Africa/Cairo').toISOString(), duration_minutes: Number(duration) || 30, ...(kind === 'staff' ? { invitees: picked } : {}) } });
      onClose();
      if (saved?.id) router.push(`/meetings/${saved.id}` as Href);
    } catch (e) { setFailure(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t('New meeting')} footer={<Button title={t(busy ? 'Saving…' : 'Book the meeting')} style={{ flex: 1 }} disabled={busy || !valid} onPress={() => void submit()} />}>
      <HRow gap={8}>
        {(['staff', 'merchant'] as const).map((k) => (
          <Pressable key={k} onPress={() => setKind(k)} style={({ pressed }) => ({ flex: 1, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: kind === k ? '#E00505' : 'transparent', backgroundColor: pressed ? 'rgba(0,0,0,0.04)' : 'rgba(127,127,127,0.08)', gap: 3 })}>
            <Txt v="bodyBold">{t(k === 'staff' ? 'With employees' : 'With a merchant')}</Txt>
            <Txt v="xs">{t(k === 'staff' ? 'Staff meeting inside the portal.' : 'A recorded meeting, and a guest link for the merchant.')}</Txt>
          </Pressable>
        ))}
      </HRow>
      <Field label={t('Title')} required value={title} onChangeText={setTitle} maxLength={120} placeholder={t(kind === 'merchant' ? 'Onboarding meeting' : 'Team follow-up')} />
      {kind === 'merchant' ? <Picker label={t('Merchant')} value={shop} onChange={setShop} placeholder={t('Choose a merchant')} options={merchants.map((b) => ({ value: b.id, label: b.name }))} /> : null}
      <DateField mode="datetime" label={t('Date and time')} value={date} onChange={setDate} />
      <Txt v="xs">{t('Saved dates use Cairo time.')}</Txt>
      <Field label={t('Duration (minutes)')} value={duration} onChangeText={setDuration} keyboardType="number-pad" />
      {kind === 'staff' ? <>
        <Txt v="bodyBold">{t('Who joins')}</Txt>
        <SearchField value={query} onChange={setQuery} placeholder={t('Search employees')} />
        {eligible.isPending ? <Txt v="small">{t('Loading…')}</Txt> : eligible.error ? <Txt v="small" color="#E00505">{errorText(eligible.error)}</Txt> : null}
        {picked.length ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>{picked.map((id) => { const p = people.find((x) => x.id === id); return p ? <Button key={id} small kind="soft" icon="x" title={p.full_name} onPress={() => toggle(id)} /> : null; })}</HRow> : null}
        {staff.map((p) => (
          <Pressable key={p.id} onPress={() => toggle(p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
            <CheckCircle on={picked.includes(p.id)} />
            <PersonAvatar person={p} size={36} />
            <View style={{ flex: 1 }}><Txt v="bodyBold">{p.full_name}</Txt>{p.job_title ? <Txt v="xs">{t(p.job_title)}</Txt> : null}</View>
          </Pressable>
        ))}
      </> : null}
      <Note icon="info">{t('This meeting is recorded. Everyone in it can see the recording afterwards.')}</Note>
      {failure ? <Txt v="small" color="#E00505">{failure}</Txt> : null}
    </Sheet>
  );
}

export function MeetingsList() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const [creating, setCreating] = useState(false);
  const [kind, setKind] = useState('');
  const [now, setNow] = useState(Date.now());
  const meetingsQ = useRows('meetings');
  const invites = useRows('meeting_invitees').data ?? [];
  const parts = useRows('meeting_parts').data ?? [];
  const sessions = useRows('meeting_sessions').data ?? [];
  const people = useTeamDirectory().data ?? [];
  const business = useRows('business_records').data ?? [];
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const admin = isAdminRole(profile?.role);
  const mine = visibleMeetings(meetingsQ.data ?? [], invites, profile?.id || '', admin).filter((m) => !kind || m.kind === kind).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const coming = mine.filter((m) => ['coming', 'live', 'on_hold'].includes(meetingState(m, now)));
  const past = mine.filter((m) => ['past', 'cancelled'].includes(meetingState(m, now))).sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const by = useMemo(() => {
    const peopleById = new Map(people.map((p) => [p.id, p]));
    const invitesOf = new Map<string, Row[]>();
    for (const i of invites) invitesOf.set(i.meeting_id, [...(invitesOf.get(i.meeting_id) || []), i]);
    const presentOf = new Map<string, Set<string>>();
    for (const s of sessions) { const set = presentOf.get(s.meeting_id) || new Set<string>(); set.add(s.profile_id); presentOf.set(s.meeting_id, set); }
    return { peopleById, invitesOf, presentOf };
  }, [invites, sessions, people]);
  const card = (m: Row) => {
    const state = meetingState(m, now);
    const host = m.created_by === profile?.id;
    const silent = silentWatcher(m, invites, profile);
    const canJoin = silent ? m.status === 'live' : canJoinMeeting(m, { host, admin, now });
    const guests = (by.invitesOf.get(m.id) || []).map((i) => by.peopleById.get(i.profile_id)).filter(Boolean) as Row[];
    const invited = by.invitesOf.get(m.id) || [];
    const ids = by.presentOf.get(m.id) || new Set();
    const attended = invited.filter((i) => ids.has(i.profile_id)).length;
    const own = parts.filter((p) => p.meeting_id === m.id);
    const dropped = own.some((p) => p.end_reason === 'dropped');
    const shop = m.kind === 'merchant' ? business.find((b) => b.id === m.business_id) : null;
    return (
      <Card key={m.id} onPress={() => router.push(`/meetings/${m.id}` as Href)}>
        <HRow style={{ justifyContent: 'space-between' }}>
          <Tag tone={m.kind === 'merchant' ? 'warn' : 'blue'} text={t(m.kind === 'merchant' ? 'With a merchant' : 'With employees')} />
          <StateBadge state={state} startsAt={m.starts_at} />
        </HRow>
        <Txt v="h3">{m.title}</Txt>
        {shop ? <Txt v="small" color={c.inkMuted}>{shop.name}</Txt> : null}
        <Txt v="small" color={c.inkMuted}>{dateText(m.starts_at, i18n.language, true)} · {t('{{count}} minutes', { count: m.duration_minutes })}</Txt>
        {guests.length ? <HRow gap={-8}>{guests.slice(0, 6).map((p) => <PersonAvatar key={p.id} person={p} size={30} ring={c.card} />)}{guests.length > 6 ? <Txt v="xs" color={c.inkMuted}>  +{guests.length - 6}</Txt> : null}</HRow> : null}
        {state === 'past' ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>
          {dropped ? <Tag tone="gray" text={t('{{count}} parts', { count: own.length })} /> : null}
          <Tag tone="gray" text={`${t('Attended')}: ${attended} · ${t('Absent')}: ${invited.length - attended}`} />
          <Tag tone={m.recording_status === 'ready' ? 'ok' : m.recording_status === 'failed' ? 'red' : 'warn'} text={t(m.recording_status === 'ready' ? 'Recording ready' : m.recording_status === 'failed' ? 'Recording failed' : 'Recording is being prepared')} />
        </HRow> : null}
        {canJoin || (dropped && host) ? <HRow>
          {canJoin ? <Button icon={silent ? 'eye-off' : 'play'} title={t(silent ? 'Join silently' : 'Join')} style={{ flex: 1 }} onPress={() => router.push(`/meetings/${m.id}/room` as Href)} /> : null}
          {dropped && host ? <Button kind="ghost" title={t('Return to the meeting')} onPress={() => router.push(`/meetings/${m.id}/room` as Href)} /> : null}
        </HRow> : null}
      </Card>
    );
  };
  const listOf = (rows: Row[], coming: boolean) => (
    <View style={{ gap: 12 }}>
      {!rows.length && !meetingsQ.isPending ? <>
        <Empty icon="video" title={t(coming ? 'No coming meetings' : 'No past meetings')} text={coming ? t('Book a meeting with your colleagues or a merchant.') : undefined} />
        {coming ? <Button title={t('New meeting')} onPress={() => setCreating(true)} /> : null}
      </> : rows.map(card)}
    </View>
  );
  return (
    <Screen title={t('Meetings')} sub={t('Meetings are recorded. Joining is only from the portal.')} loading={meetingsQ.isPending} onRefresh={() => void meetingsQ.refetch()}
      fab={<Fab tabbed={false} icon="video" label={t('New meeting')} onPress={() => setCreating(true)} />}
      top={<Chips bleed={false} value={kind} onChange={setKind} items={[{ key: '', label: t('All') }, { key: 'staff', label: t('With employees') }, { key: 'merchant', label: t('With a merchant') }]} />}>
      <SwipeTabs items={[{ key: 'coming', label: t('Coming'), count: coming.length, render: () => listOf(coming, true) }, { key: 'past', label: t('Past'), render: () => listOf(past, false) }]} />
      <MeetingForm visible={creating} onClose={() => setCreating(false)} />
    </Screen>
  );
}

/** The administrator view: every meeting with who attended. */
export function AllMeetings() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const meetings = useRows('meetings');
  const invites = useRows('meeting_invitees').data ?? [];
  const sessions = useRows('meeting_sessions').data ?? [];
  const people = useRows('profiles').data ?? [];
  if (!isAdminRole(profile?.role)) return <Screen title={t('All meetings')}><Empty icon="lock" title={t('Not available')} text={t('This page is for administrators.')} /></Screen>;
  const list = (past: boolean) => {
    const rows = (meetings.data ?? []).filter((m) => !past || ['ended', 'cancelled'].includes(m.status)).sort((a, b) => b.starts_at.localeCompare(a.starts_at));
    if (!rows.length) return <Empty icon="video" title={t('No meetings yet')} />;
    return <View style={{ gap: 10 }}>{rows.map((m) => {
      const invited = invites.filter((i) => i.meeting_id === m.id);
      const present = new Set(sessions.filter((s) => s.meeting_id === m.id && s.profile_id).map((s) => s.profile_id));
      const absent = invited.filter((i) => !present.has(i.profile_id));
      return (
        <Card key={m.id} onPress={() => router.push(`/meetings/${m.id}` as Href)}>
          <HRow style={{ justifyContent: 'space-between' }}><Txt v="bodyBold" style={{ flex: 1 }}>{m.title}</Txt><Tag tone="gray" text={t(m.kind === 'merchant' ? 'With a merchant' : 'With employees')} /></HRow>
          <Txt v="small" color={c.inkMuted}>{dateText(m.starts_at, i18n.language, true)} · {t(recordingText(m.recording_status))}</Txt>
          <Txt v="small">{t('Attended')}: {present.size} / {invited.length}</Txt>
          {absent.length ? <Txt v="small" color={c.inkMuted}>{t('Absent')}: {absent.map((i) => people.find((p) => p.id === i.profile_id)?.full_name || '—').join('، ')}</Txt> : null}
        </Card>
      );
    })}</View>;
  };
  return (
    <Screen title={t('All meetings')} sub={t('Every meeting with who joined and who did not.')} loading={meetings.isPending} onRefresh={() => void meetings.refetch()}>
      <SwipeTabs items={[{ key: 'all', label: t('All'), render: () => list(false) }, { key: 'past', label: t('Past'), render: () => list(true) }]} />
    </Screen>
  );
}
