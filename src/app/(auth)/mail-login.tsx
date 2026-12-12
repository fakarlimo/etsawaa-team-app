import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as Device from 'expo-device';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { mail, MailError } from '../../api/mail';
import { hugDone, useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { BackButton, PasswordField } from '../../features/auth/parts';
import { Button, Card, Icon, Txt } from '../../ui/primitives';
import { Note } from '../../ui/controls';
import { toast } from '../../ui/Overlays';

export default function MailLogin() {
  const { c } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (busy || !user.trim() || !pw) return;
    setBusy(true); setError('');
    try {
      const r = await mail.login(user.trim().toLowerCase(), pw, Device.modelName ?? 'Phone');
      useSession.getState().setMail(r.account.email, r.account.name);
      toast(t('auth.signedInToast'));
      // Next: Hug with the same address, unless Hug is already done.
      if (hugDone(useSession.getState())) router.replace('/signed-in');
      else router.replace({ pathname: '/hug-login', params: { email: r.account.email } });
    } catch (e) {
      setError(e instanceof MailError && e.code === 'TOO_MANY_ATTEMPTS' ? t('auth.tooMany') : e instanceof MailError && e.status === 401 ? t('auth.badMail') : t('auth.network'));
    } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: insets.top + 12, gap: 14, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <BackButton />
        <View style={{ alignItems: 'center', gap: 6, marginVertical: 8 }}>
          <Image source={require('../../../assets/brand/etsawaa-app-icon.webp')} style={{ width: 96, height: 96 }} contentFit="contain" />
          <Txt v="title" style={{ fontSize: 26, lineHeight: 34 }}>{t('auth.mailTitle')}</Txt>
          <Txt v="body" color={c.inkMuted}>{t('auth.mailSub')}</Txt>
        </View>
        <Card style={{ gap: 14 }}>
          <View style={{ gap: 6 }}>
            <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{t('Email')}</Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, borderRadius: 14, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 14, direction: 'ltr' }}>
              <Icon name="at-sign" size={18} color={c.inkMuted} />
              <TextInput value={user} onChangeText={setUser} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email"
                placeholder="name" placeholderTextColor={c.inkFaint} style={{ flex: 1, fontFamily: font.medium, fontSize: 16, color: c.ink, textAlign: 'left' }} returnKeyType="next" />
              {!user.includes('@') ? <Txt v="bodyBold" color={c.inkMuted}>@etsawaa.com</Txt> : null}
            </View>
            <Txt v="xs" color={c.inkMuted}>{t('auth.nameEnough')}</Txt>
          </View>
          <PasswordField value={pw} onChange={setPw} onSubmit={() => void submit()} />
          {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
          <Button title={t(busy ? 'auth.signingIn' : 'Sign in')} disabled={busy || !user.trim() || !pw} onPress={() => void submit()} />
        </Card>
        <Txt v="xs" color={c.inkFaint} center>{t('auth.mailThenHug')}</Txt>
        <Pressable onPress={() => router.push('/hug-login')} style={{ alignSelf: 'center', padding: 8 }}>
          <Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{t('auth.hugFirst')}</Txt>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
