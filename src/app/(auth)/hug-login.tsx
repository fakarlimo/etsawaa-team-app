import { useState } from 'react';
import Animated, { FadeIn } from 'react-native-reanimated';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { hug } from '../../api/hug';
import { hugDone, needsMfa, useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font, radius } from '../../theme/tokens';
import { PasswordField } from '../../features/auth/parts';
import { MfaFlow } from '../../features/auth/MfaFlow';
import { Button, HeaderButton, Icon, Txt } from '../../ui/primitives';
import { Field, Note } from '../../ui/controls';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { I18nManager } from 'react-native';

export default function HugLogin() {
  const { c, dark } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ email?: string }>();
  const s = useSession();
  const prefilled = params.email || s.mailEmail || '';
  const [email, setEmail] = useState(prefilled);
  const [editEmail, setEditEmail] = useState(!prefilled);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState(prefilled);
  const mfa = s.hugSession && !!s.profile && needsMfa(s);
  const afterHug = () => {
    toast(t('auth.signedInToast'));
    const st = useSession.getState();
    // Back to the start screen; the user chooses the next sign-in themselves.
    if (st.mailIn) router.replace('/signed-in');
    else router.dismissTo('/welcome');
  };
  const submit = async () => {
    if (busy || !email.trim() || !pw) return;
    setBusy(true); setError('');
    try {
      const { error: e } = await hug.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: pw });
      if (e) throw e;
      await useSession.getState().loadHug();
      const st = useSession.getState();
      if (st.profileError) { setError(t(st.profileError)); return; }
      if (hugDone(st)) afterHug();
      // otherwise the two-step popup opens (admins and sales managers)
    } catch {
      setError(t('Failed to sign in. Check your email and password.'));
    } finally { setBusy(false); }
  };
  const sendReset = async () => {
    try {
      const { error: e } = await hug.auth.resetPasswordForEmail(resetEmail.trim(), { redirectTo: 'https://hug.etsawaa.com/auth/reset' });
      if (e) throw e;
      toast(t('Password reset email sent')); setForgot(false);
    } catch { toast(t('Something went wrong')); }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.hero }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 18, paddingBottom: 60, gap: 8 }}>
        {router.canGoBack() ? <HeaderButton icon={I18nManager.isRTL ? 'arrow-right' : 'arrow-left'} label={t('Back')} onPress={() => router.back()} /> : <View style={{ height: 42 }} />}
        <Animated.View entering={FadeIn.duration(250)} style={{ alignItems: 'center', gap: 4 }}>
          <Animated.View entering={FadeIn.duration(250)}><Image source={require('../../../assets/brand/hug-logo.webp')} style={{ height: 136, width: 144 }} contentFit="contain" /></Animated.View>
          <Txt v="title" color={c.onHero} style={{ fontSize: 24, lineHeight: 32 }}>{t('Employee portal')}</Txt>
          <Txt v="body" color={c.onHeroMuted}>{s.mailIn ? t('auth.hugLast') : t('auth.hugSub')}</Txt>
        </Animated.View>
      </View>
      <Animated.ScrollView entering={FadeIn.duration(250)} style={{ flex: 1, marginTop: -36, backgroundColor: c.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet }}
        contentContainerStyle={{ padding: 18, gap: 14, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        {s.mailIn ? <Note icon="circle-check" tone="ok">{t('auth.mailDoneNote')}</Note> : null}
        <View style={{ gap: 6 }}>
          <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{t('Email')}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, borderRadius: 14, borderWidth: 1.5, borderColor: c.line, backgroundColor: editEmail ? c.card : c.cardAlt, paddingHorizontal: 14 }}>
            <Icon name="mail" size={18} color={c.inkMuted} />
            <TextInput value={email} onChangeText={setEmail} editable={editEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username"
              style={{ flex: 1, fontFamily: font.medium, fontSize: 16, color: c.ink, textAlign: 'left', writingDirection: 'ltr' }} />
            {!editEmail ? <Pressable onPress={() => setEditEmail(true)} hitSlop={8}><Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{t('auth.change')}</Txt></Pressable> : null}
          </View>
        </View>
        <PasswordField value={pw} onChange={setPw} onSubmit={() => void submit()} placeholder={t('auth.hugPassword')} autoFocus={!!prefilled} />
        <Pressable onPress={() => setForgot(true)} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
          <Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{t('Forgot password?')}</Txt>
        </Pressable>
        {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
        <Button title={t(busy ? 'auth.signingIn' : 'Sign in')} disabled={busy || !email.trim() || !pw} onPress={() => void submit()} />
        <Txt v="xs" color={c.inkFaint} center>{t('auth.adminMfaNote')}</Txt>
      </Animated.ScrollView>
      <Sheet visible={forgot} onClose={() => setForgot(false)} title={t('Forgot password?')}
        footer={<Button title={t('Send reset link')} style={{ flex: 1 }} onPress={() => void sendReset()} />}>
        <Txt v="small" color={c.inkMuted}>{t('auth.resetHelp')}</Txt>
        <Field label={t('Email')} value={resetEmail} onChangeText={setResetEmail} autoCapitalize="none" keyboardType="email-address" icon="mail" />
      </Sheet>
      <Popup visible={mfa} locked>
        <MfaFlow initialQuestion={s.aal2 && !!s.security?.has_factor && !s.security?.has_question} onDone={() => { if (hugDone(useSession.getState())) afterHug(); }} />
      </Popup>
    </KeyboardAvoidingView>
  );
}
