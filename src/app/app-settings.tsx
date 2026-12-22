import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { usePrefs, type ThemeChoice } from '../state/prefs';
import { useSession } from '../state/session';
import { useTheme } from '../theme/ThemeProvider';
import { Screen } from '../ui/Screen';
import { Button, Card, Icon, Row, Section, Txt } from '../ui/primitives';
import { Popup } from '../ui/Overlays';
import { LanguageSwitch } from '../features/settings/LanguageSwitch';

/** Settings that belong to this phone: language, look, notifications, sign out. */
export default function AppSettings() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const theme = usePrefs((s) => s.theme);
  const setTheme = usePrefs((s) => s.setTheme);
  const signOutAll = useSession((s) => s.signOutAll);
  const [confirm, setConfirm] = useState(false);
  const themes: [ThemeChoice, string, string][] = [['system', 'settings.themeSystem', 'smartphone'], ['light', 'settings.themeLight', 'sun'], ['dark', 'settings.themeDark', 'moon']];
  return (
    <Screen title={t('menu.appSettings')}>
      <Section title={t('settings.language')} />
      <LanguageSwitch />
      <Section title={t('settings.theme')} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {themes.map(([key, label, icon]) => (
          <Pressable key={key} onPress={() => setTheme(key)} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 14, borderRadius: 18, backgroundColor: theme === key ? c.red : c.card }}>
            <Icon name={icon} size={20} color={theme === key ? '#fff' : c.ink} />
            <Txt v="small" color={theme === key ? '#fff' : c.ink}>{t(label)}</Txt>
          </Pressable>
        ))}
      </View>
      <Section title={t('settings.more')} />
      <Card tight>
        {([
          ['bell', 'settings.notifications', () => void Linking.openSettings()],
          ['shield-check', 'Chat privacy', () => router.push('/chat-privacy' as Href)],
          ['user-round', 'My profile', () => router.navigate('/(tabs)/account' as Href)],
        ] as [string, string, () => void][]).map(([icon, label, onPress]) => (
          <Pressable key={label} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
            <Icon name={icon} size={20} color={c.brand} /><Txt v="bodyBold" style={{ flex: 1 }}>{t(label)}</Txt><Icon name="chevron-forward" size={16} color={c.inkFaint} />
          </Pressable>
        ))}
      </Card>
      <Button kind="soft" icon="log-out" title={t('settings.signOut')} onPress={() => setConfirm(true)} />
      <Row style={{ justifyContent: 'center' }}><Txt v="xs" color={c.inkMuted}>{t('settings.version', { version: Constants.expoConfig?.version ?? '' })}</Txt></Row>
      <Popup visible={confirm} onClose={() => setConfirm(false)}>
        <Txt v="h2">{t('settings.signOut')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('settings.signOutText')}</Txt>
        <Row><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setConfirm(false)} />
          <Button title={t('settings.signOut')} style={{ flex: 1 }} onPress={async () => { setConfirm(false); await signOutAll(); router.replace('/' as Href); }} /></Row>
      </Popup>
    </Screen>
  );
}
