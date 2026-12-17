import { Pressable, Text, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/build/react-navigation/bottom-tabs/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { Icon } from './primitives';

const TABS = [
  { route: 'index', icon: 'house', label: 'nav.home' },
  { route: 'chats', icon: 'message-circle', label: 'nav.chats' },
  { route: 'merchants', icon: 'store', label: 'nav.merchants', mid: true },
  { route: 'mail', icon: 'mail', label: 'nav.mail' },
  { route: 'account', icon: 'circle-user-round', label: 'nav.account' },
] as const;

const BAR_HEIGHT = 70;
const BAR_BOTTOM_MIN = 14;
const CENTER_RISE = 14;
export const bottomBarTopInset = (bottom: number) => Math.max(BAR_BOTTOM_MIN, bottom) + BAR_HEIGHT + CENTER_RISE;

/** Floating bottom bar: Home, Chats, Merchants (raised centre), Mail, My account. */
export function BottomBar({ state, emitter, navigateToTab, badges }: BottomTabBarProps & { badges?: Record<string, number> }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index]?.name;
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: Math.max(BAR_BOTTOM_MIN, insets.bottom), height: BAR_HEIGHT, backgroundColor: c.card, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', shadowColor: '#1B1416', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
      {TABS.map((tab) => {
        const on = current === tab.route;
        const go = () => {
          const route = state.routes.find((r) => r.name === tab.route);
          if (!route) return;
          const ev = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!on && !ev.defaultPrevented) navigateToTab(route.key);
        };
        const badge = badges?.[tab.route];
        if ('mid' in tab) {
          return (
            <Pressable key={tab.route} onPress={go} accessibilityRole="tab" accessibilityLabel={t(tab.label)} accessibilityState={{ selected: on }}
              style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: c.hero, marginTop: -34, alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: c.surface }}>
              <Icon name={tab.icon} size={26} color="#fff" />
            </Pressable>
          );
        }
        return (
          <Pressable key={tab.route} onPress={go} accessibilityRole="tab" accessibilityLabel={t(tab.label)} accessibilityState={{ selected: on }}
            style={{ width: 62, alignItems: 'center', gap: 2, paddingVertical: 6 }}>
            <Icon name={tab.icon} size={22} color={on ? c.brand : c.inkFaint} />
            <Text style={{ fontFamily: font.bold, fontSize: 11.5, color: on ? c.brand : c.inkFaint }}>{t(tab.label)}</Text>
            {badge ? <View style={{ position: 'absolute', top: 0, end: 8, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.badge, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
              <Text style={{ fontFamily: font.bold, fontSize: 11, color: '#fff' }}>{badge > 99 ? '99+' : badge}</Text></View> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
