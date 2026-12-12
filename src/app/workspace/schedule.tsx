import { useLocalSearchParams } from 'expo-router';
import { SchedulePage } from '../../features/workspace/Pages';

export default function Page() {
  const { day } = useLocalSearchParams<{ day?: string }>();
  return <SchedulePage initialDay={day} />;
}
