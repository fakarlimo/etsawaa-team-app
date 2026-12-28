import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SuspendedToggle, useStaffPicker } from '../staff/SuspendedToggle';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, useCommand, useTeamDirectory } from '../../portal/lib/api';
import { dateText, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { useTeam } from '../../portal/features/team/team-api';
import type { Reaction, ReactionRow } from '../../portal/lib/team';
import { useSession } from '../../state/session';
import { font } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Chips, Field, SearchField, ToggleRow } from '../../ui/controls';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { CommentBox, CommentList, PersonAvatar, ReactionBar, type TeamComment } from './parts';

export type Announcement = { id: string; kind: 'promotion' | 'achievement' | 'welcome' | 'occasion'; profile_id: string; full_name?: string; avatar_path?: string | null; old_title?: string | null; new_title?: string | null; message?: string | null; reactions?: number; comments?: number; created_at: string };
const KIND_ICON = { promotion: 'party-popper', achievement: 'award', welcome: 'user-plus', occasion: 'sparkles' } as const;
export const kindLabel = (k: string) => label(k === 'promotion' ? 'Promotion' : k === 'achievement' ? 'Achievement' : k === 'welcome' ? 'New colleague' : 'Occasion');
const firstWord = (n?: string) => (n || '').trim().split(/\s+/)[0] || '';

/** The red card everyone sees on the home page and in the profile. */
export function AnnouncementCard({ card, compact, onPress }: { card: Announcement; compact?: boolean; onPress?: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const titles = card.old_title || card.new_title ? (
    <HRow gap={6} style={{ flexWrap: 'wrap', justifyContent: compact ? 'flex-start' : 'center' }}>
      {card.old_title ? <Txt v="small" color="rgba(255,255,255,0.75)" style={{ textDecorationLine: 'line-through' }}>{card.old_title}</Txt> : null}
      {card.old_title && card.new_title ? <Icon name="arrow-left" size={14} color="#fff" /> : null}
      {card.new_title ? <Txt v="bodyBold" color="#fff">{card.new_title}</Txt> : null}
    </HRow>
  ) : null;
  const kind = <HRow gap={4}><Icon name="megaphone" size={13} color="rgba(255,255,255,0.9)" /><Txt v="xs" color="rgba(255,255,255,0.9)">{t(kindLabel(card.kind))}</Txt></HRow>;
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={{ backgroundColor: c.red, borderRadius: 24, padding: 16, gap: 8, alignItems: compact ? 'stretch' : 'center' }}>
      {compact ? <>
        <HRow gap={12}>
          <PersonAvatar person={card} size={56} ring="#fff" story={card.profile_id} />
          <View style={{ flex: 1, gap: 3 }}>
            {kind}
            <Txt v="h3" color="#fff">{t('Congratulations {{name}}', { name: firstWord(card.full_name) })}</Txt>
            {titles}
            {card.reactions || card.comments ? <HRow gap={10}>{card.reactions ? <Txt v="xs" color="rgba(255,255,255,0.85)">{t('{{count}} reactions', { count: card.reactions })}</Txt> : null}{card.comments ? <Txt v="xs" color="rgba(255,255,255,0.85)">{t('{{count}} comments', { count: card.comments })}</Txt> : null}</HRow> : null}
          </View>
        </HRow>
        {card.message ? <Txt v="small" color="#fff" lines={3}>{card.message}</Txt> : null}
        {onPress ? <Txt v="small" color="#fff" style={{ fontFamily: font.heavy, textDecorationLine: 'underline' }}>{t('Congratulate')}</Txt> : null}
      </> : <>
        {kind}
        <PersonAvatar person={card} size={96} ring="#fff" story={card.profile_id} />
        <Txt v="h2" color="#fff" center>{t('Congratulations {{name}}', { name: firstWord(card.full_name) })}</Txt>
        {titles}
        {card.message ? <Txt v="body" color="#fff" center>{card.message}</Txt> : null}
      </>}
    </Pressable>
  );
}

