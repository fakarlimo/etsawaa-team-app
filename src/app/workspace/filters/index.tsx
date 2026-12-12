import { useLocalSearchParams } from 'expo-router';
import { FiltersPage } from '../../../features/workspace/Pages';

export default function Page() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return <FiltersPage initialKind={kind} />;
}
