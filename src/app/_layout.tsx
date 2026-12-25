import '../i18n';
import { StoryHost } from '../features/chats/StoriesStrip';
import { registerGlobals } from '@livekit/react-native';
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppState } from 'react-native';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts, Tajawal_400Regular, Tajawal_500Medium, Tajawal_700Bold, Tajawal_800ExtraBold } from '@expo-google-fonts/tajawal';
import { StatusBar } from 'expo-status-bar';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { Gates } from '../features/gates/Gates';
import { SwitchBackBar } from '../features/gates/SwitchBackBar';
import { clearToast, ToastHost } from '../ui/Overlays';
import { cancelConfirmation, ConfirmHost } from '../ui/confirm';
import { hugDone, isAdminRole, useSession } from '../state/session';
import { OtaUpdate } from '../features/update/OtaUpdate';
import { HugSplash } from '../features/start/HugSplash';
import { UpdateCheck } from '../features/update/UpdateCheck';
import { MeetingCallHost } from '../features/meetings/MeetingCallHost';
import { clearMeetingCall } from '../features/meetings/meetingCall';
import { CallHost } from '../features/calls/CallHost';
import { clearCalls } from '../features/calls/callStore';
import { UnderCallBar } from '../features/calls/barSpace';
import { OverCall } from '../ui/AppModal';

registerGlobals();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

// In the background only the call list keeps refreshing.
AppState.addEventListener('change', (s) => focusManager.setFocused(s !== 'background'));

let queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 2, refetchOnWindowFocus: false } },
});

useSession.subscribe((next, prev) => {
  if (next.profile?.id === prev.profile?.id && next.mailEmail === prev.mailEmail && next.mailIn === prev.mailIn) return;
  clearMeetingCall();
  clearCalls();
  clearToast();
  cancelConfirmation();
  void queryClient.cancelQueries();
  queryClient.clear();
  queryClient = new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
});

function Shell() {
  const session = useSession();
  const allowed = session.mailIn && hugDone(session);
  const { c, dark } = useTheme();
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <UnderCallBar>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.surface }, animation: 'default', gestureEnabled: true, fullScreenGestureEnabled: false }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Screen name="(auth)" options={{ animation: 'fade', animationDuration: 300 }} />
        <Stack.Protected guard={allowed}>
          <Stack.Screen name="(tabs)" options={{ animation: 'fade', animationDuration: 350 }} />
          <Stack.Screen name="announcements/[id]" />
          <Stack.Screen name="app-settings" />
          <Stack.Screen name="approvals" />
          <Stack.Screen name="attendance" />
          <Stack.Screen name="calendar" />
          <Stack.Screen name="call" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
          <Stack.Screen name="calls" />
          <Stack.Screen name="chat-privacy" />
          <Stack.Screen name="chats/[id]/index" />
          <Stack.Screen name="chats/[id]/info" />
          <Stack.Screen name="employee/[id]" />
          <Stack.Screen name="events/[id]" />
          <Stack.Screen name="events/index" />
          <Stack.Screen name="feed" />
          <Stack.Screen name="rules" />
          <Stack.Screen name="my-job" />
          <Stack.Screen name="job-descriptions" />
          <Stack.Screen name="posts/[id]" />
          <Stack.Screen name="mail/[id]" />
          <Stack.Screen name="mail/compose" />
          <Stack.Screen name="mail/settings" />
          <Stack.Screen name="meetings/[id]/index" />
          <Stack.Screen name="meetings/[id]/room" />
          <Stack.Screen name="meetings/index" />
          <Stack.Screen name="menu" />
          <Stack.Screen name="merchants/[id]" />
          <Stack.Screen name="my-earnings" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="packaging/[id]" />
          <Stack.Screen name="packaging/index" />
          <Stack.Screen name="people/[id]" />
          <Stack.Screen name="people/index" />
          <Stack.Screen name="performance" />
          <Stack.Screen name="photos/[id]" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="search" />
          <Stack.Screen name="shipping/[id]" />
          <Stack.Screen name="shipping/index" />
          <Stack.Screen name="staff-id/[scanId]" />
          <Stack.Protected guard={isAdminRole(session.profile?.role)}>
            <Stack.Screen name="audit" />
            <Stack.Screen name="dashboard" />
            <Stack.Screen name="employees/[id]" />
            <Stack.Screen name="employees/index" />
            <Stack.Screen name="expenses" />
            <Stack.Screen name="finance" />
            <Stack.Screen name="meetings/all" />
            <Stack.Screen name="pay-run" />
            <Stack.Screen name="payroll" />
            <Stack.Screen name="ratings" />
            <Stack.Screen name="reports" />
            <Stack.Screen name="reward-run" />
            <Stack.Screen name="settings" />
            <Stack.Screen name="stars" />
            <Stack.Screen name="subscriptions" />
            <Stack.Screen name="teams" />
            <Stack.Screen name="users" />
            <Stack.Screen name="workspace/activity" />
            <Stack.Screen name="workspace/days" />
            <Stack.Screen name="workspace/employees/[id]" />
            <Stack.Screen name="workspace/filters/[id]" />
            <Stack.Screen name="workspace/filters/index" />
            <Stack.Screen name="workspace/index" />
            <Stack.Screen name="workspace/schedule" />
          </Stack.Protected>
          <Stack.Protected guard={session.profile?.role === 'administrator'}>
            <Stack.Screen name="advances" />
          </Stack.Protected>
        </Stack.Protected>
      </Stack>
      </UnderCallBar>
      {allowed && <Gates />}
      {allowed && <SwitchBackBar />}
      {allowed && <StoryHost />}
      {allowed && <MeetingCallHost />}
      {allowed && <CallHost />}
      <UpdateCheck />
      <OtaUpdate />
      <OverCall.Provider value><ConfirmHost /></OverCall.Provider>
      <ToastHost />
      <HugSplash />
    </>
  );
}

export default function RootLayout() {
  const [fonts, fontError] = useFonts({ Tajawal_400Regular, Tajawal_500Medium, Tajawal_700Bold, Tajawal_800ExtraBold });
  const { ready, load } = useSession();
  useEffect(() => { load().catch(() => useSession.setState({ ready: true })); }, [load]);
  useEffect(() => { if ((fonts || fontError) && ready) SplashScreen.hideAsync().catch(() => undefined); }, [fonts, fontError, ready]);
  if ((!fonts && !fontError) || !ready) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider fontFallback={!!fontError}>
            <Shell />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
