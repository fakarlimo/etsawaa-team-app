import { useState } from 'react';
import { useStoryOpen } from '../chats/storyRing';
import { Pressable, View } from 'react-native';
import { AppModal } from '../../ui/AppModal';
import { router, type Href } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from 'react-i18next';
import { command, errorText } from '../../portal/lib/api';
import { dateText, isAdminRole, type Row } from '../../portal/lib/domain';
import { afterAvatarChange, coverUrl, removeFiles, uploadFile, useProfilePhoto } from '../../portal/lib/media-store';
import { useQueryClient } from '@tanstack/react-query';
import { newProfileTab, profileTabs } from '../../portal/lib/profile-path';
import { useTeam } from '../../portal/features/team/team-api';
import { useStaffGrowth, useStaffGrowthBadges } from '../../portal/features/staff/StaffGrowthApi';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { Avatar, Button, Empty, HeaderButton, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { afterModal, Popup, Sheet, toast } from '../../ui/Overlays';
import { useCalls } from '../calls/callStore';
import { JobTab } from '../jobs/JobTab';
import { ProfilePhotos } from './ProfilePhotos';
import { chatDirect, chatError } from '../chats/api';
import { PersonChatSettings } from '../chats/StartChat';
import { useChatStories } from '../chats/StoriesStrip';
import { PostComposer } from '../posts/PostComposer';
import { PostList } from '../posts/Pages';
import { AdminBadge, showsAdminBadge } from '../../ui/AdminBadge';
import { Chips } from '../../ui/controls';
import { ColleaguesStrip } from './Colleagues';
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
  const { c, dark } = useTheme();
  const me = useSession((s) => s.profile);
  const loadHug = useSession((s) => s.loadHug);
  const id = person.id as string;
  const own = !!id && id === me?.id;
  const admin = isAdminRole(me?.role);
  const hasPay = useHasPay();
  const stars = useStaffGrowth(id, own && !!person.joined_on);
  const administrator = me?.role === 'administrator';
  const starsOn = !!(stars.data?.is_eligible || stars.data?.has_star_history);
  const tabs = profileTabs({ own, admin, hasPay, administrator, stars: starsOn, job: !!person.joined_on && (own || admin) });
  // Administrators are not employees: an admin badge instead of level and stars, no training row.
  const isAdministrator = person.role === 'administrator';
  const growth = useStaffGrowthBadges(id ? [id] : []);
  const stories = useChatStories(me?.id ?? '');
  const avatar = useProfilePhoto(person.avatar_path);
  const cover = coverUrl(person.cover_path);
  const [composer, setComposer] = useState(false);
  const [feed, setFeed] = useState<'all' | 'mine'>('all');
  const client = useQueryClient();
  const [viewer, setViewer] = useState<string | null>(null);
  const [photoMenu, setPhotoMenu] = useState<'avatar' | 'cover' | null>(null);
  const [chatSettings, setChatSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  // The cover keeps its own shape edge to edge, so the whole photo shows. Only a tall photo is cut, a little above its middle, where faces are.
  const [ratio, setRatio] = useState(16 / 9);
  const after = async () => { await Promise.all([refetch(), loadHug()]); };
  const hasStory = stories.some((s) => s.author_id === id && !s.muted);
  const ring = stories.some((s) => s.author_id === id && !s.seen && !s.muted) ? c.brand : hasStory ? c.inkFaint : undefined;
  const openStory = useStoryOpen((s) => s.open);

  async function changePhoto(kind: 'avatar' | 'cover') {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1,
      // A cover is kept whole; the crop window cut it to a strip.
      ...(kind === 'avatar' ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}) });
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
      if (kind === 'avatar') afterAvatarChange(client, path, img.uri);
      toast(t('Saved successfully')); await after();
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  }
  async function removePhoto(kind: 'avatar' | 'cover') {
    setBusy(true);
    try {
      if (kind === 'avatar') await command('clear_avatar', {}); else await command('save_cover', { cover_path: null });
      const old = kind === 'avatar' ? person.avatar_path : person.cover_path;
      if (old) await removeFiles(kind === 'avatar' ? 'avatars' : 'covers', [old]).catch(() => undefined);
      if (kind === 'avatar') afterAvatarChange(client, null);
      toast(t('Saved successfully')); await after();
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  }

  /** Opens (or creates) our direct chat, then goes there or calls in it. */
  async function withRoom(run: (room: string) => unknown) {
    setBusy(true);
    try { await run(await chatDirect(id)); } catch (e) { toast(t(chatError(e))); } finally { setBusy(false); }
  }

  const postsTab = (
    <View style={{ gap: 12 }}>
      {own ? <ColleaguesStrip person={person} admin={me?.role === 'administrator'} /> : null}
      {own ? <Pressable onPress={() => setComposer(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderRadius: 20, padding: 12 }}>
        <Avatar uri={avatar} name={person.full_name} size={36} /><Txt v="body" color={c.inkMuted} style={{ flex: 1 }}>{t("What's on your mind?")}</Txt><Icon name="image-plus" size={20} color={c.ok} /><Icon name="smile" size={20} color={c.warn} />
      </Pressable> : null}
      {own ? <Chips<'all' | 'mine'> bleed={false} value={feed} onChange={setFeed} items={[{ key: 'all', label: t('Feed') }, { key: 'mine', label: t('My posts') }]} /> : null}
      {id ? <PostList key={own ? feed : 'person'} author={own && feed === 'all' ? undefined : id} /> : null}
    </View>
  );
  const aboutTab = (
    <View style={{ gap: 12 }}>
      <ProfileDetails person={person} own={own} onSaved={after} />
      {own && !administrator ? <IdentityDocuments /> : null}
    </View>
  );
  const workTab = (
    <View style={{ gap: 12 }}>
      {!admin ? <MyRatings /> : null}
      {starsOn ? <StaffGrowthDetails profileId={id} /> : null}
    </View>
  );
  const settingsTab = (
    <View style={{ gap: 12 }}>
      {hasPay ? <PayoutMethods profileId={id} /> : null}
      <SecurityPanel />
      <Button kind="soft" icon="shield-check" title={t('Chat privacy')} onPress={() => router.push('/chat-privacy' as Href)} />
      {admin ? <NotificationPreferences userId={id} events={NOTIFY_EVENTS} channels={NOTIFY_CHANNELS} /> : null}
    </View>
  );
  const render = (tab: string) => (tab === 'posts' ? postsTab : tab === 'about' ? aboutTab : tab === 'photos' ? <ProfilePhotos author={id} /> : tab === 'job' ? <JobTab id={id} name={person.full_name} own={own} /> : tab === 'work' ? workTab : tab === 'settings' ? settingsTab : null);
  const items = tabs.map((x) => ({ key: x.id, label: t(x.label), render: () => render(x.id) }));
  const initial = Math.max(0, items.findIndex((x) => x.key === (newProfileTab(initialTab) || initialTab)));

  const hero = (
    <View style={{ gap: 12 }}>
      <Pressable disabled={!cover && !own} onPress={() => (own ? setPhotoMenu('cover') : setViewer(cover))} style={{ marginHorizontal: -16, aspectRatio: ratio, overflow: 'hidden', backgroundColor: c.onHeroSoft }}>
        {cover ? <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition={{ top: '30%', left: '50%' }} onLoad={(e) => { if (e.source.width && e.source.height) setRatio(Math.max(1.25, Math.min(3.2, e.source.width / e.source.height))); }} /> : null}
        {own ? <View style={{ position: 'absolute', bottom: 8, end: 8, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 12, padding: 6 }}><Icon name="image-up" size={16} color="#fff" /></View> : null}
      </Pressable>
      <HRow gap={12} style={{ marginTop: -48, paddingHorizontal: 12, alignItems: 'flex-end' }}>
        <Pressable onPress={() => (own ? setPhotoMenu('avatar') : ring || hasStory ? openStory(id) : avatar ? setViewer(avatar) : undefined)}>
          <View style={{ borderWidth: 4, borderColor: c.hero, borderRadius: 50 }}><Avatar uri={avatar} name={person.full_name} size={88} ring={ring} /></View>
          {own ? <View style={{ position: 'absolute', bottom: 4, end: 4, backgroundColor: c.red, borderRadius: 13, padding: 5, borderWidth: 2, borderColor: c.hero }}><Icon name="camera" size={13} color="#fff" /></View> : null}
        </Pressable>
      </HRow>
      <View style={{ gap: 6 }}>
        <View><Txt v="h2" color={c.onHero}>{person.full_name}</Txt>
        {person.email ? <Txt v="small" color={c.onHeroMuted} lines={1} selectable style={{ alignSelf: 'flex-start' }}>{person.email}</Txt> : null}</View>
        <HRow gap={6} style={{ flexWrap: 'wrap' }}>
          {person.job_title ? <Tag text={t(person.job_title)} tone="blue" /> : null}
          {person.staff_number ? <Tag icon="id-card" text={`${t('ID')}: ${person.staff_number}`} /> : null}
          {isAdministrator ? (showsAdminBadge(person) ? <AdminBadge color={c.onHero} /> : null) : <><TrainingBadge employeeId={id} /><LevelStars growth={growth.data?.[id]} /></>}
        </HRow>
        <HRow gap={12} style={{ flexWrap: 'wrap', marginTop: 6 }}>
          {person.joined_on ? <HRow gap={6}><Icon name="calendar-days" size={14} color={c.onHeroMuted} /><Txt v="small" color={c.onHeroMuted}>{t('Hiring date')}: {dateText(person.joined_on, i18n.language)}</Txt></HRow> : null}
          <HRow gap={6}><Icon name="message-square" size={14} color={c.onHeroMuted} /><Txt v="small" color={c.onHeroMuted}>{t('{{count}} posts', { count: Number(person.posts ?? person.events ?? 0) })}</Txt></HRow>
        </HRow>
      </View>
      {own ? <HRow gap={8}>
        <Button kind="hero" icon="square-pen" title={t('New post')} style={{ flex: 1 }} onPress={() => setComposer(true)} />
        <Button kind="hero" icon="image-up" title={t('Change cover')} style={{ flex: 1 }} disabled={busy} onPress={() => setPhotoMenu('cover')} />
      </HRow> : null}
      {!own && id ? <HRow gap={8}>
        <Button icon="message-circle" title={t('Chat')} style={{ flex: 1, paddingHorizontal: 10 }} disabled={busy} onPress={() => void withRoom((room) => router.dismissTo(`/chats/${room}` as Href))} />
        <Button kind="ok" icon="phone" title={t('Call')} style={{ flex: 1, paddingHorizontal: 10 }} disabled={busy} onPress={() => void withRoom((room) => useCalls.getState().start({ chat_id: room, label: person.full_name }, 'audio'))} />
        <Pressable accessibilityRole="button" accessibilityLabel={t('Video call')} disabled={busy} onPress={() => void withRoom((room) => useCalls.getState().start({ chat_id: room, label: person.full_name }, 'video'))} style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.ok, alignItems: 'center', justifyContent: 'center' }}><Icon name="video" size={20} color={dark ? '#101828' : '#fff'} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Chat settings')} onPress={() => setChatSettings(true)} style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.onHeroSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="settings-2" size={20} color={c.onHero} /></Pressable>
      </HRow> : null}
    </View>
  );

  return (
    <Screen title={own ? t('My profile') : t('Profile')} back={!tabbed} tabbed={tabbed} loading={loading} hero={hero}
      actions={own ? <HeaderButton icon="settings" label={t('nav.settings')} onPress={() => router.push('/app-settings' as Href)} /> : undefined}
      onRefresh={() => { void refetch(); }}>
      {id ? <SwipeTabs segmented key={tabs.map((x) => x.id).join()} items={items} initial={initial} /> : <View style={{ height: 300 }} />}
      {composer ? <PostComposer onClose={() => setComposer(false)} onSaved={() => { void refetch(); }} /> : null}
      <AppModal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable onPress={() => setViewer(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}>{viewer ? <Image source={{ uri: viewer }} style={{ width: '100%', height: '70%' }} contentFit="contain" /> : null}</Pressable>
      </AppModal>
      <Popup visible={!!photoMenu} onClose={() => setPhotoMenu(null)}>
        <Txt v="h3">{t(photoMenu === 'avatar' ? 'Profile photo' : 'Cover photo')}</Txt>
        {photoMenu === 'avatar' && hasStory ? <Button kind="soft" icon="circle-play" title={t('View story')} onPress={() => { setPhotoMenu(null); openStory(id); }} /> : null}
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

