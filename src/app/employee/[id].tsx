import { useLocalSearchParams } from 'expo-router';
import { PersonPage } from '../../features/profile/PersonPage';

export default function Page() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  return <PersonPage address={id} initialTab={tab} />;
}
