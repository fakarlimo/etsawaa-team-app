import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, useCommand, usePeopleNames } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { statusLabel } from '../../portal/lib/status-labels';
import { hasLinkedStore, requireLinkedStore, storeChoicePayload, type StoreChoice } from '../../portal/lib/site-stores';
import { cairoDate, cairoToday, dayKind, dayLabel, filterMembers, sortStatuses, workspaceStaff } from '../../portal/lib/workspace';
import { daysLeft, lastWorkChoices, matchesLastWork, matchesWorkList, periodLabel, remainingText, workItemsFor, workSources, workedWithin, type LastWorkChoice, type WorkListChoice } from '../../portal/lib/work-lists';
import { sortStaff } from '../../portal/lib/staff-order';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Card, HeaderButton, Icon, Progress, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Chips, Field, SearchField } from '../../ui/controls';
import { DataCards } from '../../ui/data';
import { Picker } from '../../ui/Picker';
import { SuspendedToggle, useAwayToday } from '../staff/SuspendedToggle';
import { hideAway } from '../../portal/lib/staff-visibility';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { FormSheet } from '../../ui/RecordForm';
import { Screen } from '../../ui/Screen';
import { confirmAction } from '../../ui/confirm';
import { StorePicker } from '../business/BusinessForm';
import { VisibilitySheet } from '../business/Detail';
import { StaffGroupIcon } from '../admin/People';
import { AssignSheet, DayBar, LAST_WORK_LABELS, openMerchant, useSalesData, useWorkProgress, useWorkspaceColumns, type SalesData } from './shared';

type Kind = 'merchant' | 'shipping' | 'packaging';
const ROUTE: Record<Kind, string> = { merchant: 'merchants', shipping: 'shipping', packaging: 'packaging' };

