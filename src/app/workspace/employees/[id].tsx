import { useLocalSearchParams } from 'expo-router';
import { EmployeeBoardPage } from '../../../features/workspace/Pages';

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EmployeeBoardPage id={id} />;
}
