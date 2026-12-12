import { useLocalSearchParams } from 'expo-router';
import { RatingsPage } from '../features/admin/Ratings';

export default function Page() {
  const { cycle } = useLocalSearchParams<{ cycle?: string }>();
  return <RatingsPage initialCycle={cycle} />;
}
