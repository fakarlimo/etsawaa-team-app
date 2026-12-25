import { useMemo, type ReactNode } from 'react';
import { usePathname, useSegments } from 'expo-router';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCalls } from './callStore';

/** The height the green call bar takes at the top of a page. On the bottom-bar pages it sits at the bottom instead. */
export function useBarSpace() {
  const pathname = usePathname();
  const [group] = useSegments();
  const on = useCalls((s) => !!s.active && s.active.phase !== 'ended');
  return on && pathname !== '/call' && group !== '(tabs)' ? 66 : 0;
}

/** Pages start under the call bar, so it never covers their header (a chat opened during a call). */
export function UnderCallBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const space = useBarSpace();
  const value = useMemo(() => ({ ...insets, top: insets.top + space }), [insets, space]);
  return <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>;
}
