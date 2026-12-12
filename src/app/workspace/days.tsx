import { useLocalSearchParams } from 'expo-router';
import { DaysPage } from '../../features/workspace/Pages';

export default function Page() {
  const { day } = useLocalSearchParams<{ day?: string }>();
  return <DaysPage initialDay={day} />;
}
