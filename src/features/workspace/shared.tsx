import { SourceLabel } from '../../ui/SourceIcon';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, useCommand, useDirectory, usePeopleNames, useRows } from '../../portal/lib/api';
import { governorates, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { statusLabel, useStatusRules } from '../../portal/lib/status-labels';
import { addDays, cairoDate, cairoToday, dayKind, dayLabel, lastContactMap, sortStatuses, statusVisibleTo, workspaceStaff } from '../../portal/lib/workspace';
import {
  daysLeft, isPastStart, lastWorkChoices, matchesLastWork, matchesWorkList, periodChipLabel, periodChoices, periodEnd, remainingText,
  workItemsFor, type LastWorkChoice, type PeriodChoice, type WorkListChoice,
} from '../../portal/lib/work-lists';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Card, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Chips, Field, SearchField } from '../../ui/controls';
import { Badge, DataCards, type Column } from '../../ui/data';
import { DateField } from '../../ui/DateField';
import { Picker } from '../../ui/Picker';
import { Sheet, toast } from '../../ui/Overlays';
import { useAwayToday } from '../../features/staff/SuspendedToggle';

/** All rows the workspace pages need. */
export function useSalesData() {
  const directory = useDirectory().data ?? [];
  const business = useRows('business_records').data ?? [];
  const comments = useRows('business_comments').data ?? [];
  const changes = useRows('business_status_changes').data ?? [];
  const listItems = useRows('daily_list_items').data ?? [];
  const workItems = useRows('work_list_items').data ?? [];
  const filters = useRows('admin_filters').data ?? [];
  const members = useRows('admin_filter_members').data ?? [];
  const overrides = useRows('employee_filter_visibility').data ?? [];
  const visibility = useRows('status_filter_visibility').data ?? [];
  const voiceNotes = useRows('business_voice_notes').data ?? [];
  const photoPosts = useRows('business_photo_posts').data ?? [];
  const numbers = useRows('contact_numbers').data ?? [];
  const lastContact = useMemo(() => lastContactMap(comments), [comments]);
  return { directory, business, comments, changes, listItems, workItems, filters, visibility, members, overrides, lastContact, voiceNotes, photoPosts, numbers };
}
export type SalesData = ReturnType<typeof useSalesData>;

export function useWorkProgress(day: string, enabled = true) {
  return useQuery({ queryKey: ['work-list-progress', day], queryFn: () => rpc<Row[]>('work_list_progress', { p_day: day }), enabled: enabled && !!day, staleTime: 15000 });
}

