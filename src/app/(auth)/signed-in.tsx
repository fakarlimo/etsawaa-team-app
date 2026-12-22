import { useEffect } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { HugMeaning } from '../../ui/HugMeaning';
import { Icon, Txt } from '../../ui/primitives';

/** Success moment after both sign-ins, then the app opens on skeleton loading. */
export default function SignedIn() {
  const { c, dark } = useTheme();
  const { t } = useTranslation();
  const name = useSession((s) => s.profile?.full_name?.split(' ')[0] ?? '');
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    const id = setTimeout(() => router.replace('/(tabs)'), 2600);
    return () => clearTimeout(id);
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: dark ? c.surface : c.hero, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 30 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View entering={FadeIn.duration(250)} style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: c.ok, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={58} color="#fff" stroke={3} />
        </Animated.View>
      </View>
      <Animated.View entering={FadeIn.duration(250)} style={{ alignItems: 'center', gap: 6 }}>
        <Txt v="title" style={{ fontSize: 26, lineHeight: 34, marginTop: 10 }}>{t('auth.signedInTitle')}</Txt>
        <Txt v="body" color={c.inkMuted} center>{t('auth.preparing', { name })}</Txt>
      </Animated.View>
      <Animated.View entering={FadeIn.duration(250)} style={{ alignSelf: 'stretch', alignItems: 'center', gap: 14, marginTop: 8 }}>
        <Image source={require('../../../assets/brand/hug-logo.webp')} style={{ width: 118, height: 112 }} contentFit="contain" />
        <HugMeaning title={false} />
      </Animated.View>
    </View>
  );
}
