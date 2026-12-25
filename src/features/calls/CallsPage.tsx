import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, useTeamDirectory } from '../../portal/lib/api';
import { clockText } from '../../portal/lib/meetings';
import { sortStaff } from '../../portal/lib/staff-order';
import { useTeamLabel } from '../../portal/lib/team-names';
import type { Row as DbRow } from '../../portal/lib/domain';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { confirmAction } from '../../ui/confirm';
import { SearchField } from '../../ui/controls';
import { toast } from '../../ui/Overlays';
import { Button, Card, Empty, Icon, Row, Tag, Txt } from '../../ui/primitives';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { SuspendedToggle, useStaffPicker } from '../staff/SuspendedToggle';
import { PersonAvatar } from '../team/parts';
import { callName, callOutcome, callRecordingDelete, callRecordingsMine, callsActive, callSeconds, callsHistory, othersOf, recordingLink, type Call, type CallRecording } from './api';
import { CallReady } from './CallReady';
import { useCalls } from './callStore';
import { missedSeen, useMissedCalls } from './missed';

/** The year only when it is not this year, so the time of the call always fits. */
const when = (iso: string, lang: string) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', ...(iso.slice(0, 4) === new Date().toISOString().slice(0, 4) ? {} : { year: 'numeric' as const }), hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(iso));

/** Calls: every colleague with a call button, history, ongoing calls with Join, and my own recordings. */
export function CallsPage() {
  const { t } = useTranslation();
  const me = useSession((s) => s.profile?.id) ?? '';
  const history = useInfiniteQuery({
    queryKey: ['calls-history', me], initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => callsHistory(null, pageParam),
    getNextPageParam: (page) => (page.length === 40 ? page[page.length - 1].created_at : undefined),
  });
  const ongoing = useQuery({ queryKey: ['calls-active', me], queryFn: callsActive, refetchInterval: 15_000 });
  const recordings = useQuery({ queryKey: ['call-recordings', me], queryFn: callRecordingsMine, refetchInterval: (q) => (q.state.data?.some((r) => r.status === 'recording' || r.status === 'processing') ? 10_000 : false) });
  const directory = useTeamDirectory();
  const missed = useMissedCalls(me);
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const live = (ongoing.data ?? []).filter((c) => c.status === 'live');
  const calls = history.data?.pages.flat() ?? [];
  return (
    <Screen title={t('Calls')} loading={directory.isPending} onRefresh={() => { void directory.refetch(); void history.refetch(); void ongoing.refetch(); void recordings.refetch(); }}>
      <CallReady />
      <SwipeTabs segmented initial={tab === 'history' ? 1 : 0} items={[
        { key: 'people', label: t('calls.people'), render: () => <PeopleTab me={me} /> },
        { key: 'history', label: t('calls.history'), count: missed.length || undefined, render: () => (
          <View style={{ gap: 8 }}>
            <Seen rows={missed} />
            {history.isError ? <Button kind="ghost" icon="rotate-cw" title={t('Retry')} onPress={() => void history.refetch()} /> : null}
            {!calls.length && history.isSuccess ? <Empty icon="phone" title={t('No calls yet')} /> : null}
            {calls.map((c) => <HistoryRow key={c.id} call={c} me={me} />)}
            {history.hasNextPage ? <Button kind="soft" title={t('Show more')} disabled={history.isFetchingNextPage} onPress={() => void history.fetchNextPage()} /> : null}
          </View>
        ) },
        { key: 'live', label: t('Ongoing call'), count: live.length || undefined, render: () => (
          <View style={{ gap: 8 }}>
            {!live.length ? <Empty icon="phone-call" title={t('No ongoing calls')} /> : live.map((c) => <OngoingRow key={c.id} call={c} me={me} />)}
          </View>
        ) },
        { key: 'recordings', label: t('My recordings'), render: () => (
          <View style={{ gap: 8 }}>
            <Row gap={6}><Icon name="lock-keyhole" size={14} color="#888" /><Txt v="xs">{t('Only you can open this recording')}</Txt></Row>
            {!recordings.data?.length ? <Empty icon="circle-dot" title={t('No recordings yet')} /> : recordings.data.map((r) => <RecordingRow key={r.id} r={r} me={me} />)}
          </View>
        ) },
      ]} />
    </Screen>
  );
}

