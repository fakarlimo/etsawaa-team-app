import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { font } from '../theme/tokens';
import { Txt } from './primitives';

let next = 0;

/**
 * The administrator mark, drawn exactly like the website's AdminBadge (src/components/AdminBadge.tsx):
 * a purple shaded shield with a check. An icon, never an emoji; no plate behind it.
 */
export function AdminShield({ size = 20 }: { size?: number }) {
  const [id] = useState(() => `admin-badge-${(next = (next + 1) % 100000)}`);
  return (
    <View style={{ shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 1, shadowOffset: { width: 0, height: 1 } }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0.8" y2="1">
            <Stop offset="0" stopColor="#bdabff" />
            <Stop offset="0.55" stopColor="#6848bb" />
            <Stop offset="1" stopColor="#3d2477" />
          </LinearGradient>
        </Defs>
        <Path d="M12 1.5 21 5v6c0 5.3-3.9 9.5-9 11.5C6.9 20.5 3 16.3 3 11V5Z" fill={`url(#${id})`} />
        <Path d="M12 4 18.5 6.7V11c0 3.7-2.5 7-6.5 9-4-2-6.5-5.3-6.5-9V6.7Z" fill="none" stroke="#fff" strokeOpacity={0.35} />
        <Path d="m8 12 2.6 2.6 5.4-5.4" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

// IT staff hold administrator access for technical work; only managing administrators carry the badge.
export function showsAdminBadge(person: { role?: string | null; job_title?: string | null }) {
  return person.role === 'administrator' && person.job_title?.trim().toLowerCase() !== 'it';
}

/** The shield followed by the word "Administrator", where an employee shows level and stars. */
export function AdminBadge({ color, small }: { color?: string; small?: boolean }) {
  const { t } = useTranslation();
  if (small) return <View accessibilityLabel={t('Administrator')} accessibilityRole="image"><AdminShield size={15} /></View>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <AdminShield size={20} />
      <Txt v="small" color={color} style={{ fontFamily: font.bold }}>{t('Administrator')}</Txt>
    </View>
  );
}
