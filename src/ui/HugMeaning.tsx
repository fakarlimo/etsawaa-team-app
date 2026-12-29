import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { Txt } from './primitives';

const LETTERS = [['H', 'Harmony', 'الانسجام'], ['U', 'Unity', 'الوحدة'], ['G', 'Growth', 'النمو']] as const;
const MEANING = { en: 'HUG means a warm embrace.', ar: '\u200FHUG معناها الحضن.' };

/**
 * What HUG means, in English and Arabic together like the website's rules page (approved by the owner 2026-12-29).
 * The letters go down the page, so H, U, G is read in the right order in both languages: side by side, an Arabic
 * reader starts from the right and reads G, U, H.
 * `bare`: without its own box, for a place that is already a card.
 */
export function HugMeaning({ bare }: { bare?: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const lines = i18n.language === 'ar' ? [MEANING.ar, MEANING.en] : [MEANING.en, MEANING.ar];
  return (
    <View style={[{ alignSelf: 'stretch' }, !bare && { backgroundColor: c.onHeroSoft, borderRadius: 22, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 6 }]}>
      {/* Every text is as wide as its words and sits at the page's own side, whatever its language is. */}
      <View style={{ alignItems: 'flex-start', gap: 2 }}>
        <Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{t('What HUG means')}</Txt>
        {lines.map((line) => <Txt key={line} v="small" color={c.onHero}>{line}</Txt>)}
      </View>
      {LETTERS.map(([letter, en, ar], i) => (
        <View key={letter} accessible accessibilityLabel={`${letter}: ${en}, ${ar}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: c.heroTrack }}>
          <Txt v="title" color={c.brand} center style={{ width: 36, fontFamily: font.heavy, fontSize: 32, lineHeight: 42 }}>{letter}</Txt>
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <Txt v="body" color={c.onHero} style={{ fontFamily: font.bold }}>{en}</Txt>
            <Txt v="small" color={c.onHeroMuted}>{ar}</Txt>
          </View>
        </View>
      ))}
    </View>
  );
}
