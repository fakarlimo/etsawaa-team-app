import { I18nManager, Pressable, View } from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import * as Updates from 'expo-updates';
import { useTranslation } from 'react-i18next';
import { usePrefs } from '../../state/prefs';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Txt } from '../../ui/primitives';

/** Arabic / English. Direction changes need a restart of the screens, done right away. */
export function setLanguage(lang: 'ar' | 'en', i18nChange: (l: string) => unknown) {
  usePrefs.getState().setLang(lang);
  // Written before the restart below, which would otherwise cut the store's own background write.
  Storage.setItemSync('prefs', JSON.stringify({ state: { theme: usePrefs.getState().theme, lang }, version: 0 }));
  void i18nChange(lang);
  const rtl = lang === 'ar';
  if (I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
    void Updates.reloadAsync().catch(() => undefined);
  }
}

export function LanguageSwitch() {
  const { c } = useTheme();
  const { i18n } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.cardAlt, borderRadius: 14, padding: 4, gap: 4 }}>
      {(['ar', 'en'] as const).map((l) => (
        <Pressable key={l} onPress={() => setLanguage(l, (x) => i18n.changeLanguage(x))}
          style={{ flex: 1, borderRadius: 11, paddingVertical: 10, alignItems: 'center', backgroundColor: i18n.language === l ? c.red : 'transparent' }}>
          <Txt v="bodyBold" color={i18n.language === l ? '#fff' : c.inkMuted} style={{ fontFamily: font.bold }}>{l === 'ar' ? 'العربية' : 'English'}</Txt>
        </Pressable>
      ))}
    </View>
  );
}
