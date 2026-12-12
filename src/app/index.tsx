import { Redirect } from 'expo-router';
import { hugDone, useSession } from '../state/session';

/** Entry: both accounts signed in → the app; otherwise the welcome screen. */
export default function Index() {
  const s = useSession();
  return <Redirect href={s.mailIn && hugDone(s) ? '/(tabs)' : '/welcome'} />;
}
