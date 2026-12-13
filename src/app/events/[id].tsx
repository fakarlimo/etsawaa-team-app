import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

/** Events became posts: old links (and photo links) open the post. */
export default function Page() {
  const { id, photo } = useLocalSearchParams<{ id: string; photo?: string }>();
  return <Redirect href={`/posts/${id}${photo ? `?photo=${photo}` : ''}` as Href} />;
}
