import { useState, type ReactNode } from 'react';
import { I18nManager, Pressable, ScrollView, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { useSkeleton } from './Skeleton';

export type TabItem = { key: string; label: string; count?: number; render: () => ReactNode };

/**
 * Tabs that switch by tapping or by swiping sideways on the content; the new tab slides in
 * from the side it comes from. Only the active tab is drawn, in the normal page flow, so the
 * page scrolls as one. (The native pager used before showed an empty area on iPhone when a
 * page opened on a later tab or when the tab height changed.)
 */
export function SwipeTabs({ items, initial = 0, onChange, segmented }: { items: TabItem[]; initial?: number; onChange?: (i: number) => void; segmented?: boolean }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  const [active, setActive] = useState(Math.min(Math.max(0, initial), Math.max(0, items.length - 1)));
  const [from, setFrom] = useState<'next' | 'prev' | null>(null);
  const go = (i: number) => {
    if (i < 0 || i >= items.length || i === active) return;
    setFrom(i > active ? 'next' : 'prev'); setActive(i); onChange?.(i);
  };
  // Swipe toward the reading start goes to the next tab (left in English, right in Arabic).
  const swipe = Gesture.Pan().runOnJS(true).activeOffsetX([-25, 25]).failOffsetY([-14, 14])
    .onEnd((e) => {
      if (Math.abs(e.translationX) < 60) return;
      const forward = I18nManager.isRTL ? e.translationX > 0 : e.translationX < 0;
      go(active + (forward ? 1 : -1));
    });
  // A next tab enters from the reading end side (right in English, left in Arabic).
  const enterFromRight = (from === 'next') !== I18nManager.isRTL;
  const entering = from ? (enterFromRight ? SlideInRight : SlideInLeft).duration(220) : undefined;
  const page = items[active];
  return (
    <View style={{ gap: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ backgroundColor: loading ? c.skeletonSoft : segmented ? c.cardAlt : c.card, borderRadius: segmented ? 14 : 18, padding: segmented ? 4 : 5, gap: segmented ? 2 : 6, flexGrow: 1 }}>
        {items.map((t, i) => {
          // Segmented: a grey track with the active tab as a raised card-coloured pill, never brand red.
          const on = i === active;
          const bg = on ? (segmented ? c.card : c.hero) : 'transparent';
          const fg = loading ? 'transparent' : on ? (segmented ? c.ink : '#fff') : c.inkMuted;
          return (
          <Pressable key={t.key} onPress={() => go(i)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={({ pressed }) => ({ flexGrow: 1, borderRadius: segmented ? 10 : 14, paddingVertical: segmented ? 8 : 9, paddingHorizontal: 14, backgroundColor: !on && pressed && segmented ? c.line : bg, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center',
              ...(on && segmented ? { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : null) })}>
            <Text style={{ fontFamily: font.heavy, fontSize: 14, color: fg }}>{t.label}</Text>
            {t.count ? <Text style={{ fontFamily: font.bold, fontSize: 11, color: '#fff', backgroundColor: c.badge, borderRadius: 9, paddingHorizontal: 6, overflow: 'hidden' }}>{t.count}</Text> : null}
          </Pressable>
          );
        })}
      </ScrollView>
      <GestureDetector gesture={swipe}>
        <View collapsable={false} style={{ minHeight: 240, overflow: 'hidden', marginHorizontal: -16, paddingHorizontal: 16 }}>
          {page ? <Animated.View key={page.key} entering={entering} style={{ gap: 14 }}>{page.render()}</Animated.View> : null}
        </View>
      </GestureDetector>
    </View>
  );
}
