import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { Icon, Row, Txt } from '../../ui/primitives';
import { PersonAvatar } from '../team/parts';
import { othersOf, type Call } from './api';

/** Full screen over everything: who calls, Answer, Decline and "record this call". */
export function IncomingCall({ call, me, name, onAnswer, onDecline }: { call: Call; me: string; name: string; onAnswer: (record: boolean, voiceOnly?: boolean) => void; onDecline: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [record, setRecord] = useState(false);
  const caller = call.members.find((m) => m.user_id === call.started_by) ?? othersOf(call, me)[0];
  const pulse = useSharedValue(1);
  useEffect(() => { pulse.value = withRepeat(withTiming(1.12, { duration: 900 }), -1, true); }, [pulse]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const kindText = call.is_group ? t('Group call') : t(call.kind === 'video' ? 'Incoming video call' : 'Incoming voice call');
  return (
    <Cover onBack={onDecline}>
      <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: '#140F10', paddingTop: insets.top + 40, paddingBottom: insets.bottom + 30, paddingHorizontal: 24, alignItems: 'center' }}>
        <Row gap={6}><Icon name={call.kind === 'video' ? 'video' : 'phone'} size={16} color="rgba(255,255,255,0.8)" /><Txt v="small" color="rgba(255,255,255,0.8)">{kindText}</Txt></Row>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          <Animated.View style={[{ padding: 10, borderRadius: 999, borderWidth: 2, borderColor: 'rgba(34,197,94,0.6)' }, ring]}>
            <PersonAvatar person={{ full_name: caller?.full_name ?? name, avatar_path: caller?.avatar_path ?? null }} size={120} />
          </Animated.View>
          <Txt v="title" color="#fff" center lines={2}>{name}</Txt>
          {call.is_group && caller ? <Txt v="small" color="rgba(255,255,255,0.75)" center>{caller.full_name}</Txt> : null}
          {call.recorded ? <Row gap={6} style={{ backgroundColor: 'rgba(224,5,5,0.25)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' }} /><Txt v="small" color="#fff">{t('This call is recorded')}</Txt>
          </Row> : null}
        </View>
        <Row gap={10} style={{ alignSelf: 'stretch', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, marginBottom: 6 }}>
          <View style={{ flex: 1 }}>
            <Txt v="bodyBold" color="#fff">{t('Record the call')}</Txt>
            <Txt v="xs" color="rgba(255,255,255,0.7)">{t('Only you can open this recording')}</Txt>
          </View>
          <Switch value={record} onValueChange={setRecord} accessibilityLabel={t('Record the call')} />
        </Row>
        <Row style={{ alignSelf: 'stretch', justifyContent: 'space-around', marginTop: 24 }}>
          <Big icon="phone-off" color="#E00505" label={t('Decline')} onPress={onDecline} />
          {call.kind === 'video' ? <Big icon="phone" color="#2563EB" label={t('Voice only')} onPress={() => onAnswer(record, true)} /> : null}
          <Big icon={call.kind === 'video' ? 'video' : 'phone'} color="#16A34A" label={t('Answer')} onPress={() => onAnswer(record)} />
        </Row>
      </View>
    </Cover>
  );
}

/** iPhone cannot open a second window over an open sheet, so there the call is drawn over everything instead. */
function Cover({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  if (Platform.OS === 'ios') return <FullWindowOverlay><View style={StyleSheet.absoluteFill}>{children}</View></FullWindowOverlay>;
  return <Modal visible transparent={false} animationType="fade" onRequestClose={onBack} statusBarTranslucent navigationBarTranslucent>{children}</Modal>;
}

function Big({ icon, color, label, onPress }: { icon: string; color: string; label: string; onPress: () => void }) {
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ width: 76, height: 76, borderRadius: 38, backgroundColor: color, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
        <Icon name={icon} size={32} color="#fff" />
      </Pressable>
      <Txt v="bodyBold" color="#fff">{label}</Txt>
    </View>
  );
}
