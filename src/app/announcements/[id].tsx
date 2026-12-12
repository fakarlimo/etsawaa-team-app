import { useLocalSearchParams } from 'expo-router';
import { AnnouncementPage } from '../../features/team/announcements';

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AnnouncementPage id={id} />;
}
