import { Linking, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { Card, Icon, Txt } from '../../ui/primitives';

/** The website footer's icons (SocialLinks.tsx there). */
const PATHS: Record<string, string> = {
  facebook: 'M14 8h3V4h-3c-2.8 0-4 1.8-4 4.4V11H7v4h3v9h4v-9h3l1-4h-4V8.6c0-.4.3-.6.6-.6z',
  instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zm5 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm5.5-1.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  tiktok: 'M16 3c.3 2.3 1.8 4 4 4.3v3.2c-1.5 0-2.9-.4-4-1.2V15a6 6 0 1 1-6-6v3.3a2.7 2.7 0 1 0 2.7 2.7V3H16z',
  x: 'M4 4h4.6l3.6 5 4.1-5H19l-5.5 6.6L20 20h-4.6l-3.9-5.5L6.9 20H4.3l6-7.2L4 4z',
  youtube: 'M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8zM10 15V9l5.2 3L10 15z',
  linkedin: 'M5 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM3 9h4v12H3V9zm7 0h3.8v1.7h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.5c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9V21h-4V9z',
  whatsapp: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .6l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.2z',
};
/** The company's own pages, exactly as the owner sent them (2026-12-29). An account with no link from the owner is not shown. */
const LINKS: { path?: keyof typeof PATHS; icon?: string; name: string; url: string }[] = [
  { path: 'facebook', name: 'links.main', url: 'https://www.facebook.com/Etsawaa' },
  { path: 'facebook', name: 'links.merchants', url: 'https://www.facebook.com/SellOnEtsawaa' },
  { path: 'facebook', name: 'links.girls', url: 'https://www.facebook.com/EtsawaaGirls' },
  { path: 'instagram', name: 'Instagram', url: 'https://instagram.com/etsawaa' },
  { path: 'whatsapp', name: 'WhatsApp', url: 'https://wa.me/201042222414' },
  { icon: 'globe', name: 'links.site', url: 'https://etsawaa.com/ar' },
  { icon: 'store', name: 'links.sell', url: 'https://etsawaa.com/ar/sell' },
];

/** Every page with its name under the icon: three of them are Facebook, so the icon alone does not tell them apart. */
export function SocialLinks({ title = true }: { title?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <Card style={{ gap: 12 }}>
      {title ? <Txt v="h3">{t('links.pages')}</Txt> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
        {LINKS.map((l) => (
          <Pressable key={l.url} accessibilityRole="link" accessibilityLabel={t(l.name)} onPress={() => void Linking.openURL(l.url)}
            style={({ pressed }) => ({ width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: c.brandSoft }}>
              {l.path ? <Svg width={22} height={22} viewBox="0 0 24 24"><Path d={PATHS[l.path]} fill={c.brand} /></Svg> : <Icon name={l.icon!} size={22} color={c.brand} />}
            </View>
            <Txt v="xs" center color={c.inkMuted}>{t(l.name)}</Txt>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}
