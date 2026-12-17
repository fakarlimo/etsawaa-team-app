import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useCommand } from '../../portal/lib/api';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Icon, Row as HRow, Section, Txt } from '../../ui/primitives';
import { Field, Note } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { chatDirect, chatError, chatGroup, chatPersonal, chatPrivacy, chatSummaries, chatTitle, chatUpdate, timerChoices, uploadChatBytes, type ChatPerson, type ChatSummary } from './api';
import { ChatAvatar, ChatRoomAvatar, PeoplePicker, useChatPeople } from './parts';

export function StartChat({ me, group, onClose, onRoom }: { me: string; group: boolean; onClose: () => void; onRoom: (id: string) => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const people = useChatPeople(me);
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [send, setSend] = useState('all');
  const [photo, setPhoto] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] });
    if (r.canceled) return;
    const ctx = ImageManipulator.manipulate(r.assets[0].uri); ctx.resize({ width: 512 });
    setPhoto((await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: 0.8 })).uri);
  };
  const create = async () => {
    if (!picked.length || busy) return;
    setBusy(true); setError('');
    try {
      let path: string | null = null;
      if (group && photo) { path = `${me}/${randomUUID()}`; await uploadChatBytes('chat-photos', path, await new File(photo).bytes(), 'image/webp'); }
      const room = group ? await chatGroup(title, picked, send, path) : await chatDirect(picked[0]);
      onClose(); onRoom(room);
    } catch (e) { setError(chatError(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={onClose} title={t(group ? 'New group' : 'New chat')}
      footer={group ? <Button icon="plus" title={t('Create group')} style={{ flex: 1 }} disabled={busy || !picked.length || !title.trim()} onPress={() => void create()} /> : undefined}>
      {group ? <>
        <Pressable onPress={() => void pickPhoto()} style={{ alignSelf: 'center', width: 84, height: 84, borderRadius: 42, backgroundColor: c.blueSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: '100%' }} /> : <Icon name="image-plus" size={28} color={c.blue} />}
        </Pressable>
        <Field label={t('Group name')} required value={title} onChangeText={setTitle} maxLength={100} />
        <Picker label={t('Who can send')} value={send} onChange={setSend} options={[{ value: 'all', label: t('All members') }, { value: 'admins', label: t('Admins only') }]} />
      </> : null}
      <PeoplePicker people={people} ids={picked} single={!group} onChange={(ids) => { setPicked(ids); if (!group && ids.length) { setPicked(ids); void (async () => { setBusy(true); try { const room = await chatDirect(ids[0]); onClose(); onRoom(room); } catch (e) { setError(chatError(e)); } finally { setBusy(false); } })(); } }} />
      {error ? <Note tone="red" icon="circle-alert">{t(error)}</Note> : null}
    </Sheet>
  );
}

/** Chat details: group settings and members, or the other person's chat settings. */
export function ChatRoomInfo({ room, me }: { room: ChatSummary; me: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const command = useCommand();
  const people = useChatPeople(me);
  const [adding, setAdding] = useState<string[]>();
  const [leave, setLeave] = useState(false);
  const [busy, setBusy] = useState(false);
  const [manage, setManage] = useState<string>();
  const admin = room.membership.role === 'admin';
  const editing = admin || room.edit_policy === 'all';
  const other = room.roster.find((p) => p.user_id !== me);
  const group = room.kind === 'group';
  const [form, setForm] = useState({ title: room.title ?? '', description: room.description ?? '', send_policy: room.send_policy, edit_policy: room.edit_policy, add_policy: room.add_policy });
  async function update(action: string, value: Record<string, unknown> = {}) {
    setBusy(true);
    try { await chatUpdate(room.id, action, value); return true; } catch (e) { toast(t(chatError(e))); return false; } finally { setBusy(false); }
  }
  async function meeting() {
    setBusy(true);
    try {
      const saved = (await command.mutateAsync({ action: 'create_meeting', payload: { kind: 'staff', title: t(chatTitle(room, me)), starts_at: new Date(Date.now() + 60_000).toISOString(), duration_minutes: 30, invitees: room.roster.filter((m) => m.user_id !== me).map((m) => m.user_id) } })) as { id?: string };
      if (saved?.id) router.push(`/meetings/${saved.id}` as Href);
    } catch (e) { toast(t(chatError(e))); } finally { setBusy(false); }
  }
  return (
    <View style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <ChatRoomAvatar room={room} me={me} size={84} />
        <Txt v="h2" center>{t(chatTitle(room, me))}</Txt>
        {room.description ? <Txt v="small" center color={c.inkMuted}>{room.description}</Txt> : null}
        {room.kind === 'direct' && other ? <Button kind="soft" icon="user-round" title={t('Open profile')} onPress={() => router.push(`/people/${other.user_id}` as Href)} /> : null}
      </View>
      {room.kind === 'direct' && other ? <PersonChatSettings me={me} person={other} room={room} /> : <>
        <Button kind="soft" icon="video" title={t('Start a meeting')} disabled={busy} onPress={() => void meeting()} />
        {group && editing ? <>
          <Field label={t('Group name')} required value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} maxLength={100} />
          <Field label={t('Description')} multiline value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} maxLength={500} />
          {admin ? ([['send_policy', 'Who can send'], ['edit_policy', 'Who can edit'], ['add_policy', 'Who can add members']] as const).map(([k, l]) => (
            <Picker key={k} label={t(l)} value={form[k] as string} onChange={(v) => setForm({ ...form, [k]: v })} options={[{ value: 'all', label: t('All members') }, { value: 'admins', label: t('Admins only') }]} />
          )) : null}
          <Button title={t('Save')} disabled={busy || !form.title.trim()} onPress={() => void update('group_settings', form)} />
        </> : null}
        {editing ? <Picker label={t('Disappearing messages')} value={String(room.disappearing_seconds ?? '')} onChange={(v) => void update('disappearing', { seconds: Number(v) || null })} options={timerChoices.map(([v, l]) => ({ value: v, label: t(l) }))} /> : null}
        <Section title={`${t('Group members')} · ${room.roster.length}`} />
        {room.roster.map((p) => (
          <HRow key={p.user_id} gap={10}>
            <Pressable onPress={() => router.push(`/people/${p.user_id}` as Href)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <ChatAvatar person={p} size={40} />
              <View style={{ flex: 1 }}><Txt v="body">{p.full_name}</Txt><Txt v="xs" color={c.inkMuted}>{t(p.role === 'admin' ? 'Group admin' : 'Group member')}</Txt></View>
            </Pressable>
            {group && admin && p.user_id !== me ? <Pressable hitSlop={8} onPress={() => setManage(p.user_id)}><Icon name="ellipsis-vertical" size={20} color={c.inkMuted} /></Pressable> : null}
          </HRow>
        ))}
        {group && (admin || room.add_policy === 'all') ? <Button kind="soft" icon="plus" title={t('Add members')} onPress={() => setAdding([])} /> : null}
        {group ? <Button kind="ghost" icon="log-out" title={t('Leave group')} onPress={() => setLeave(true)} /> : null}
      </>}
      <Sheet visible={!!adding} onClose={() => setAdding(undefined)} title={t('Add members')}
        footer={<Button title={t('Add members')} style={{ flex: 1 }} disabled={!adding?.length || busy} onPress={async () => {
          setBusy(true);
          try { for (const id of adding ?? []) await chatUpdate(room.id, 'add', { id }); setAdding(undefined); } catch (e) { toast(t(chatError(e))); } finally { setBusy(false); }
        }} />}>
        {adding ? <PeoplePicker people={people.filter((p) => !room.roster.some((m) => m.user_id === p.user_id))} ids={adding} onChange={setAdding} /> : null}
      </Sheet>
      <Popup visible={!!manage} onClose={() => setManage(undefined)}>
        {(() => { const p = room.roster.find((x) => x.user_id === manage); if (!p) return null; return <>
          <Txt v="h3">{p.full_name}</Txt>
          <Button kind="ghost" title={t(p.role === 'admin' ? 'Make member' : 'Make admin')} onPress={() => { setManage(undefined); void update('role', { id: p.user_id, role: p.role === 'admin' ? 'member' : 'admin' }); }} />
          <Button kind="ghost" icon="user-minus" title={t('Remove member')} onPress={() => { setManage(undefined); void update('remove', { id: p.user_id }); }} />
        </>; })()}
      </Popup>
      <Popup visible={leave} onClose={() => setLeave(false)}>
        <Txt v="h2">{t('Leave this group?')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setLeave(false)} /><Button title={t('Leave group')} style={{ flex: 1 }} disabled={busy} onPress={async () => { if (await update('leave')) router.navigate('/(tabs)/chats' as Href); }} /></HRow>
      </Popup>
    </View>
  );
}

export function PersonChatSettings({ me, person, room }: { me: string; person: ChatPerson; room?: ChatSummary }) {
  const { t } = useTranslation();
  const privacy = useQuery({ queryKey: ['hug-chat', me, 'privacy'], queryFn: () => chatPrivacy(me) });
  const rooms = useQuery({ queryKey: ['hug-chat', me, 'rooms'], enabled: !room, queryFn: () => chatSummaries(me) });
  const [block, setBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const direct = room ?? rooms.data?.find((x) => x.kind === 'direct' && [x.direct_first, x.direct_second].includes(person.user_id));
  const blocked = !!privacy.data?.blocks.includes(person.user_id);
  const mutedStory = !!privacy.data?.mutes.includes(person.user_id);
  const excluded = !!privacy.data?.settings.story_except.includes(person.user_id);
  const muted = !!direct?.membership.muted_until && Date.parse(direct.membership.muted_until) > Date.now();
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); await privacy.refetch(); } catch (e) { toast(t(chatError(e))); } finally { setBusy(false); } };
  const update = async (action: string, args: Record<string, unknown>) => { const id = direct?.id ?? (await chatDirect(person.user_id)); await chatUpdate(id, action, args); };
  return (
    <View style={{ gap: 4 }}>
      {muted ? <Button kind="ghost" icon="bell" title={t('Unmute chat')} disabled={busy} onPress={() => void act(() => update('personal', { muted_until: null }))} />
        : ([['Mute for 8 hours', 8], ['Mute for 1 week', 168], ['Mute always', 0]] as const).map(([l, h]) => <Button key={l} kind="ghost" icon="bell-off" title={t(l)} disabled={busy} onPress={() => void act(() => update('personal', { muted_until: h ? new Date(Date.now() + h * 3_600_000).toISOString() : '9999-12-31T00:00:00Z' }))} />)}
      <Button kind="ghost" icon="eye-off" title={t(excluded ? 'Show my stories to this person' : 'Hide my stories from this person')} disabled={busy} onPress={() => void act(() => chatPersonal(person.user_id, 'exclude_story', !excluded))} />
      <Button kind="ghost" icon="volume-x" title={t(mutedStory ? "Unmute this person's stories" : "Mute this person's stories")} disabled={busy} onPress={() => void act(() => chatPersonal(person.user_id, 'mute_story', !mutedStory))} />
      <Picker label={t('Disappearing messages')} value={String(direct?.disappearing_seconds ?? '')} onChange={(v) => void act(() => update('disappearing', { seconds: Number(v) || null }))} options={timerChoices.map(([v, l]) => ({ value: v, label: t(l) }))} />
      <Button kind="ghost" icon="archive" title={t(direct?.membership.archived ? 'Unarchive chat' : 'Archive chat')} disabled={busy} onPress={() => void act(() => update('personal', { archived: !direct?.membership.archived }))} />
      <Button kind="ghost" icon="ban" title={t(blocked ? 'Unblock colleague' : 'Block colleague')} disabled={busy} onPress={() => (blocked ? void act(() => chatPersonal(person.user_id, 'block', false)) : setBlock(true))} />
      <Popup visible={block} onClose={() => setBlock(false)}>
        <Txt v="h2">{t('Block this colleague?')}</Txt>
        <Txt v="body">{t('They will not be able to message you or see your stories.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setBlock(false)} /><Button icon="ban" title={t('Block colleague')} style={{ flex: 1 }} onPress={() => { setBlock(false); void act(() => chatPersonal(person.user_id, 'block', true)); }} /></HRow>
      </Popup>
    </View>
  );
}
