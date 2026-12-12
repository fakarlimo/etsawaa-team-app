import { useState } from 'react';
import { I18nManager, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Icon, Txt } from '../../ui/primitives';

export function BackButton() {
  const { c } = useTheme();
  const { t } = useTranslation();
  if (!router.canGoBack()) return null;
  return (
    <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t('Back')}
      style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={I18nManager.isRTL ? 'arrow-right' : 'arrow-left'} size={20} />
    </Pressable>
  );
}

export function PasswordField({ value, onChange, onSubmit, placeholder, autoFocus, label }: { value: string; onChange: (v: string) => void; onSubmit?: () => void; placeholder?: string; autoFocus?: boolean; label?: string }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{label ?? t('Password')}</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, borderRadius: 14, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 14 }}>
        <Icon name="lock" size={18} color={c.inkMuted} />
        <TextInput value={value} onChangeText={onChange} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} textContentType="password" autoComplete="current-password"
          placeholder={placeholder} placeholderTextColor={c.inkFaint} autoFocus={autoFocus} returnKeyType="go" onSubmitEditing={onSubmit}
          style={{ flex: 1, fontFamily: font.medium, fontSize: 16, color: c.ink, textAlign: I18nManager.isRTL ? 'right' : 'left' }} />
        <Pressable onPress={() => setShow(!show)} hitSlop={8} accessibilityLabel={t(show ? 'auth.hidePw' : 'auth.showPw')}>
          <Icon name={show ? 'eye-off' : 'eye'} size={19} color={c.inkMuted} />
        </Pressable>
      </View>
    </View>
  );
}
