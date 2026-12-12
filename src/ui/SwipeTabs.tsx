import { useRef, useState, type ReactNode } from 'react';
import { I18nManager, Pressable, ScrollView, Text, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { useSkeleton } from './Skeleton';

export type TabItem = { key: string; label: string; count?: number; render: () => ReactNode };

/**
 * Tabs that switch by tapping or by swiping anywhere in the content.
 * The pager takes the height of the active page, so the page scrolls as one
 * (no scrolling trapped inside a tab).
 */
export function SwipeTabs({ items, initial = 0, onChange }: { items: TabItem[]; initial?: number; onChange?: (i: number) => void }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  const [active, setActive] = useState(initial);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const pager = useRef<PagerView>(null);
  const go = (i: number) => { setActive(i); pager.current?.setPage(i); onChange?.(i); };
  return (
    <View style={{ gap: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ backgroundColor: loading ? c.skeletonSoft : c.card, borderRadius: 18, padding: 5, gap: 6, flexGrow: 1 }}>
        {items.map((t, i) => (
          <Pressable key={t.key} onPress={() => go(i)} accessibilityRole="tab" accessibilityState={{ selected: i === active }}
            style={{ flexGrow: 1, borderRadius: 14, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: i === active ? c.hero : 'transparent', flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: font.heavy, fontSize: 14, color: loading ? 'transparent' : i === active ? '#fff' : c.inkMuted }}>{t.label}</Text>
            {t.count ? <Text style={{ fontFamily: font.bold, fontSize: 11, color: '#fff', backgroundColor: c.badge, borderRadius: 9, paddingHorizontal: 6, overflow: 'hidden' }}>{t.count}</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
      <PagerView ref={pager} initialPage={initial} layoutDirection={I18nManager.isRTL ? 'rtl' : 'ltr'} overdrag={false}
        style={{ height: heights[active] ?? 400, marginHorizontal: -16 }}
        onPageSelected={(e) => { const i = e.nativeEvent.position; setActive(i); onChange?.(i); }}>
        {items.map((t, i) => (
          <View key={t.key} collapsable={false}>
            <View style={{ paddingHorizontal: 16, gap: 14 }}
              onLayout={(e) => { const h = Math.ceil(e.nativeEvent.layout.height); setHeights((p) => (p[i] === h ? p : { ...p, [i]: h })); }}>
              {/* only build pages near the active one, keeps big screens light */}
              {Math.abs(i - active) <= 1 ? t.render() : null}
            </View>
          </View>
        ))}
      </PagerView>
    </View>
  );
}
