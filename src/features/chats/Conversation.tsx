import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { dirStyle } from '../../ui/textDir';
import { AppState, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Icon, Row as HRow, Txt } from '../../ui/primitives';
import { afterModal, Popup, Sheet, toast } from '../../ui/Overlays';
import { Button } from '../../ui/primitives';
import { chatError, chatHistory, chatMark, chatMessageAction, chatPrivacy, chatTitle, chatUpdate, maxChatMedia, sendChatDraft, stillLive, sweepStories, type ChatMessage, type ChatReaction, type ChatRoster, type ChatSummary, type Prepared, type SendDraft } from './api';
import { decryptChatMessage, type ChatMedia, type ChatPayload, type ChatPrivateKey } from './crypto';
import { useRoomActivity } from './live';
import { ChatAvatar, ChatRoomAvatar, MessageMedia } from './parts';
import { emojiOf, MessageSheet, REACTIONS, type MenuItem } from './reactions';
import { CallButtons } from '../calls/CallButtons';
import { CallLogRow, callsBetween, useChatCalls } from '../calls/CallLog';

type Open = { row: ChatMessage; payload?: ChatPayload };
type Queued = { draft: SendDraft; error?: string; busy: boolean };
const drafts = new Map<string, string>();
const dateKey = (v: string) => new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(v));
const preview = (m: Open, fallback: string) => m.payload?.text?.slice(0, 220) || m.payload?.reply_preview || fallback;
const timeLabel = (iso: string, lang: string) => new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(iso));

