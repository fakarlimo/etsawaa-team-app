import { useEffect } from 'react';
import { router, type Href } from 'expo-router';

/** Events became posts: /events opens my profile's Posts tab (navigate, so the open tabs are reused). */
export default function Events() {
  useEffect(() => { router.navigate('/(tabs)/account?tab=posts' as Href); }, []);
  return null;
}
