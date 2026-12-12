import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

/** Old website links (/profile?tab=...) open the account tab. */
export default function Profile() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <Redirect href={(`/(tabs)/account${tab ? `?tab=${tab}` : ''}`) as Href} />;
}
