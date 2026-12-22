import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { router, usePathname, useSegments, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../portal/lib/api';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { bottomBarTopInset } from '../../ui/BottomBar';
import { Icon, Row, Txt } from '../../ui/primitives';
import { clockText } from '../../portal/lib/meetings';
import { callsNative } from '../../../modules/etsawaa-calls';
import { callDecline, callName, callsActive, ringsMe, type Call } from './api';

const ringKey = (c: Call, me: string) => `${c.id}:${c.members.find((m) => m.user_id === me)?.rang_at ?? ''}`;
import { useCalls } from './callStore';
import { IncomingCall } from './IncomingCall';
import { registerPush, sendPendingDeclines, shareAuthWithNative } from './push';
import { ringer } from './ringer';

export const ACTIVE_KEY = ['calls-active'];

/** Mounted once when signed in: ringing, the live call list, push setup and the minimised call bar. */
export function CallHost() {
  const me = useSession((s) => s.profile?.id) ?? '';
  const qc = useQueryClient();
  const inCall = useCalls((s) => !!s.active);
  const [declined, setDeclined] = useState<string[]>([]);
  const [now, setNow] = useState(Date.now);
  const active = useQuery({ queryKey: [...ACTIVE_KEY, me], queryFn: callsActive, enabled: !!me, refetchInterval: inCall ? 8_000 : 30_000, retry: 1 });
  const refetch = useRef(active.refetch);
  useEffect(() => { refetch.current = active.refetch; });

  // Realtime on calls and call_members, and again whenever the app comes to the front.
  useEffect(() => {
    if (!me) return;
    const again = () => { void refetch.current(); void qc.invalidateQueries({ queryKey: ['calls-history'] }); };
    const channel = supabase.channel(`calls:${me}:${Math.random().toString(36).slice(2, 10)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calls' }, again)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_members' }, again)
      .subscribe();
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') { again(); sendPendingDeclines(); } });
    return () => { void supabase.removeChannel(channel); app.remove(); };
  }, [me, qc]);

  // Push token, the session for Decline on the notification, and taps on the call notification.
  useEffect(() => {
    if (!me) return;
    void registerPush();
    sendPendingDeclines();
    const stopAuth = shareAuthWithNative();
    const onAction = (a: { action: string; call_id: string; kind?: string | null }) => {
      if (a.action === 'answer') void useCalls.getState().answer({ id: a.call_id, kind: a.kind === 'video' ? 'video' : 'audio' });
      else void refetch.current();
    };
    const first = callsNative?.takeLaunchAction();
    if (first) onAction(first);
    const subs = callsNative ? [
      callsNative.addListener('onCallAction', onAction),
      callsNative.addListener('onCallPush', () => { void refetch.current(); }),
    ] : [];
    return () => { stopAuth(); subs.forEach((s) => s.remove()); };
  }, [me]);

  useEffect(() => { if (active.data) useCalls.getState().sync(active.data); }, [active.data]);
  // The 45 second ring window runs out on its own; tick so the screen closes on time.
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 3_000); return () => clearInterval(id); }, []);

  const current = useCalls((s) => s.active?.call?.id ?? (s.active ? 'pending' : null));
  const incoming = useMemo(() => (active.data ?? []).find((c) => ringsMe(c, me, now) && c.started_by !== me && c.id !== current && !declined.includes(ringKey(c, me))),
    [active.data, me, now, current, declined]);

  useEffect(() => {
    if (!incoming) return;
    // Already in a call: a short buzz only, the screen still shows Answer and Decline.
    if (current) return;
    ringer.ring();
    return () => ringer.stop();
  }, [incoming ? ringKey(incoming, me) : '', current]); // eslint-disable-line react-hooks/exhaustive-deps

  const decline = (c: Call) => {
    setDeclined((d) => [...d, ringKey(c, me)]);
    callsNative?.cancelCall(c.id);
    ringer.stop();
    void callDecline(c.id).catch(() => undefined).finally(() => void qc.invalidateQueries({ queryKey: ACTIVE_KEY }));
  };

  return (
    <>
      {incoming ? <IncomingCall call={incoming} me={me} name={callName(incoming, me)} onDecline={() => decline(incoming)}
        onAnswer={(record, voiceOnly) => { setDeclined((d) => [...d, ringKey(incoming, me)]); void useCalls.getState().answer(incoming, record, voiceOnly); }} /> : null}
      <CallBar />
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
  const status = a.phase === 'failed' ? t('The connection stopped') : a.phase === 'reconnecting' ? t('Reconnecting…') : a.phase === 'in' && a.connectedAt ? clockText(Math.floor((now - a.connectedAt) / 1000)) : t('Calling…');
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