export function AnnouncementPage({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const card = useTeam<Announcement>('team_announcement', { p_id: id }, !!id);
  const item = useTeam<Row>('team_item', { p_kind: 'announcement', p_id: id }, !!id);
  const [del, setDel] = useState(false);
  const data = card.data;
  return (
    <Screen title={t('Announcement')} loading={card.isPending} onRefresh={() => { void card.refetch(); void item.refetch(); }}>
      {data ? <>
        <AnnouncementCard card={data} />
        <Txt v="xs" center color={c.inkMuted}>{dateText(data.created_at, i18n.language)}</Txt>
        {item.data ? <>
          <ReactionBar kind="announcement" itemId={id} reactions={(item.data.reactions ?? []) as ReactionRow[]} mine={(item.data.mine ?? null) as Reaction | null} onChanged={() => void item.refetch()} />
          <CommentList comments={(item.data.comments ?? []) as TeamComment[]} onChange={() => void item.refetch()} />
          <CommentBox kind="announcement" itemId={id} onSaved={() => void item.refetch()} />
        </> : null}
        <Button kind="ghost" icon="user-round" title={t('profile.openOf', { name: data.full_name || '' })} onPress={() => router.push(`/people/${data.profile_id}` as Href)} />
        {profile?.role === 'administrator' ? <Button kind="ghost" icon="trash" title={t('Delete announcement')} onPress={() => setDel(true)} /> : null}
      </> : null}
      <Popup visible={del} onClose={() => setDel(false)}>
        <Txt v="h2">{t('Delete announcement')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('The announcement will be removed for everyone.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDel(false)} />
          <Button title={t('Delete')} style={{ flex: 1 }} onPress={async () => { setDel(false); try { await rpc('team_announcement_delete', { p_id: id }); toast(t('Saved successfully')); router.navigate('/(tabs)' as Href); } catch (e) { toast(errorText(e)); } }} /></HRow>
      </Popup>
    </Screen>
  );
}

/** Administrators publish an announcement, with a live preview. */
export function AnnouncementForm({ visible, onClose, onSaved }: { visible: boolean; onClose: () => void; onSaved?: () => void }) {
  const { t } = useTranslation();
  const command = useCommand();
  const people = useTeamDirectory().data ?? [];
  const [person, setPerson] = useState<Row | null>(null);
  const picker = useStaffPicker(people, person ? [String(person.id)] : []);
  const [kind, setKind] = useState<Announcement['kind']>('promotion');
  const [newTitle, setNewTitle] = useState('');
  const [message, setMessage] = useState('');
  const [setTitle, setSetTitle] = useState(false);
  const [pick, setPick] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => { if (visible) { setKind('promotion'); setPerson(null); setNewTitle(''); setMessage(''); setSetTitle(false); } }, [visible]);
  const valid = !!person && (kind !== 'promotion' || !!newTitle.trim());
  const preview: Announcement = { id: 'preview', kind, profile_id: person?.id ?? '', full_name: person?.full_name, avatar_path: person?.avatar_path, old_title: kind === 'promotion' ? person?.job_title || null : null, new_title: kind === 'promotion' ? newTitle : null, message, created_at: new Date().toISOString() };
  return (
    <Sheet visible={visible} onClose={onClose} title={t('Announce to the team')}
      footer={<Button title={t('Publish announcement')} style={{ flex: 1 }} disabled={!valid || command.isPending} onPress={async () => {
        if (!person) return;
        try {
          const id = await command.mutateAsync({ action: 'team_announcement_create', payload: { p_kind: kind, p_profile: person.id, p_new_title: kind === 'promotion' ? newTitle.trim() : '', p_message: message, p_set_title: kind === 'promotion' && setTitle } });
          onSaved?.(); onClose();
          if (typeof id === 'string' && id) router.push(`/announcements/${id}` as Href);
        } catch (e) { toast(errorText(e)); }
      }} />}>
      <Chips bleed={false} value={kind} onChange={(k) => setKind(k as Announcement['kind'])} items={(['promotion', 'achievement', 'welcome', 'occasion'] as const).map((k) => ({ key: k, label: t(kindLabel(k)) }))} />
      <Button kind="soft" icon={person ? 'user-check' : 'user-plus'} title={person ? person.full_name : t('Choose a colleague')} onPress={() => setPick(true)} />
      {kind === 'promotion' ? <Field label={t('New position')} value={newTitle} onChangeText={setNewTitle} maxLength={60} /> : null}
      <Field label={t('Message')} multiline value={message} onChangeText={setMessage} maxLength={1000} />
      {kind === 'promotion' ? <ToggleRow label={t('Change the job title on their profile')} value={setTitle} onChange={setSetTitle} /> : null}
      <Txt v="small">{t('This is how the team will see it')}</Txt>
      <AnnouncementCard card={preview} />
      <Sheet visible={pick} onClose={() => setPick(false)} title={t('Choose a colleague')}>
        <SearchField value={q} onChange={setQ} placeholder={t('Search colleagues')} />
        <SuspendedToggle count={picker.count} show={picker.show} onToggle={picker.onToggle} />
        {picker.people.filter((p) => String(p.full_name).toLowerCase().includes(q.toLowerCase())).slice(0, 40).map((p) => (
          <Pressable key={p.id} onPress={() => { setPerson(p); setPick(false); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 }}><PersonAvatar person={p} size={36} /><Txt v="body">{p.full_name}</Txt></Pressable>
        ))}
      </Sheet>
    </Sheet>
  );
}
