import { Redirect, type Href } from 'expo-router';

/** Events moved into the profile on the website: /events opens my profile's events tab. */
export default function Events() {
  return <Redirect href={'/(tabs)/account?tab=events' as Href} />;
}
