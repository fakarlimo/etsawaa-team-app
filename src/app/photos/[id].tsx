import { useLocalSearchParams } from 'expo-router';
import { PhotoRedirect } from '../../features/team/EventPage';

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PhotoRedirect id={id} />;
}