function EmployeeCard({ name, employeeId, items, worked, onAdd, day }: { name: string; employeeId: string; items: Row[]; worked: number; onAdd: (id: string) => void; day: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const total = items.length;
  const pct = total ? Math.round((worked / total) * 100) : 0;
  const first = items.length ? items.reduce((a, b) => (a.starts_on <= b.starts_on ? a : b)) : null;
  const last = items.length ? items.reduce((a, b) => (a.ends_on >= b.ends_on ? a : b)) : null;
  const period = first && last ? periodLabel({ starts_on: first.starts_on, ends_on: last.ends_on }, i18n.language) : null;
  const left = last ? daysLeft(last.ends_on, day) : null;
  const rem = left === null ? null : remainingText(left);
  return (
    <Card onPress={() => router.push(`/workspace/employees/${employeeId}` as Href)} style={{ width: 230, gap: 6 }}>
      <HRow gap={6}><Txt v="bodyBold" style={{ flex: 1 }} lines={1}>{name}</Txt><StaffGroupIcon profileId={employeeId} /></HRow>
      {total === 0 ? <>
        <Txt v="small" color={c.inkMuted}>{t('No work list')}</Txt>
        {day >= cairoToday() ? <Button small kind="soft" icon="calendar-plus" title={t('Add from the distribution schedule')} onPress={() => onAdd(employeeId)} /> : null}
      </> : <>
        <Txt v="xs" color={c.inkMuted}>{t(period!.key, period!.values)}{rem ? ` · ${t(rem.key, rem.count !== undefined ? { count: rem.count } : {})}` : ''}</Txt>
        <Progress value={pct / 100} tone={pct >= 80 ? 'ok' : 'brand'} />
        <Txt v="xs" color={c.inkMuted}>{t('Worked on {{done}} of {{total}} · {{left}} not worked yet', { done: worked, total, left: total - worked })}</Txt>
      </>}
    </Card>
  );
}

export function WorkspacePage() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const cache = useQueryClient();
  const mutation = useCommand();
  const data = useSalesData();
  const { business, workItems, filters, visibility, members } = data;
  const people = usePeopleNames().data ?? [];
  const [kind, setKind] = useState<Kind>('merchant');
  const [day, setDay] = useState(cairoToday());
  const [statusFilter, setStatusFilter] = useState('');
  const [filterId, setFilterId] = useState('');
  const [archive, setArchive] = useState('active');
  const [owner, setOwner] = useState('');
  const [originalOwner, setOriginalOwner] = useState('');
  const [visibleTo, setVisibleTo] = useState('');
  const [workList, setWorkList] = useState<WorkListChoice | ''>('');
  const [lastWork, setLastWork] = useState<LastWorkChoice | ''>('');
  const [search, setSearch] = useState('');
  const [moreFilters, setMoreFilters] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [dialog, setDialog] = useState<'' | 'show' | 'assign' | 'addedby' | 'status' | 'transfer' | 'bulk'>('');
  const [assignFor, setAssignFor] = useState<string | undefined>();
  const [renaming, setRenaming] = useState('');
  const [renameText, setRenameText] = useState('');
  const [visRow, setVisRow] = useState<Row | null>(null);
  const isMerchant = kind === 'merchant';
  const dayK = dayKind(day);
  const progress = useWorkProgress(day, isMerchant).data ?? [];
  const workedIds = useMemo(() => new Set(progress.filter((r) => r.worked).map((r) => r.item_id)), [progress]);
  const currentProgress = useWorkProgress(cairoToday(), isMerchant).data ?? [];
  const statuses = sortStatuses(kind, visibility);
  const nameOf = (id?: string | null) => (id ? people.find((p) => p.id === id)?.full_name || '' : '');
  const base = useMemo(() => business.filter((x) => x.kind === kind && (archive === 'all' || (archive === 'archived' ? !!x.archived : !x.archived))), [business, kind, archive]);
  const activeFilter = filters.find((f) => f.id === filterId && f.kind === kind);
  const filtered = useMemo(() => {
    let rows = base;
    if (activeFilter) rows = filterMembers(rows, activeFilter, members, data.lastContact);
    else if (statusFilter) rows = rows.filter((x) => x.status === statusFilter);
    if (owner) rows = rows.filter((x) => x.owner_id === owner);
    if (isMerchant && originalOwner) rows = rows.filter((x) => (originalOwner.startsWith('name:') ? x.added_by_name === originalOwner.slice(5) : (x.original_owner_id || x.owner_id) === originalOwner));
    if (isMerchant && visibleTo) rows = rows.filter((x) => (visibleTo === 'owner' ? !x.visible_to && !x.hidden : visibleTo === 'hidden' ? !!x.hidden : x.visible_to === visibleTo));
    if (isMerchant && workList) {
      const sources = workSources({ comments: data.comments, voiceNotes: data.voiceNotes, photoPosts: data.photoPosts, changes: data.changes });
      rows = rows.filter((x) => matchesWorkList(x.id, workList, workItems, currentProgress, (item) => workedWithin(item, sources)));
    }
    if (isMerchant && lastWork) rows = rows.filter((x) => matchesLastWork(x.last_activity_at ? { at: x.last_activity_at, kind: x.last_activity_kind || 'comment' } : undefined, lastWork));
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const digits = q.replace(/\D/g, '');
      const withPhone = new Set(digits.length >= 3 ? data.numbers.filter((r) => String(r.normalized_number || r.number || '').includes(digits)).map((r) => r.business_id) : []);
      rows = rows.filter((x) => x.name.toLowerCase().includes(q) || withPhone.has(x.id));
    }
    return rows;
  }, [base, activeFilter, statusFilter, owner, originalOwner, visibleTo, workList, lastWork, search, isMerchant, members, data, workItems, currentProgress]);
  const run = (action: string, payload: Row, message?: string) => mutation.mutateAsync({ action, payload }).then((r) => {
    void cache.invalidateQueries();
    if (message) toast(t(message, { count: Number(r?.moved ?? r?.added ?? r?.removed ?? 0) }));
    setSelection([]); setDialog('');
  }).catch(() => {});
  const changeStatusAll = async (v: Row) => {
    if (v.status === 'onboarded') {
      const stores = new Set<string>();
      for (const b of base.filter((r) => selection.includes(r.id))) {
        const store = v[`site_store_${b.id}`] as StoreChoice;
        requireLinkedStore(v.status, store, b);
        if (store) { if (stores.has(store.id)) throw new Error('SITE_STORE_ALREADY_LINKED'); stores.add(store.id); }
      }
    }
    let n = 0;
    for (const id of selection) {
      const b = base.find((x) => x.id === id);
      if (!b) continue;
      try {
        await mutation.mutateAsync({ action: 'save_business', payload: { id: b.id, kind: b.kind, name: b.name, status: v.status, comment: String(v.comment || '').trim(), version: b.version, ...(v.status === 'onboarded' ? storeChoicePayload(v[`site_store_${b.id}`]) : {}), rejection_reason: b.rejection_reason || '', added_on: b.added_on } });
        n++;
      } catch { /* the toast shows the failure */ }
    }
    if (n) toast(t('Status changed for {{count}} merchants', { count: n }));
    setSelection([]); setDialog('');
  };
  const columns = useWorkspaceColumns(kind, data);
  const allStaff = sortStaff(workspaceStaff(data.directory));
  const awayToday = useAwayToday();
  const [showAway, setShowAway] = useState(false);
  const staff = allStaff.filter((p) => !awayToday(p) || p.id === owner);
  // Board cards: people suspended today are hidden unless they have a list that day.
  const boardStaff = hideAway(allStaff, { show: showAway, away: awayToday,
    hasRecords: (p) => workItemsFor(workItems, p.id).some((i) => i.starts_on <= day && i.ends_on >= day) });
  const today = cairoToday();
  const originalOwnerOptions = useMemo(() => {
    const ids = new Set(base.map((r) => r.original_owner_id || r.owner_id).filter(Boolean));
    const opts = [...ids].map((id) => ({ value: String(id), label: nameOf(String(id)) || t('Unknown person') }));
    for (const n of new Set(base.map((r) => r.added_by_name).filter(Boolean))) opts.push({ value: `name:${n}`, label: String(n) });
    return opts.sort((a, b) => a.label.localeCompare(b.label));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, people]);
  const all = { value: '', label: t('All') };
  const [statusSheet, setStatusSheet] = useState(false);
  const [stores, setStores] = useState<Record<string, StoreChoice>>({});
  const [statusValue, setStatusValue] = useState('');
  const [statusComment, setStatusComment] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState('');
  const viewChip = (key: string, text: string, count: number, on: boolean, onPress: () => void, extra?: React.ReactNode, dim?: boolean, onLong?: () => void) => (
    <Pressable key={key} onPress={onPress} onLongPress={onLong} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: on ? c.red : c.card, opacity: dim ? 0.6 : 1 }}>
      <Txt v="small" color={on ? '#fff' : c.ink}>{text}</Txt>
      <Txt v="xs" color={on ? '#fff' : c.inkMuted}>{count}</Txt>
      {extra}
    </Pressable>
  );
  if (profile && !['administrator', 'team_leader'].includes(profile.role)) return <Screen title={t('Sales workspace')}><Txt v="body">{t('Only administrators can open this page.')}</Txt></Screen>;
  return (
    <Screen title={t('Sales workspace')} sub={dayLabel(today, i18n.language)} onRefresh={() => void cache.invalidateQueries()}
      actions={<HeaderButton icon="sliders-horizontal" label={t('Manage filters')} onPress={() => router.push(`/workspace/filters?kind=${kind}` as Href)} />}>
      <Chips bleed={false} items={(['merchant', 'shipping', 'packaging'] as Kind[]).map((k) => ({ key: k, label: t(k === 'merchant' ? 'Merchants' : k === 'shipping' ? 'Shipping' : 'Packaging') }))} value={kind} onChange={(k) => { setKind(k); setSelection([]); setStatusFilter(''); setFilterId(''); }} />
      <Txt v="h3">{t('Built-in status filters')}</Txt>
      <Txt v="xs" color={c.inkMuted}>{t('Press and hold a status to rename it.')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {viewChip('all', t('All'), base.length, !statusFilter && !filterId, () => { setStatusFilter(''); setFilterId(''); })}
        {statuses.map((s) => {
          const rule = visibility.find((x) => x.kind === kind && x.status === s);
          const visible = rule?.visible !== false || !!rule?.employee_ids?.length;
          return viewChip(s, t(statusLabel(kind, s, visibility)), base.filter((x) => x.status === s).length, statusFilter === s, () => { setStatusFilter(statusFilter === s ? '' : s); setFilterId(''); },
            <Icon name={visible ? 'eye' : 'eye-off'} size={13} color={statusFilter === s ? '#fff' : c.inkFaint} />, !visible, () => { setRenaming(s); setRenameText(rule?.display_name || ''); });
        })}
      </View>
      <Txt v="h3">{t('Admin filters')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {filters.filter((f) => f.kind === kind && f.active).sort((a, b) => (a.position || 0) - (b.position || 0)).map((f) => {
          const shared = f.audience !== 'admin';
          return viewChip(f.id, f.name, filterMembers(base, f, members, data.lastContact).length, filterId === f.id, () => { setFilterId(filterId === f.id ? '' : f.id); setStatusFilter(''); },
            <Icon name={shared ? 'eye' : 'eye-off'} size={13} color={filterId === f.id ? '#fff' : c.inkFaint} />, !shared);
        })}
        <Button small kind="soft" icon="plus" title={t('New filter')} onPress={() => router.push(`/workspace/filters/new?kind=${kind}` as Href)} />
      </View>
      {isMerchant ? <>
        <Txt v="h3">{day === today ? t('Work lists') : t('Work lists of {{day}}', { day: dayLabel(day, i18n.language) })}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Button small kind="soft" icon="list-checks" title={t('My activity')} onPress={() => router.push('/workspace/activity' as Href)} />
          <Button small kind="soft" icon="history" title={t('Day history')} onPress={() => router.push(`/workspace/days?day=${day}` as Href)} />
          <Button small kind="soft" icon="calendar-days" title={t('Schedule')} onPress={() => router.push(`/workspace/schedule?day=${day}` as Href)} />
          <Button small kind="soft" icon="calendar-plus" title={t('Distribution schedule')} onPress={() => { setAssignFor(undefined); setDialog('assign'); }} />
        </View>
        <DayBar day={day} setDay={setDay} />
        {dayK !== 'today' ? <Txt v="small" color={c.inkMuted}>{dayK === 'past' ? t('This is a past day: the table shows the work lists that were running that day, and it is read-only.') : t('Upcoming day: the scheduled lists appear for employees at midnight Cairo time, and the counters start from zero.')}</Txt> : null}
        <View style={{ marginHorizontal: -16 }}>
          <View style={{ flexDirection: 'row' }}>
            <SwipeRow>
              {boardStaff.shown.map((p) => {
                const items = workItemsFor(workItems, p.id).filter((i) => i.starts_on <= day && i.ends_on >= day && (!i.ended_at || cairoDate(String(i.ended_at)) >= day));
                const worked = items.filter((i) => workedIds.has(i.id)).length;
                return <EmployeeCard key={p.id} employeeId={p.id} name={p.full_name} items={items} worked={worked} day={day} onAdd={(id) => { setAssignFor(id); setDialog('assign'); }} />;
              })}
            </SwipeRow>
          </View>
        </View>
        <SuspendedToggle count={boardStaff.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
      </> : <Txt v="small" color={c.inkMuted}>{t('Shipping and packaging have no daily lists.')}</Txt>}
      {isMerchant && dayK !== 'past' ? <HRow gap={8}>
        <Button small kind="ghost" icon="eye-off" title={t('Hide all merchants from employees')} style={{ flex: 1 }} disabled={mutation.isPending || !business.some((r) => r.kind === 'merchant' && !r.hidden)} onPress={async () => {
          const ids = business.filter((r) => r.kind === 'merchant' && !r.hidden).map((r) => r.id);
          if (await confirmAction({ title: 'Hide all merchants from employees', message: '{{count}} merchants will be hidden from employees. Ownership stays the same.', values: { count: String(ids.length) }, confirmLabel: 'Hide from employees', danger: true })) await run('set_visibility', { ids, mode: 'hidden' });
        }} />
        <Button small kind="ghost" icon="eye-off" title={t('Hide all except joined merchants')} style={{ flex: 1 }} disabled={mutation.isPending || !business.some((r) => r.kind === 'merchant' && !r.hidden && r.status !== 'onboarded')} onPress={async () => {
          const ids = business.filter((r) => r.kind === 'merchant' && !r.hidden && r.status !== 'onboarded').map((r) => r.id);
          if (await confirmAction({ title: 'Hide all except joined merchants', message: '{{count}} merchants will be hidden from employees. Merchants that joined the store stay with their employees. Ownership stays the same.', values: { count: String(ids.length) }, confirmLabel: 'Hide from employees', danger: true })) await run('set_visibility', { ids, mode: 'hidden' });
        }} />
      </HRow> : null}
      {!(isMerchant && dayK === 'past') ? <>
        <SearchField value={search} onChange={setSearch} placeholder={t('Search by name or phone')} />
        <Button small kind="soft" icon="sliders-horizontal" title={t('Filters')} onPress={() => setMoreFilters((v) => !v)} />
        {moreFilters ? <Card>
          <Picker label={t('Records')} value={archive} onChange={(v) => { setArchive(v); setSelection([]); }} options={[{ value: 'active', label: t('Active records') }, { value: 'archived', label: t('Archived') }, { value: 'all', label: t('All records') }]} />
          {isMerchant ? <Picker label={t('Original owner (who added it first)')} value={originalOwner} onChange={setOriginalOwner} options={[all, ...originalOwnerOptions]} /> : null}
          <Picker label={t('Current owner')} value={owner} onChange={setOwner} options={[all, ...staff.map((p) => ({ value: p.id, label: p.full_name }))]} />
          {isMerchant ? <>
            <Picker label={t('Who sees it now')} value={visibleTo} onChange={setVisibleTo} options={[{ value: '', label: t('Everyone') }, { value: 'owner', label: t('Shown to the owner') }, { value: 'hidden', label: t('Hidden from employees') }, ...staff.filter((p) => base.some((x) => x.visible_to === p.id)).map((p) => ({ value: p.id, label: `${t('Shown to a specific employee')}: ${p.full_name}` }))]} />
            <Picker label={t('Work list filter')} value={workList} onChange={(v) => setWorkList(v as WorkListChoice | '')} options={[all, { value: 'now', label: t('On a list now') }, { value: 'worked', label: t('Worked on it') }, { value: 'pending', label: t('Not worked on yet') }, { value: 'expired', label: t('The period ended without work') }, { value: 'none', label: t('Not on a list') }]} />
            <Picker label={t('Last worked on')} value={lastWork} onChange={(v) => setLastWork(v as LastWorkChoice | '')} options={[{ value: '', label: t('Any time') }, ...lastWorkChoices.map((v) => ({ value: v, label: t(LAST_WORK_LABELS[v]) }))]} />
          </> : null}
        </Card> : null}
        {selection.length ? <Card style={{ backgroundColor: c.blueSoft }}>
          <HRow><Txt v="bodyBold" style={{ flex: 1 }}>{t('{{count}} selected', { count: selection.length })}</Txt><Button small kind="ghost" title={t('Clear')} onPress={() => setSelection([])} /></HRow>
          <Button small icon="list" title={t('Actions')} onPress={() => setDialog('bulk')} />
        </Card> : null}
        <Txt v="small" color={c.inkMuted}>{t('{{count}} records match', { count: filtered.length })}</Txt>
        <DataCards rows={filtered} columns={columns} onRow={(r) => router.push(`/${ROUTE[kind]}/${r.id}` as Href)} selection={selection} onSelection={setSelection}
          trailing={isMerchant ? (r) => <Pressable hitSlop={8} onPress={() => setVisRow(r)} accessibilityLabel={t('Who sees it')} style={{ padding: 4 }}><Icon name={r.hidden ? 'eye-off' : 'eye'} size={18} color={c.blue} /></Pressable> : undefined} />
      </> : <PastDay day={day} data={data} progress={progress} />}
      <Sheet visible={dialog === 'bulk'} onClose={() => setDialog('')} title={t('{{count}} selected', { count: selection.length })}>
        {isMerchant ? <>
          <Button kind="soft" icon="eye" title={t('Show to employee')} onPress={() => setDialog('show')} />
          <Button kind="soft" icon="calendar-plus" title={t('Add to a work list')} onPress={() => { setAssignFor(undefined); setDialog('assign'); }} />
          <Button kind="soft" icon="eye-off" title={t('Hide from employees')} onPress={() => void run('set_visibility', { ids: selection, mode: 'hidden' })} />
          <Button kind="soft" title={t('Show to owner again')} onPress={() => void run('set_visibility', { ids: selection, mode: 'owner' })} />
        </> : null}
        <Button kind="soft" icon="arrow-left-right" title={t('Transfer ownership')} onPress={() => setDialog('transfer')} />
        <Button kind="soft" icon="user-pen" title={t('Set added by')} onPress={() => setDialog('addedby')} />
        <Button kind="soft" icon="tag" title={t('Change status')} onPress={() => { setDialog(''); setStatusValue(''); setStatusComment(''); setStores({}); setStatusError(''); setStatusSheet(true); }} />
      </Sheet>
      <FormSheet visible={dialog === 'show'} onClose={() => setDialog('')} title="Show to employee" submitLabel="Show to employee" fields={[{ name: 'employee_id', label: 'Employee', required: true, options: staff.map((p) => ({ value: p.id, label: p.full_name })) }]}
        onSubmit={async (v) => { await run('set_visibility', { ids: selection, mode: 'employee', employee_id: v.employee_id }); }}>
        <Txt v="small" color={c.inkMuted}>{t('The merchants will be shown to the chosen employee without changing their owner.')}</Txt>
      </FormSheet>
      {dialog === 'assign' ? <AssignSheet key={`assign:${assignFor || ''}`} employeeId={assignFor} selectedIds={selection} onClose={() => setDialog('')} onDone={() => setSelection([])} /> : null}
      <FormSheet visible={dialog === 'addedby'} onClose={() => setDialog('')} title="Set added by" fields={[{ name: 'name', label: 'Name', required: true }]}
        onSubmit={async (v) => { await run('set_added_by', { ids: selection, name: v.name }, 'Merchants updated: {{count}}'); }}>
        <Txt v="small" color={c.inkMuted}>{t('Only merchants without a name are updated.')}</Txt>
      </FormSheet>
      <FormSheet visible={dialog === 'transfer'} onClose={() => setDialog('')} title="Transfer ownership" initial={{ appointment_action: 'reassign' }}
        fields={[{ name: 'to_id', label: 'Move to', required: true, options: data.directory.filter((x) => x.active !== false && !awayToday(x)).map((x) => ({ value: x.id, label: x.full_name })) },
          { name: 'appointment_action', label: 'Appointment handling', required: true, options: [{ value: 'reassign', label: 'Reassign appointments' }, { value: 'cancel', label: 'Cancel appointments' }] }]}
        onSubmit={async (v) => { const r = await mutation.mutateAsync({ action: 'admin_transfer', payload: { ...v, business_ids: selection } }); toast(t('{{count}} records moved', { count: (r as Row)?.moved ?? selection.length })); setDialog(''); setSelection([]); }}>
        <Txt v="small" color={c.inkMuted}>{t('Both employees get a notification. Records already with this employee are skipped.')}</Txt>
      </FormSheet>
      <Sheet visible={statusSheet} onClose={() => setStatusSheet(false)} title={t('Change status')}
        footer={<Button title={t('Save')} style={{ flex: 1 }} disabled={statusBusy || !statusValue || !statusComment.trim()} onPress={async () => {
          setStatusBusy(true); setStatusError('');
          try { const v: Row = { status: statusValue, comment: statusComment }; for (const [id, s] of Object.entries(stores)) v[`site_store_${id}`] = s; await changeStatusAll(v); setStatusSheet(false); }
          catch (e) { setStatusError(errorText(e)); } finally { setStatusBusy(false); }
        }} />}>
        <Picker label={t('New status')} required value={statusValue} onChange={setStatusValue} options={statuses.map((s) => ({ value: s, label: t(statusLabel(kind, s, visibility)) }))} />
        <Field label={t('Comment (required)')} multiline value={statusComment} onChangeText={setStatusComment} />
        {statusValue === 'onboarded' ? base.filter((r) => selection.includes(r.id) && !hasLinkedStore(r)).map((r) => (
          <View key={r.id} style={{ gap: 4 }}><Txt v="bodyBold">{t('Store for {{merchant}}', { merchant: r.name })}</Txt><StorePicker record={r} value={stores[r.id]} editable joining={r.status !== 'onboarded'} onChange={(s) => setStores((o) => ({ ...o, [r.id]: s }))} /></View>
        )) : null}
        {statusError ? <Txt v="small" color={c.brand}>{t(statusError)}</Txt> : null}
      </Sheet>
      <Popup visible={!!renaming} onClose={() => setRenaming('')}>
        <Txt v="h2">{t('Rename status')}</Txt>
        <Txt v="small" color={c.inkMuted}>{t('Original name: {{name}}', { name: t(label(renaming)) })}</Txt>
        <Field label={t('The name everyone sees')} value={renameText} maxLength={40} onChangeText={setRenameText} placeholder={t(label(renaming))} />
        <HRow><Button kind="ghost" title={t('Close')} style={{ flex: 1 }} onPress={() => setRenaming('')} />
          <Button title={t('Save the name')} style={{ flex: 1 }} disabled={mutation.isPending} onPress={() => void run('rename_status', { kind, status: renaming, name: renameText }, 'Saved successfully').then(() => setRenaming(''))} /></HRow>
      </Popup>
      {visRow ? <VisibilitySheet visible row={visRow} onClose={() => { setVisRow(null); void cache.invalidateQueries(); }} /> : null}
    </Screen>
  );
}

function SwipeRow({ children }: { children: React.ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>{children}</ScrollView>;
}

/** The status a merchant had at the end of a Cairo day. */
export function statusAtEndOf(day: string, businessId: string, changes: Row[], current?: string): string {
  const own = changes.filter((x) => x.business_id === businessId).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const before = own.filter((x) => cairoDate(String(x.created_at)) <= day);
  if (before.length) return String(before[before.length - 1].to_status || '');
  const after = own.find((x) => cairoDate(String(x.created_at)) > day);
  return String(after ? after.from_status || '' : current || '');
}

function PastDay({ day, data, progress }: { day: string; data: SalesData; progress: Row[] }) {
  const { t, i18n } = useTranslation();
  const people = usePeopleNames().data ?? [];
  const [tab, setTab] = useState<'' | 'worked' | 'pending'>('');
  const [employee, setEmployee] = useState('');
  const staff = sortStaff(workspaceStaff(data.directory));
  const nameOf = (id: string) => people.find((p) => p.id === id)?.full_name || '—';
  const rows = data.workItems.filter((i) => i.starts_on <= day && i.ends_on >= day && (!i.ended_at || cairoDate(String(i.ended_at)) >= day)).map<Row>((item) => {
    const r = progress.find((x) => x.item_id === item.id);
    const b = data.business.find((x) => x.id === item.business_id);
    return { ...(b || {}), id: item.id, business_id: item.business_id, name: b?.name || item.business_id, employee_id: item.employee_id, starts_on: item.starts_on, ends_on: item.ends_on,
      status_then: statusAtEndOf(day, item.business_id, data.changes, b?.status), worked: !!r?.worked_on_day, last_work_at: r?.last_work_at || null, last_work_kind: r?.last_work_kind || null };
  }).filter((r) => !employee || r.employee_id === employee);
  const worked = rows.filter((r) => r.worked).length;
  const shown = rows.filter((r) => !tab || (tab === 'worked' ? r.worked : !r.worked));
  const locale = i18n.language === 'ar' ? 'ar-EG' : 'en-GB';
  const when = (at: string) => new Intl.DateTimeFormat(locale, cairoDate(at) === day ? { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' } : { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }).format(new Date(at));
  const short = (d: string) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00Z`));
  const kindName: Record<string, string> = { comment: 'Comment', voice: 'Voice note', photo: 'Photo', status: 'Status change' };
  return (
    <View style={{ gap: 10 }}>
      <Picker label={t('Employee')} value={employee} onChange={setEmployee} options={[{ value: '', label: t('All day lists') }, ...staff.map((p) => ({ value: p.id, label: p.full_name }))]} />
      <Chips bleed={false} items={[{ key: '' as const, label: t('All day lists'), count: rows.length }, { key: 'worked' as const, label: t('Worked on'), count: worked }, { key: 'pending' as const, label: t('Not worked on'), count: rows.length - worked }]} value={tab} onChange={setTab} />
      <DataCards rows={shown} empty="No work lists for this day" onRow={(r) => openMerchant(r.business_id)} columns={[
        { key: 'name', label: 'Name' }, { key: 'employee', label: 'Employee', render: (r) => nameOf(r.employee_id) },
        { key: 'period', label: 'Period', render: (r) => (r.starts_on === r.ends_on ? short(r.starts_on) : `${short(r.starts_on)} – ${short(r.ends_on)}`) },
        { key: 'worked', label: 'Result on that day', render: (r) => <Tag tone={r.worked ? 'ok' : 'warn'} text={t(r.worked ? 'Worked on' : 'Not worked on')} /> },
        { key: 'done', label: 'What was done', render: (r) => (r.last_work_at ? `${t(kindName[r.last_work_kind as string] || 'Comment')} ${when(r.last_work_at)}` : '—') },
        { key: 'status_then', label: 'The status that day', render: (r) => (r.status_then ? t(statusLabel('merchant', r.status_then, data.visibility)) : '—') },
      ]} />
    </View>
  );
}
