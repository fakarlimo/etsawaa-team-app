import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { rowsOf } from '../../ui/controls';
import { Bone, Button, Empty, Icon } from '../../ui/primitives';
import { usePosts } from '../posts/api';
import { PhotoView, useMediaUrls, type MediaItem } from '../team/parts';

/** Every photo and video from one person's posts, newest first, three in a row. */
export function ProfilePhotos({ author }: { author: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = usePosts(author, 20);
  const [open, setOpen] = useState<string | null>(null);
  const media = (q.data?.pages ?? []).flatMap((p) => p.rows).flatMap((p) => p.media ?? []);
  const photos = useMediaUrls(media.filter((m) => m.media_type === 'photo' && !m.url).map((m) => m.storage_path));
  const posters = useMediaUrls(media.map((m) => m.poster_path || '').filter(Boolean));
  if (q.isPending) return <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <Bone key={i} style={{ flex: 1, aspectRatio: 1, borderRadius: 12, backgroundColor: c.card }} />)}</View>;
  if (q.isError) return <><Empty icon="cloud-off" title={t('Something went wrong')} /><Button kind="soft" title={t('Retry')} onPress={() => void q.refetch()} /></>;
  return (
    <View style={{ gap: 4 }}>
      {!media.length && !q.hasNextPage ? <Empty icon="images" title={t('No photos and video yet')} /> : null}
      {rowsOf(media, 3).map((row) => (
        <View key={row[0].id} style={{ flexDirection: 'row', gap: 4 }}>
          {row.map((m) => {
            const uri = m.media_type === 'video' ? m.poster_url || (m.poster_path ? posters[m.poster_path] : '') : m.url || photos[m.storage_path];
            return (
              <Pressable key={m.id} accessibilityRole="imagebutton" accessibilityLabel={t('Open')} onPress={() => setOpen(m.id)}
                style={{ flex: 1, aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
                {m.media_type === 'video' ? <View style={{ position: 'absolute', backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 18, padding: 8 }}><Icon name="play" size={16} color="#fff" /></View> : null}
              </Pressable>
            );
          })}
          {Array.from({ length: 3 - row.length }, (_, i) => <View key={i} style={{ flex: 1 }} />)}
        </View>
      ))}
      {q.hasNextPage ? <Button kind="soft" title={t(q.isFetchingNextPage ? 'Loading' : 'Show more')} disabled={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} style={{ marginTop: 8 }} /> : null}
      {open ? <PhotoView photoId={open} photos={media as unknown as MediaItem[]} onClose={() => setOpen(null)} onChanged={() => void q.refetch()}
        onMove={(by) => { const at = media.findIndex((p) => p.id === open); const n = media[(at + by + media.length) % media.length]; if (n) setOpen(n.id); }} /> : null}
    </View>
  );
}
