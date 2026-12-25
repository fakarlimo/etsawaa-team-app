import { SourceLabel } from '../../ui/SourceIcon';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { fromZonedTime } from 'date-fns-tz';
import { errorText, rpc, serverCommand, useBusinessHistory, useCommand, useDeleteMerchants, useDirectory, usePeopleNames, useRows } from '../../portal/lib/api';
import { dateText, isAdminRole, money, normalizePhone, today, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { employeeStatusOptions, merchantEmployee, statusVisibleTo, workspaceStaff } from '../../portal/lib/workspace';
import { daysLeft, remainingText } from '../../portal/lib/work-lists';
import { hasLinkedStore, storeChoicePayload, type StoreChoice } from '../../portal/lib/site-stores';
import { statusLabel } from '../../portal/lib/status-labels';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font, STATUS, type StatusKey } from '../../theme/tokens';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { Button, Card, Empty, HeaderButton, Icon, Row as HRow, Section, StatusPill, Tag, Txt } from '../../ui/primitives';
import { Field, KV, Note } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { FormSheet, type FormField } from '../../ui/RecordForm';
import { BusinessForm, StorePicker } from './BusinessForm';
import { PhotoPosts, VoiceNotes } from './Media';
import type { Kind } from './ListScreen';
import { useAwayToday } from '../../features/staff/SuspendedToggle';

type Anchor = 'status' | 'photo' | 'voice' | 'contacts' | 'appointment' | 'general';
const threadTitle: Record<Anchor, string> = {
  status: 'Status discussion', photo: 'Photo post discussion', voice: 'Voice note discussion',
  contacts: 'Contact numbers discussion', appointment: 'Appointment discussion', general: 'Merchant discussion',
};
const PLATFORM: Record<string, string> = { amazon: 'Amazon', noon: 'Noon', jumia: 'Jumia' };
const linkKind = (kind: string, url: string) => {
  if (PLATFORM[kind]) return PLATFORM[kind];
  const h = url.toLowerCase();
  if (h.includes('facebook.') || h.includes('fb.com') || h.includes('fb.me')) return 'Facebook';
  if (h.includes('instagram.')) return 'Instagram';
  if (h.includes('tiktok.')) return 'TikTok';
  if (h.includes('wa.me') || h.includes('whatsapp.')) return 'WhatsApp';
  return kind === 'social' ? 'Social page' : 'Website';
};
const timelineTitle: Record<string, string> = { created: 'Record added', status: 'Status changed', comment: 'Comment added', voice: 'Voice note added', photo: 'Photos added', ownership: 'Moved to another owner', edit: 'Details edited' };
const timelineIcon: Record<string, string> = { created: 'plus', status: 'refresh-cw', comment: 'message-square', voice: 'mic', photo: 'image', ownership: 'arrow-left-right', edit: 'pencil-line' };

