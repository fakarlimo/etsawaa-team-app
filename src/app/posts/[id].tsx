import { useLocalSearchParams } from 'expo-router';
import { PostPage } from '../../features/posts/Pages';

export default function Page() {
  const { id, photo } = useLocalSearchParams<{ id: string; photo?: string }>();
  return <PostPage id={id} photo={photo} />;
}
