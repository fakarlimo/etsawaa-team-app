import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { router, usePathname, useSegments, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../portal/lib/api';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { useCallOnScreen } from '../../ui/AppModal';
import { bottomBarTopInset } from '../../ui/BottomBar';
import { Icon, Row, Txt } from '../../ui/primitives';
import { clockText } from '../../portal/lib/meetings';
import { requireOptionalNativeModule } from 'expo';
import type { Row as DbRow } from '../../portal/lib/domain';
import { useOpenNotification } from '../notifications/data';
import { callsNative, staysAwake, type CallAction, type CallPush } from '../../../modules/etsawaa-calls';
import { callDecline, callName, callsActive, RING_MS, ringsMe, type Call } from './api';

import { useCalls, waitingText } from './callStore';
import { Banner } from './Banner';
import { useBarSpace } from './barSpace';
import { IncomingBar, IncomingCall } from './IncomingCall';
import { NoticeHost } from './NoticeHost';
import { pushReady, registerPush, sendPendingDeclines, shareAuthWithNative, shareWords } from './push';
import { listenRinging, tellRinging } from './ringSignal';
import { ringer } from './ringer';

const ringKey = (c: Call, me: string) => `${c.id}:${c.members.find((m) => m.user_id === me)?.rang_at ?? ''}`;
const wake = requireOptionalNativeModule<{ activate(tag: string): Promise<void>; deactivate(tag: string): Promise<void> }>('ExpoKeepAwake');

export const ACTIVE_KEY = ['calls-active'];

/** Mounted once when signed in: ringing, the live call list, push setup and the minimised call bar. */
export function CallHost() {
  const me = useSession((s) => s.profile?.id) ?? '';
  const qc = useQueryClient();
  const inCall = useCalls((s) => !!s.active);
  const [declined, setDeclined] = useState<string[]>([]);
  // The ring the person made small. A new ring is full screen again.
  const [small, setSmall] = useState('');
  const insets = useSafeAreaInsets();
  const space = useBarSpace();
  const onCallPage = usePathname() === '/call';
  useEffect(() => { useCallOnScreen.setState({ on: onCallPage && inCall }); return () => useCallOnScreen.setState({ on: false }); }, [onCallPage, inCall]);
  const { t, i18n } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const [front, setFront] = useState(AppState.currentState !== 'background');
  const openNote = useOpenNotification();
  const open = useRef(openNote);
  useEffect(() => { open.current = openNote; });
  const active = useQuery({
    queryKey: [...ACTIVE_KEY, me], queryFn: callsActive, enabled: !!me, retry: 1, refetchIntervalInBackground: true,
    // While somebody rings, look often: the caller may have given up.
    refetchInterval: (q) => (inCall ? 8_000 : q.state.data?.some((c) => ringsMe(c, me)) ? 3_000 : 30_000),
  });
  const refetch = useRef(active.refetch);
  const known = useRef(active.data);
  useEffect(() => { refetch.current = active.refetch; known.current = active.data; });

  // Realtime on calls and call_members, and again whenever the app comes to the front.
  useEffect(() => {
    if (!me) return;
    const again = () => { void refetch.current(); void qc.invalidateQueries({ queryKey: ['calls-history'] }); };
    const channel = supabase.channel(`calls:${me}:${Math.random().toString(36).slice(2, 10)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calls' }, again)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_members' }, again)
      .subscribe();
    const app = AppState.addEventListener('change', (s) => { setFront(s !== 'background'); if (s === 'active') { again(); sendPendingDeclines(); void registerPush(); } });
    return () => { void supabase.removeChannel(channel); app.remove(); };
  }, [me, qc]);

  // Push token, the session for Decline on the notification, and taps on the call notification.
  useEffect(() => {
    if (!me) return;
    void registerPush();
    sendPendingDeclines();
    const stopAuth = shareAuthWithNative();
    callsNative?.setKeepAlive?.(true);
    const onAction = (a: CallAction) => {
      if (a.action === 'return') { if (useCalls.getState().active) router.navigate('/call' as Href); }
      else if (a.action === 'hangup') { if (useCalls.getState().active?.call?.id === a.call_id) useCalls.getState().hangup(); }
      else if (a.action === 'decline') void callDecline(a.call_id).catch(() => undefined).finally(() => void refetch.current());
      else if (a.action === 'open') void supabase.from('notifications').select('id,title,body,href,read_at').eq('id', a.call_id).maybeSingle().then(({ data }) => { if (data) void open.current(data as DbRow); });
      else if (a.action === 'answer') void useCalls.getState().answer(known.current?.find((c) => c.id === a.call_id) ?? { id: a.call_id, kind: a.kind === 'video' ? 'video' : 'audio' });
      else void refetch.current();
    };
    const first = callsNative?.takeLaunchAction();
    if (first) onAction(first);
    const subs = callsNative ? [
      // Taken as well, so a reload of the app does not repeat an old tap.
      callsNative.addListener('onCallAction', (a) => { callsNative?.takeLaunchAction(); onAction(a); }),
      callsNative.addListener('onCallPush', (p: CallPush) => { if (p.type === 'token') void registerPush(true); else void refetch.current(); }),
    ] : [];
    return () => { stopAuth(); subs.forEach((s) => s.remove()); };
  }, [me]);

  useEffect(() => { shareWords(); }, [i18n.language]);
  useEffect(() => { if (active.data) useCalls.getState().sync(active.data); }, [active.data, active.dataUpdatedAt]);
  // The 45 second ring window runs out on its own; tick so the screen closes on time.
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 3_000); return () => clearInterval(id); }, []);

  const rangHere = useRef('');
  const current = useCalls((s) => s.active?.call?.id ?? (s.active ? 'pending' : null));
  const incoming = useMemo(() => (active.data ?? []).find((c) => ringsMe(c, me, now) && c.started_by !== me && c.id !== current && !declined.includes(ringKey(c, me))),
    [active.data, me, now, current, declined]);

  useEffect(() => {
    if (!incoming) return;
    const { id } = incoming;
    // iPhone in the background: this app rings through a phone notification of its own.
    if (!front && staysAwake) {
      const text = incoming.is_group ? t('Group call') : t(incoming.kind === 'video' ? 'Incoming video call' : 'Incoming voice call');
      callsNative?.ringCall?.(id, callName(incoming, me), text, t('Answer'), t('Decline'));
      return () => callsNative?.cancelCall(id);
    }
    // Android in the background: the notification rings, never both.
    if (!front && pushReady()) {
      // It rang on the screen and the person left the app: the phone goes on ringing.
      const since = Date.parse(incoming.members.find((m) => m.user_id === me)?.rang_at ?? '') || Date.now();
      if (rangHere.current === ringKey(incoming, me)) callsNative?.showRing?.(id, incoming.kind, callName(incoming, me), incoming.is_group, Math.min(45, (RING_MS - (Date.now() - since)) / 1000));
      return;
    }
    callsNative?.cancelCall(id);
    // Already in a call: no ringtone over it, the screen still shows Answer and Decline.
    if (current) return;
    rangHere.current = ringKey(incoming, me);
    ringer.ring();
    return () => ringer.stop();
  }, [incoming ? ringKey(incoming, me) : '', current, front]); // eslint-disable-line react-hooks/exhaustive-deps

  // The caller sees "Ringing…" once this phone really rings.
  const incomingId = incoming?.id;
  useEffect(() => (incomingId ? tellRinging(incomingId) : undefined), [incomingId]);
  const waitingId = useCalls((s) => (s.active?.outgoing && s.active.call?.status === 'ringing' && s.active.rangFor !== s.active.call.id ? s.active.call.id : ''));
  useEffect(() => (waitingId ? listenRinging(waitingId, () => useCalls.getState().rang(waitingId), (upAt) => useCalls.getState().silent(waitingId, upAt)) : undefined), [waitingId]);

  // A running call: keep it alive with the screen off, and put the screen out against the ear.
  const running = useCalls((s) => !!s.active?.room);
  const video = useCalls((s) => !!s.active?.camera);
  const near = useCalls((s) => !!s.active?.room && !s.active.speaker && !s.active.camera && !s.active.sharing);
  const title = useCalls((s) => (s.active?.call ? callName(s.active.call, me) : s.active?.label ?? ''));
  const runningId = useCalls((s) => (s.active?.room ? s.active.call?.id ?? '' : ''));
  // Only after a call or a ring of this run: at the start the app may be open over the lock screen for a call it has not read yet.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (inCall || incoming) wasBusy.current = true;
    if (running) callsNative?.startCall?.(runningId, title, video);
    else if (!inCall && !incoming && wasBusy.current) { wasBusy.current = false; callsNative?.endCall?.(); }
  }, [running, runningId, title, video, inCall, !!incoming]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { callsNative?.setProximity?.(near); }, [near]);
  // Installed versions without the call service must not fall asleep in a call.
  const stayOn = running && (video || !callsNative?.startCall);
  useEffect(() => {
    if (!stayOn) return;
    void wake?.activate('call').catch(() => undefined);
    return () => { void wake?.deactivate('call').catch(() => undefined); };
  }, [stayOn]);

  const decline = (c: Call) => {
    setDeclined((d) => [...d, ringKey(c, me)]);
    callsNative?.cancelCall(c.id);
    ringer.stop();
    void callDecline(c.id).catch(() => undefined).finally(() => void qc.invalidateQueries({ queryKey: ACTIVE_KEY }));
  };

  const ring = incoming ? {
    call: incoming, me, name: callName(incoming, me), onDecline: () => decline(incoming),
    onAnswer: (record: boolean, voiceOnly?: boolean) => {
      const key = ringKey(incoming, me);
      setDeclined((d) => [...d, key]);
      // Not answered after all (no microphone permission): ring again so it can still be declined.
      void useCalls.getState().answer(incoming, record, voiceOnly).then((ok) => { if (!ok) setDeclined((d) => d.filter((x) => x !== key)); });
    },
  } : null;
  const key = incoming ? ringKey(incoming, me) : '';

  return (
    <>
      {ring && small !== key ? <IncomingCall {...ring} onSmall={() => setSmall(key)} /> : null}
      {ring && small === key ? <IncomingBar {...ring} onOpen={() => setSmall('')} top={insets.top + 6 + space} /> : null}
      <CallBar />
      <Banner />
      <NoticeHost me={me} />
    </>
  );
}

function CallBar() {
  const pathname = usePathname();
  const [group] = useSegments();
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const me = useSession((s) => s.profile?.id) ?? '';
  const a = useCalls((s) => s.active);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  if (!a || pathname === '/call' || a.phase === 'ended') return null;
  const name = a.call ? callName(a.call, me) : a.label;
  const status = a.phase === 'failed' ? t('The connection stopped') : a.phase === 'reconnecting' ? t('Reconnecting…') : a.phase === 'in' && a.connectedAt ? clockText(Math.floor((now - a.connectedAt) / 1000)) : t(waitingText(a));
  const left = Math.max(12, insets.left), right = Math.max(12, insets.right);
  const placement = group === '(tabs)'
    ? { position: 'absolute' as const, left, right, bottom: bottomBarTopInset(insets.bottom) + 8 }
    : { position: 'absolute' as const, left, right, top: insets.top + 6 };
  return (
    <View style={[placement, { backgroundColor: c.ok, borderRadius: 18, padding: 8, zIndex: 20, elevation: 12 }]}>
      <Row gap={8}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('Return to the call')}. ${name}`} onPress={() => router.navigate('/call' as Href)} style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingStart: 6 }}>
          <Row gap={6}>
            <Icon name={a.kind === 'video' ? 'video' : 'phone'} size={16} color="#fff" />
            <Txt v="bodyBold" color="#fff" lines={1} style={{ flex: 1 }}>{name}</Txt>
            {a.call?.recorded ? <View accessible accessibilityLabel={t('This call is recorded')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' }} /><Txt v="xs" color="#fff">REC</Txt></View> : null}
          </Row>
          <Txt v="xs" color="rgba(255,255,255,0.9)" lines={1} style={{ fontVariant: ['tabular-nums'] }}>{t('Return to the call')} · {status}</Txt>
        </Pressable>
        {a.room ? <Pressable accessibilityRole="button" accessibilityLabel={t(a.mic ? 'Mute' : 'Unmute')} onPress={() => void useCalls.getState().toggleMic()} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.2)' }}>
          <Icon name={a.mic ? 'mic' : 'mic-off'} size={20} color="#fff" />
        </Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={t('End call')} onPress={() => useCalls.getState().hangup()} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E00505' }}>
          <Icon name="phone-off" size={20} color="#fff" />
        </Pressable>
      </Row>
    </View>
  );
}
