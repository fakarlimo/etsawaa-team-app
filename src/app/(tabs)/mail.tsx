import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { confirmAction } from '../../ui/confirm';
import { mail } from '../../api/mail';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { BAR_SPACE, Screen } from '../../ui/Screen';
import { Button, Empty, HeaderButton, Icon, Row, Txt } from '../../ui/primitives';
import { Fab, SearchField, SelectionBar } from '../../ui/controls';
import { Sheet, toast } from '../../ui/Overlays';
import { MailRow } from '../../features/mail/MailRow';
import { GroupsSheet } from '../../features/mail/GroupsSheet';
import { GROUP_COLORS, ROLE_ICON, ROLE_LABEL, isStarred, useMailboxes, useMessages, type ListItem, type Mailbox } from '../../features/mail/data';



export default function MailTab() {
  const { c } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const boxes = useMailboxes();
  const [boxId, setBoxId] = useState<string>();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const list = boxes.data ?? [];
  const inbox = list.find((b) => b.role === 'inbox');
  const current = list.find((b) => b.id === (boxId ?? inbox?.id));
  const msgs = useMessages({ mailboxId: current?.id, q: query });
  const items = useMemo(() => msgs.data?.pages.flatMap((p) => p.items) ?? [], [msgs.data]);
  const loading = boxes.isLoading || msgs.isLoading;
  const failed = boxes.isError || msgs.isError;
  const boxName = (b: Mailbox) => (b.role && ROLE_LABEL[b.role] ? t(ROLE_LABEL[b.role]) : b.name);
  const archive = list.find((b) => b.role === 'archive');
  const belongs = (m: ListItem, role: string) => list.some((b) => b.role === role && m.mailboxIds[b.id]);
  const origins = (m: ListItem) => Object.keys(m.mailboxIds).filter((id) => m.mailboxIds[id]);
  const trashOnly = (m: ListItem) => belongs(m, 'trash') && origins(m).length === 1;
  const refresh = () => qc.invalidateQueries({ queryKey: ['mail'] });

  /** Runs an action; for moves, offers "Undo" that moves the messages back. */
  const act = async (action: string, ids: string[], target?: string, label?: string) => {
    if (!ids.length) return;
    const targets = new Set(ids);
    const rows = items.filter((m) => targets.has(m.id));
    if (action === 'destroy' && (rows.length !== ids.length || !rows.every(trashOnly) ||
      !await confirmAction({ title: 'mail.deleteForever', message: 'mail.confirmPermanent', values: { total: String(ids.length) }, confirmLabel: 'mail.deleteForever', danger: true }))) return;
    const moved = ['trash', 'move', 'spam'].includes(action);
    const groups = new Map<string, string[]>();
    if (moved) {
      // The API can restore only one folder per message. Avoid losing extra memberships.
      if (rows.length !== ids.length || rows.some((m) => origins(m).length !== 1)) { toast(t('mail.multiFolder')); return; }
      for (const row of rows) {
        const [from] = origins(row);
        if (!groups.has(from)) groups.set(from, []);
        groups.get(from)!.push(row.id);
      }
    }
    try {
      await mail.action(action, ids, target);
      setSel(null);
      await refresh();
      toast(label ?? t('Saved successfully'), moved ? { label: t('mail.undo'), onPress: () => {
        void Promise.all([...groups].map(([from, group]) => mail.action('move', group, from)))
          .catch(() => toast(t('Something went wrong'))).finally(refresh);
      } } : undefined);
    } catch { toast(t('Something went wrong')); }
  };
  const selected = sel ? items.filter((m) => sel.has(m.id)) : [];
  const ids = selected.map((m) => m.id);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n.size ? n : null; });

  const selectTop = sel ? (
    <Row gap={8} style={{ minHeight: 48 }}>
      <HeaderButton icon="x" label={t('mail.cancelSelect')} onPress={() => setSel(null)} />
      <Txt v="title" color="#fff" style={{ flex: 1 }}>{t('mail.selected', { count: sel.size })}</Txt>
      <Pressable onPress={() => setSel(sel.size === items.length ? null : new Set(items.map((m) => m.id)))} hitSlop={8}
        style={{ backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
        <Txt v="small" color="#fff" style={{ fontFamily: font.bold }}>{sel.size === items.length ? t('mail.unselectAll') : t('mail.selectAll')}</Txt>
      </Pressable>
    </Row>
  ) : undefined;

  const header = (
    <View style={{ gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
      <SearchField value={q} onChange={(v) => { setQ(v); if (!v) setQuery(''); setSel(null); }} placeholder={t('mail.search')}
        trailing={q ? <Button small kind="soft" title={t('Search')} onPress={() => { setSel(null); setQuery(q.trim()); }} /> : undefined} />
      {failed && <><Txt center>{t('Something went wrong')}</Txt><Button kind="soft" title={t('Retry')} onPress={() => void refresh()} /></>}
      {query ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt v="small" color={c.inkMuted}>{t('mail.resultsFor', { q: query })}</Txt>
          <Pressable onPress={() => { setQ(''); setQuery(''); setSel(null); }}><Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{t('mail.clearSearch')}</Txt></Pressable>
        </Row>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          {list.map((b) => {
            const on = b.id === current?.id;
            const color = b.role ? null : GROUP_COLORS[b.color ?? 'slate'];
            return (
              <Pressable key={b.id} onPress={() => { setBoxId(b.id); setSel(null); }} accessibilityState={{ selected: on }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: on ? c.ink : c.card }}>
                {color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} /> : <Icon name={ROLE_ICON[b.role ?? ''] ?? 'folder'} size={15} color={on ? c.surface : c.inkMuted} />}
                <Txt v="small" color={on ? c.surface : c.ink} style={{ fontFamily: font.bold }}>{boxName(b)}</Txt>
                {b.unreadEmails ? <Txt v="xs" color={on ? c.surface : c.brand} style={{ fontFamily: font.heavy }}>{b.unreadEmails}</Txt> : null}
              </Pressable>
            );
          })}
          <Pressable onPress={() => setGroupsOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: c.card }}>
            <Icon name="folder-plus" size={15} color={c.brand} />
            <Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{t('mail.groups')}</Txt>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );

  return (
    <Screen title={t('nav.mail')} back={false} tabbed scroll={false} top={selectTop}
      actions={<HeaderButton icon="settings" label={t('mail.settings')} onPress={() => router.push('/mail/settings')} />}
      fab={!sel ? <Fab icon="pen-line" label={t('mail.compose')} onPress={() => router.push('/mail/compose')} /> : undefined}>

        <FlashList
          data={items}
          keyExtractor={(m) => m.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: BAR_SPACE + 40 }}
          refreshControl={<RefreshControl refreshing={msgs.isRefetching && !msgs.isFetchingNextPage} onRefresh={refresh} tintColor={c.brand} colors={[c.brand]} />}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.line, marginStart: 70 }} />}
          ListEmptyComponent={loading ? <Txt center>{t('Loading')}</Txt> : failed ? null : <Empty icon="inbox" title={query ? t('mail.noResults') : t('mail.empty')} />}
          onEndReached={() => { if (msgs.hasNextPage && !msgs.isError && !msgs.isFetchingNextPage) void msgs.fetchNextPage(); }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={msgs.hasNextPage ? <Button kind="ghost" small title={msgs.isFetchingNextPage ? t('Loading') : t('mail.showMore')} style={{ margin: 16 }} onPress={() => void msgs.fetchNextPage()} /> : null}
          renderItem={({ item }) => (
            <MailRow m={item} showTo={belongs(item, 'sent') || belongs(item, 'drafts')} selecting={!!sel} selected={!!sel?.has(item.id)}
              onPress={() => {
                if (sel) return toggle(item.id);
                if (belongs(item, 'drafts')) router.push({ pathname: '/mail/compose', params: { draft: item.id } });
                else router.push({ pathname: '/mail/[id]', params: { id: item.id } });
              }}
              onLongPress={() => toggle(item.id)}
              onArchive={archive && origins(item).length === 1 && !belongs(item, 'archive') ? () => void act('move', [item.id], archive.id, t('mail.archived')) : undefined}
              onDelete={origins(item).length === 1 && !trashOnly(item) ? () => void act('trash', [item.id], undefined, t('mail.movedToTrash')) : undefined} />
          )}
        />

      {sel ? (
        <SelectionBar tabbed actions={[
          { icon: 'mail-open', label: t('mail.read'), onPress: () => void act('seen', ids) },
          { icon: 'mail', label: t('mail.unread'), onPress: () => void act('unread', ids) },
          { icon: 'star', label: t('mail.star'), onPress: () => void act(selected.every(isStarred) ? 'unflag' : 'flag', ids) },
          { icon: 'folder-input', label: t('mail.moveTo'), onPress: () => setMoveOpen(true) },
          selected.every(trashOnly)
            ? { icon: 'trash', label: t('mail.deleteForever'), onPress: () => void act('destroy', ids, undefined, t('mail.deletedForever')) }
            : { icon: 'trash', label: t('Delete'), onPress: () => void act('trash', selected.filter((m) => !trashOnly(m)).map((m) => m.id), undefined, t('mail.movedToTrash')) },
        ]} />
      ) : null}
      <Sheet visible={moveOpen} onClose={() => setMoveOpen(false)} title={t('mail.moveTo')}>
        <View style={{ backgroundColor: c.card, borderRadius: 20, overflow: 'hidden' }}>
          {list.filter((b) => !selected.every((m) => m.mailboxIds[b.id]) && b.role !== 'drafts').map((b, i) => (
            <Pressable key={b.id} onPress={() => { setMoveOpen(false); void act(b.role === 'trash' ? 'trash' : 'move', ids, b.id, t('mail.movedTo', { name: boxName(b) })); }}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 15, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              {b.role ? <Icon name={ROLE_ICON[b.role] ?? 'folder'} size={20} color={c.inkMuted} /> : <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: GROUP_COLORS[b.color ?? 'slate'] }} />}
              <Txt v="bodyBold">{boxName(b)}</Txt>
            </Pressable>
          ))}
        </View>
      </Sheet>
      <GroupsSheet visible={groupsOpen} onClose={() => setGroupsOpen(false)} groups={list.filter((b) => !b.role)} />
    </Screen>
  );
}

