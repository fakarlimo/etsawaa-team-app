import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { Txt } from './primitives';

const LETTERS = [['H', 'Harmony', 'الانسجام'], ['U', 'Unity', 'الوحدة'], ['G', 'Growth', 'النمو']] as const;

/** What the three letters of HUG mean, in English and Arabic together like the website's rules page. */
export function HugMeaning({ title = true }: { title?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <View style={{ gap: 10, alignSelf: 'stretch' }}>
      {title ? <Txt v="bodyBold" color={c.onHero} center>{t('What HUG means')}</Txt> : null}
      <View>
        <Txt v="small" color={c.onHeroMuted} center>HUG means a warm embrace.</Txt>
        <Txt v="small" color={c.onHeroMuted} center>{'\u200FHUG معناها الحضن.'}</Txt>
      </View>
      {/* The letters always read H, U, G from the left, in both languages. */}
      <View style={{ flexDirection: 'row', direction: 'ltr', gap: 8 }}>
        {LETTERS.map(([letter, en, ar]) => (
          <View key={letter} style={{ flex: 1, alignItems: 'center', backgroundColor: c.onHeroSoft, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 4, gap: 2 }}>
            <Txt v="title" color={c.brand} style={{ fontFamily: font.heavy, fontSize: 32, lineHeight: 42 }}>{letter}</Txt>
            <Txt v="small" color={c.onHero} center style={{ fontFamily: font.bold }}>{en}</Txt>
            <Txt v="small" color={c.onHeroMuted} center>{ar}</Txt>
          </View>
        ))}
      </View>
    </View>
  );
}
