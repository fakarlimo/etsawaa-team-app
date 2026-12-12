import { useLocalSearchParams } from 'expo-router';
import { useSession } from '../../state/session';
import { PersonPage } from '../../features/profile/PersonPage';

/** My account tab = my profile (details, events, photos, achievements and my private tabs). */
export default function Account() {
  const me = useSession((s) => s.profile?.id ?? '');
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <PersonPage address={me} tabbed initialTab={tab} />;
}
