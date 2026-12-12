import { useLocalSearchParams } from 'expo-router';
import { EventPage } from '../../features/team/EventPage';

export default function Page() {
  const { id, photo } = useLocalSearchParams<{ id: string; photo?: string }>();
  return <EventPage id={id} photo={photo} />;
}
