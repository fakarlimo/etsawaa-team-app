import { Redirect, type Href } from 'expo-router';

/** Older notifications open the rewards at this address. */
export default function Page() {
  return <Redirect href={'/pay-run?tab=rewards' as Href} />;
}
