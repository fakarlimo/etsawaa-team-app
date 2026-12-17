import { openPath } from '../ui/nav';
import { Linking, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useRows, usePrimaryAdmin } from '../portal/lib/api';
import { useProfilePhoto } from '../portal/lib/media-store';
import { useSession } from '../state/session';
import { isAdminRole } from '../portal/lib/domain';
import { useTheme } from '../theme/ThemeProvider';
import { Screen } from '../ui/Screen';
import { Avatar, Card, Icon, IconBox, Row, Section, Txt } from '../ui/primitives';
import { SearchField } from '../ui/controls';

type Item = [string, string, string];

/** Everything from the website sidebar, grouped the same way and shown by role. */
export default function Menu() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const photo = useProfilePhoto(profile?.avatar_path);
  const admin = isAdminRole(profile?.role);
  const system = profile?.role === 'administrator';
  const employees = useRows('employees');
  const primary = usePrimaryAdmin();
  const hasPay = !admin || (profile?.id !== primary && !!employees.data?.some((e) => e.id === profile?.id));
  const groups: { title: string; items: Item[] }[] = [
    { title: 'Team', items: [['/meetings', 'Meetings', 'video'], ['/feed', 'menu.events', 'message-square'], ['/people', 'menu.colleagues', 'users'], ['/rules', 'Company rules', 'book-open'], ['/my-job', 'My job description', 'briefcase']] },
    { title: 'Workspace', items: [
      ...(admin ? [['/dashboard', 'Dashboard', 'layout-dashboard'] as Item] : []),
      ['/merchants', 'Merchants', 'store'], ['/shipping', 'Shipping', 'truck'], ['/packaging', 'Packaging', 'package'], ['/calendar', 'Calendar', 'calendar-days'],
      ...(admin ? [['/workspace', 'Sales workspace', 'maximize-2'] as Item] : []),
    ] },
    { title: 'Staff', items: [
      ...(admin ? [['/employees', 'Employees', 'users'], ['/teams', 'Teams', 'users-round'], ['/job-descriptions', 'Job descriptions', 'briefcase']] as Item[] : []),
      ['/attendance', 'Attendance', 'clipboard-check'],
      ...(admin ? [['/ratings', 'Daily rating', 'star'], ['/stars', 'Stars', 'sparkles'], ['/payroll', 'Salary management', 'wallet']] as Item[] : []),
      ...(system ? [['/advances', 'Advance history', 'hand-coins'] as Item] : []),
      ['/performance', 'Performance', 'target'],
      ['/approvals', admin ? 'Employee requests' : 'My requests', 'shield-check'],
      ...(hasPay ? [['/my-earnings', 'My earnings', 'wallet'] as Item] : []),
    ] },
    ...(admin ? [{ title: 'Finance', items: [['/pay-run', 'Pay salaries', 'banknote'], ['/reward-run', 'Pay rewards', 'gift'], ['/expenses', 'Expenses', 'credit-card'], ['/subscriptions', 'Subscriptions', 'calendar-days'], ['/finance', 'Finance', 'wallet']] as Item[] }] : []),
    { title: 'General', items: [
      ...(admin ? [['/reports', 'Reports', 'file-chart-column'], ['/meetings/all', 'All meetings', 'video'], ['/users', 'Users', 'user-round'], ['/settings', 'Settings', 'settings'], ['/audit', 'Audit log', 'activity']] as Item[] : []),
      ['/app-settings', 'menu.appSettings', 'smartphone'],
    ] },
  ];
  return (
    <Screen title={t('common.menu')}>
      <Card onPress={() => router.navigate('/(tabs)/account' as Href)}>
        <Row>
          <Avatar uri={photo} name={profile?.full_name} size={52} />
          <View style={{ flex: 1 }}><Txt v="h3">{profile?.full_name ?? ''}</Txt><Txt v="xs" color={c.inkMuted}>{profile?.job_title || t(admin ? (system ? 'Administrator' : 'Team leader') : 'Employee')}</Txt></View>
          <Icon name="chevron-left" size={18} color={c.inkFaint} />
        </Row>
      </Card>
      <Pressable onPress={() => router.push('/search' as Href)}>
        <View pointerEvents="none"><SearchField value="" onChange={() => undefined} placeholder={t('menu.search')} /></View>
      </Pressable>
      {groups.filter((g) => g.items.length).map((g) => (
        <View key={g.title} style={{ gap: 10 }}>
          <Section title={t(g.title)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {g.items.map(([to, label, icon]) => (
              <Pressable key={to} onPress={() => openPath(to)} style={({ pressed }) => ({ width: '31%', flexGrow: 1, backgroundColor: pressed ? c.cardAlt : c.card, borderRadius: 20, padding: 12, gap: 8, minHeight: 96 })}>
                <IconBox name={icon} size={38} />
                <Txt v="small" style={{ fontFamily: 'Tajawal_700Bold' }} lines={2}>{t(label)}</Txt>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <Section title={t('menu.links')} />
      <Card tight>
        {[['https://etsawaa.com', 'Etsawaa website', 'globe'], ['https://mail.etsawaa.com', 'Mail', 'mail'], ['https://hug.etsawaa.com', 'menu.hugWeb', 'external-link']].map(([href, label, icon]) => (
          <Pressable key={href} onPress={() => void Linking.openURL(href)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
            <Icon name={icon} size={20} color={c.brand} /><Txt v="bodyBold" style={{ flex: 1 }}>{t(label)}</Txt><Icon name="external-link" size={16} color={c.inkFaint} />
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}
