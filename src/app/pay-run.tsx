import { useLocalSearchParams } from 'expo-router';
import { PayPage } from '../features/admin/PayRun';

export default function Page() {
  const { tab, view, cycle } = useLocalSearchParams<{ tab?: string; view?: string; cycle?: string }>();
  // Another link to this page (a notification) starts it again on the tab and cycle it names.
  return <PayPage key={`${tab}:${view}:${cycle}`} tab={tab} view={view} cycle={cycle} />;
}
