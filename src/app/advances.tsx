import { useLocalSearchParams } from 'expo-router';
import { AdvancesPage } from '../features/advances/Advances';

export default function Page() {
  const { employee } = useLocalSearchParams<{ employee?: string }>();
  return <AdvancesPage initialEmployee={employee} />;
}
