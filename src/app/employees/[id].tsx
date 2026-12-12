import { useLocalSearchParams } from 'expo-router';
import { EmployeeDetailPage } from '../../features/admin/People';

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EmployeeDetailPage id={id} />;
}
