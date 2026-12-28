import { useState, type ReactNode } from 'react';
import { I18nManager, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { TabStrip } from './TabStrip';

export type TabItem = { key: string; label: string; count?: number; render: () => ReactNode };

/**
 * Tabs that switch by tapping or by swiping sideways on the content; the new tab slides in
 * from the side it comes from. Only the active tab is drawn, in the normal page flow, so the
 * page scrolls as one. (The native pager used before showed an empty area on iPhone when a
 * page opened on a later tab or when the tab height changed.)
 */
export function SwipeTabs({ items, initial = 0, onChange, segmented }: { items: TabItem[]; initial?: number; onChange?: (i: number) => void; segmented?: boolean }) {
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
      <TabStrip items={items} active={page?.key ?? ''} onPress={(key) => go(items.findIndex((x) => x.key === key))} segmented={segmented} />
      <GestureDetector gesture={swipe}>
        <View collapsable={false} style={{ minHeight: 240, overflow: 'hidden', marginHorizontal: -16, paddingHorizontal: 16 }}>
          {page ? <Animated.View key={page.key} entering={entering} style={{ gap: 14 }}>{page.render()}</Animated.View> : null}
        </View>
      </GestureDetector>
    </View>
  );
}
