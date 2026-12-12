import { useLocalSearchParams } from 'expo-router';
import { StaffIdentityPage } from '../../features/admin/AdminPages';

export default function Page() {
  const { scanId } = useLocalSearchParams<{ scanId: string }>();
  return <StaffIdentityPage scanId={scanId ?? ''} />;
}
