import { useCallback, useEffect, useRef } from 'react';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { hugDone, needsMfa, useSession } from '../../state/session';
import { takeLanding } from '../../state/switch-account';
import { useTheme } from '../../theme/ThemeProvider';
import { radius } from '../../theme/tokens';
import { Button, Icon, Row, Tag, Txt } from '../../ui/primitives';
import { Note } from '../../ui/controls';
import { Popup } from '../../ui/Overlays';
import { MfaFlow } from '../../features/auth/MfaFlow';

/** Both accounts are ready: the short "Signed in" screen, or straight to the page an account switch asked for. */
function goOn() {
  const s = useSession.getState();
  if (!s.mailIn || !hugDone(s)) return;
  const page = takeLanding(s.profile?.id);
  if (!page) { router.replace('/signed-in'); return; }
  router.replace('/(tabs)');
  if (page === 'users') router.push('/users' as Href);
}

/** Both accounts are required. Each button shows a green check once that account is signed in. */
export default function Welcome() {
  const { c, dark } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const s = useSession();
  const hugOk = hugDone(s);
  const both = s.mailIn && hugOk;
  const mfa = s.hugSession && !!s.profile && needsMfa(s);
  useEffect(() => { if (both) goOn(); }, [both]);
  // Coming back to this screen with both accounts ready must not stop here either.
  const seen = useRef(false);
  useFocusEffect(useCallback(() => { if (seen.current) goOn(); seen.current = true; }, []));
  const step = (done: boolean, logo: number, title: string, sub: string, onPress: () => void, wide?: boolean) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.card, borderRadius: radius.card, padding: 16, borderWidth: 2, borderColor: done ? c.ok : 'transparent', opacity: pressed ? 0.85 : 1 })}>
      <Image source={logo} style={{ width: wide ? 72 : 48, height: wide ? 68 : 48 }} contentFit="contain" />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="h3">{title}</Txt>
        <Txt v="small" color={c.inkMuted} lines={1}>{sub}</Txt>
      </View>
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: done ? c.ok : c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="check" size={18} color={done ? '#fff' : c.line} />
      </View>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.hero }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={{ paddingTop: insets.top + 34, paddingBottom: 58, paddingHorizontal: 22, alignItems: 'center', gap: 10 }}>
        <Animated.View entering={FadeIn.duration(250)}><Image source={require('../../../assets/brand/etsawaa-logo.webp')} style={{ width: 170, height: 70 }} contentFit="contain" /></Animated.View>
        <Animated.View entering={FadeIn.duration(250)} style={{ alignItems: 'center', gap: 10 }}>
          <Txt v="title" color={c.onHero} center style={{ fontSize: 26, lineHeight: 34 }}>{t('auth.welcome')}</Txt>
          <Txt v="body" color={c.onHeroMuted} center>{t('auth.welcomeSub')}</Txt>
        </Animated.View>
      </View>
      <Animated.ScrollView entering={FadeIn.duration(250)} style={{ flex: 1, marginTop: -36, backgroundColor: c.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet }}
        contentContainerStyle={{ padding: 18, gap: 14, paddingBottom: insets.bottom + 20, flexGrow: 1 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt v="bodyBold">{t('auth.steps')}</Txt>
          <Tag text={t('auth.stepsCount', { n: (s.mailIn ? 1 : 0) + (hugOk ? 1 : 0) })} tone={both ? 'ok' : 'gray'} />
        </Row>
        {step(s.mailIn, require('../../../assets/brand/etsawaa-app-icon.webp'), t('auth.mailButton'), s.mailIn ? t('auth.doneAs', { email: s.mailEmail ?? '' }) : t('auth.mailHint'), () => router.push('/mail-login'))}
        {step(hugOk, require('../../../assets/brand/hug-logo.webp'), t('auth.hugButton'), hugOk ? t('auth.doneAs', { email: s.profile?.email ?? '' }) : t('Employee portal'), () => router.push('/hug-login'), true)}
        {s.profileError ? <Note icon="circle-alert" tone="red">{t(s.profileError)}</Note> : null}
        {both ? <Button kind="ok" icon="check-check" title={t('auth.open')} onPress={() => router.replace('/signed-in')} /> : null}
        <View style={{ flex: 1 }} />
        <Txt v="xs" color={c.inkFaint} center>{t('auth.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}</Txt>
      </Animated.ScrollView>
      <Popup visible={mfa} locked>
        <MfaFlow initialQuestion={s.aal2 && !!s.security?.has_factor && !s.security?.has_question} />
      </Popup>
    </View>
  );
}
