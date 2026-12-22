import { Animated, I18nManager, RefreshControl, ScrollView, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, type ReactNode } from 'react';
import { HeroTheme, useTheme } from '../theme/ThemeProvider';
import { radius } from '../theme/tokens';
import { SkeletonScope } from './Skeleton';
import { HeaderButton, Row, Txt } from './primitives';

export const BAR_SPACE = 110; // room under content for the floating bottom bar

/**
 * Standard page: white header band (charcoal in dark mode), then the rounded sheet that holds the content.
 * - `loading` paints the content as a skeleton of its own real layout.
 * - `tabbed` leaves room for the bottom bar (tab root pages).
 * - `top` replaces the whole header (home, selection mode).
 * - `hero` is a big header block that scrolls with the page: the whole page scrolls from
 *   anywhere, the hero fades away and only the top bar stays pinned.
 * - `footer` sits under the scroll area (composer, selection bar), `fab` floats over it.
 */
export function Screen({ title, sub, actions, back = true, top, below, hero, children, loading = false, tabbed, footer, fab, refreshing, onRefresh, scroll = true, contentStyle }: {
  title?: string; sub?: string; actions?: ReactNode; back?: boolean; top?: ReactNode; below?: ReactNode; hero?: ReactNode; children: ReactNode;
  loading?: boolean; tabbed?: boolean; footer?: ReactNode; fab?: ReactNode; refreshing?: boolean; onRefresh?: () => void;
  scroll?: boolean; contentStyle?: StyleProp<ViewStyle>;
}) {
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  // Every page has a back button unless it says `back={false}` (tab roots); with nothing to go back to (opened from a link) it goes home.
  const canBack = back;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as Href));
  const pad = { padding: 16, paddingBottom: tabbed ? BAR_SPACE : footer ? 16 : 30 + insets.bottom, gap: 14 };
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(0)).current;
  const heroH = useRef(new Animated.Value(1)).current;
  const header = top ?? (
    <Row gap={8} style={{ minHeight: 48 }}>
      {canBack ? <HeaderButton icon={I18nManager.isRTL ? 'arrow-right' : 'arrow-left'} label={t('screenBack')} onPress={goBack} /> : null}
      <View style={{ flex: 1 }}>
        <Txt v="title" color={c.onHero} lines={1}>{title ?? ''}</Txt>
        {sub ? <Txt v="xs" color={c.onHeroMuted} lines={1}>{sub}</Txt> : null}
      </View>
      {actions}
    </Row>
  );
  if (hero && scroll) {
    // Fade and lift the hero while it scrolls under the pinned bar.
    const fade = Animated.divide(y, heroH).interpolate({ inputRange: [0, 0.7], outputRange: [1, 0], extrapolate: 'clamp' });
    return (
      <View style={{ flex: 1, backgroundColor: c.hero }}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <View style={{ position: 'absolute', start: 0, end: 0, bottom: 0, height: height / 2, backgroundColor: c.surface }} />
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 8, backgroundColor: c.hero, zIndex: 2 }}>
          <HeroTheme>{header}{below ? <View style={{ marginTop: 8 }}>{below}</View> : null}</HeroTheme>
        </View>
        <SkeletonScope loading={loading}>
          <Animated.ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" scrollEventThrottle={16}
            contentContainerStyle={{ flexGrow: 1 }}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })}
            refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.brand} colors={[c.brand]} /> : undefined}>
            <View style={{ flexGrow: 1, backgroundColor: c.hero }}>
            <Animated.View onLayout={(e) => heroH.setValue(Math.max(1, e.nativeEvent.layout.height))}
              style={{ paddingHorizontal: 16, paddingTop: 4, opacity: fade }}>
              <HeroTheme>{hero}</HeroTheme>
            </Animated.View>
            <View style={[{ flexGrow: 1, minHeight: height * 0.75, backgroundColor: c.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, marginTop: 12 }, pad, contentStyle]}>
              {children}
            </View>
            </View>
          </Animated.ScrollView>
        </SkeletonScope>
        {footer ? <View style={{ backgroundColor: c.surface, paddingBottom: tabbed ? 0 : insets.bottom }}>{footer}</View> : null}
        {fab}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.hero }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16 }}>
        <HeroTheme>{header}{below ? <View style={{ marginTop: 8 }}>{below}</View> : null}</HeroTheme>
      </View>
      <View style={{ flex: 1, backgroundColor: c.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, marginTop: 12, overflow: 'hidden' }}>
        <SkeletonScope loading={loading}>
          {scroll ? (
            <ScrollView contentContainerStyle={[pad, contentStyle]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.brand} colors={[c.brand]} /> : undefined}>
              {children}
            </ScrollView>
          ) : <View style={[{ flex: 1 }, contentStyle]}>{children}</View>}
        </SkeletonScope>
        {footer ? <View style={{ paddingBottom: tabbed ? 0 : insets.bottom }}>{footer}</View> : null}
        {fab}
      </View>
    </View>
  );
}
