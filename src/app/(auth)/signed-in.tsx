import { useCallback, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Txt } from '../../ui/primitives';

const SHOWN_MS = 1900;
const AGAIN_MS = 4000;

/**
 * Success moment after both sign-ins, then the app opens on skeleton loading. Nobody may be left here: each time
 * the screen is in front again it moves on at once, and it keeps trying for as long as it stays in front.
 */
export default function SignedIn() {
  const { c, dark } = useTheme();
  const { t } = useTranslation();
  const name = useSession((s) => s.profile?.full_name?.split(' ')[0] ?? '');
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }, []);
  const seen = useRef(false);
  useFocusEffect(useCallback(() => {
    const go = () => router.replace('/(tabs)');
    const first = setTimeout(go, seen.current ? 0 : SHOWN_MS);
    const again = setInterval(go, AGAIN_MS);
    seen.current = true;
    return () => { clearTimeout(first); clearInterval(again); };
  }, []));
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
      <Animated.View entering={FadeIn.duration(250)} style={{ alignItems: 'center', marginTop: 8 }}>
        <Image source={require('../../../assets/brand/hug-logo.webp')} style={{ width: 118, height: 112 }} contentFit="contain" />
      </Animated.View>
    </View>
  );
}