export function Conversation({ me, room, rooms, identity, storyReply, ring }: { me: string; room: ChatSummary; rooms: ChatSummary[]; identity: ChatPrivateKey; storyReply?: ChatPayload; ring?: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const cache = useQueryClient();
  const key = `${me}:${room.id}`;
  const [text, setText] = useState(() => storyReply?.text ?? drafts.get(key) ?? '');
  const [story, setStory] = useState<ChatPayload | undefined>(storyReply);
  const [reply, setReply] = useState<Open>();
  const [edit, setEdit] = useState<Open>();
  const [menu, setMenu] = useState<Open>();
  const [forward, setForward] = useState<Open>();
  const [find, setFind] = useState(false);
  const [search, setSearch] = useState('');
  const [queued, setQueued] = useState<Queued[]>([]);
  const decrypted = useRef(new Map<string, { identity: ChatPrivateKey; revision: string; value: Promise<ChatPayload> }>());
  const [opened, setOpened] = useState<Open[]>([]);
  const [attach, setAttach] = useState(false);
  const [progress, setProgress] = useState<number>();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const list = useRef<FlatList<Open>>(null);
  const privacy = useQuery({ queryKey: ['hug-chat', me, 'privacy'], queryFn: () => chatPrivacy(me) });
  const query = useInfiniteQuery({
    queryKey: ['hug-chat', me, 'messages', room.id], initialPageParam: undefined as ChatMessage | undefined,
    queryFn: ({ pageParam }) => chatHistory(me, room.id, pageParam), getNextPageParam: (p) => (p.rows.length === 35 ? p.rows.at(-1) : undefined), refetchInterval: 30_000,
  });
  const roster = room.roster;
  const calls = useChatCalls(me, room.id);
  const activity = useRoomActivity(room, me, !!privacy.data && privacy.data.settings.last_seen !== 'nobody', () => void cache.invalidateQueries({ queryKey: ['hug-chat', me, 'rooms'] }));
  const rows = useMemo(() => Array.from(new Map((query.data?.pages.flatMap((p) => p.rows) ?? []).map((m) => [m.id, m])).values()).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)), [query.data]);
  const wraps = useMemo(() => Object.assign({}, ...(query.data?.pages.map((p) => p.keys) ?? [])) as Record<string, string>, [query.data]);
  const reactions = useMemo(() => query.data?.pages.flatMap((p) => p.reactions) ?? [], [query.data]);
  const live = opened.filter(({ row }) => stillLive(row));
  const peer = roster.find((p) => p.user_id !== me);
  const blocked = room.kind === 'direct' && !!peer && !!privacy.data?.blocks.includes(peer.user_id);
  const maySend = !blocked && (room.send_policy === 'all' || room.membership.role === 'admin');
  const actor = activity.activity.find((e) => e.mode === 'recording') ?? activity.activity[0];
  useEffect(() => { sweepStories(room.id); }, [room.id]);
  useEffect(() => { drafts.set(key, text); }, [text, key]);
  useEffect(() => {
    let current = true;
    const memo = decrypted.current;
    const ids = new Set(rows.map((row) => row.id));
    for (const id of memo.keys()) if (!ids.has(id)) memo.delete(id);
    void Promise.all(rows.map(async (row): Promise<Open> => {
      const w = wraps[row.id];
      if (!row.ciphertext || !row.iv || !row.ephemeral_public_key || !w) return { row };
      const revision = JSON.stringify([me, row.ciphertext, row.iv, row.ephemeral_public_key, w]);
      let entry = memo.get(row.id);
      if (!entry || entry.identity !== identity || entry.revision !== revision) {
        const value = decryptChatMessage(row.id, { ciphertext: row.ciphertext, iv: row.iv, ephemeral_public_key: row.ephemeral_public_key }, me, w, identity);
        entry = { identity, revision, value };
        memo.set(row.id, entry);
      }
      try { return { row, payload: await entry.value }; }
      catch { if (memo.get(row.id) === entry) memo.delete(row.id); return { row }; }
    })).then((m) => { if (current) setOpened(m); });
    return () => { current = false; };
  }, [rows, wraps, me, identity]);
  const newest = live.at(-1)?.row.id;
  useEffect(() => {
    if (!newest) return;
    const mark = () => void chatMark(room.id, newest, AppState.currentState === 'active').then(() => { activity.receipt(); void cache.invalidateQueries({ queryKey: ['hug-chat', me, 'unread'] }); }).catch(() => {});
    mark();
    const sub = AppState.addEventListener('change', mark);
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest, room.id]);

  async function submit(item: Queued) {
    if (!maySend) return;
    setQueued((o) => o.map((x) => (x.draft.id === item.draft.id ? { ...x, busy: true, error: undefined } : x)));
    try {
      if (item.draft.attachments?.length) setProgress(0);
      await sendChatDraft(me, item.draft, (n) => setProgress(n));
      setQueued((o) => o.filter((x) => x.draft.id !== item.draft.id));
      void cache.invalidateQueries({ queryKey: ['hug-chat', me, 'messages', room.id] });
    } catch (e) {
      setQueued((o) => o.map((x) => (x.draft.id === item.draft.id ? { ...x, busy: false, error: chatError(e) } : x)));
    } finally { setProgress(undefined); }
  }
  function enqueue(kind: string, attachments?: Prepared[]) {
    if (!maySend) return;
    const value = text.trim();
    if (!value && !attachments?.length) return;
    const mentions = roster.filter((m) => value.includes('@' + m.full_name)).map((m) => m.user_id);
    const draft: SendDraft = {
      id: edit?.row.id ?? randomUUID(), room: room.id, kind: edit ? 'text' : kind, edit: !!edit, reply: edit?.row.reply_to ?? reply?.row.id ?? undefined, attachments,
      payload: { ...(edit?.payload ?? story), text: value || undefined, ...(reply ? { reply_preview: preview(reply, t('Open media')) } : {}), mentions: mentions.length ? mentions : undefined },
    };
    const item: Queued = { draft, busy: true };
    setQueued((o) => [...o, item]);
    setText(''); setReply(undefined); setEdit(undefined); setStory(undefined); activity.sync('idle');
    void submit(item);
    setTimeout(() => list.current?.scrollToOffset({ offset: 0, animated: true }), 50);
  }
  const react = (m: ChatMessage, r: string) => void chatMessageAction(m.id, 'react', r).catch((e) => toast(t(chatError(e))));
  const replyTo = (m: Open) => { setEdit(undefined); setStory(undefined); setReply(m); input.current?.focus(); };
  async function action(m: Open, cmd: string) {
    try {
      if (cmd === 'reply') replyTo(m);
      else if (cmd === 'copy' && m.payload?.text) { await Clipboard.setStringAsync(m.payload.text); toast(t('Copied')); }
      else if (cmd === 'edit') { setReply(undefined); setStory(undefined); setEdit(m); setText(m.payload?.text ?? ''); input.current?.focus(); }
      else if (cmd === 'forward') setForward(m);
      else if (cmd === 'pin') await chatUpdate(room.id, 'pin_message', { id: room.pinned_message_id === m.row.id ? null : m.row.id });
      else if (cmd === 'hide' || cmd === 'delete') await chatMessageAction(m.row.id, cmd);
    } catch (e) { toast(t(chatError(e))); }
  }
  async function pickImages(camera: boolean) {
    setAttach(false);
    await afterModal();
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images', 'videos'], quality: 1, allowsMultipleSelection: !camera, selectionLimit: 10 };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return;
    const assets = r.assets.slice(0, 10);
    const videos = assets.filter((a) => a.type === 'video');
    if (videos.length && assets.length > 1) { toast(t('Choose up to 10 photos at once.')); return; }
    if (videos.length) {
      const v = videos[0];
      if ((v.fileSize ?? 0) > maxChatMedia) { toast(t('Attachments must be 64 MB or smaller after compression.')); return; }
      enqueue('video', [{ uri: v.uri, mime: v.mimeType ?? 'video/mp4', name: v.fileName ?? 'video.mp4', width: v.width, height: v.height, duration: v.duration ? v.duration / 1000 : undefined }]);
      return;
    }
    const prepared: Prepared[] = [];
    for (const a of assets) {
      const scale = Math.min(1, 1600 / Math.max(a.width, a.height));
      const ctx = ImageManipulator.manipulate(a.uri);
      if (scale < 1) ctx.resize({ width: Math.round(a.width * scale), height: Math.round(a.height * scale) });
      const ref = await ctx.renderAsync();
      const img = await ref.saveAsync({ format: SaveFormat.WEBP, compress: 0.8 });
      const small = ImageManipulator.manipulate(a.uri); small.resize({ width: 36 });
      const th = await (await small.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: 0.2, base64: true });
      prepared.push({ uri: img.uri, mime: 'image/webp', name: (a.fileName ?? 'photo').replace(/\.[^.]+$/, '') + '.webp', width: img.width, height: img.height, thumb: th.base64 && th.base64.length < 2800 ? `data:image/webp;base64,${th.base64}` : undefined });
    }
    enqueue('image', prepared);
  }
  async function pickFile() {
    setAttach(false);
    await afterModal();
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (r.canceled) return;
    const a = r.assets[0];
    if ((a.size ?? 0) > maxChatMedia) { toast(t('Attachments must be 64 MB or smaller after compression.')); return; }
    enqueue(a.mimeType?.startsWith('video/') ? 'video' : 'file', [{ uri: a.uri, mime: a.mimeType ?? 'application/octet-stream', name: a.name }]);
  }

  const filtered = search.trim() ? live.filter(({ payload }) => `${payload?.text ?? ''} ${payload?.reply_preview ?? ''}`.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim())) : live;
  const data = [...filtered].reverse();
  const candidates = text.match(/(?:^|\s)@([^@\n]{0,45})$/)?.[1];
  const mentions = candidates !== undefined && room.kind !== 'direct' ? roster.filter((p) => p.user_id !== me && p.full_name.toLocaleLowerCase().includes(candidates.toLocaleLowerCase()) && p.full_name !== candidates).slice(0, 5) : [];
  const subtitle = actor ? t(actor.mode === 'recording' ? 'Recording a voice message…' : 'Typing…')
    : room.kind === 'direct' ? peer && (activity.online.includes(peer.user_id) || (peer.last_seen_at && Date.now() - Date.parse(peer.last_seen_at) < 35_000)) ? t('Online')
      : peer?.last_seen_at ? t('Last seen {{time}}', { time: new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(peer.last_seen_at)) })
        : t('Messages are encrypted from device to device.') : `${t('Group members')} · ${roster.length}`;
  const pinned = room.pinned_message_id ? live.find((m) => m.row.id === room.pinned_message_id) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ backgroundColor: c.hero, paddingTop: insets.top + 6, paddingBottom: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/chats' as Href))}><Icon name={i18n.dir() === 'rtl' ? 'arrow-right' : 'arrow-left'} size={24} color="#fff" /></Pressable>
        <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }} onPress={() => router.push(`/chats/${room.id}/info` as Href)}>
          <ChatRoomAvatar room={room} me={me} ring={ring} size={40} />
          <View style={{ flex: 1 }}>
            <Txt v="h3" color="#fff" lines={1}>{t(chatTitle(room, me))}</Txt>
            <Txt v="xs" color="rgba(255,255,255,0.85)" lines={1}>{subtitle}</Txt>
          </View>
        </Pressable>
        {room.kind !== 'announcement' && !blocked ? <CallButtons chatId={room.id} label={t(chatTitle(room, me))} /> : null}
        <Pressable hitSlop={8} onPress={() => { setFind(!find); setSearch(''); }}><Icon name="search" size={22} color="#fff" /></Pressable>
      </View>
      {find ? <View style={{ padding: 10, backgroundColor: c.card }}><TextInput autoFocus value={search} onChangeText={setSearch} placeholder={t('Search messages')} placeholderTextColor={c.inkFaint} style={{ height: 42, borderRadius: 12, backgroundColor: c.cardAlt, paddingHorizontal: 12, color: c.ink, fontFamily: font.medium, ...dirStyle(search) }} /></View> : null}
      {pinned ? (
        <Pressable onPress={() => { const i = data.findIndex((m) => m.row.id === pinned.row.id); if (i >= 0) list.current?.scrollToIndex({ index: i, viewPosition: 0.5 }); }} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10, backgroundColor: c.card, borderBottomWidth: 1, borderColor: c.line }}>
          <Icon name="pin" size={16} color={c.brand} /><Txt v="small" style={{ fontFamily: font.bold }}>{t('Pinned message')}</Txt><Txt v="small" lines={1} style={{ flex: 1 }}>{preview(pinned, t('Open media'))}</Txt>
        </Pressable>
      ) : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList ref={list} inverted data={data} keyExtractor={(m) => m.row.id} contentContainerStyle={{ padding: 10, gap: 4 }}
          onEndReached={() => { if (query.hasNextPage && !query.isFetching && !query.isError && !search) void query.fetchNextPage(); }} onEndReachedThreshold={0.3}
          onScrollToIndexFailed={() => {}}
          ListHeaderComponent={!search ? <View style={{ gap: 6 }}>{queued.map((q) => (
            <View key={q.draft.id} style={{ alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: c.brandSoft, borderRadius: 18, padding: 10, gap: 4 }}>
              <Txt v="body">{q.draft.payload.text || t(q.draft.kind === 'voice' ? 'Voice message' : 'Preparing attachment')}</Txt>
              {q.busy ? <Txt v="xs" color={c.inkMuted}>{progress !== undefined ? `${Math.round(progress * 100)}%` : t('Sending…')}</Txt> : null}
              {q.error ? <Txt v="xs" color={c.brand}>{t(q.error)}</Txt> : null}
              {!q.busy ? <HRow gap={8}><Button small kind="ghost" title={t('Try sending again')} onPress={() => void submit(q)} /><Button small kind="ghost" icon="x" title={t('Cancel')} onPress={() => setQueued((o) => o.filter((x) => x.draft.id !== q.draft.id))} /></HRow> : null}
            </View>
          ))}</View> : undefined}
          ListFooterComponent={<View style={{ alignItems: 'center', padding: 12, gap: 6 }}>
            {query.isError && <><Txt>{t('Something went wrong')}</Txt><Button title={t('Retry')} onPress={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())} /></>}
            {query.isPending && <Txt>{t('Loading')}</Txt>}
            {query.isFetchingNextPage ? <Txt v="xs" color={c.inkMuted}>{t('Loading')}</Txt> : null}
            {!query.hasNextPage ? <HRow gap={6}><Icon name="lock-keyhole" size={14} color={c.inkMuted} /><Txt v="xs" color={c.inkMuted} center>{t('Messages are encrypted from device to device.')}</Txt></HRow> : null}
          </View>}
          ListEmptyComponent={query.isSuccess && !rows.length && calls.length && !search ? <View>{callsBetween(calls, null, null).map((x) => <CallLogRow key={x.id} call={x} me={me} label={t(chatTitle(room, me))} />)}</View> : query.isSuccess && (!rows.length || opened.length) ? <Txt v="small" center color={c.inkMuted} style={{ padding: 30 }}>{t(search ? 'No matching messages' : 'No messages yet')}</Txt> : undefined}
          renderItem={({ item, index }) => {
            const older = data[index + 1];
            const newer = index > 0 ? data[index - 1] : undefined;
            const showDate = !older || dateKey(older.row.created_at) !== dateKey(item.row.created_at);
            // Calls sit between the messages by time: those before the oldest loaded message, and those after this one.
            const before = !older && !query.hasNextPage && !search ? callsBetween(calls, null, item.row.created_at) : [];
            const after = search ? [] : callsBetween(calls, item.row.created_at, newer?.row.created_at ?? null);
            const label = t(chatTitle(room, me));
            return (
              <View>
                {before.map((x) => <CallLogRow key={x.id} call={x} me={me} label={label} />)}
                {showDate ? <View style={{ alignItems: 'center', marginVertical: 8 }}><Text style={{ fontFamily: font.bold, fontSize: 12, color: c.inkMuted, backgroundColor: c.card, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden' }}>{dateKey(item.row.created_at) === dateKey(new Date().toISOString()) ? t('Today') : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long', timeZone: 'Africa/Cairo' }).format(new Date(item.row.created_at))}</Text></View> : null}
                <Bubble m={item} me={me} sender={roster.find((p) => p.user_id === item.row.sender_id)} group={room.kind !== 'direct'} roster={roster}
                  reactions={reactions.filter((r) => r.message_id === item.row.id)} onMenu={() => { void Haptics.selectionAsync(); setMenu(item); }} onReply={() => replyTo(item)} onReact={(r) => react(item.row, r)}
                  onJump={(id) => { const i = data.findIndex((m) => m.row.id === id); if (i >= 0) list.current?.scrollToIndex({ index: i, viewPosition: 0.5 }); }} />
                {after.map((x) => <CallLogRow key={x.id} call={x} me={me} label={label} />)}
              </View>
            );
          }} />
        {maySend ? (
          <View style={{ backgroundColor: c.card, paddingBottom: insets.bottom + 6, paddingTop: 6, paddingHorizontal: 8, gap: 6, borderTopWidth: 1, borderColor: c.line }}>
            {reply || edit || story ? (
              <HRow gap={8} style={{ backgroundColor: c.cardAlt, borderRadius: 12, padding: 8, borderStartWidth: 3, borderColor: c.brand }}>
                <View style={{ flex: 1 }}><Txt v="xs" color={c.brand} style={{ fontFamily: font.bold }}>{t(edit ? 'Edit' : story ? 'Story reply' : 'Reply')}</Txt><Txt v="small" lines={1}>{edit?.payload?.text || story?.reply_preview || (reply && preview(reply, t('Open media')))}</Txt></View>
                <Pressable hitSlop={8} onPress={() => { setReply(undefined); setEdit(undefined); setStory(undefined); if (edit) setText(''); }}><Icon name="x" size={18} color={c.inkMuted} /></Pressable>
              </HRow>
            ) : null}
            {mentions.length ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>{mentions.map((p) => <Pressable key={p.user_id} onPress={() => setText(text.slice(0, text.lastIndexOf('@')) + '@' + p.full_name + ' ')} style={{ backgroundColor: c.blueSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 }}><Txt v="small" color={c.blue}>{p.full_name}</Txt></Pressable>)}</HRow> : null}
            <Composer text={text} setText={(v) => { setText(v); if (v.trim()) activity.sync('typing'); }} input={input} onSend={() => enqueue(story ? 'story_reply' : 'text')}
              onAttach={() => setAttach(true)} canAttach={!edit} onVoice={(p) => enqueue('voice', [p])} onRecording={(on) => activity.sync(on ? 'recording' : 'idle')} />
          </View>
        ) : (
          <HRow gap={8} style={{ justifyContent: 'center', padding: 14, paddingBottom: insets.bottom + 14, backgroundColor: c.card }}>
            <Icon name="lock-keyhole" size={16} color={c.inkMuted} /><Txt v="small" color={c.inkMuted}>{t(blocked ? 'Messaging is unavailable.' : 'Message sending is limited to group admins.')}</Txt>
          </HRow>
        )}
      </KeyboardAvoidingView>

      <Sheet visible={attach} onClose={() => setAttach(false)} title={t('Attach files')}>
        <Button kind="soft" icon="image" title={t('chat.gallery')} onPress={() => void pickImages(false)} />
        <Button kind="soft" icon="camera" title={t('merchants.camera')} onPress={() => void pickImages(true)} />
        <Button kind="soft" icon="file-text" title={t('chat.file')} onPress={() => void pickFile()} />
      </Sheet>
      {menu ? (() => {
        const own = menu.row.sender_id === me;
        const live = !menu.row.deleted_at;
        const age = Date.now() - Date.parse(menu.row.created_at);
        const pinned = room.pinned_message_id === menu.row.id;
        const canPin = room.kind === 'direct' || room.edit_policy === 'all' || room.membership.role === 'admin';
        const items: MenuItem[] = ([
          [live, 'reply', 'Reply', 'corner-up-left'], [live && !!menu.payload, 'forward', 'Forward', 'forward'], [live && !!menu.payload?.text, 'copy', 'Copy', 'copy'],
          [live && own && !!menu.payload && menu.row.kind === 'text' && age < 900_000, 'edit', 'Edit', 'pencil'], [live && canPin, 'pin', pinned ? 'Unpin message' : 'Pin message', pinned ? 'pin-off' : 'pin'],
          [true, 'hide', 'Delete for me', 'trash'], [live && own && age < 3_600_000, 'delete', 'Delete for everyone', 'trash-2'],
        ] as const).filter(([show]) => show).map(([, id, label, icon]) => ({ id, label, icon, danger: id === 'delete' || id === 'hide' }));
        return (
          <MessageSheet own={own} items={items} canReact={live} mine={reactions.filter((r) => r.message_id === menu.row.id && r.user_id === me).map((r) => r.reaction)}
            preview={<Bubble m={menu} me={me} sender={roster.find((p) => p.user_id === menu.row.sender_id)} group={room.kind !== 'direct'} roster={roster} reactions={[]} onMenu={() => {}} onReply={() => {}} onReact={() => {}} onJump={() => {}} />}
            onClose={() => setMenu(undefined)} onAction={(cmd) => void action(menu, cmd)} onReact={(r) => react(menu.row, r)} />
        );
      })() : null}
      <Sheet visible={!!forward} onClose={() => setForward(undefined)} title={t('Forward')}>
        {forward ? rooms.filter((x) => x.id !== room.id && (x.send_policy === 'all' || x.membership.role === 'admin')).map((x) => (
          <Pressable key={x.id} onPress={async () => {
            try {
              const { media, reply_preview: _r, story: _s, ...payload } = forward.payload ?? {};
              await sendChatDraft(me, { room: x.id, id: randomUUID(), payload, kind: forward.row.kind === 'story_reply' ? 'text' : forward.row.kind, sourceMedia: media ? (Array.isArray(media) ? media : [media]) as ChatMedia[] : undefined, forwarded: true });
              setForward(undefined); toast(t('chat.forwarded'));
            } catch (e) { toast(t(chatError(e))); }
          }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 }}>
            <ChatRoomAvatar room={x} me={me} size={40} /><Txt v="body" style={{ flex: 1 }}>{t(chatTitle(x, me))}</Txt><Icon name="send" size={18} color={c.blue} />
          </Pressable>
        )) : null}
      </Sheet>
    </View>
  );
}

