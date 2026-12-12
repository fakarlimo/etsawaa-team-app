import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Redirect, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dateText, type Row } from '../../portal/lib/domain';
import { useTeam } from '../../portal/features/team/team-api';
import { monthLabel } from '../../portal/lib/team';
import { useTheme } from '../../theme/ThemeProvider';
import { Empty, Txt } from '../../ui/primitives';
import { Chips, Fab } from '../../ui/controls';

import { Screen } from '../../ui/Screen';
import { MediaGrid, PersonAvatar, PhotoView, type MediaItem } from './parts';
import { UploadMedia } from './events';

/** One event: who is in the photos, all or mine, the grid, and the full-screen viewer. */
export function EventPage({ id, photo }: { id: string; photo?: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const [person, setPerson] = useState<string | null>(null);
  const [onlyMine, setOnlyMine] = useState(false);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(photo ?? null);
  useEffect(() => { if (photo) setOpen(photo); }, [photo]);
  const info = useTeam<Row>('team_event_info', { p_id: id }, !!id);
  const q = useTeam<{ rows: MediaItem[]; total: number }>('team_event_photos', { p_event: id, p_person: person, p_mine: onlyMine }, !!id);
  const photos = q.data?.rows ?? [];
  const people = (info.data?.people ?? []) as Row[];
  const reload = () => { void info.refetch(); void q.refetch(); };
  const d = info.data;
  return (
    <Screen title={d ? String(d.title) : t('Event')} sub={d ? `${dateText(d.happened_on, i18n.language)}${d.creator_name ? ` · ${d.creator_name}` : ''}` : d === undefined ? undefined : ''}
      loading={info.isPending} onRefresh={reload} fab={<Fab tabbed={false} icon="image-plus" label={t('Add photos')} onPress={() => setAdding(true)} />}>
      {d?.happened_on ? <Txt v="xs" color={c.inkMuted}>{t('Events')} · {monthLabel(String(d.happened_on).slice(0, 7), i18n.language)}</Txt> : null}
      {people.length ? <>
        <Txt v="small" color={c.inkMuted}>{t('Who is in the photos')} · {t('Tap a name to see their photos')}</Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {people.map((p) => (
            <Pressable key={p.id} onPress={() => setPerson(person === p.id ? null : p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 3, paddingEnd: 12, borderRadius: 20, backgroundColor: person === p.id ? c.hero : c.card }}>
              <PersonAvatar person={p} size={28} /><Txt v="small" color={person === p.id ? '#fff' : c.ink}>{p.full_name}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      </> : null}
      {d ? <Chips bleed={false} value={onlyMine ? 'mine' : 'all'} onChange={(k) => setOnlyMine(k === 'mine')}
        items={[{ key: 'all', label: t('All photos · {{count}}', { count: Number(d.photo_count) }) }, { key: 'mine', label: t('My photos · {{count}}', { count: Number(d.my_photos) }) }]} /> : null}
      {q.isPending ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>{Array.from({ length: 9 }, (_, i) => <View key={i} style={{ width: '32.5%', aspectRatio: 1, borderRadius: 10, backgroundColor: c.cardAlt }} />)}</View>
        : !photos.length ? <Empty icon="images" title={t('No photos yet')} text={t('Add the first photos for this event.')} />
          : <MediaGrid items={photos} onOpen={setOpen} />}
      {open ? <PhotoView photoId={open} photos={photos} onClose={() => setOpen(null)} onChanged={reload}
        onMove={(by) => { const at = photos.findIndex((p) => p.id === open); const n = photos[(at + by + photos.length) % photos.length]; if (n) setOpen(n.id); }} /> : null}
      {adding ? <UploadMedia eventId={id} onClose={() => setAdding(false)} onSaved={reload} /> : null}
    </Screen>
  );
}

/** Notification links point at /photos/<id>: find its event and open it there. */
export function PhotoRedirect({ id }: { id: string }) {
  const { t } = useTranslation();
  const item = useTeam<{ photo?: { event_id?: string } | null }>('team_item', { p_kind: 'photo', p_id: id }, !!id);
  const eventId = item.data?.photo?.event_id;
  if (eventId) return <Redirect href={`/events/${eventId}?photo=${id}` as Href} />;
  return <Screen title={t('Photo')} loading={item.isPending}>{item.isError || (!item.isPending && !eventId) ? <Empty icon="image-off" title={t('Something went wrong')} /> : null}</Screen>;
}
