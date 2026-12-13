import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { font } from '../theme/tokens';
import { Txt } from './primitives';

/** A shaded gold shield with a highlight: the administrator mark. An icon, never an emoji; no plate behind it. */
export function AdminShield({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id="adm-body" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFD86B" />
          <Stop offset="0.55" stopColor="#E9A71B" />
          <Stop offset="1" stopColor="#A9670A" />
        </LinearGradient>
        <LinearGradient id="adm-side" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </LinearGradient>
        <RadialGradient id="adm-shine" cx="0.35" cy="0.25" r="0.5">
          <Stop offset="0" stopColor="#fff" stopOpacity="0.85" />
          <Stop offset="1" stopColor="#fff" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Path d="M12 1.6 3.6 4.8v6.1c0 5.3 3.5 9.6 8.4 11.5 4.9-1.9 8.4-6.2 8.4-11.5V4.8L12 1.6Z" fill="#7A4A06" />
      <Path d="M12 2.6 4.6 5.4v5.5c0 4.8 3.1 8.6 7.4 10.4 4.3-1.8 7.4-5.6 7.4-10.4V5.4L12 2.6Z" fill="url(#adm-body)" />
      <Path d="M12 2.6v18.7c4.3-1.8 7.4-5.6 7.4-10.4V5.4L12 2.6Z" fill="url(#adm-side)" />
      <Path d="m12 7.2 1.4 2.9 3.2.4-2.3 2.2.6 3.2L12 14.4l-2.9 1.5.6-3.2-2.3-2.2 3.2-.4L12 7.2Z" fill="#FFF7DA" stroke="#A9670A" strokeWidth="0.5" />
      <Path d="M12 2.6 4.6 5.4v5.5c0 1 .1 1.9.4 2.8C7.4 9.5 9.6 6.6 12 4.9V2.6Z" fill="url(#adm-shine)" />
    </Svg>
  );
}

/** The shield followed by the word "Administrator", where an employee shows level and stars. */
export function AdminBadge({ size = 18, color, small }: { size?: number; color?: string; small?: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <AdminShield size={small ? 14 : size} />
      {small ? null : <Txt v="small" color={color} style={{ fontFamily: font.bold }}>{t('Administrator')}</Txt>}
    </View>
  );
}
