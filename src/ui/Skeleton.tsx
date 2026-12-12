import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Animated, AccessibilityInfo } from 'react-native';

/**
 * Skeleton loading that keeps the real layout.
 * Wrap a screen's content in <SkeletonScope loading>. Every <Txt>, <Avatar>, <Icon box>
 * and <Box skeleton> inside paints itself as a grey block of its own real size,
 * so each page's skeleton matches that page exactly.
 */
const Ctx = createContext<{ loading: boolean; pulse: Animated.Value | null }>({ loading: false, pulse: null });

export function SkeletonScope({ loading, children }: { loading: boolean; children: ReactNode }) {
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!loading) return;
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 0.55, duration: 550, useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 1, duration: 550, useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => loop?.stop();
  }, [loading, pulse]);
  return <Ctx.Provider value={{ loading, pulse }}>{children}</Ctx.Provider>;
}

export const useSkeleton = () => useContext(Ctx);