/** The missed calls are on the screen now, so their number goes away. */
function Seen({ rows }: { rows: DbRow[] }) {
  const qc = useQueryClient();
  const ids = rows.map((n) => n.id).join();
  useEffect(() => { if (ids) void missedSeen(qc, rows); }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Everyone in the team; the two buttons ring them at once. */
function PeopleTab({ me }: { me: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const teamLabel = useTeamLabel();
  const [q, setQ] = useState('');
  const picker = useStaffPicker(sortStaff((useTeamDirectory().data ?? []).filter((p) => p.id !== me)), []);
  const word = q.trim().toLocaleLowerCase();
  const people = picker.people.filter((p) => !word || `${p.full_name} ${p.job_title ?? ''} ${p.team ?? ''}`.toLocaleLowerCase().includes(word));
  const call = (p: DbRow, kind: 'audio' | 'video') => void useCalls.getState().start({ people: [String(p.id)], label: String(p.full_name) }, kind);
  const button = (p: DbRow, kind: 'audio' | 'video') => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${t(kind === 'video' ? 'Video call' : 'Voice call')}. ${p.full_name}`} onPress={() => call(p, kind)}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: kind === 'video' ? c.blueSoft : c.okSoft, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={kind === 'video' ? 'video' : 'phone'} size={20} color={kind === 'video' ? c.blue : c.ok} />
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      <SearchField value={q} onChange={setQ} placeholder={t('Search colleagues')} />
      <SuspendedToggle count={picker.count} show={picker.show} onToggle={picker.onToggle} />
      {!people.length ? <Empty icon="users" title={t('No results')} /> : people.map((p) => (
        <Card key={p.id} tight style={{ paddingHorizontal: 12 }}>
          <Row gap={10}>
            <PersonAvatar person={p} size={46} story={String(p.id)} />
            <View style={{ flex: 1, alignItems: 'flex-start' }}>
              <Txt v="bodyBold" lines={1}>{p.full_name}</Txt>
              {p.job_title || p.team ? <Txt v="xs" color={c.inkMuted} lines={1}>{[p.job_title ? t(p.job_title) : '', teamLabel(p.team)].filter(Boolean).join(' · ')}</Txt> : null}
            </View>
            {button(p, 'audio')}
            {button(p, 'video')}
          </Row>
        </Card>
      ))}
    </View>
  );
}

function Avatar({ call, me }: { call: Call; me: string }) {
  const { c } = useTheme();
  const others = othersOf(call, me);
  if (call.is_group || others.length > 1) return <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Icon name="users" size={22} color={c.brand} /></View>;
  return <PersonAvatar person={{ full_name: others[0]?.full_name ?? '', avatar_path: others[0]?.avatar_path ?? null }} size={46} />;
}

function HistoryRow({ call, me }: { call: Call; me: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const out = callOutcome(call, me);
  const mine = call.started_by === me;
  const missed = out.tone === 'red';
  const secs = callSeconds(call);
  const again = (kind: 'audio' | 'video') => {
    const people = othersOf(call, me).map((m) => m.user_id);
    void useCalls.getState().start(call.chat_id ? { chat_id: call.chat_id, label: callName(call, me) } : { people, label: callName(call, me) }, kind);
  };
  return (
    <Card tight style={{ paddingHorizontal: 12 }} onPress={call.chat_id ? () => router.push(`/chats/${call.chat_id}` as Href) : undefined}>
      <Row gap={10}>
        <Avatar call={call} me={me} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="bodyBold" lines={1} color={missed ? c.brand : c.ink}>{callName(call, me)}</Txt>
          <Row gap={5}>
            <Icon name={missed ? 'phone-missed' : mine ? 'phone-outgoing' : 'phone-incoming'} size={13} color={missed ? c.brand : out.tone === 'ok' ? c.ok : c.inkMuted} />
            <Txt v="xs" color={c.inkMuted} lines={1} style={{ flexShrink: 1 }}>
              {t(call.kind === 'video' ? 'Video call' : 'Voice call')} · {out.key ? t(out.key) : clockText(secs)} · {when(call.created_at, i18n.language)}
            </Txt>
          </Row>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t(call.kind === 'video' ? 'Video call' : 'Voice call')} hitSlop={6} onPress={() => again(call.kind)} style={{ padding: 8 }}>
          <Icon name={call.kind === 'video' ? 'video' : 'phone'} size={20} color={c.blue} />
        </Pressable>
      </Row>
    </Card>
  );
}

function OngoingRow({ call, me }: { call: Call; me: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const here = call.members.filter((m) => m.state === 'joined');
  const current = useCalls((s) => s.active?.call?.id === call.id && !!s.active.room);
  return (
    <Card tight style={{ paddingHorizontal: 12 }}>
      <Row gap={10}>
        <Avatar call={call} me={me} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt v="bodyBold" lines={1}>{callName(call, me)}</Txt>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <Tag tone="ok" icon={call.kind === 'video' ? 'video' : 'phone'} text={t(call.is_group ? 'Group call' : call.kind === 'video' ? 'Video call' : 'Voice call')} />
            <Txt v="xs" color={c.inkMuted}>{here.map((m) => m.full_name.split(' ')[0]).join('، ')}</Txt>
          </Row>
          {call.recorded ? <Row gap={5}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.brand }} /><Txt v="xs" color={c.brand}>{t('This call is recorded')}</Txt></Row> : null}
        </View>
        <Button small icon={call.kind === 'video' ? 'video' : 'phone'} title={t(current ? 'Return to the call' : 'Join the call')}
          onPress={() => current ? router.navigate('/call' as Href) : void useCalls.getState().answer(call)} />
      </Row>
    </Card>
  );
}

function RecordingRow({ r, me }: { r: CallRecording; me: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const name = callName(r.call, me);
  const file = `${(name || 'call').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'call'}.${r.media === 'audio' ? 'm4a' : 'mp4'}`;
  const open = (download: boolean) => {
    setBusy(true);
    recordingLink(r, download ? file : undefined).then((url) => Linking.openURL(url)).catch((e) => toast(errorText(e))).finally(() => setBusy(false));
  };
  const remove = async () => {
    const ok = await confirmAction({ title: 'Delete the recording', message: 'Delete this recording? It cannot be restored.', confirmLabel: 'Delete' });
    if (!ok) return;
    setBusy(true);
    try { await callRecordingDelete(r.id); await qc.invalidateQueries({ queryKey: ['call-recordings'] }); } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  const ready = r.status === 'ready' && !!r.storage_path;
  return (
    <Card tight style={{ paddingHorizontal: 12 }}>
      <Row gap={10}>
        <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={r.media === 'video' ? 'video' : 'mic'} size={20} color={c.brand} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="bodyBold" lines={1}>{name}</Txt>
          <Txt v="xs" color={c.inkMuted} lines={1}>{when(r.started_at, i18n.language)}{r.duration_seconds ? ` · ${clockText(r.duration_seconds)}` : ''}</Txt>
          {r.status !== 'ready' ? <Tag tone={r.status === 'failed' ? 'red' : 'warn'} text={t(r.status === 'failed' ? 'Recording failed' : r.status === 'recording' ? 'Recording' : 'Processing')} /> : null}
        </View>
        {ready ? <>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Play')} disabled={busy} onPress={() => open(false)} style={{ padding: 8 }}><Icon name="play" size={20} color={c.blue} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Download')} disabled={busy} onPress={() => open(true)} style={{ padding: 8 }}><Icon name="download" size={20} color={c.blue} /></Pressable>
        </> : null}
        {r.status !== 'recording' ? <Pressable accessibilityRole="button" accessibilityLabel={t('Delete')} disabled={busy} onPress={() => void remove()} style={{ padding: 8 }}><Icon name="trash-2" size={20} color={c.brand} /></Pressable> : null}
      </Row>
    </Card>
  );
}