function Bubble({ m, me, sender, group, roster, reactions, onMenu, onReply, onReact, onJump }: {
  m: Open; me: string; sender?: ChatRoster; group: boolean; roster: ChatRoster[]; reactions: ChatReaction[];
  onMenu: () => void; onReply: () => void; onReact: (r: string) => void; onJump: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const { row: message, payload } = m;
  const own = message.sender_id === me;
  const x = useSharedValue(0);
  const rtl = i18n.dir() === 'rtl';
  const canAct = message.kind !== 'system' && !message.deleted_at;
  const swipe = Gesture.Pan().enabled(canAct).activeOffsetX(rtl ? [-500, 15] : [-15, 500]).failOffsetY([-12, 12])
    .onUpdate((e) => { x.value = rtl ? Math.min(70, Math.max(0, e.translationX)) : Math.max(-70, Math.min(0, e.translationX)); })
    .onEnd(() => { if (Math.abs(x.value) > 50) runOnJS(onReply)(); x.value = withTiming(0); });
  const press = Gesture.LongPress().enabled(message.kind !== 'system').minDuration(420).onStart(() => runOnJS(onMenu)());
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  if (message.kind === 'system') {
    return <Txt v="xs" center color={c.inkMuted} style={{ marginVertical: 6 }}>{t(message.system_event === 'left' ? '{{name}} left the group' : own ? 'You joined the group' : '{{name}} joined the group', { name: sender?.full_name || t('Group member') })}</Txt>;
  }
  const read = roster.some((r) => r.user_id !== me && r.last_read_at && Date.parse(r.last_read_at) >= Date.parse(message.created_at));
  const delivered = read || roster.some((r) => r.user_id !== me && r.last_delivered_at && Date.parse(r.last_delivered_at) >= Date.parse(message.created_at));
  const fg = own ? '#fff' : c.ink;
  const sub = own ? 'rgba(255,255,255,0.8)' : c.inkMuted;
  const shades = ['#1D4ED8', '#15803D', '#B45309', '#6D28D9'];
  const shade = shades[Array.from(message.sender_id).reduce((n, ch) => n + ch.charCodeAt(0), 0) % 4];
  const parts = (payload?.text ?? '').split(/(https?:\/\/[^\s<>]+)/g);
  return (
    <View style={{ alignSelf: own ? 'flex-end' : 'flex-start', maxWidth: '86%', marginVertical: 2, marginBottom: reactions.length ? 8 : 2 }}>
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
      {group && !own ? <ChatAvatar person={sender} size={28} story={message.sender_id} /> : null}
      <GestureDetector gesture={Gesture.Exclusive(press, swipe)}>
        <Animated.View style={[{ backgroundColor: own ? c.hero : c.card, borderRadius: 18, borderBottomEndRadius: own ? 6 : 18, borderBottomStartRadius: own ? 18 : 6, padding: 10, gap: 4, flexShrink: 1 }, style]}>
          {group && !own ? <Txt v="xs" color={shade} style={{ fontFamily: font.bold }}>{sender?.full_name || t('Group member')}</Txt> : null}
          {message.deleted_at ? <Txt v="small" color={sub}>{t('This message was deleted')}</Txt> : !payload ? <Txt v="small" color={sub}>{t('Encrypted message could not be opened')}</Txt> : <>
            {message.forwarded ? <HRow gap={4}><Icon name="forward" size={12} color={sub} /><Txt v="xs" color={sub}>{t('Forwarded')}</Txt></HRow> : null}
            {payload.reply_preview || payload.story ? (
              <Pressable disabled={!message.reply_to} onPress={() => message.reply_to && onJump(message.reply_to)} style={{ borderStartWidth: 3, borderColor: own ? '#fff' : c.brand, backgroundColor: own ? 'rgba(255,255,255,0.15)' : c.cardAlt, borderRadius: 8, padding: 6 }}>
                <Txt v="xs" color={own ? '#fff' : c.brand} style={{ fontFamily: font.bold }}>{t(payload.story ? 'Story reply' : 'Reply')}</Txt>
                <Txt v="xs" color={fg} lines={2} style={dirStyle(payload.reply_preview)}>{payload.reply_preview}</Txt>
              </Pressable>
            ) : null}
            {payload.media ? <MessageMedia media={payload.media} voice={message.kind === 'voice'} own={own} /> : null}
            {payload.text ? <Text selectable style={{ fontFamily: font.medium, fontSize: 15, lineHeight: 22, color: fg, ...dirStyle(payload.text) }}>
              {parts.map((p, i) => (/^https?:\/\//i.test(p) ? <Text key={i} style={{ textDecorationLine: 'underline', color: own ? '#fff' : c.blue }} onPress={() => void Linking.openURL(p)}>{p}</Text> : p))}
            </Text> : null}
          </>}
          <HRow gap={4} style={{ alignSelf: 'flex-end' }}>
            {message.edited_at ? <Txt v="xs" color={sub}>{t('Edited')}</Txt> : null}
            <Txt v="xs" color={sub}>{timeLabel(message.created_at, i18n.language)}</Txt>
            {own && !message.deleted_at ? <Icon name={delivered ? 'check-check' : 'check'} size={14} color={read ? '#7DD3FC' : sub} /> : null}
          </HRow>
        </Animated.View>
      </GestureDetector>
    </View>
      {reactions.length ? (
        <View style={{ flexDirection: 'row', gap: 4, marginTop: -8, alignSelf: own ? 'flex-end' : 'flex-start', marginHorizontal: group && !own ? 44 : 10 }}>
          {REACTIONS.map((r) => {
            const n = reactions.filter((x) => x.reaction === r.key);
            if (!n.length) return null;
            const mineOn = n.some((x) => x.user_id === me);
            return (
              <Pressable key={r.key} onPress={() => onReact(r.key)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 12, backgroundColor: mineOn ? c.brandSoft : c.card, borderWidth: 1.5, borderColor: c.surface }}>
                <Text style={{ fontSize: 14 }}>{emojiOf(r.key)}</Text>
                {n.length > 1 ? <Txt v="xs" color={c.inkMuted} style={{ fontFamily: font.bold }}>{n.length}</Txt> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** Text field, send button and hold-free voice recorder (tap to record, tap to send). */
function Composer({ text, setText, input, onSend, onAttach, canAttach, onVoice, onRecording }: {
  text: string; setText: (v: string) => void; input: React.RefObject<ComponentRef<typeof TextInput> | null>; onSend: () => void; onAttach: () => void; canAttach: boolean; onVoice: (p: Prepared) => void; onRecording: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const state = useAudioRecorderState(recorder, 100);
  const levels = useRef<number[]>([]);
  const [rec, setRec] = useState(false);
  useEffect(() => { if (rec && state.metering !== undefined) levels.current.push(Math.max(0, Math.min(1, (state.metering + 60) / 60))); }, [state.durationMillis]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (rec && (state.durationMillis ?? 0) >= 15 * 60_000) void stop(true); }, [state.durationMillis]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!rec) return; onRecording(true); const id = setInterval(() => onRecording(true), 2000); return () => { clearInterval(id); onRecording(false); }; }, [rec]); // eslint-disable-line react-hooks/exhaustive-deps
  async function start() {
    const p = await requestRecordingPermissionsAsync();
    if (!p.granted) { toast(t('merchants.micDenied')); return; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    levels.current = [];
    recorder.record(); setRec(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }
  async function stop(send: boolean) {
    const secs = (state.durationMillis ?? 0) / 1000;
    await recorder.stop(); setRec(false);
    await setAudioModeAsync({ allowsRecording: false });
    if (!send || !recorder.uri || secs < 0.6) return;
    const v = levels.current;
    const peaks = Array.from({ length: 64 }, (_, i) => { const s = Math.floor((i * v.length) / 64); const e = Math.max(s + 1, Math.ceil(((i + 1) * v.length) / 64)); return Math.round(Math.max(0, ...v.slice(s, e)) * 100) / 100; });
    onVoice({ uri: recorder.uri, mime: 'audio/mp4', name: 'voice.m4a', duration: Math.round(secs * 10) / 10, peaks });
  }
  if (rec) {
    const s = (state.durationMillis ?? 0) / 1000;
    return (
      <Animated.View entering={FadeIn.duration(160)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }}>
        <Pressable onPress={() => void stop(false)} hitSlop={6} style={{ padding: 10 }}><Icon name="trash" size={22} color={c.brand} /></Pressable>
        <RecordingDot color={c.brand} />
        <Txt v="bodyBold" style={{ minWidth: 44, fontVariant: ['tabular-nums'] }}>{`${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`}</Txt>
        <LiveWave levels={levels.current} color={c.brand} />
        <Pressable onPress={() => void stop(true)} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.hero, alignItems: 'center', justifyContent: 'center' }}><Icon name="send" size={20} color="#fff" /></Pressable>
      </Animated.View>
    );
  }
  return (
    <HRow gap={6} style={{ alignItems: 'flex-end' }}>
      <Pressable disabled={!canAttach} onPress={onAttach} style={{ padding: 10, opacity: canAttach ? 1 : 0.4 }}><Icon name="paperclip" size={22} color={c.inkMuted} /></Pressable>
      <TextInput ref={input} value={text} onChangeText={setText} placeholder={t('Type a message')} placeholderTextColor={c.inkFaint} multiline maxLength={4000}
        style={{ flex: 1, minHeight: 44, maxHeight: 130, borderRadius: 22, backgroundColor: c.cardAlt, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, color: c.ink, fontFamily: font.medium, fontSize: 15, ...dirStyle(text) }} />
      {text.trim() ? (
        <Pressable onPress={onSend} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.hero, alignItems: 'center', justifyContent: 'center' }}><Icon name="send" size={20} color="#fff" /></Pressable>
      ) : (
        <Pressable onPress={() => void start()} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.hero, alignItems: 'center', justifyContent: 'center' }}><Icon name="mic" size={21} color="#fff" /></Pressable>
      )}
    </HRow>
  );
}

/** Red recording dot that pulses like WhatsApp while a voice message records. */
function RecordingDot({ color }: { color: string }) {
  const v = useSharedValue(1);
  useEffect(() => { v.value = withRepeat(withSequence(withTiming(0.25, { duration: 550 }), withTiming(1, { duration: 550 })), -1); }, [v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scale: 0.8 + v.value * 0.25 }] }));
  return <Animated.View style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }, style]} />;
}

/** The last moments of the recording as moving bars (newest on the right). */
function LiveWave({ levels, color }: { levels: number[]; color: string }) {
  const last = levels.slice(-32);
  const bars = [...Array.from({ length: 32 - last.length }, () => 0), ...last];
  return (
    <View style={{ flex: 1, height: 30, flexDirection: 'row', alignItems: 'center', gap: 2, direction: 'ltr', overflow: 'hidden' }}>
      {bars.map((n, i) => <View key={i} style={{ flex: 1, height: `${Math.max(10, n * 100)}%`, borderRadius: 2, backgroundColor: color, opacity: n ? 0.55 + n * 0.45 : 0.25 }} />)}
    </View>
  );
}
