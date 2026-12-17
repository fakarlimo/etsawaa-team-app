import { useEffect, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { router, usePathname, useSegments, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useCommand, useRows } from '../../portal/lib/api';
import { clockText, isMeetingHost } from '../../portal/lib/meetings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { bottomBarTopInset } from '../../ui/BottomBar';
import { Popup } from '../../ui/Overlays';
import { Button, Icon, Row, Txt } from '../../ui/primitives';
import { useMeetingCall } from './meetingCall';

export function MeetingCallHost() {
  const id = useMeetingCall((s) => s.call?.meeting.id);
  const watchStatus = useMeetingCall((s) => !!s.call?.room || s.call?.phase === 'dropped');
  const meeting = useRows('meetings', {
    filter: { column: 'id', values: id ? [id] : [] },
    enabled: !!id && watchStatus,
    refetchInterval: 5000,
  }).data?.[0];

  useEffect(() => {
    if (watchStatus && meeting) useMeetingCall.getState().updateMeeting(meeting);
  }, [meeting, watchStatus]);

  // A dropped call rejoins with a fresh token as soon as the app is in front.
  const recover = useMeetingCall((s) => !!s.call?.recover && s.call.phase === 'dropped');
  useEffect(() => {
    if (!recover) return;
    const tryNow = () => { if (AppState.currentState === 'active') void useMeetingCall.getState().recover(); };
    tryNow();
    const sub = AppState.addEventListener('change', tryNow);
    return () => sub.remove();
  }, [recover]);

  return id ? <MeetingBar key={id} /> : null;
}

function MeetingBar() {
  const pathname = usePathname();
  const [group] = useSegments();
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const command = useCommand();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const meeting = useMeetingCall((s) => s.call?.meeting);
  const me = useSession((s) => s.profile?.id);
  const access = useMeetingCall((s) => s.call?.access);
  const phase = useMeetingCall((s) => s.call?.phase);
  const connectedAt = useMeetingCall((s) => s.call?.connectedAt);
  const mic = useMeetingCall((s) => s.call?.mic);
  const sharing = useMeetingCall((s) => s.call?.sharing);
  const ending = useMeetingCall((s) => s.call?.ending);
  const href = `/meetings/${meeting?.id}/room` as Href;
  if (!meeting || !access || connectedAt == null || pathname === href || (phase !== 'in' && phase !== 'reconnecting' && phase !== 'connecting')) return null;

  const left = Math.max(12, insets.left);
  const right = Math.max(12, insets.right);
  const placement = group === '(tabs)'
    ? { position: 'absolute' as const, left, right, bottom: bottomBarTopInset(insets.bottom) + 8 }
    : { marginLeft: left, marginRight: right, marginTop: 4, marginBottom: Math.max(8, insets.bottom) };
  const leave = () => {
    setConfirmLeave(false);
    useMeetingCall.getState().leave(access);
  };
  const end = async () => {
    setConfirmLeave(false);
    await useMeetingCall.getState().end(access, () => command.mutateAsync({ action: 'end_meeting', payload: { id: meeting.id } }));
  };

  return (
    <View style={[placement, { backgroundColor: c.card, borderColor: c.line, borderWidth: 1, borderRadius: 18, padding: 8, zIndex: 1, elevation: 9 }]}>
      <Row gap={7}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('Return to the meeting')}. ${meeting.title}`} onPress={() => router.navigate(href)}
          style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingStart: 4 }}>
          <Row gap={6}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' }} />
            <Txt v="bodyBold" lines={1} style={{ flex: 1 }}>{meeting.title}</Txt>
          </Row>
          <Txt v="xs" color={c.brand} lines={1}>{t('Return to the meeting')}</Txt>
        </Pressable>
        {phase !== 'in' ? <View accessibilityLiveRegion="polite"><Txt v="xs" color={c.inkMuted}>{t(phase === 'reconnecting' ? 'Reconnecting…' : 'Connecting…')}</Txt></View> : (
          <Row gap={7}>
            <Elapsed start={connectedAt} />
            {sharing ? <View accessible accessibilityLabel={t('Sharing the screen')}><Icon name="monitor-up" size={18} color={c.blue} /></View> : null}
            {!access.silent ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t(mic ? 'Mute the microphone' : 'Turn the microphone on')}
                onPress={() => void useMeetingCall.getState().toggleMic()}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: c.cardAlt }}>
                <Icon name={mic ? 'mic' : 'mic-off'} size={20} color={c.ink} />
              </Pressable>
            ) : null}
          </Row>
        )}
        <Button kind="ghost" small title={t('Leave')} style={{ minHeight: 44, paddingHorizontal: 9 }} disabled={ending} onPress={() => isMeetingHost(meeting, me) ? setConfirmLeave(true) : leave()} />
      </Row>
      <Popup visible={confirmLeave} onClose={() => setConfirmLeave(false)}>
        <Txt v="h2">{t('End the meeting')}</Txt>
        <Txt color={c.inkMuted}>{t('Leave now or end the meeting for everyone?')}</Txt>
        <Button title={t('End the meeting for everyone')} disabled={ending} onPress={() => void end()} />
        <Button kind="soft" title={t('Leave the meeting')} onPress={leave} />
        <Button kind="ghost" title={t('Cancel')} onPress={() => setConfirmLeave(false)} />
      </Popup>
    </View>
  );
}

function Elapsed({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now);
  const { c } = useTheme();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <Txt v="xs" color={c.inkMuted} style={{ fontVariant: ['tabular-nums'] }}>{clockText(Math.floor((now - start) / 1000))}</Txt>;
}