/** The date bar of the workspace and day history pages. */
export function DayBar({ day, setDay }: { day: string; setDay: (d: string) => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const kind = dayKind(day);
  const rtl = i18n.dir() === 'rtl';
  return (
    <Card tight style={{ padding: 10, gap: 6 }}>
      <HRow>
        <Pressable hitSlop={8} onPress={() => setDay(addDays(day, -1))} accessibilityLabel={t('Previous day')} style={{ padding: 6 }}><Icon name={rtl ? 'chevron-right' : 'chevron-left'} size={22} color={c.ink} /></Pressable>
        <View style={{ flex: 1, alignItems: 'center', gap: 3 }}>
          <Txt v="bodyBold">{dayLabel(day, i18n.language)}</Txt>
          <View><Tag tone={kind === 'today' ? 'blue' : kind === 'past' ? 'gray' : 'warn'} text={t(kind === 'today' ? 'Today' : kind === 'past' ? 'Past day' : 'Upcoming day')} /></View>
        </View>
        <Pressable hitSlop={8} onPress={() => setDay(addDays(day, 1))} accessibilityLabel={t('Next day')} style={{ padding: 6 }}><Icon name={rtl ? 'chevron-left' : 'chevron-right'} size={22} color={c.ink} /></Pressable>
      </HRow>
      <HRow gap={8}>
        <View style={{ flex: 1 }}><DateField label={t('Choose a day')} value={day} onChange={(v) => v && setDay(v)} /></View>
        <Button small kind="ghost" title={t('Back to today')} disabled={day === cairoToday()} onPress={() => setDay(cairoToday())} />
      </HRow>
    </Card>
  );
}

export const LAST_WORK_LABELS: Record<LastWorkChoice, string> = { today: 'Today', '3': 'Last 3 days', '7': 'Last 7 days', older7: 'Older than 7 days', older30: 'Older than 30 days', never: 'Never worked on' };

/** The columns of the workspace list (also used by the merchant picker). */
export function useWorkspaceColumns(kind: string, data: SalesData): Column[] {
  const { t, i18n } = useTranslation();
  const people = usePeopleNames().data ?? [];
  const names = (id?: string | null) => (id && (people.find((p) => p.id === id)?.full_name || data.directory.find((p) => p.id === id)?.full_name)) || '';
  const today = cairoToday();
  const openByBusiness = useMemo(() => new Map(data.workItems.filter((item) => !item.ended_at).map((item) => [item.business_id, item])), [data.workItems]);
  const lastComment = useMemo(() => {
    const m = new Map<string, Row>();
    for (const x of data.comments) { const was = m.get(x.business_id); if (!was || String(x.created_at) > String(was.created_at)) m.set(x.business_id, x); }
    return m;
  }, [data.comments]);
  const locale = i18n.language === 'ar' ? 'ar-EG' : 'en-GB';
  const when = (at: string) => new Intl.DateTimeFormat(locale, cairoDate(at) === today ? { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' } : { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }).format(new Date(at));
  const kindName: Record<string, string> = { comment: 'Comment', voice: 'Voice note', photo: 'Photo', status: 'Status change' };
  return [
    { key: 'name', label: 'Name' },
    { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} kind={kind as 'merchant'} /> },
    { key: 'owner', label: 'Current owner', render: (r) => names(r.owner_id) || '—' },
    ...(kind === 'merchant' ? [
      { key: 'original_owner', label: 'Original owner (who added it first)', render: (r: Row) => (r.added_by_name ? <Tag tone="blue" text={r.added_by_name} /> : names(r.original_owner_id || r.owner_id) || '—') },
      { key: 'work_list', label: 'On a work list', render: (r: Row) => {
        const item = openByBusiness.get(r.id);
        if (!item) return t('No');
        const left = daysLeft(item.ends_on, today);
        if (left === null) return <Tag tone="red" text={t('The period ended and it was not worked on')} />;
        const rem = remainingText(left);
        return <Tag tone="blue" text={`${names(item.employee_id)} · ${t(rem.key, rem.count !== undefined ? { count: rem.count } : {})}`} />;
      } },
    ] : []),
    { key: 'last_activity', label: 'Last worked on', render: (r) => (r.last_activity_at ? `${cairoDate(r.last_activity_at) === today ? t('Today') : when(r.last_activity_at)} · ${t(kindName[r.last_activity_kind as string] || 'Comment')}` : t('Never worked on')) },
    ...(kind === 'merchant' ? [{ key: 'visible_to', label: 'Who sees it now', render: (r: Row) => (r.hidden ? <Tag tone="gray" text={t('Hidden (pulled back)')} /> : r.visible_to ? <Tag tone="blue" text={names(r.visible_to) || '—'} /> : t('Shown to the owner')) }] : []),
    { key: 'source', label: 'Source', render: (r) => <SourceLabel name={r.source} text={r.source ? t(r.source) : undefined} /> },
    { key: 'last_comment', label: 'Comments', render: (r) => lastComment.get(r.id)?.body || '—' },
  ];
}

/* ------------------------------------------------ merchant filters + picker */

export function useMerchantFilters() {
  const [f, setF] = useState({ status: '', owner: '', originalOwner: '', visibleTo: '', workList: '' as WorkListChoice | '', lastWork: '' as LastWorkChoice | '', source: '', category: '', governorate: '', from: '', to: '', search: '', archived: 'active' });
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const reset = () => setF({ status: '', owner: '', originalOwner: '', visibleTo: '', workList: '', lastWork: '', source: '', category: '', governorate: '', from: '', to: '', search: '', archived: 'active' });
  return { f, set, reset };
}
export type MerchantFilters = ReturnType<typeof useMerchantFilters>;

export function applyMerchantFilters(rows: Row[], { f }: MerchantFilters, workItems: Row[], progress: Row[], numbers: Row[] = []): Row[] {
  const query = f.search.trim().toLowerCase();
  const digits = query.replace(/\D/g, '');
  const withPhone = new Set(digits.length >= 3 ? numbers.filter((r) => String(r.normalized_number || r.number || '').includes(digits)).map((r) => r.business_id) : []);
  return rows.filter((row) =>
    (f.archived === 'all' || (f.archived === 'archived' ? !!row.archived : !row.archived)) && (!f.status || row.status === f.status) && (!f.owner || row.owner_id === f.owner) &&
    (!f.originalOwner || (f.originalOwner.startsWith('name:') ? row.added_by_name === f.originalOwner.slice(5) : (row.original_owner_id || row.owner_id) === f.originalOwner)) &&
    (!f.visibleTo || (f.visibleTo === 'owner' ? !row.visible_to && !row.hidden : f.visibleTo === 'hidden' ? !!row.hidden : row.visible_to === f.visibleTo)) &&
    (!f.source || row.source === f.source) && (!f.category || row.category === f.category) && (!f.governorate || row.governorate === f.governorate) &&
    (!f.from || row.added_on >= f.from) && (!f.to || row.added_on <= f.to) && (!query || row.name.toLowerCase().includes(query) || withPhone.has(row.id)) &&
    matchesWorkList(row.id, f.workList, workItems, progress) && matchesLastWork(row.last_activity_at ? { at: row.last_activity_at, kind: row.last_activity_kind || 'comment' } : undefined, f.lastWork));
}

export function MerchantFilterBar({ filters, people, rows }: { filters: MerchantFilters; people: Row[]; rows: Row[] }) {
  const awayToday = useAwayToday();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { f, set } = filters;
  const staff = workspaceStaff(people);
  const all = { value: '', label: t('All') };
  const values = (k: string) => [...new Set(rows.map((r) => String(r[k] || '')).filter(Boolean))].sort();
  const originals = [
    ...[...new Set(rows.map((r) => String(r.original_owner_id || r.owner_id || '')).filter(Boolean))].map((id) => ({ value: id, label: people.find((p) => p.id === id)?.full_name || '—' })),
    ...[...new Set(rows.map((r) => String(r.added_by_name || '')).filter(Boolean))].map((n) => ({ value: `name:${n}`, label: n })),
  ];
  const active = Object.entries(f).filter(([k, v]) => k !== 'search' && v && !(k === 'archived' && v === 'active')).length;
  return (
    <View style={{ gap: 8 }}>
      <SearchField value={f.search} onChange={set('search')} placeholder={t('Search by name or phone')} />
      <HRow gap={8}>
        <Button small kind="soft" icon="sliders-horizontal" title={`${t('Filters')}${active ? ` (${active})` : ''}`} style={{ flex: 1 }} onPress={() => setOpen((v) => !v)} />
        {active ? <Button small kind="ghost" title={t('Clear filters')} onPress={filters.reset} /> : null}
      </HRow>
      {open ? <Card>
        <Picker label={t('Status')} value={f.status} onChange={set('status')} options={[all, ...sortStatuses('merchant', []).map((v) => ({ value: v, label: t(label(v)) }))]} />
        <Picker label={t('Original owner (who added it first)')} value={f.originalOwner} onChange={set('originalOwner')} options={[all, ...originals]} />
        <Picker label={t('Current owner')} value={f.owner} onChange={set('owner')} options={[all, ...staff.filter((p) => !awayToday(p) || p.id === f.owner).map((p) => ({ value: p.id, label: p.full_name }))]} />
        <Picker label={t('Who sees it now')} value={f.visibleTo} onChange={set('visibleTo')} options={[{ value: '', label: t('Everyone') }, { value: 'owner', label: t('Shown to the owner') }, { value: 'hidden', label: t('Hidden from employees') }, ...staff.filter((p) => rows.some((r) => r.visible_to === p.id)).map((p) => ({ value: p.id, label: `${t('Shown to a specific employee')}: ${p.full_name}` }))]} />
        <Picker label={t('Work list filter')} value={f.workList} onChange={set('workList')} options={[all, { value: 'now', label: t('On a list now') }, { value: 'worked', label: t('Worked on it') }, { value: 'pending', label: t('Not worked on yet') }, { value: 'expired', label: t('The period ended without work') }, { value: 'none', label: t('Not on a list') }]} />
        <Picker label={t('Last worked on')} value={f.lastWork} onChange={set('lastWork')} options={[{ value: '', label: t('Any time') }, ...lastWorkChoices.map((v) => ({ value: v, label: t(LAST_WORK_LABELS[v]) }))]} />
        <Picker label={t('Source')} value={f.source} onChange={set('source')} options={[all, ...values('source').map((v) => ({ value: v, label: t(v) }))]} />
        <Picker label={t('Category')} value={f.category} onChange={set('category')} options={[all, ...values('category').map((v) => ({ value: v, label: t(v) }))]} />
        <Picker label={t('Governorate')} value={f.governorate} onChange={set('governorate')} options={[all, ...(governorates as readonly string[]).map((v) => ({ value: v, label: t(v) }))]} />
        <HRow gap={8}>
          <View style={{ flex: 1 }}><DateField label={t('From')} value={f.from} clearable onChange={set('from')} /></View>
          <View style={{ flex: 1 }}><DateField label={t('To')} value={f.to} clearable onChange={set('to')} /></View>
        </HRow>
        <Picker label={t('Records')} value={f.archived} onChange={set('archived')} options={[{ value: 'active', label: t('Active records') }, { value: 'archived', label: t('Archived') }, { value: 'all', label: t('All records') }]} />
      </Card> : null}
    </View>
  );
}

/** The full merchant picker: every merchant filter, select all, and a counter. */
export function MerchantPicker({ selected, onClose, onDone, busy = false }: { selected: string[]; onClose: () => void; onDone: (ids: string[]) => void; busy?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const data = useSalesData();
  const people = usePeopleNames().data ?? [];
  const rules = useStatusRules().data ?? [];
  const [ids, setIds] = useState(selected);
  const filters = useMerchantFilters();
  const progress = useWorkProgress(cairoToday()).data ?? [];
  const rows = useMemo(() => data.business.filter((r) => r.kind === 'merchant'), [data.business]);
  const shown = applyMerchantFilters(rows, filters, data.workItems, progress, data.numbers);
  const open = new Set(data.workItems.filter((i) => !i.ended_at).map((i) => i.business_id));
  const allShown = shown.length > 0 && shown.every((r) => ids.includes(r.id));
  return (
    <Sheet visible onClose={onClose} title={t('Choose merchants')}
      footer={<HRow gap={8} style={{ flex: 1 }}>
        <Txt v="bodyBold" style={{ flex: 1 }}>{t('{{count}} selected', { count: ids.length })}</Txt>
        <Button kind="ghost" title={t('Clear')} disabled={busy || !ids.length} onPress={() => setIds([])} />
        <Button title={t('Done')} disabled={busy} onPress={() => onDone(ids)} />
      </HRow>}>
      <MerchantFilterBar filters={filters} people={data.directory} rows={rows} />
      <HRow style={{ justifyContent: 'space-between' }}>
        <Txt v="small" color={c.inkMuted}>{t('{{count}} records match', { count: shown.length })}</Txt>
        <Button small kind="ghost" title={t(allShown ? 'Clear' : 'Select all')} onPress={() => setIds(allShown ? ids.filter((id) => !shown.some((r) => r.id === id)) : [...new Set([...ids, ...shown.map((r) => r.id)])])} />
      </HRow>
      <DataCards rows={shown.slice(0, 300)} selection={ids} onSelection={setIds} columns={[
        { key: 'name', label: 'Name' },
        { key: 'status', label: 'Status', render: (r) => <Tag tone="gray" text={t(statusLabel('merchant', String(r.status), rules))} /> },
        { key: 'owner', label: 'Current owner', render: (r) => people.find((p) => p.id === r.owner_id)?.full_name || '—' },
        { key: 'work_list', label: 'On a work list', render: (r) => t(open.has(r.id) ? 'On a list now' : 'No') },
      ]} />
      {shown.length > 300 ? <Txt v="xs" color={c.inkMuted}>{t('Use the filters to narrow the list.')}</Txt> : null}
    </Sheet>
  );
}

/* ------------------------------------------------ distribution schedule */

export function AssignSheet({ employeeId, selectedIds, onClose, onDone }: { employeeId?: string; selectedIds?: string[]; onClose: () => void; onDone?: () => void }) {
  const awayToday = useAwayToday();
  const { t } = useTranslation();
  const { c } = useTheme();
  const data = useSalesData();
  const command = useCommand();
  const staff = workspaceStaff(data.directory);
  const [employee, setEmployee] = useState(employeeId || staff[0]?.id || '');
  const [startsOn, setStartsOn] = useState(cairoToday());
  const [choice, setChoice] = useState<PeriodChoice>('week');
  const [endsOn, setEndsOn] = useState(periodEnd(cairoToday(), 'week'));
  const [filterId, setFilterId] = useState('');
  const [count, setCount] = useState('10');
  const [picked, setPicked] = useState<string[]>(selectedIds || []);
  const [picker, setPicker] = useState(false);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [error, setError] = useState('');
  const openForEmployee = useMemo(() => new Set(workItemsFor(data.workItems, employee).map((i) => i.business_id)), [data.workItems, employee]);
  const alreadyOnList = picked.filter((id) => openForEmployee.has(id)).length;
  const hiddenStatuses = filterId ? [] : [...new Set(data.business.filter((r) => picked.includes(r.id) && !statusVisibleTo(employee, 'merchant', String(r.status), data.visibility, data.overrides)).map((r) => String(r.status)))];
  const name = staff.find((p) => p.id === employee)?.full_name || '';
  const startBad = isPastStart(startsOn);
  const endBad = !endsOn || endsOn < startsOn;
  const total = filterId ? Number(count || 0) : picked.length;
  const ready = !!employee && !startBad && !endBad && total > 0;
  const submit = async () => {
    setError('');
    try {
      const result = await command.mutateAsync({ action: 'assign_work_list', payload: filterId
        ? { employee_id: employee, starts_on: startsOn, ends_on: endsOn, filter_id: filterId, count: Number(count) }
        : { employee_id: employee, starts_on: startsOn, ends_on: endsOn, business_ids: picked } });
      toast(t('Merchants scheduled: {{count}}', { count: Number(result?.added ?? 0) }));
      if (Number(result?.skipped ?? 0) > 0) toast(t('These merchants are already on an open list: {{count}}', { count: Number(result?.skipped ?? 0) }));
      onDone?.(); onClose();
    } catch (e) {
      const m = String((e as Error).message || '');
      const st = m.startsWith('STATUS_HIDDEN_FOR_EMPLOYEE:') ? m.split(':')[1]?.split(',') : null;
      if (st?.length) setBlocked(st); else setError(errorText(e));
    }
  };
  const showStatus = (status: string) => void command.mutateAsync({ action: 'set_employee_filter_visibility', payload: { employee_id: employee, kind: 'merchant', filter_key: `status:${status}`, visible: true } }).then(() => setBlocked([])).catch(() => {});
  return (
    <Sheet visible onClose={onClose} title={t('Distribution schedule')}
      footer={<Button icon="calendar-plus" title={t("Add {{count}} merchants to {{name}}'s list", { count: total, name })} style={{ flex: 1 }} disabled={!ready || command.isPending} onPress={() => void submit()} />}>
      <Card tight><HRow gap={8} style={{ alignItems: 'flex-start' }}><Icon name="eye" size={18} color={c.blue} /><View style={{ flex: 1 }}><Txt v="bodyBold">{t('Showing merchants to one employee')}</Txt><Txt v="xs" color={c.inkMuted}>{t('Showing to an employee keeps the merchant with its owner, and you can pull it back at any time.')}</Txt></View></HRow></Card>
      <Card tight style={{ borderWidth: 1.5, borderColor: c.blue }}><HRow gap={8} style={{ alignItems: 'flex-start' }}><Icon name="layout-list" size={18} color={c.blue} /><View style={{ flex: 1 }}><Txt v="bodyBold">{t('Distribution schedule')}</Txt><Txt v="xs" color={c.inkMuted}>{t("The distribution schedule puts merchants on an employee's list for a number of days, then returns them as they were before.")}</Txt></View></HRow></Card>
      <Card tight style={{ backgroundColor: c.warnSoft }}><HRow gap={8} style={{ alignItems: 'flex-start' }}><Icon name="triangle-alert" size={17} color={c.warn} /><Txt v="xs" style={{ flex: 1 }}>{t("Warning: when the period ends these merchants disappear from the employee's list and go back to how they were before the distribution. The merchants they did not work on appear in the day history marked «Not worked on».")}</Txt></HRow></Card>
      <Txt v="xs" color={c.inkMuted}>{t('Any comment, voice note, photo or status change counts as work on the merchant.')}</Txt>
      <Picker label={t('Employee')} value={employee} onChange={setEmployee} options={staff.filter((p) => !awayToday(p) || p.id === employee).map((p) => ({ value: p.id, label: p.full_name }))} />
      <Txt v="bodyBold">{t('Period')}</Txt>
      <Chips bleed={false} items={periodChoices.map((v) => ({ key: v, label: t(periodChipLabel(v)) }))} value={choice} onChange={(v) => { setChoice(v); setEndsOn(periodEnd(startsOn, v, endsOn)); }} />
      <HRow gap={8}>
        <View style={{ flex: 1 }}><DateField label={t('From')} value={startsOn} min={cairoToday()} onChange={(v) => { if (!v) return; setStartsOn(v); setEndsOn(periodEnd(v, choice, endsOn)); }} /></View>
        <View style={{ flex: 1 }}><DateField label={t('To')} value={endsOn} min={startsOn} onChange={setEndsOn} /></View>
      </HRow>
      {startBad || endBad ? <Txt v="small" color={c.brand}>{t(startBad ? 'The start may not be in the past.' : 'The end must be on or after the start.')}</Txt> : null}
      <Txt v="h3">{t('Choose merchants')}</Txt>
      <Picker label={t('From filter')} value={filterId} onChange={(v) => { setFilterId(v); setPicked([]); }} options={[{ value: '', label: t('Chosen merchants') }, ...data.filters.filter((f) => f.kind === 'merchant' && f.active).sort((a, b) => a.position - b.position).map((f) => ({ value: f.id, label: f.name }))]} />
      {filterId ? <Field label={t('Count')} keyboardType="number-pad" value={count} onChangeText={setCount} /> : (
        <HRow gap={8}>
          <Button small kind="soft" icon="users" title={t('Choose merchants')} onPress={() => setPicker(true)} />
          <Txt v="bodyBold" style={{ flex: 1 }}>{t('{{count}} selected', { count: picked.length })}</Txt>
          {picked.length ? <Button small kind="ghost" title={t('Clear')} onPress={() => setPicked([])} /> : null}
        </HRow>
      )}
      {!filterId && picked.length ? data.business.filter((r) => picked.includes(r.id)).map((r) => (
        <HRow key={r.id} gap={8}><Txt v="small" style={{ flex: 1 }}>{r.name}</Txt><Badge value={r.status} />{openForEmployee.has(r.id) ? <Txt v="xs" color={c.inkMuted}>{t('On a work list')}</Txt> : null}</HRow>
      )) : null}
      {alreadyOnList > 0 ? <Txt v="small" color={c.warn}>{t('These merchants are already on an open list: {{count}}', { count: alreadyOnList })}</Txt> : null}
      {hiddenStatuses.length || blocked.length ? <Card style={{ backgroundColor: c.warnSoft }}>
        <Txt v="small">{t('Some merchants have a status hidden from {{name}}. Show these statuses to them first:', { name })}</Txt>
        {[...new Set([...hiddenStatuses, ...blocked])].map((s) => <Button key={s} small kind="soft" disabled={command.isPending} title={t('Show “{{status}}” to {{name}}', { status: t(statusLabel('merchant', s, data.visibility)), name })} onPress={() => showStatus(s)} />)}
      </Card> : null}
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
      {picker ? <MerchantPicker selected={picked} busy={command.isPending} onClose={() => setPicker(false)} onDone={(ids) => { setPicked(ids); setPicker(false); }} /> : null}
    </Sheet>
  );
}

export const openMerchant = (id: string) => router.push(`/merchants/${id}` as Href);