/** The merchant / shipping company / packaging supplier page with the website's six tabs. */
export function BusinessDetail({ kind }: { kind: Kind }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const { id, tab: tabParam, thread } = useLocalSearchParams<{ id: string; tab?: string; thread?: string }>();
  const profile = useSession((s) => s.profile);
  const admin = isAdminRole(profile?.role);
  const mutation = useCommand();
  const removeMerchant = useDeleteMerchants();
  const query = useRows('business_records');
  const b = (query.data ?? []).find((x) => x.id === id);
  const counts = useQuery({ queryKey: ['merchant-tab-counts', id], queryFn: () => rpc<Row>('merchant_tab_counts', { p_business: id }), enabled: !!id, staleTime: 30000 });
  const count = (k: string) => Number(counts.data?.[k] || 0);
  const people = usePeopleNames().data ?? [];
  const nameOf = (pid?: string | null) => people.find((p) => p.id === pid)?.full_name;
  const contacts = useRows('contact_numbers').data ?? [];
  const links = useRows('business_links').data ?? [];
  const platforms = useRows('merchant_platforms').data ?? [];
  const comments = useRows('business_comments').data ?? [];
  const appointments = useRows('appointments', { enabled: kind === 'merchant' }).data ?? [];
  const offers = useRows('shipping_offers', { enabled: kind === 'shipping' }).data ?? [];
  const products = useRows('packaging_products', { enabled: kind === 'packaging' }).data ?? [];
  const prices = useRows('packaging_prices', { enabled: kind === 'packaging' }).data ?? [];
  const statusChanges = useRows('business_status_changes').data ?? [];
  const audit = useRows('audit_logs', { enabled: admin }).data ?? [];
  const statusRules = useRows('status_filter_visibility').data ?? [];
  const listItems = useRows('daily_list_items').data ?? [];
  const workItems = useRows('work_list_items').data ?? [];
  const timeline = useQuery({ queryKey: ['business-timeline', id], queryFn: () => rpc<Row[]>('business_timeline', { p_business: id }), enabled: !!id, staleTime: 15000 });
  useBusinessHistory(id ?? '');
  const [sub, setSub] = useState<'' | 'comment' | 'edit' | 'transfer' | 'appointment' | 'meeting' | 'offer' | 'product' | 'price' | 'delete' | 'archive' | 'visibility'>('');
  const [priceFor, setPriceFor] = useState('');
  const [statusDraft, setStatusDraft] = useState('');
  const [statusStore, setStatusStore] = useState<StoreChoice>(undefined);
  const [commentDraft, setCommentDraft] = useState('');
  const [statusError, setStatusError] = useState('');
  const [anchor, setAnchor] = useState<{ type: Anchor; id?: string } | null>(null);

  // discussion threads (merchants only)
  const businessId = b?.kind === 'merchant' ? b.id : undefined;
  const threadRows = useRows('business_threads', { enabled: !!businessId, filter: { column: 'business_id', values: businessId ? [businessId] : [] }, refetchInterval: 15000 }).data ?? [];
  const threadMsgs = useRows('business_thread_messages', { enabled: threadRows.length > 0, filter: { column: 'thread_id', values: threadRows.map((r) => r.id) }, refetchInterval: 15000 }).data ?? [];
  const employee = b && merchantEmployee(b);
  const matching = (type: Anchor, aid?: string) => threadRows.find((r) => r.anchor_type === type && (r.anchor_id || undefined) === aid && (r.employee_id === employee || (admin && !employee)));
  const linked = thread ? threadRows.find((r) => r.id === thread) : undefined;
  const activeAnchor = anchor ?? (linked ? { type: linked.anchor_type as Anchor, id: linked.anchor_id || undefined } : null);
  const threadBtn = (type: Anchor, aid?: string) => {
    if (!businessId) return null;
    const cur = matching(type, aid);
    const unread = !!cur && threadMsgs.some((m) => m.thread_id === cur.id && m.recipient_id === profile?.id && !m.read_at);
    return (
      <Pressable onPress={() => setAnchor({ type, id: aid })} hitSlop={8} style={{ padding: 6 }} accessibilityLabel={t(threadTitle[type])}>
        <Icon name="message-square" size={18} color={c.blue} />
        {unread ? <View style={{ position: 'absolute', top: 4, end: 4, width: 8, height: 8, borderRadius: 4, backgroundColor: c.brand }} /> : null}
      </Pressable>
    );
  };

  if (!query.isLoading && (!b || b.kind !== kind)) {
    return <Screen title={t('Details')}><Empty icon="search-x" title={t('No records yet')} text={t('The record was not found. Refresh and try again.')} /></Screen>;
  }
  const r = b ?? { name: '', status: 'lead' };
  const editable = admin || r.owner_id === profile?.id || r.visible_to === profile?.id;
  const numbers = contacts.filter((x) => x.business_id === r.id);
  const myLinks = links.filter((x) => x.business_id === r.id);
  const myPlatforms = platforms.filter((x) => x.business_id === r.id && x.platform);
  const myComments = comments.filter((x) => x.business_id === r.id).sort((x, y) => y.created_at.localeCompare(x.created_at));
  const lastContact = myComments[0]?.created_at;
  const changes = statusChanges.filter((x) => x.business_id === r.id).sort((x, y) => y.created_at.localeCompare(x.created_at));
  const openWork = workItems.find((x) => x.business_id === r.id && !x.ended_at);
  const statuses = employeeStatusOptions(kind, statusRules, admin);
  const sLabel = (s: string) => t(statusLabel(kind, s, statusRules));
  const pill = (s: string) => (s in STATUS ? <StatusPill status={s as StatusKey} label={sLabel(s)} /> : <Tag text={sLabel(s)} />);
  const ownership: Row[] = (() => {
    const acts = ['business.visibility', 'business.added_by', 'business.transferred', 'admin_transfer', 'ownership_transferred'];
    const rows: Row[] = audit.filter((x) => x.entity_id === r.id && acts.includes(x.action)).map((x) => ({ id: x.id, at: x.created_at, action: x.action, by: nameOf(x.actor_id) || t('Administrator'), note: x.reason || '', time: true }));
    for (const it of listItems.filter((x) => x.business_id === r.id)) rows.push({ id: it.id, at: it.day, action: 'daily_list', to: nameOf(it.employee_id) || '', by: nameOf(it.added_by) || t('Administrator') });
    return rows.sort((x, y) => String(y.at).localeCompare(String(x.at)));
  })();

  const saveStatus = async () => {
    if (!statusDraft) return setStatusError(t('{{field}} is required.', { field: t('New status') }));
    if (!commentDraft.trim()) return setStatusError(errorText(new Error('COMMENT_REQUIRED')));
    if (statusDraft === 'onboarded' && !statusStore && !hasLinkedStore(r)) return setStatusError(errorText(new Error('SITE_STORE_REQUIRED')));
    if (statusDraft === 'onboarded' && r.status !== 'onboarded' && statusStore?.accepted === false) return setStatusError(errorText(new Error('SITE_STORE_NOT_ACCEPTED')));
    setStatusError('');
    try {
      await mutation.mutateAsync({ action: 'save_business', payload: { id: r.id, kind: r.kind, name: r.name, status: statusDraft, comment: commentDraft.trim(), version: r.version, ...(statusDraft === 'onboarded' ? storeChoicePayload(statusStore) : {}), rejection_reason: r.rejection_reason || '', added_on: r.added_on } });
      setStatusDraft(''); setStatusStore(undefined); setCommentDraft(''); toast(t('Saved successfully'));
    } catch { /* useCommand shows the error */ }
  };

  const mainTab = (
    <View style={{ gap: 12 }}>
      <Card>
        <Txt v="h3">{t('Basic details')}</Txt>
        <KV rows={[
          [t(kind === 'merchant' ? 'Current owner' : 'Owner'), nameOf(r.owner_id) || '—'],
          ...(kind === 'merchant' && r.original_owner_id ? [[t('Original owner'), nameOf(r.original_owner_id) || t('Unknown person')] as [string, ReactNode]] : []),
          ...(admin && kind === 'merchant' ? [[t('Visible to'), r.hidden ? t('Hidden from employees') : r.visible_to ? t('Shown to {{name}}', { name: nameOf(r.visible_to) || t('Unknown person') }) : t('Shown to the owner')] as [string, ReactNode]] : []),
          [t('Added by'), r.added_by_name || nameOf(r.added_by) || '—'],
          [t('Source'), <SourceLabel key="src" name={r.source} text={r.source ? t(r.source) : undefined} />],
          [t('Category'), r.category ? t(r.category) : '—'],
          [t('Governorate'), r.governorate ? t(r.governorate) : '—'],
          [t('Contact name'), r.contact_name || '—'],
          [t('Address'), r.address || '—'],
          [t('Added on'), dateText(r.added_on, i18n.language)],
          [t('Updated'), dateText(r.updated_at, i18n.language, true)],
          [t('Work list'), openWork ? `${nameOf(openWork.employee_id) || t('Unknown person')} · ${(() => { const x = remainingText(daysLeft(openWork.ends_on)); return t(x.key, x.count !== undefined ? { count: x.count } : {}); })()}` : t('Not in a daily list')],
          [t('Last contact'), lastContact ? dateText(lastContact, i18n.language, true) : '—'],
          ...(r.rejection_reason ? [[t('Rejection reason'), r.rejection_reason] as [string, ReactNode]] : []),
        ]} />
        {kind === 'merchant' && hasLinkedStore(r) ? <StorePicker record={r} value={undefined} onChange={() => {}} editable={false} /> : null}
      </Card>
      {editable ? (
        <Card>
          <HRow style={{ justifyContent: 'space-between' }}><Txt v="h3">{t('Change status')}</Txt>{threadBtn('status')}</HRow>
          <Picker label={t('New status')} value={statusDraft} onChange={(v) => { setStatusDraft(v); setStatusStore(undefined); setStatusError(''); }} options={statuses.map((s) => ({ value: s, label: sLabel(s) }))} placeholder={t('Select')} />
          {kind === 'merchant' && statusDraft === 'onboarded' ? <StorePicker record={r} value={statusStore} onChange={(s) => { setStatusStore(s); setStatusError(''); }} editable={!hasLinkedStore(r)} joining={r.status !== 'onboarded'} /> : null}
          <Field label={t('Comment (required)')} required multiline value={commentDraft} onChangeText={(v) => { setCommentDraft(v); setStatusError(''); }} placeholder={t('Write a short comment about what happened in the call.')} />
          {statusError ? <Note icon="circle-alert" tone="red">{statusError}</Note> : null}
          <Button title={t('Save')} disabled={mutation.isPending} onPress={() => void saveStatus()} />
        </Card>
      ) : null}
      <Card>
        <Txt v="h3">{t('Links and pages')}</Txt>
        {myLinks.map((l) => (
          <Pressable key={l.id} onPress={() => void Linking.openURL(l.url)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6 }}>
            <Icon name="globe" size={18} color={c.blue} />
            <View style={{ flex: 1 }}><Txt v="small" style={{ fontFamily: font.bold }}>{t(linkKind(l.kind, l.url))}</Txt><Txt v="xs" color={c.inkMuted} lines={1}>{l.url.replace(/^https?:\/\/(www\.)?/, '')}</Txt></View>
            <Icon name="external-link" size={16} color={c.inkMuted} />
          </Pressable>
        ))}
        {r.store_url ? <Pressable onPress={() => void Linking.openURL(r.store_url)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6 }}><Icon name="store" size={18} color={c.blue} /><Txt v="small" style={{ flex: 1 }}>{t('Store page URL')}</Txt><Icon name="external-link" size={16} color={c.inkMuted} /></Pressable> : null}
        {myPlatforms.length ? <HRow gap={6} style={{ flexWrap: 'wrap' }}><Txt v="small" color={c.inkMuted}>{t('Competitor platforms')}:</Txt>{myPlatforms.map((p) => <Tag key={p.id} text={`${t(PLATFORM[p.platform] || p.platform)}${p.commission ? ` · ${p.commission}%` : ''}`} />)}</HRow> : null}
        {!myLinks.length && !r.store_url && !myPlatforms.length ? <Txt v="small" color={c.inkMuted}>{t('No links were added for this record.')}</Txt> : null}
      </Card>
    </View>
  );

  const phonesTab = (
    <View style={{ gap: 10 }}>
      <HRow style={{ justifyContent: 'space-between' }}><Txt v="h3">{t('Contact numbers')}</Txt>{threadBtn('contacts')}</HRow>
      {numbers.map((n) => (
        <Card key={n.id}>
          <HRow>
            <View style={{ flex: 1 }}><Txt v="h3" style={{ writingDirection: 'ltr' }}>{n.number}</Txt>{n.label ? <Txt v="xs" color={c.inkMuted}>{t(n.label)}</Txt> : null}</View>
            <Pressable onPress={() => void Linking.openURL(`tel:${n.number}`)} hitSlop={6} style={{ padding: 8 }}><Icon name="phone" size={20} color={c.ok} /></Pressable>
            <Pressable onPress={() => void Linking.openURL(`https://wa.me/${normalizePhone(n.number)}`)} hitSlop={6} style={{ padding: 8 }}><Icon name="message-circle" size={20} color={c.ok} /></Pressable>
            <Pressable onPress={() => { void Clipboard.setStringAsync(n.number); toast(t('Copied')); }} hitSlop={6} style={{ padding: 8 }}><Icon name="copy" size={20} color={c.inkMuted} /></Pressable>
          </HRow>
        </Card>
      ))}
      {!numbers.length ? <Empty icon="phone" title={t('No records yet')} /> : null}
    </View>
  );

  const commentsTab = (
    <View style={{ gap: 10 }}>
      <HRow style={{ justifyContent: 'space-between' }}>
        <Txt v="h3">{t('Comments')}</Txt>
        <HRow gap={4}>{threadBtn('general')}{editable ? <Button small kind="soft" icon="plus" title={t('Add comment')} onPress={() => setSub('comment')} /> : null}</HRow>
      </HRow>
      {myComments.map((m) => (
        <Card key={m.id}>
          <HRow style={{ justifyContent: 'space-between' }}><Txt v="small" style={{ fontFamily: font.bold }}>{nameOf(m.author_id) || t('Administrator')}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(m.created_at, i18n.language, true)}</Txt></HRow>
          <Txt v="body" selectable>{m.body}</Txt>
        </Card>
      ))}
      {!myComments.length ? <Empty icon="message-square" title={t('No records yet')} /> : null}
    </View>
  );

  const apptTab = (
    <View style={{ gap: 10 }}>
      {editable ? <HRow><Button kind="soft" icon="phone" title={t('Book a call')} style={{ flex: 1 }} onPress={() => setSub('appointment')} /><Button icon="video" title={t('Book a recorded meeting')} style={{ flex: 1 }} onPress={() => setSub('meeting')} /></HRow> : null}
      {appointments.filter((x) => x.business_id === r.id).sort((x, y) => y.starts_at.localeCompare(x.starts_at)).map((a) => (
        <Card key={a.id}>
          <HRow style={{ justifyContent: 'space-between' }}>
            <HRow gap={8}><Icon name={a.kind === 'meeting' ? 'video' : 'phone'} size={18} color={c.blue} /><Txt v="h3">{dateText(a.starts_at, i18n.language, true)}</Txt></HRow>
            {threadBtn('appointment', a.id)}
          </HRow>
          <HRow gap={6}><Tag text={t(label(a.kind))} tone="blue" /><Tag text={t(label(a.status))} tone={a.status === 'completed' ? 'ok' : a.status === 'cancelled' ? 'red' : 'gray'} /></HRow>
          {a.notes ? <Txt v="small">{a.notes}</Txt> : null}
        </Card>
      ))}
      {!appointments.some((x) => x.business_id === r.id) ? <Empty icon="calendar" title={t('No records yet')} /> : null}
    </View>
  );

  const offersTab = (
    <View style={{ gap: 10 }}>
      {editable ? <Button kind="soft" icon="plus" title={t('Add offer')} onPress={() => setSub('offer')} /> : null}
      {offers.filter((x) => x.business_id === r.id).sort((x, y) => y.effective_on.localeCompare(x.effective_on)).map((o) => (
        <Card key={o.id}>
          <Txt v="h3">{money(o.price, 'EGP', i18n.language, true)}</Txt>
          <KV rows={[[t('Minimum orders'), String(o.min_orders ?? '—')], [t('Shipping coverage'), o.governorates?.length ? o.governorates.map((g: string) => t(g)).join('، ') : t('All covered governorates')], [t('Effective on'), dateText(o.effective_on, i18n.language)], [t('Expires on'), o.expires_on ? dateText(o.expires_on, i18n.language) : '—'], ...(o.notes ? [[t('Notes'), o.notes] as [string, ReactNode]] : [])]} />
        </Card>
      ))}
    </View>
  );

  const productsTab = (
    <View style={{ gap: 10 }}>
      {editable ? <Button kind="soft" icon="plus" title={t('Add product')} onPress={() => setSub('product')} /> : null}
      {products.filter((x) => x.business_id === r.id).map((p) => {
        const price = prices.filter((x) => x.product_id === p.id).sort((a, z) => z.effective_on.localeCompare(a.effective_on))[0]?.price;
        return (
          <Card key={p.id}>
            <Txt v="h3">{p.name}</Txt>
            <KV rows={[[t('Dimensions'), p.dimensions || '—'], [t('Unit'), t(p.unit || '')], [t('Price'), price != null ? money(price, 'EGP', i18n.language, true) : '—']]} />
            {editable ? <Button small kind="ghost" icon="plus" title={t('Add price')} onPress={() => { setPriceFor(p.id); setSub('price'); }} /> : null}
          </Card>
        );
      })}
    </View>
  );

  const mediaTab = (
    <View style={{ gap: 12 }}>
      <Section title={t('Voice notes')} />
      {r.id ? <VoiceNotes businessId={r.id} people={people} userId={profile?.id} isAdmin={admin} /> : null}
      <Section title={t('Photos')} />
      {r.id ? <PhotoPosts businessId={r.id} people={people} userId={profile?.id} isAdmin={profile?.role === 'administrator'} /> : null}
    </View>
  );

  const historyTab = (
    <View style={{ gap: 10 }}>
      <Txt v="h3">{t('Status history')}</Txt>
      {changes.map((x) => (
        <Card key={x.id}>
          <HRow style={{ justifyContent: 'space-between' }}><Txt v="small" style={{ fontFamily: font.bold }}>{nameOf(x.actor_id) || t('Administrator')}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(x.created_at, i18n.language, true)}</Txt></HRow>
          <HRow gap={6}>{x.from_status ? pill(x.from_status) : null}<Icon name="arrow-left" size={14} color={c.inkMuted} />{pill(x.to_status)}</HRow>
          {comments.find((m) => m.id === x.comment_id)?.body ? <Txt v="small" selectable>{comments.find((m) => m.id === x.comment_id)?.body}</Txt> : null}
        </Card>
      ))}
      <Txt v="h3">{t('Activity log')}</Txt>
      {(timeline.data ?? []).map((e, i) => {
        const d = (e.details || {}) as Row;
        const fields = ((d.fields as string[] | undefined) || []).filter((f) => f !== 'status' && f !== 'owner_id');
        return (
          <HRow key={`${e.created_at}-${i}`} gap={10} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.blueSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={timelineIcon[e.kind] || 'pencil-line'} size={16} color={c.blue} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <HRow style={{ justifyContent: 'space-between' }}><Txt v="small" style={{ fontFamily: font.bold }}>{t(timelineTitle[e.kind] || 'Details edited')}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(e.created_at, i18n.language, true)}</Txt></HRow>
              <Txt v="xs" color={c.inkMuted}>{nameOf(e.actor_id) || t('Administrator')}</Txt>
              {e.kind === 'status' ? <HRow gap={6}>{d.from_status ? pill(d.from_status) : null}<Icon name="arrow-left" size={12} color={c.inkMuted} />{pill(d.to_status)}</HRow> : null}
              {e.kind === 'ownership' ? <Txt v="small">{nameOf(d.from_owner) || '—'} ← {nameOf(d.to_owner) || '—'}</Txt> : null}
              {e.kind === 'comment' && d.body ? <Txt v="small" selectable>{d.body}</Txt> : null}
              {e.kind === 'photo' ? <Txt v="small">{t('{{count}} photos', { count: Number(d.photos) || 0 })}{d.note ? ` · ${d.note}` : ''}</Txt> : null}
              {e.kind === 'edit' && fields.length ? <Txt v="small">{t('Changed')}: {fields.map((f) => t(label(f))).join('، ')}</Txt> : null}
            </View>
          </HRow>
        );
      })}
      {ownership.length ? <>
        <Txt v="h3">{t('Ownership and visibility')}</Txt>
        {ownership.map((o) => (
          <Card key={o.id}>
            <HRow style={{ justifyContent: 'space-between' }}>
              <Txt v="small" style={{ fontFamily: font.bold }}>{t(o.action === 'business.visibility' ? 'Visible to' : o.action === 'business.added_by' ? 'Added by' : o.action === 'daily_list' ? "Today's list" : 'Transfer ownership')}</Txt>
              <Txt v="xs" color={c.inkMuted}>{dateText(o.at, i18n.language, !!o.time)}</Txt>
            </HRow>
            {o.to ? <Txt v="small">{o.to}</Txt> : null}
            <Txt v="xs" color={c.inkMuted}>{t('Actor')}: {o.by}{o.note ? ` · ${o.note}` : ''}</Txt>
          </Card>
        ))}
      </> : null}
    </View>
  );

  const tabs = [
    { key: 'main', label: t('Main details'), render: () => mainTab },
    { key: 'phones', label: t('Phone numbers'), count: count('contacts'), render: () => phonesTab },
    { key: 'comments', label: t('Comments'), count: count('comments'), render: () => commentsTab },
    kind === 'merchant' ? { key: 'appointments', label: t('Appointments'), count: count('appointments'), render: () => apptTab }
      : kind === 'shipping' ? { key: 'offers', label: t('Offers'), count: count('offers'), render: () => offersTab }
        : { key: 'products', label: t('Products'), count: count('products'), render: () => productsTab },
    { key: 'media', label: t('Voice and photos'), count: count('voice') + count('photos'), render: () => mediaTab },
    { key: 'history', label: t('History and ownership'), count: count('status_changes'), render: () => historyTab },
  ];
  const threadTab: Record<string, string> = { status: 'main', contacts: 'phones', general: 'comments', appointment: 'appointments', photo: 'media', voice: 'media' };
  const startKey = tabParam || (linked ? threadTab[linked.anchor_type] : '') || 'main';
  const initial = Math.max(0, tabs.findIndex((x) => x.key === startKey));
  const first = numbers[0]?.number;

  return (
    <Screen title={r.name} sub={r.category ? t(r.category) : undefined} loading={query.isLoading}
      actions={editable ? <HeaderButton icon="pencil" label={t('Edit')} onPress={() => setSub('edit')} /> : undefined}
      hero={
        <View style={{ gap: 10 }}>
          <HRow gap={6} style={{ flexWrap: 'wrap' }}>
            {pill(r.status)}
            {r.archived ? <Tag icon="archive" text={t('Archived')} /> : null}
            {admin && kind === 'merchant' && (r.hidden || r.visible_to) ? <Tag icon={r.hidden ? 'eye-off' : 'eye'} text={r.hidden ? t('Hidden from employees') : t('Shown to {{name}}', { name: nameOf(r.visible_to) || t('Unknown person') })} tone="warn" /> : null}
          </HRow>
          <Txt v="xs" color={c.onHeroMuted}>{t('Added {{date}}', { date: dateText(r.added_on, i18n.language) })} · {t('Last activity')}: {lastContact ? dateText(lastContact, i18n.language, true) : t('No activity yet')}</Txt>
          <HRow gap={8} style={{ flexWrap: 'wrap' }}>
            {first ? <Button small kind="ok" icon="phone" title={t('Call')} onPress={() => void Linking.openURL(`tel:${first}`)} /> : null}
            {first ? <Button small kind="hero" icon="message-circle" title={t('WhatsApp')} onPress={() => void Linking.openURL(`https://wa.me/${normalizePhone(first)}`)} /> : null}
            {editable ? <Button small kind="hero" icon="message-square" title={t('Add comment')} onPress={() => setSub('comment')} /> : null}
            {admin ? <Button small kind="hero" icon="arrow-left-right" title={t('Move to employee')} onPress={() => setSub('transfer')} /> : null}
            {admin && kind === 'merchant' ? <Button small kind="hero" icon="eye" title={t('Choose who sees this merchant')} onPress={() => setSub('visibility')} /> : null}
            {admin ? <Button small kind="hero" icon="archive" title={t(r.archived ? 'Restore' : 'Archive')} onPress={() => setSub('archive')} /> : null}
            {kind === 'merchant' && profile?.role === 'administrator' ? <Button small kind="hero" icon="trash" title={t('Delete permanently')} onPress={() => setSub('delete')} /> : null}
          </HRow>
        </View>
      }>
      {b ? <SwipeTabs key={`${r.id}:${startKey}`} items={tabs} initial={initial} /> : <View style={{ height: 400 }} />}

      <FormSheet visible={sub === 'comment'} onClose={() => setSub('')} title="Add comment" fields={[{ name: 'body', label: 'Comment', type: 'textarea', required: true }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'add_comment', payload: { business_id: r.id, ...v } }); setSub(''); }} />
      {b ? <BusinessForm kind={kind} record={b} visible={sub === 'edit'} onClose={() => setSub('')} /> : null}
      <TransferOne visible={sub === 'transfer'} id={r.id} onClose={() => setSub('')} />
      <AppointmentSheet visible={sub === 'appointment'} businessId={r.id} onClose={() => setSub('')} />
      <MeetingSheet visible={sub === 'meeting'} businessId={r.id} onClose={() => setSub('')} />
      <FormSheet visible={sub === 'offer'} onClose={() => setSub('')} title="Add offer" initial={{ effective_on: today() }}
        fields={[{ name: 'price', label: 'Price', type: 'number', required: true }, { name: 'min_orders', label: 'Minimum orders', type: 'number' }, { name: 'effective_on', label: 'Effective on', type: 'date', required: true }, { name: 'expires_on', label: 'Expires on', type: 'date' }, { name: 'notes', label: 'Notes', type: 'textarea' }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'add_shipping_offer', payload: { ...v, business_id: r.id } }); setSub(''); }} />
      <ProductSheet visible={sub === 'product'} businessId={r.id} onClose={() => setSub('')} />
      <FormSheet visible={sub === 'price'} onClose={() => setSub('')} title="Add price" initial={{ effective_on: today(), min_quantity: 1 }}
        fields={[{ name: 'price', label: 'Price', type: 'number', required: true }, { name: 'min_quantity', label: 'Minimum quantity', type: 'number', required: true }, { name: 'effective_on', label: 'Effective on', type: 'date', required: true }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'add_packaging_price', payload: { ...v, product_id: priceFor } }); setSub(''); }} />
      {admin && kind === 'merchant' && b ? <VisibilitySheet visible={sub === 'visibility'} row={b} onClose={() => setSub('')} /> : null}
      <Popup visible={sub === 'archive'} onClose={() => setSub('')}>
        <Txt v="h2">{t(r.archived ? 'Restore' : 'Archive')}</Txt>
        <Txt v="body" color={c.inkMuted}>{r.name}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setSub('')} /><Button title={t(r.archived ? 'Restore' : 'Archive')} style={{ flex: 1 }} onPress={() => { setSub(''); mutation.mutate({ action: 'archive_business', payload: { id: r.id, archived: !r.archived } }); }} /></HRow>
      </Popup>
      <Popup visible={sub === 'delete'} onClose={() => setSub('')}>
        <Txt v="h2">{t('Delete {{name}} permanently?', { name: r.name })}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('Its comments, voice notes, photos and appointments are deleted too. This cannot be undone. To keep it out of sight instead, archive it.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setSub('')} />
          <Button title={t('Delete permanently')} style={{ flex: 1 }} onPress={() => { setSub(''); removeMerchant.mutate({ ids: [r.id] }, { onSuccess: (res: Row) => { if (res?.deleted) router.back(); } }); }} /></HRow>
      </Popup>
      {activeAnchor && businessId ? (
        <ThreadSheet title={t(threadTitle[activeAnchor.type])} businessId={businessId} type={activeAnchor.type} anchorId={activeAnchor.id}
          thread={linked ?? matching(activeAnchor.type, activeAnchor.id)} messages={threadMsgs} viewer={profile?.id} employee={employee} admin={admin} onClose={() => setAnchor(null)} />
      ) : null}
    </Screen>
  );
}

