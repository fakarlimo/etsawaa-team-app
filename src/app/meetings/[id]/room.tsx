import { useLocalSearchParams } from 'expo-router';
import { MeetingRoomPage } from '../../../features/meetings/Room';

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MeetingRoomPage key={id} id={id} />;
}
