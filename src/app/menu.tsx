import { openPath } from '../ui/nav';
import { Linking, Pressable, View, useWindowDimensions } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useRows, usePrimaryAdmin } from '../portal/lib/api';
import { useProfilePhoto } from '../portal/lib/media-store';
import { useSession } from '../state/session';
import { isAdminRole } from '../portal/lib/domain';
import { SocialLinks } from '../features/home/SocialLinks';
import { useTheme } from '../theme/ThemeProvider';
import { Screen } from '../ui/Screen';
import { Avatar, Card, Icon, IconBox, Row, Section, Txt } from '../ui/primitives';
import { rowsOf, SearchField } from '../ui/controls';

type Item = [string, string, string];

/** Pages one person asked not to see in the menu (Maykel, 2026-12-23: no audit log). Everyone else keeps them. */
const HIDDEN: Record<string, string[]> = { 'c72f2c25-770a-4bb8-93f6-47173e0bcb76': ['/audit'] };

const TILE_PAD = 6;
/** About how wide a word is in the bold font, for a font size of 1 (measured on Tajawal, a little generous). */
const wordWidth = (word: string) => [...word].reduce((sum, ch) => sum + (/[iljtrfs']/.test(ch) ? 0.38 : /[mwMW]/.test(ch) ? 0.9 : /[A-Z\u0600-\u06FF]/.test(ch) ? 0.72 : 0.6), 0);
/** Tile name: breaks between words only. If the longest word is wider than the tile, the text gets smaller instead. */
function TileLabel({ text, width }: { text: string; width: number }) {
  const { fontScale } = useWindowDimensions();
  const size = Math.min(13 * fontScale, width / Math.max(...text.split(/\s+/).map(wordWidth)));
  return <Txt v="small" center fixed style={{ fontFamily: 'Tajawal_700Bold', fontSize: size, lineHeight: size * 1.45 }}>{text}</Txt>;
}

/** Everything from the website sidebar, grouped the same way and shown by role. */
export default function Menu() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const profile = useSession((s) => s.profile);
  const photo = useProfilePhoto(profile?.avatar_path);
  const admin = isAdminRole(profile?.role);
  const system = profile?.role === 'administrator';
  const employees = useRows('employees');
  const primary = usePrimaryAdmin();
  const hasPay = !admin || (profile?.id !== primary && !!employees.data?.some((e) => e.id === profile?.id));
  const groups: { title: string; items: Item[] }[] = [
    { title: 'Team', items: [['/meetings', 'Meetings', 'video'], ['/people', 'menu.colleagues', 'users'], ['/rules', 'Company rules', 'book-open']] },
    { title: 'Workspace', items: [
      ['/merchants', 'Merchants', 'store'], ['/shipping', 'Shipping', 'truck'], ['/packaging', 'Packaging', 'package'], ['/calendar', 'Calendar', 'calendar-days'],
      ...(admin ? [['/workspace', 'Sales workspace', 'maximize-2']] as Item[] : []),
    ] },
    { title: 'Staff', items: [
      ...(admin ? [['/employees', 'Employees', 'users'], ['/teams', 'Teams', 'users-round']] as Item[] : []),
      ['/attendance', 'Attendance', 'clipboard-check'],
      ...(admin ? [['/ratings', 'Daily rating', 'star'], ['/stars', 'Stars', 'sparkles'], ['/payroll', 'Salary management', 'wallet']] as Item[] : []),
      ...(system ? [['/advances', 'Advance history', 'hand-coins'] as Item] : []),
      ['/performance', 'Performance', 'target'],
      ['/approvals', admin ? 'Employee requests' : 'My requests', 'shield-check'],
      ...(hasPay ? [['/my-earnings', 'My earnings', 'wallet'] as Item] : []),
    ] },
    ...(admin ? [{ title: 'Finance', items: [['/pay-run', 'Salaries and rewards', 'banknote'], ['/expenses', 'Expenses', 'credit-card'], ['/subscriptions', 'Subscriptions', 'calendar-days'], ['/finance', 'Finance', 'wallet']] as Item[] }] : []),
    { title: 'General', items: [
      ...(admin ? [['/reports', 'Reports', 'file-chart-column'], ['/users', 'Users', 'user-round'], ['/settings', 'Settings', 'settings'], ['/audit', 'Audit log', 'activity']] as Item[] : []),
      ['/app-settings', 'menu.appSettings', 'smartphone'],
    ] },
  ];
  const hidden = HIDDEN[profile?.id ?? ''] ?? [];
  const shown = groups.map((g) => ({ ...g, items: g.items.filter(([to]) => !hidden.includes(to)) })).filter((g) => g.items.length);
  return (
    <Screen title={t('common.menu')}>
      <Card onPress={() => router.navigate('/(tabs)/account' as Href)}>
        <Row>
          <Avatar uri={photo} name={profile?.full_name} size={52} />
          <View style={{ flex: 1 }}><Txt v="h3">{profile?.full_name ?? ''}</Txt><Txt v="xs" color={c.inkMuted}>{profile?.job_title || t(admin ? (system ? 'Administrator' : 'Team leader') : 'Employee')}</Txt></View>
          <Icon name="chevron-forward" size={18} color={c.inkFaint} />
        </Row>
      </Card>
      <Pressable onPress={() => router.push('/search' as Href)}>
        <View pointerEvents="none"><SearchField value="" onChange={() => undefined} placeholder={t('menu.search')} /></View>
      </Pressable>
      {shown.map((g) => (
        <View key={g.title} style={{ gap: 10 }}>
          <Section title={t(g.title)} />
          {rowsOf(g.items, 3).map((row) => <View key={row[0][0]} style={{ flexDirection: 'row', gap: 10 }}>
            {row.map(([to, label, icon]) => (
              <Pressable key={to} onPress={() => openPath(to)} style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.cardAlt : c.card, borderRadius: 20, paddingVertical: 12, paddingHorizontal: TILE_PAD, gap: 8, minHeight: 100 })}>
                <IconBox name={icon} size={38} />
                <TileLabel text={t(label)} width={(width - 32 - 20) / 3 - TILE_PAD * 2} />
              </Pressable>
            ))}
          </View>)}
        </View>
      ))}
      <Section title={t('links.pages')} />
      <SocialLinks title={false} />
      <Section title={t('menu.links')} />
      <Card tight>
        {[['https://mail.etsawaa.com', 'Mail', 'mail'], ['https://hug.etsawaa.com', 'menu.hugWeb', 'external-link']].map(([href, label, icon]) => (
          <Pressable key={href} onPress={() => void Linking.openURL(href)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
            <Icon name={icon} size={20} color={c.brand} /><Txt v="bodyBold" style={{ flex: 1 }}>{t(label)}</Txt><Icon name="external-link" size={16} color={c.inkFaint} />
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}
