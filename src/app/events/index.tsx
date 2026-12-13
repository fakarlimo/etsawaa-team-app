import { Redirect, type Href } from 'expo-router';

/** Events became posts: /events opens my profile's Posts tab. */
export default function Events() {
  return <Redirect href={'/(tabs)/account?tab=posts' as Href} />;
}
