import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from 'react-i18next';
import { command, errorText, rpc } from '../../portal/lib/api';
import { dateText, isAdminRole, type Row } from '../../portal/lib/domain';
import { coverUrl, removeFiles, uploadFile, useProfilePhoto } from '../../portal/lib/media-store';
import { label } from '../../portal/lib/i18n';
import { profileTabs } from '../../portal/lib/profile-path';
import { useTeam } from '../../portal/features/team/team-api';
import { useStaffGrowth, useStaffGrowthBadges } from '../../portal/features/staff/StaffGrowthApi';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { Avatar, Button, Card, Empty, HeaderButton, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { afterModal, Popup, Sheet, toast } from '../../ui/Overlays';
import { chatDirect, chatError } from '../chats/api';
import { PersonChatSettings } from '../chats/StartChat';
import { useChatStories } from '../chats/StoriesStrip';
import { EventFeedCard, NewEvent, type EventCard } from '../team/events';
import { MediaGrid, PhotoView, type MediaItem } from '../team/parts';
import { IdentityDocuments, LevelStars, MyRatings, NotificationPreferences, PayoutMethods, ProfileDetails, SecurityPanel, StaffGrowthDetails, TrainingBadge, useHasPay } from './parts';
import { NOTIFY_CHANNELS, NOTIFY_EVENTS } from './notify-events';

/** A colleague's profile, or my own (with editing and my private tabs). */
export function PersonPage({ address, tabbed, initialTab }: { address: string; tabbed?: boolean; initialTab?: string }) {
  const { t } = useTranslation();
  const profile = useTeam<Row>('employee_profile', { p_address: address }, !!address);
  if (!profile.isPending && (profile.isError || !profile.data)) {
    return <Screen title={t('Profile')} back={!tabbed} tabbed={tabbed}><Empty icon="user-x" title={t('Something went wrong')} /><Button kind="soft" title={t('Retry')} onPress={() => void profile.refetch()} /></Screen>;
  }
  return <PersonContent person={profile.data ?? { id: '', full_name: '', events: 0, photos: 0, achievements: 0 }} loading={profile.isPending} refetch={profile.refetch} tabbed={tabbed} initialTab={initialTab} />;
}

function PersonContent({ person, loading, refetch, tabbed, initialTab }: { person: Row; loading: boolean; refetch: () => Promise<unknown>; tabbed?: boolean; initialTab?: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const me = useSession((s) => s.profile);
  const loadHug = useSession((s) => s.loadHug);
  const id = person.id as string;
  const own = !!id && id === me?.id;
  const admin = isAdminRole(me?.role);
  const hasPay = useHasPay();
  const stars = useStaffGrowth(id, own && !!person.joined_on);
  const tabs = profileTabs({ own, admin, hasPay, administrator: me?.role === 'administrator', stars: !!(stars.data?.is_eligible || stars.data?.has_star_history) });
  const growth = useStaffGrowthBadges(id ? [id] : []);
  const stories = useChatStories(me?.id ?? '');
  const avatar = useProfilePhoto(person.avatar_path);
  const cover = coverUrl(person.cover_path);
  const [composer, setComposer] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [pages, setPages] = useState(1);
  const [viewer, setViewer] = useState<string | null>(null);
  const [photoMenu, setPhotoMenu] = useState<'avatar' | 'cover' | null>(null);
  const [chatSettings, setChatSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const events = useTeam<{ rows: EventCard[]; total: number }>('team_profile_events', { p_id: id, p_offset: 0, p_limit: 6 * pages }, !!id);
  const photos = useTeam<{ rows: MediaItem[]; total: number }>('team_profile_photos', { p_id: id, p_hidden: hidden }, !!id);
  const achievements = useTeam<{ rows: Row[]; total: number }>('team_profile_announcements', { p_id: id }, !!id);
  const hiddenCount = useTeam<{ rows: Row[]; total: number }>('team_hidden_photos', {}, own);
  const after = async () => { await Promise.all([refetch(), loadHug()]); };
  const ring = stories.some((s) => s.author_id === id && !s.seen && !s.muted) ? c.brand : undefined;
  const rows = photos.data?.rows ?? [];

  async function changePhoto(kind: 'avatar' | 'cover') {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: kind === 'avatar' ? [1, 1] : [3, 1], quality: 1 });
    if (r.canceled || !me) return;
    setBusy(true);
    try {
      const a = r.assets[0];
      const ctx = ImageManipulator.manipulate(a.uri);
      ctx.resize({ width: kind === 'avatar' ? 512 : 1600 });
      const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: 0.85 });
      const bucket = kind === 'avatar' ? 'avatars' : 'covers';
      const path = `${me.id}/${randomUUID()}.webp`;
      await uploadFile(bucket, path, img.uri, 'image/webp');
      try { await command(kind === 'avatar' ? 'save_profile' : 'save_cover', kind === 'avatar' ? { avatar_path: path } : { cover_path: path }); }
      catch (e) { await removeFiles(bucket, [path]).catch(() => undefined); throw e; }
      const old = kind === 'avatar' ? person.avatar_path : person.cover_path;
      if (old) await removeFiles(bucket, [old]).catch(() => undefined);
      toast(t('Saved successfully')); await after();
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  }
  async function removePhoto(kind: 'avatar' | 'cover') {
    setBusy(true);
    try {
      if (kind === 'avatar') await command('clear_avatar', {}); else await command('save_cover', { cover_path: null });
      const old = kind === 'avatar' ? person.avatar_path : person.cover_path;
      if (old) await removeFiles(kind === 'avatar' ? 'avatars' : 'covers', [old]).catch(() => undefined);
      toast(t('Saved successfully')); await after();
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  }

  const eventsTab = (
    <View style={{ gap: 12 }}>
      {own ? <Pressable onPress={() => setComposer(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderRadius: 20, padding: 12 }}>
        <Avatar uri={avatar} name={person.full_name} size={36} /><Txt v="body" color={c.inkMuted} style={{ flex: 1 }}>{t('Share an event with the team…')}</Txt><Icon name="image-plus" size={20} color={c.brand} />
      </Pressable> : null}
      {!events.data?.rows.length && !events.isPending ? <Empty icon="calendar-days" title={t('No events yet')} text={t('Add the first event and its photos or videos.')} /> : null}
      {(events.data?.rows ?? []).map((e) => <EventFeedCard key={e.id} event={e} />)}
      {events.data && events.data.rows.length < events.data.total ? <Button kind="soft" title={t('Show older events')} onPress={() => setPages(pages + 1)} /> : null}
    </View>
  );
  const mediaTab = (
    <View style={{ gap: 10 }}>
      {own ? <Pressable onPress={() => setHidden(!hidden)}><HRow gap={6}><Icon name="eye-off" size={15} color={c.blue} /><Txt v="small" color={c.blue}>{hidden ? t('Back to my photos') : t('Show hidden photos ({{count}})', { count: hiddenCount.data?.total ?? 0 })}</Txt></HRow></Pressable> : null}
      {!rows.length && !photos.isPending ? <Empty icon="images" title={t(hidden ? 'No hidden photos' : 'No photos and video yet')} text={hidden ? undefined : t('Photos you add to events appear here.')} /> : null}
      <MediaGrid items={rows} onOpen={setOpen} owner={own ? (m) => (
        <Pressable onPress={async () => { try { await rpc('team_photo_hide', { p_photo: m.id, p_hidden: !hidden }); toast(t(hidden ? 'Shown on your profile' : 'Hidden from your profile')); void photos.refetch(); void refetch(); } catch (e) { toast(errorText(e)); } }} style={{ paddingVertical: 4 }}>
          <Txt v="xs" color={c.blue} center>{hidden ? t('Show on my profile') : t('Hide from my profile')}</Txt>
        </Pressable>
      ) : undefined} />
    </View>
  );
  const achievementsTab = (
    <View style={{ gap: 8 }}>
      {!achievements.data?.rows.length && !achievements.isPending ? <Empty icon="award" title={t('No achievements yet')} text={t('Promotions and team announcements appear here.')} /> : null}
      {(achievements.data?.rows ?? []).map((cd) => (
        <Pressable key={cd.id} onPress={() => router.push(`/announcements/${cd.id}` as Href)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.card, borderRadius: 18, padding: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.warnSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="award" size={20} color="#B45309" /></View>
          <View style={{ flex: 1 }}><Txt v="bodyBold">{cd.new_title || t(label(cd.kind))}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(cd.created_at, i18n.language)}{cd.message ? ` · ${cd.message}` : ''}</Txt></View>
        </Pressable>
      ))}
      {person.team_people?.length ? <Card>
        <Txt v="h3">{t('Team colleagues')}</Txt>
        {person.team_people.slice(0, 8).map((p: Row) => <Pressable key={p.id} onPress={() => router.push(`/people/${p.id}` as Href)}><HRow gap={10}><ColleagueAvatar person={p} /><View style={{ flex: 1 }}><Txt v="body">{p.full_name}</Txt>{p.job_title ? <Txt v="xs" color={c.inkMuted}>{t(p.job_title)}</Txt> : null}</View></HRow></Pressable>)}
      </Card> : null}
    </View>
  );
  const render = (tab: string) => {
    if (tab === 'details') return <ProfileDetails person={person} own={own} onSaved={after} />;
    if (tab === 'events') return eventsTab;
    if (tab === 'media') return mediaTab;
    if (tab === 'achievements') return achievementsTab;
    if (tab === 'security') return <SecurityPanel />;
    if (tab === 'privacy') return <View style={{ gap: 10 }}><Button kind="soft" icon="shield-check" title={t('Chat privacy')} onPress={() => router.push('/chat-privacy' as Href)} /></View>;
    if (tab === 'ratings') return <MyRatings />;
    if (tab === 'stars') return <StaffGrowthDetails profileId={id} />;
    if (tab === 'payout') return <PayoutMethods profileId={id} />;
    if (tab === 'notifications') return <NotificationPreferences userId={id} events={NOTIFY_EVENTS} channels={NOTIFY_CHANNELS} />;
    if (tab === 'documents') return <IdentityDocuments />;
    return null;
  };
  const items = tabs.map((x) => ({ key: x.id, label: t(x.label), render: () => render(x.id) }));
  const initial = Math.max(0, items.findIndex((x) => x.key === initialTab));

  const hero = (
    <View style={{ gap: 12 }}>
      <Pressable disabled={!cover && !own} onPress={() => (own ? setPhotoMenu('cover') : setViewer(cover))} style={{ height: 120, borderRadius: 22, overflow: 'hidden', backgroundColor: c.heroDeep }}>
        {cover ? <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
        {own ? <View style={{ position: 'absolute', bottom: 8, end: 8, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 12, padding: 6 }}><Icon name="image-up" size={16} color="#fff" /></View> : null}
      </Pressable>
      <HRow gap={12} style={{ marginTop: -48, paddingHorizontal: 12, alignItems: 'flex-end' }}>
        <Pressable onPress={() => (own ? setPhotoMenu('avatar') : avatar ? setViewer(avatar) : undefined)}>
          <View style={{ borderWidth: 4, borderColor: c.hero, borderRadius: 50 }}><Avatar uri={avatar} name={person.full_name} size={88} ring={ring} /></View>
          {own ? <View style={{ position: 'absolute', bottom: 4, end: 4, backgroundColor: c.brand, borderRadius: 13, padding: 5, borderWidth: 2, borderColor: c.hero }}><Icon name="camera" size={13} color="#fff" /></View> : null}
        </Pressable>
      </HRow>
      <View style={{ gap: 4 }}>
        <Txt v="h2" color="#fff">{person.full_name}</Txt>
        <HRow gap={6} style={{ flexWrap: 'wrap' }}>
          {person.job_title ? <Tag text={t(person.job_title)} tone="ok" /> : null}
          <TrainingBadge employeeId={id} />
          <LevelStars growth={growth.data?.[id]} onHero />
        </HRow>
        {person.joined_on ? <HRow gap={6}><Icon name="calendar-days" size={14} color="rgba(255,255,255,0.85)" /><Txt v="small" color="rgba(255,255,255,0.85)">{t('With us since {{date}}', { date: dateText(person.joined_on, i18n.language) })}</Txt></HRow> : null}
      </View>
      {!own && id ? <HRow>
        <Button icon="message-circle" title={t('Send a message')} style={{ flex: 1 }} disabled={busy} onPress={async () => { setBusy(true); try { const room = await chatDirect(id); router.dismissTo(`/chats/${room}` as Href); } catch (e) { toast(t(chatError(e))); } finally { setBusy(false); } }} />
        <Pressable onPress={() => setChatSettings(true)} style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}><Icon name="settings-2" size={20} color="#fff" /></Pressable>
      </HRow> : null}
      <HRow gap={8}>
        {[['calendar-days', person.events, 'Events'], ['images', Number(person.photos || 0) + Number(person.videos || 0), 'Photos and video'], ['award', person.achievements, 'Achievements']].map(([icon, n, l]) => (
          <View key={String(l)} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 16, padding: 10, alignItems: 'center', gap: 2 }}>
            <Icon name={String(icon)} size={18} color="#fff" /><Txt v="h3" color="#fff">{String(n ?? 0)}</Txt><Txt v="xs" color="rgba(255,255,255,0.85)" lines={1}>{t(String(l))}</Txt>
          </View>
        ))}
      </HRow>
    </View>
  );

  return (
    <Screen title={own ? t('My profile') : t('Profile')} back={!tabbed} tabbed={tabbed} loading={loading} hero={hero}
      actions={own ? <HeaderButton icon="settings" label={t('nav.settings')} onPress={() => router.push('/app-settings' as Href)} /> : undefined}
      onRefresh={() => { void refetch(); void events.refetch(); void photos.refetch(); }}>
      {id ? <SwipeTabs key={tabs.map((x) => x.id).join()} items={items} initial={initial} /> : <View style={{ height: 300 }} />}
      {composer ? <NewEvent onClose={() => setComposer(false)} onSaved={() => { void events.refetch(); void refetch(); }} /> : null}
      {open ? <PhotoView photoId={open} photos={rows} onClose={() => setOpen(null)} onMove={(by) => { const at = rows.findIndex((p) => p.id === open); const n = rows[(at + by + rows.length) % rows.length]; if (n) setOpen(n.id); }} onChanged={() => { void photos.refetch(); void refetch(); }} /> : null}
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable onPress={() => setViewer(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}>{viewer ? <Image source={{ uri: viewer }} style={{ width: '100%', height: '70%' }} contentFit="contain" /> : null}</Pressable>
      </Modal>
      <Popup visible={!!photoMenu} onClose={() => setPhotoMenu(null)}>
        <Txt v="h3">{t(photoMenu === 'avatar' ? 'Profile photo' : 'Cover photo')}</Txt>
        {(photoMenu === 'avatar' ? avatar : cover) ? <Button kind="ghost" icon="eye" title={t('Open')} onPress={() => { setViewer(photoMenu === 'avatar' ? avatar : cover); setPhotoMenu(null); }} /> : null}
        <Button kind="soft" icon="image-up" title={t(photoMenu === 'avatar' ? 'Change photo' : 'Change cover')} disabled={busy} onPress={() => { const k = photoMenu!; setPhotoMenu(null); void afterModal().then(() => changePhoto(k)); }} />
        {(photoMenu === 'avatar' ? person.avatar_path : person.cover_path) ? <Button kind="ghost" icon="trash" title={t(photoMenu === 'avatar' ? 'Remove photo' : 'Remove cover')} disabled={busy} onPress={() => { const k = photoMenu!; setPhotoMenu(null); void removePhoto(k); }} /> : null}
      </Popup>
      <Sheet visible={chatSettings} onClose={() => setChatSettings(false)} title={t('Chat settings')}>
        {chatSettings && me ? <PersonChatSettings me={me.id} person={{ user_id: id, full_name: person.full_name, avatar_path: person.avatar_path }} /> : null}
      </Sheet>
      {own ? <Txt v="xs" center color={c.inkMuted} style={{ fontFamily: font.medium }}>{t('Names and photos link to profiles all over the team space.')}</Txt> : null}
    </Screen>
  );
}

function ColleagueAvatar({ person }: { person: Row }) {
  const uri = useProfilePhoto(person.avatar_path);
  return <Avatar uri={uri} name={person.full_name} size={36} />;
}
