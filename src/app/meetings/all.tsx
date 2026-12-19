import { Redirect } from 'expo-router';

/** The All meetings page was removed (website 35535c7); old links open the meetings list. */
export default function Page() {
  return <Redirect href="/meetings" />;
}
