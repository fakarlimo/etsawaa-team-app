import { useEffect } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInUp, ZoomIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Row, Txt } from '../../ui/primitives';

/** Success moment after both sign-ins, then the app opens on skeleton loading. */
export default function SignedIn() {
  const { c } = useTheme();
  const { t } = useTranslation();
  const name = useSession((s) => s.profile?.full_name?.split(' ')[0] ?? '');
  const ring = useSharedValue(0);
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    ring.value = withDelay(250, withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 0 })), 2));
    const id = setTimeout(() => router.replace('/(tabs)'), 1900);
    return () => clearTimeout(id);
  }, [ring]);
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + ring.value * 0.6 }], opacity: 1 - ring.value }));
  return (
    <View style={{ flex: 1, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 30 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[{ position: 'absolute', width: 110, height: 110, borderRadius: 55, backgroundColor: c.okSoft }, ringStyle]} />
        <Animated.View entering={ZoomIn.springify().damping(12)} style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: c.ok, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={58} color="#fff" stroke={3} />
        </Animated.View>
      </View>
      <Animated.View entering={FadeInUp.delay(200)} style={{ alignItems: 'center', gap: 6 }}>
        <Txt v="title" style={{ fontSize: 26, lineHeight: 34, marginTop: 10 }}>{t('auth.signedInTitle')}</Txt>
        <Txt v="body" color={c.inkMuted} center>{t('auth.preparing', { name })}</Txt>
      </Animated.View>
      <Animated.View entering={FadeInUp.delay(380)}>
        <Row gap={16} style={{ marginTop: 6 }}>
          <Image source={require('../../../assets/brand/etsawaa-app-icon.webp')} style={{ width: 40, height: 40 }} contentFit="contain" />
          <Image source={require('../../../assets/brand/hug-logo.webp')} style={{ width: 54, height: 40 }} contentFit="contain" />
        </Row>
      </Animated.View>
    </View>
  );
}
