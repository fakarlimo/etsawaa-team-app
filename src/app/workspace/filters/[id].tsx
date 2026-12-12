import { useLocalSearchParams } from 'expo-router';
import { FilterEditorPage } from '../../../features/workspace/Pages';

export default function Page() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind?: string }>();
  return <FilterEditorPage id={id === 'new' ? undefined : id} initialKind={kind} />;
}