function ThreadSheet({ title, businessId, type, anchorId, thread, messages, viewer, employee, admin, onClose }: {
  title: string; businessId: string; type: Anchor; anchorId?: string; thread?: Row; messages: Row[]; viewer?: string; employee?: string | null; admin: boolean; onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const people = usePeopleNames().data ?? [];
  const command = useCommand();
  const [body, setBody] = useState('');
  const list = messages.filter((m) => m.thread_id === thread?.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const unread = list.some((m) => m.recipient_id === viewer && !m.read_at);
  const [marked, setMarked] = useState(false);
  if (thread && unread && !marked) { setMarked(true); command.mutate({ action: 'read_business_thread', payload: { thread_id: thread.id } }); }
  const canReply = !!employee && (!thread || thread.employee_id === employee) && ((admin && viewer !== employee) || (!!thread && viewer === employee));
  return (
    <Sheet visible onClose={onClose} title={title}
      footer={canReply ? <>
        <View style={{ flex: 1 }}><Field label={t('Message')} value={body} onChangeText={setBody} multiline maxLength={4000} /></View>
        <Button icon="send" title={t('Send message')} disabled={!body.trim() || command.isPending} onPress={async () => {
          try { await command.mutateAsync({ action: 'send_business_thread_message', payload: { business_id: businessId, anchor_type: type, anchor_id: anchorId || null, body: body.trim() } }); setBody(''); } catch { /* shown */ }
        }} />
      </> : undefined}>
      {list.length ? list.map((m) => {
        const mine = m.author_id === viewer;
        return (
          <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', backgroundColor: mine ? c.brandSoft : c.cardAlt, borderRadius: 16, padding: 10, gap: 4 }}>
            <Txt v="xs" color={c.inkMuted}>{mine ? t('You') : people.find((p) => p.id === m.author_id)?.full_name || t('Unknown person')} · {dateText(m.created_at, i18n.language, true)}</Txt>
            <Txt v="body" selectable>{m.body}</Txt>
          </View>
        );
      }) : <Txt v="small" color={c.inkMuted}>{t('No discussion messages yet.')}</Txt>}
    </Sheet>
  );
}

function TransferOne({ visible, id, onClose }: { visible: boolean; id: string; onClose: () => void }) {
  const awayToday = useAwayToday();
  const people = useDirectory().data ?? [];
  const mutation = useCommand();
  const { t } = useTranslation();
  return (
    <FormSheet visible={visible} onClose={onClose} title="Move to employee" submitLabel="Move to employee" initial={{ appointment_action: 'reassign' }}
      fields={[
        { name: 'to_id', label: 'Move to', required: true, options: people.filter((p) => p.active !== false && p.role !== 'administrator' && !awayToday(p)).map((p) => ({ value: p.id, label: p.full_name })) },
        { name: 'appointment_action', label: 'Appointment handling', required: true, options: [{ value: 'reassign', label: 'Reassign appointments' }, { value: 'cancel', label: 'Cancel appointments' }] },
      ]}
      onSubmit={async (v) => { const r = await mutation.mutateAsync({ action: 'admin_transfer', payload: { ...v, business_ids: [id] } }); toast(t('{{count}} records moved', { count: (r as Row)?.moved ?? 1 })); onClose(); }}>
      <Txt v="small">{t('Both employees get a notification. Records already with this employee are skipped.')}</Txt>
    </FormSheet>
  );
}

/** Book a call or meeting with a merchant. Times are Cairo time, like the website. */
export function AppointmentSheet({ visible, businessId, record, onClose }: { visible: boolean; businessId?: string; record?: Row; onClose: () => void }) {
  const profile = useSession((s) => s.profile);
  const business = useRows('business_records').data ?? [];
  const mutation = useCommand();
  const fields: FormField[] = [
    ...(!businessId ? [{ name: 'business_id', label: 'Merchants', required: true, options: business.filter((x) => x.kind === 'merchant' && !x.archived && (isAdminRole(profile?.role) || x.owner_id === profile?.id)).map((x) => ({ value: x.id, label: x.name })) }] : []),
    { name: 'kind', label: 'Type', required: true, options: [{ value: 'call', label: 'Call' }, { value: 'meeting', label: 'Meeting' }] },
    { name: 'starts_at', label: 'Starts at', type: 'datetime', required: true, help: 'Saved dates use Cairo time.' },
    { name: 'duration_minutes', label: 'Duration (minutes)', type: 'number', required: true },
    { name: 'meeting_url', label: 'Meeting URL', type: 'url' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ];
  const cairo = (iso?: string) => iso ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(' ', 'T') : '';
  return (
    <FormSheet visible={visible} onClose={onClose} title={record?.id ? 'Edit' : 'Schedule appointment'} fields={fields}
      initial={{ kind: 'call', duration_minutes: 30, ...record, starts_at: cairo(record?.starts_at) }}
      onSubmit={async (v) => {
        await mutation.mutateAsync({ action: 'schedule_appointment', payload: { ...v, ...(businessId ? { business_id: businessId } : {}), starts_at: fromZonedTime(v.starts_at, 'Africa/Cairo').toISOString() } });
        onClose();
      }} />
  );
}

/** A recorded meeting with the merchant; the guest link goes to the merchant on WhatsApp. */
function MeetingSheet({ visible, businessId, onClose }: { visible: boolean; businessId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const mutation = useCommand();
  return (
    <FormSheet visible={visible} onClose={onClose} title="Book a recorded meeting"
      fields={[{ name: 'title', label: 'Title', required: true }, { name: 'starts_at', label: 'Date and time', type: 'datetime', required: true, help: 'Saved dates use Cairo time.' }, { name: 'duration_minutes', label: 'Duration (minutes)', type: 'number', required: true }]}
      initial={{ duration_minutes: 30 }}
      onSubmit={async (v) => {
        const res = (await mutation.mutateAsync({ action: 'create_meeting', payload: { title: v.title, duration_minutes: v.duration_minutes, business_id: businessId, kind: 'merchant', starts_at: fromZonedTime(v.starts_at, 'Africa/Cairo').toISOString() } })) as Row;
        onClose();
        const meetingId = res?.id;
        if (!meetingId) return;
        try { await serverCommand('meeting_guest_send', { meeting_id: meetingId, channel: 'whatsapp' }); toast(t('The meeting link was sent to the merchant on WhatsApp.')); }
        catch (e) { toast(String((e as Error).message) === 'NO_PHONE' ? t('The merchant has no phone number.') : t('The meeting link was not sent. Try again.')); }
      }} />
  );
}

function ProductSheet({ visible, businessId, onClose }: { visible: boolean; businessId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const mutation = useCommand();
  const lookups = useRows('lookup_values').data ?? [];
  const opts = (k: string) => lookups.filter((x) => x.kind === k && x.active).map((x) => x.name as string);
  return (
    <FormSheet visible={visible} onClose={onClose} title="Add product" initial={{ units_per_pack: 1, min_quantity: 1 }}
      fields={[
        { name: 'name', label: 'Name', required: true }, { name: 'product_type', label: 'Product type', options: opts('product_type'), required: true },
        { name: 'unit', label: 'Unit', options: opts('unit'), required: true }, { name: 'material', label: 'Material' }, { name: 'dimensions', label: 'Dimensions' },
        { name: 'units_per_pack', label: 'Units per pack / roll length', type: 'number', required: true }, { name: 'price', label: 'Price', type: 'number', required: true },
        { name: 'min_quantity', label: 'Minimum quantity', type: 'number', required: true }, { name: 'custom_printing', label: 'Custom printing', type: 'checkbox' }, { name: 'notes', label: 'Notes', type: 'textarea' },
      ]}
      onSubmit={async (v) => { await mutation.mutateAsync({ action: 'add_packaging_product', payload: { ...v, business_id: businessId, effective_on: today() } }); toast(t('Saved successfully')); onClose(); }} />
  );
}

/** Administrator: show the merchant to one employee only, back to the owner, or hide it. */
export function VisibilitySheet({ visible, row, onClose }: { visible: boolean; row: Row; onClose: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const directory = useDirectory().data ?? [];
  const visibility = useRows('status_filter_visibility').data ?? [];
  const overrides = useRows('employee_filter_visibility').data ?? [];
  const command = useCommand();
  const staff = workspaceStaff(directory);
  const seer = row.hidden ? null : row.visible_to || row.owner_id || null;
  const canSee = (pid: string) => statusVisibleTo(pid, 'merchant', String(row.status), visibility, overrides);
  const pick = async (mode: 'owner' | 'employee' | 'hidden', employeeId?: string) => {
    try { await command.mutateAsync({ action: 'set_visibility', payload: { ids: [row.id], mode, ...(employeeId ? { employee_id: employeeId } : {}) } }); onClose(); } catch (e) { toast(errorText(e)); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t('Choose who sees this merchant')}>
      <Txt v="small" color={c.inkMuted}>{t('Show this merchant to one employee only')}</Txt>
      {staff.map((p) => {
        const ok = canSee(p.id);
        const active = !row.hidden && seer === p.id;
        return (
          <Pressable key={p.id} disabled={!ok && !active} onPress={() => void pick(p.id === row.owner_id ? 'owner' : 'employee', p.id)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: active ? c.okSoft : c.card, opacity: ok || active ? 1 : 0.5 }}>
            <Icon name={active ? 'circle-check' : 'circle'} size={20} color={active ? c.ok : c.inkFaint} />
            <Txt v="body" style={{ flex: 1 }}>{p.full_name}</Txt>
            {!ok ? <Txt v="xs" color={c.inkMuted}>{t('This status is hidden for this employee')}</Txt> : null}
          </Pressable>
        );
      })}
      <Button kind="ghost" icon="eye-off" title={t('Hidden from employees')} onPress={() => void pick('hidden')} />
    </Sheet>
  );
}
