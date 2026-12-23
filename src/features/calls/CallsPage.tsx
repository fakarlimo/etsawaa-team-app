import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../portal/lib/api';
import { clockText } from '../../portal/lib/meetings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { confirmAction } from '../../ui/confirm';
import { toast } from '../../ui/Overlays';
import { Button, Card, Empty, Icon, Row, Tag, Txt } from '../../ui/primitives';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { PersonAvatar } from '../team/parts';
import { callName, callOutcome, callRecordingDelete, callRecordingsMine, callsActive, callSeconds, callsHistory, othersOf, recordingLink, type Call, type CallRecording } from './api';
import { CallReady } from './CallReady';
import { useCalls } from './callStore';

const when = (iso: string, lang: string) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(iso));

/** Calls: history, ongoing calls with Join, and my own recordings. */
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
  const live = (ongoing.data ?? []).filter((c) => c.status === 'live');
  const calls = history.data?.pages.flat() ?? [];
  return (
    <Screen title={t('Calls')} loading={history.isPending} onRefresh={() => { void history.refetch(); void ongoing.refetch(); void recordings.refetch(); }}>
      <CallReady />
      <SwipeTabs segmented items={[
        { key: 'history', label: t('Calls'), render: () => (
          <View style={{ gap: 8 }}>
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
    <Card tight onPress={call.chat_id ? () => router.push(`/chats/${call.chat_id}` as Href) : undefined}>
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
    <Card tight>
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
    <Card tight>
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
