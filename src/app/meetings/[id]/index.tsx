import { useLocalSearchParams } from 'expo-router';
import { MeetingPage } from '../../../features/meetings/MeetingPage';

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MeetingPage id={id} />;
}
