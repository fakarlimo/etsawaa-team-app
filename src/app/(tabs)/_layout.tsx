import { Redirect, Tabs } from 'expo-router';
import { hugDone, useSession } from '../../state/session';
import { BottomBar } from '../../ui/BottomBar';
import { Gates } from '../../features/gates/Gates';
import { SwitchBackBar } from '../../features/gates/SwitchBackBar';
import { useChatUnread } from '../../features/chats/live';
import { useMailboxes } from '../../features/mail/data';

export default function TabsLayout() {
  const s = useSession();
  const chatUnread = useChatUnread(s.profile?.id ?? '');
  const boxes = useMailboxes();
  const inbox = boxes.data?.find((b) => b.role === 'inbox')?.unreadEmails ?? 0;
  if (!s.mailIn || !hugDone(s)) return <Redirect href="/welcome" />;
  return (
    <>
    <Tabs screenOptions={{ headerShown: false, animation: 'none' }} tabBar={(p) => <BottomBar {...p} badges={{ chats: chatUnread.total, mail: inbox }} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="chats" />
      <Tabs.Screen name="merchants" />
      <Tabs.Screen name="mail" />
      <Tabs.Screen name="account" />
    </Tabs>
    <Gates />
    <SwitchBackBar />
    </>
  );
}
