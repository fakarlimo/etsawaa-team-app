import '../i18n';
import { registerGlobals } from '@livekit/react-native';
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts, Tajawal_400Regular, Tajawal_500Medium, Tajawal_700Bold, Tajawal_800ExtraBold } from '@expo-google-fonts/tajawal';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { ToastHost } from '../ui/Overlays';
import { ConfirmHost } from '../ui/confirm';
import { useSession } from '../state/session';

registerGlobals();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 2, refetchOnWindowFocus: false } },
});

function Shell() {
  const { c } = useTheme();
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.surface }, animation: 'default', gestureEnabled: true, fullScreenGestureEnabled: false }} />
      <ConfirmHost />
      <ToastHost />
    </>
  );
}

export default function RootLayout() {
  const [fonts] = useFonts({ Tajawal_400Regular, Tajawal_500Medium, Tajawal_700Bold, Tajawal_800ExtraBold });
  const { ready, load } = useSession();
  useEffect(() => { load().catch(() => useSession.setState({ ready: true })); }, [load]);
  useEffect(() => { if (fonts && ready) SplashScreen.hideAsync().catch(() => undefined); }, [fonts, ready]);
  if (!fonts || !ready) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <Shell />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
