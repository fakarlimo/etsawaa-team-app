import { useEffect } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';

/**
 * Old website links (/profile?tab=...) open the account tab. navigate (not Redirect = replace) goes back to
 * the tabs already open; replace put a second copy of the tabs on the stack, which crashed the app.
 */
export default function Profile() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => { router.navigate((`/(tabs)/account${tab ? `?tab=${tab}` : ''}`) as Href); }, [tab]);
  return null;
}
