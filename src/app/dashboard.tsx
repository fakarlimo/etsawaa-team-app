import { Redirect } from 'expo-router';

/** The dashboard is part of the home page now; old links and notifications open Home. */
export default function Page() {
  return <Redirect href="/(tabs)" />;
}
