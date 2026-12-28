import { Pressable, ScrollView, Text } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { useSkeleton } from './Skeleton';

export type StripItem = { key: string; label: string; count?: number };

/** The row of tab buttons only. The page decides what each tab shows (SwipeTabs adds the content and the swipe). */
export function TabStrip({ items, active, onPress, segmented }: { items: StripItem[]; active: string; onPress: (key: string) => void; segmented?: boolean }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ backgroundColor: loading ? c.skeletonSoft : segmented ? c.cardAlt : c.card, borderRadius: segmented ? 14 : 18, padding: segmented ? 4 : 5, gap: segmented ? 2 : 6, flexGrow: 1 }}>
      {items.map((t) => {
        // Segmented: a grey track with the active tab as a raised card-coloured pill, never brand red.
        const on = t.key === active;
        const bg = on ? (segmented ? c.card : c.red) : 'transparent';
        const fg = loading ? 'transparent' : on ? (segmented ? c.ink : '#fff') : c.inkMuted;
        return (
          <Pressable key={t.key} onPress={() => onPress(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={({ pressed }) => ({ flexGrow: 1, borderRadius: segmented ? 10 : 14, paddingVertical: segmented ? 8 : 9, paddingHorizontal: 14, backgroundColor: !on && pressed && segmented ? c.line : bg, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center',
              ...(on && segmented ? { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : null) })}>
            <Text style={{ fontFamily: font.heavy, fontSize: 14, color: fg }}>{t.label}</Text>
            {t.count ? <Text style={{ fontFamily: font.bold, fontSize: 11, color: '#fff', backgroundColor: c.badge, borderRadius: 9, paddingHorizontal: 6, overflow: 'hidden' }}>{t.count}</Text> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
