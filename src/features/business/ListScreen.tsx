import { useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import Storage from 'expo-sqlite/kv-store';
import { rpc, useCommand, useDeleteMerchants, useDirectory, usePeopleNames, useRows } from '../../portal/lib/api';
import { dateText, isAdminRole, type Row } from '../../portal/lib/domain';
import { activityListParams, businessStatusScope, categoryCounts, filterBusinesses, mediaTone, mergeBusinessMeta, missingMerchantData, noOriginalOwner, recordSort, recordSorts, sortRecords, statusOwnerCounts } from '../../portal/lib/merchant-list';
import { merchantsWithWebsite } from '../../portal/lib/merchant-website';
import { customFilterVisibleTo, filterMembers, lastContactMap, sortStatuses, statusVisibleTo } from '../../portal/lib/workspace';
import { daysLeft, remainingText, workMarks } from '../../portal/lib/work-lists';
import { statusLabel } from '../../portal/lib/status-labels';
import { isNewMerchant, merchantActivity, validActivityDay } from '../../portal/lib/work-activity';
import { useWorkActivity, useWorkActivityOnboarded, useWorkActivityPrior } from '../../portal/lib/use-work-activity';
import { cairoToday } from '../../portal/lib/workspace';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font, STATUS, type StatusKey } from '../../theme/tokens';
import { BAR_SPACE, Screen } from '../../ui/Screen';
import { Button, Card, Empty, HeaderButton, Icon, IconBox, Row as HRow, StatusPill, Tag, Txt } from '../../ui/primitives';
import { PersonAvatar } from '../team/parts';
import { CheckCircle, Chips, Fab, Field, FilterButton, Note, SearchField, SelectionBar, StatusBoxes, ToggleRow } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { SuspendedMark } from '../../ui/SuspendedMark';
import { sortStaff } from '../../portal/lib/staff-order';
import { hideAway } from '../../portal/lib/staff-visibility';
import { SuspendedToggle, useAwayToday } from '../staff/SuspendedToggle';
import { DateField } from '../../ui/DateField';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { SkeletonScope } from '../../ui/Skeleton';
import { BusinessForm } from './BusinessForm';
import { dirStyle } from '../../ui/textDir';
import { Compare } from './Compare';
import { ActivitySummary } from './ActivitySummary';

export type Kind = 'merchant' | 'shipping' | 'packaging';
const ROUTE = { merchant: 'merchants', shipping: 'shipping', packaging: 'packaging' } as const;
const useWorkProgress = (day: string, enabled: boolean) => useQuery({ queryKey: ['work-list-progress', day], queryFn: () => rpc<Row[]>('work_list_progress', { p_day: day }), enabled: enabled && !!day, staleTime: 15000 });
const FAKE: Row[] = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, name: 'Loading merchant name', status: 'lead', owner: 'Loading', category: 'Loading', last_activity_at: '' }));

/** Merchants, shipping companies or packaging suppliers: the same list, filters and actions as the website. */
export function BusinessList({ kind, tab }: { kind: Kind; tab?: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const admin = isAdminRole(profile?.role);
  const me = profile?.id ?? '';
  const today = cairoToday();
  const [params, setParams] = useState(() => new URLSearchParams());
  // A changed filter shows the list from its top; without this the page stayed at the old place, far down.
  const listRef = useRef<FlashListRef<Row>>(null);
  const toTop = () => requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }));
  const clearAll = () => { setParams(new URLSearchParams()); setAdminFilter(''); setQ(''); toTop(); };
  const set = (k: string, v: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (v === null || v === '') n.delete(k); else n.set(k, v); return n; });
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(false);
  const [form, setForm] = useState(false);
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [compare, setCompare] = useState(false);
  const [del, setDel] = useState<'sel' | 'archive' | null>(null);
  const [adminFilter, setAdminFilter] = useState('');
  const [saveName, setSaveName] = useState<string | null>(null);

  const query = useRows('business_records');
  const meta = useRows('business_list_meta');
  const businesses = useMemo(() => mergeBusinessMeta(query.data || [], meta.data || []), [query.data, meta.data]);
  const people = useDirectory().data ?? [];
  const names = usePeopleNames().data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const awayToday = useAwayToday();
  const [showAway, setShowAway] = useState(false);
  const nameOf = (id?: string) => names.find((p) => p.id === id)?.full_name || people.find((p) => p.id === id)?.full_name;
  const numbers = useRows('contact_numbers').data ?? [];
  const comments = useRows('business_comments').data ?? [];
  const linksQuery = useRows('business_links');
  const links = linksQuery.data ?? [];
  const websites = useMemo(() => merchantsWithWebsite(linksQuery.data ?? []), [linksQuery.data]);
  const appointments = useRows('appointments').data ?? [];
  const workItems = useRows('work_list_items').data ?? [];
  const progress = useWorkProgress(today, kind === 'merchant').data ?? [];
  const adminFilters = useRows('admin_filters').data ?? [];
  const members = useRows('admin_filter_members').data ?? [];
  const overrides = useRows('employee_filter_visibility').data ?? [];
  const visibility = useRows('status_filter_visibility').data ?? [];
  const mutation = useCommand();
  const remove = useDeleteMerchants();
  const saved = useQuery({ queryKey: ['saved-filters', me, kind], queryFn: async () => JSON.parse((await Storage.getItem(`etsawaa-filters:${me}:${kind}`)) || '{}') as Record<string, string> });

  const statuses = sortStatuses(kind, visibility);
  const statusHidden = (s: string) => {
    if (!admin) return !statusVisibleTo(me, kind, s, visibility, overrides);
    const rule = visibility.find((x) => x.kind === kind && x.status === s);
    return rule?.visible === false && !rule.employee_ids?.length;
  };
  const selectable = adminFilters.filter((f) => f.kind === kind && (admin ? f.active !== false : customFilterVisibleTo(me, f, overrides))).sort((a, b) => a.position - b.position);
  const activeFilter = selectable.find((f) => f.id === adminFilter);
  const canActivity = kind === 'merchant' && !!profile && profile.role !== 'employee';
  const activityDay = canActivity && validActivityDay(params.get('activity_day') || '') ? params.get('activity_day')! : '';
  const activityBy = canActivity ? params.get('activity_by') || '' : '';
  const activity = useWorkActivity(activityDay, !!activityDay);
  const prior = useWorkActivityPrior(activityDay, !!activityDay);
  const onboarded = useWorkActivityOnboarded(activityDay, !!activityDay);
  const groups = useMemo(() => {
    const g = merchantActivity(activity.data || [], activityDay ? activityBy : '');
    if (activityDay && params.get('activity_new') === '1') for (const [id, x] of g) if (!x.counts.created) g.delete(id);
    return g;
  }, [activity.data, activityDay, activityBy, params]);
  const listParams = activityListParams(params, !!activityDay);
  if (!admin) listParams.delete('added_by');
  const status = admin || !statusHidden(params.get('status') || '') ? params.get('status') || '' : '';
  if (!status) listParams.delete('status');
  if (q) listParams.set('q', q);
  const marks = useMemo(() => workMarks(workItems, progress, today), [workItems, progress, today]);
  const lastContact = useMemo(() => lastContactMap(comments), [comments]);
  const lastComment = useMemo(() => {
    const m = new Map<string, Row>();
    for (const x of comments) { const was = m.get(x.business_id); if (!was || String(x.created_at) > String(was.created_at)) m.set(x.business_id, x); }
    return m;
  }, [comments]);
  const dayRows = activityDay ? businesses.filter((b) => groups.has(b.id)) : businesses;
  const websiteOnly = kind === 'merchant' && params.get('website') === '1';
  const matched = activeFilter ? filterMembers(dayRows, activeFilter, members, lastContact) : dayRows;
  // Before the counts, so the status cards and the categories count the same merchants as the list.
  const scoped = websiteOnly ? matched.filter((b) => websites.has(b.id)) : matched;
  const base = businessStatusScope(scoped, kind, listParams);
  const categories = kind === 'merchant' ? categoryCounts(scoped, kind, listParams) : [];
  const statusRows = status ? base.filter((r) => r.status === status) : base;
  const statusPeople = admin && kind === 'merchant' && status ? sortStaff(statusOwnerCounts(statusRows, names), profiles) : [];
  // Suspended and inactive people stay hidden until asked for; someone already picked as the filter stays.
  const statusStaff = hideAway(statusPeople, { show: showAway, away: (p) => p.id !== noOriginalOwner && awayToday(p), keep: (p) => p.id === params.get('added_by') });
  const sort = recordSort(params.get('sort'));
  const rows = sortRecords(filterBusinesses(scoped, kind, listParams), sort).map<Row>((x) => ({
    ...x,
    owner: nameOf(x.owner_id) || '—',
    original_owner: nameOf(x.original_owner_id) || '—',
    phone: numbers.find((n) => n.business_id === x.id)?.number || '',
    upcoming: appointments.filter((a) => a.business_id === x.id && a.status === 'scheduled').length,
    mark: marks.get(x.id),
  }));
  const archivedTotal = businesses.filter((b) => b.kind === 'merchant' && b.archived).length;
  const loading = query.isLoading || meta.isLoading || (websiteOnly && linksQuery.isLoading);
  const activeCount = [...params.keys()].filter((k) => !['sort'].includes(k)).length + (adminFilter ? 1 : 0);
  const optionsFor = (key: string) => [...new Set((query.data || []).filter((x) => x.kind === kind).map((x) => String(x[key] || '')))].filter(Boolean).sort().map((v) => ({ value: v, label: t(v) }));
  const peopleOptions = [{ value: '', label: t('All') }, ...people.filter((p) => p.role !== 'administrator' && (!awayToday(p) || [params.get('owner'), params.get('orig_owner')].includes(p.id))).map((p) => ({ value: p.id, label: p.full_name }))];
  const ids = sel ? [...sel] : [];
  const toggle = (id: string) => setSel((s) => { const n = new Set(s ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n.size ? n : null; });
  const title = kind === 'merchant' ? 'Merchants' : kind === 'shipping' ? 'Shipping' : 'Packaging';
  const addLabel = kind === 'merchant' ? 'Add merchant' : kind === 'shipping' ? 'Add company' : 'Add supplier';


  const header = (
    <View style={{ gap: 12, padding: 16, paddingBottom: 6 }}>
      <SearchField value={q} onChange={setQ} placeholder={t('merchants.search')} trailing={<FilterButton label={t('merchants.filters')} count={activeCount} onPress={() => setFilters(true)} />} />
      {kind === 'merchant' ? (
        <View style={{ backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, paddingVertical: 8 }}>
          <ToggleRow icon="globe" label={t('With a website only')} value={websiteOnly} onChange={(v) => { set('website', v ? '1' : ''); toTop(); }} />
        </View>
      ) : null}
      {/* Same cards as the website: Total, the statuses in their saved order (hidden ones disappear for
          employees and show an eye-off mark for the admin), then the admin's own filters. */}
      <StatusBoxes
        items={[
          { key: 'all', label: t('Total'), count: base.length },
          ...statuses.filter((s) => admin || !statusHidden(s)).map((s) => ({
            key: s, label: t(statusLabel(kind, s, visibility)), count: base.filter((r) => r.status === s).length,
            tone: s in STATUS ? STATUS[s as StatusKey] : null, hidden: admin && statusHidden(s),
          })),
          ...selectable.map((f) => ({ key: `f:${f.id}`, label: f.name, count: filterMembers(dayRows, f, members, lastContact).length, tone: ADMIN_FILTER })),
        ]}
        selected={[status || 'all', ...(adminFilter ? [`f:${adminFilter}`] : [])]}
        onPress={(k) => {
          if (k.startsWith('f:')) { const id = k.slice(2); setAdminFilter(id === adminFilter ? '' : id); return; }
          set('status', k === 'all' || k === status ? '' : k);
        }} />
      {categories.length ? <Chips wrap value={params.has('category') ? params.get('category') || '__none' : '_'} onChange={(k) => set('category', k === (params.get('category') || '__none') ? null : k === '__none' ? '' : k)}
        items={categories.map(([cat, n]) => ({ key: cat || '__none', label: t(cat || 'Uncategorized'), count: n }))} /> : null}
      {statusPeople.length ? (
        <Card>
          <Txt v="bodyBold">{t('Employees by merchant status')}</Txt>
          {statusStaff.shown.map((p: Row) => (
            <Pressable key={p.id} onPress={() => set('added_by', params.get('added_by') === p.id ? '' : p.id)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 5 }}>
              {p.id === noOriginalOwner ? <IconBox name="user-round" tone="gray" size={36} /> : <PersonAvatar person={profiles.find((x) => x.id === p.id) ?? people.find((x) => x.id === p.id) ?? p} size={36} />}
              <Txt v="small" lines={1} style={{ flex: 1, fontFamily: params.get('added_by') === p.id ? font.heavy : font.medium }}>{p.id === noOriginalOwner ? t('No owner') : p.full_name}</Txt>
              {p.id !== noOriginalOwner && awayToday(p) ? <SuspendedMark /> : null}
              <Txt v="small" color={c.inkMuted}>{p.count ?? p.total ?? ''}</Txt>
            </Pressable>
          ))}
          <SuspendedToggle count={statusStaff.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
        </Card>
      ) : null}
      {activityDay && !activity.data ? <Note icon="activity">{t('merchants.activityOn', { day: dateText(activityDay, i18n.language) })}</Note> : null}
      {activityDay && activity.data ? <ActivitySummary day={activityDay} author={activityBy} activity={activity.data} prior={prior.data} onboarded={onboarded.data}
        onAuthor={(id) => set('activity_by', id)} onClear={() => setParams((p) => { const n = new URLSearchParams(p); ['activity_day', 'activity_by', 'activity_new'].forEach((k) => n.delete(k)); return n; })} /> : null}
      <HRow gap={8} style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <Txt v="small" color={c.inkMuted}>{t('merchants.count', { count: rows.length })}</Txt>
        {/* Like the website: clear all filters from the list actions, with how many are on. */}
        {activeCount ? <Pressable onPress={clearAll} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.blueSoft, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
          <Icon name="funnel-x" size={14} color={c.blue} /><Txt v="small" color={c.blue} style={{ fontFamily: font.bold }}>{`${t('Clear filters')} (${new Intl.NumberFormat(i18n.language).format(activeCount)})`}</Txt>
        </Pressable> : null}
        <Pressable onPress={() => setFilters(true)} hitSlop={6}><HRow gap={4}><Icon name="arrow-up-down" size={14} color={c.brand} /><Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{t(`sort.${sort}`)}</Txt></HRow></Pressable>
      </HRow>
    </View>
  );

  const card = (r: Row) => {
    const left = r.mark ? daysLeft(r.mark.ends_on ?? r.mark.endsOn ?? '', today) : null;
    const rem = left != null ? remainingText(left) : null;
    const merchant = kind === 'merchant';
    const missing = merchant ? missingMerchantData(r, !!r.phone, links.some((l) => l.business_id === r.id)) : [];
    const open = (section = '') => (sel ? toggle(r.id) : router.push(`/${ROUTE[kind]}/${r.id}${section ? `?tab=${section}` : ''}` as Href));
    const comment = lastComment.get(r.id)?.body as string | undefined;
    return (
      <Pressable onPress={() => open()} onLongPress={admin || !merchant ? () => toggle(r.id) : undefined}
        style={({ pressed }) => ({ marginHorizontal: 16, marginBottom: 12, backgroundColor: sel?.has(r.id) ? c.brandSoft : pressed ? c.cardAlt : c.card, borderRadius: 22, borderWidth: 1, borderColor: c.line, padding: 14, gap: 10 })}>
        <HRow gap={10}>
          <Txt v="h3" lines={1} style={{ flex: 1 }}>{r.name}</Txt>
          {merchant && isNewMerchant(r.created_at, activityDay || today) ? <Tag text={t('New')} tone="ok" /> : null}
          {missing.length ? <Pressable hitSlop={8} onPress={() => toast(`${t('Some details are missing')}: ${missing.map((x) => t(x)).join('، ')}`)}><Icon name="triangle-alert" size={20} color={c.warn} /></Pressable> : null}
          {sel || admin ? <Pressable hitSlop={8} onPress={() => toggle(r.id)}><CheckCircle on={!!sel?.has(r.id)} /></Pressable> : null}
        </HRow>
        <HRow gap={8} style={{ flexWrap: 'wrap' }}>
          <HRow gap={4}><Icon name="calendar-plus" size={14} color={c.inkMuted} /><Txt v="xs" color={c.inkMuted}>{t('Added {{date}}', { date: dateText(r.created_at, i18n.language) })}</Txt></HRow>
          {r.last_activity_at ? (
            <Pressable onPress={() => open('history')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Icon name="history" size={13} color={c.blue} />
              <Txt v="xs" color={c.blue} style={{ fontFamily: font.bold }}>{t(ACTIVITY[r.last_activity_kind as string] || 'Last activity')}</Txt>
              <Txt v="xs" color={c.inkMuted}>{ago(r.last_activity_at, t, i18n.language)}</Txt>
            </Pressable>
          ) : <Txt v="xs" color={c.inkFaint}>{t('No activity yet')}</Txt>}
        </HRow>
        <HRow gap={10} style={{ flexWrap: 'wrap' }}>
          {merchant && r.status in STATUS ? <StatusPill status={r.status as StatusKey} label={t(statusLabel(kind, r.status, visibility))} /> : <Tag text={t(statusLabel(kind, r.status, visibility))} />}
          {r.category ? <Txt v="small" color={c.inkMuted}>{t(r.category)}</Txt> : null}
          {!r.owner_id ? <Tag text={t('Unowned')} tone="warn" /> : null}
          {rem ? <Tag icon="list-checks" tone="blue" text={t(rem.key, { count: rem.count })} /> : null}
          {r.archived ? <Tag icon="archive" text={t('Archived')} /> : null}
        </HRow>
        {merchant ? (
          <View style={{ flexDirection: 'row', gap: 12, backgroundColor: c.cardAlt, borderRadius: 16, padding: 12 }}>
            <View style={{ flex: 1, gap: 8 }}>
              <View style={{ gap: 2 }}><Txt v="xs" color={c.inkMuted}>{t('Original owner')}</Txt><Txt v="small" lines={1}>{r.original_owner}</Txt></View>
              <View style={{ gap: 2 }}><Txt v="xs" color={c.inkMuted}>{t('Current owner')}</Txt><Txt v="small" lines={1} style={{ fontFamily: font.heavy }}>{r.owner}</Txt></View>
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <View style={{ gap: 2 }}><Txt v="xs" color={c.inkMuted}>{t('Phone number')}</Txt><Txt v="small" lines={1} style={{ writingDirection: 'ltr' }}>{r.phone || '—'}</Txt></View>
              <View style={{ gap: 2 }}><Txt v="xs" color={c.inkMuted}>{t('Governorate')}</Txt><Txt v="small" lines={1}>{r.governorate ? t(r.governorate) : '—'}</Txt></View>
            </View>
          </View>
        ) : admin ? <Txt v="xs" color={c.inkMuted}>{t('Current owner')}: {r.owner}</Txt> : null}
        {merchant ? (
          <HRow gap={10}>
            <HRow gap={6} style={{ flex: 1 }}><Icon name="message-square" size={16} color={c.inkMuted} /><Txt v="small" lines={2} color={comment ? c.ink : c.inkFaint} style={{ flex: 1, ...dirStyle(comment) }}>{comment || t('No comments yet')}</Txt></HRow>
            <MediaIcon icon="mic" tone={mediaTone(Number(r.voice_notes) || 0, r.status)} state={Number(r.voice_notes) ? 'check' : 'x'} onPress={() => open('media')} />
            <MediaIcon icon="image" tone={mediaTone(Number(r.photos) || 0, r.status)} state={Number(r.photos) ? 'check' : 'x'} onPress={() => open('media')} />
            <MediaIcon icon="calendar-days" tone={r.upcoming ? 'success' : 'muted'} state={r.upcoming ? 'check' : 'minus'} onPress={() => open('appointments')} />
          </HRow>
        ) : null}
      </Pressable>
    );
  };

  const selTop = sel ? (
    <HRow gap={8} style={{ minHeight: 48 }}>
      <HeaderButton icon="x" label={t('Cancel')} onPress={() => setSel(null)} />
      <Txt v="title" color={c.onHero} style={{ flex: 1 }}>{t('mail.selected', { count: sel.size })}</Txt>
      <Pressable onPress={() => setSel(new Set(rows.map((r) => r.id)))} style={{ backgroundColor: c.onHeroSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
        <Txt v="small" color={c.onHero} style={{ fontFamily: font.bold }}>{t('mail.selectAll')}</Txt>
      </Pressable>
    </HRow>
  ) : undefined;

  return (
    <Screen title={t(title)} back={!tab} tabbed={tab} scroll={false} top={selTop}
      actions={kind === 'merchant' && admin ? <HeaderButton icon="calendar-search" label={t('Activity day')} onPress={() => setFilters(true)} /> : undefined}
      fab={!sel ? <Fab icon="plus" label={t(addLabel)} tabbed={tab} onPress={() => setForm(true)} /> : undefined}>
      <SkeletonScope loading={loading}>
        <FlashList ref={listRef} maintainVisibleContentPosition={{ disabled: true }} data={loading ? FAKE : rows} keyExtractor={(r) => r.id} ListHeaderComponent={header} renderItem={({ item }) => card(item)}
          contentContainerStyle={{ paddingBottom: (tab ? BAR_SPACE : 30) + 60 }}
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); void meta.refetch(); void linksQuery.refetch(); }} tintColor={c.brand} colors={[c.brand]} />}
          ListEmptyComponent={<Empty icon="store" title={t('No records yet')} />} />
      </SkeletonScope>
      {sel ? <SelectionBar tabbed={tab} actions={[
        ...(admin ? [{ icon: 'arrow-left-right', label: t('Move to employee'), onPress: () => setTransfer(true) }] : []),
        ...(kind !== 'merchant' ? [{ icon: 'git-compare', label: t(kind === 'shipping' ? 'Compare offers' : 'Compare products'), onPress: () => (ids.length < 2 ? toast(t('merchants.pickTwo')) : setCompare(true)) }] : []),
        ...(kind === 'merchant' && profile?.role === 'administrator' ? [{ icon: 'trash', label: t('Delete permanently'), onPress: () => setDel('sel') }] : []),
      ]} /> : null}

      <Sheet visible={filters} onClose={() => setFilters(false)} title={t('merchants.filters')}
        footer={<><Button kind="ghost" title={t('Clear filters')} onPress={clearAll} /><Button title={t('Done')} style={{ flex: 1 }} onPress={() => setFilters(false)} /></>}>
        <Picker label={t('merchants.sort')} value={sort} onChange={(v) => set('sort', v)} options={recordSorts.map((s) => ({ value: s, label: t(`sort.${s}`) }))} />
        {admin ? <>
          <Picker label={t('Current owner')} value={params.get('owner') || ''} onChange={(v) => set('owner', v)} options={[...peopleOptions, ...(kind === 'merchant' ? [{ value: 'none', label: t('Unowned') }] : [])]} />
          {kind === 'merchant' ? <Picker label={t('Original owner')} value={params.get('orig_owner') || ''} onChange={(v) => set('orig_owner', v)} options={peopleOptions} /> : null}
        </> : null}
        {['source', 'category', 'governorate'].map((k) => (
          <Picker key={k} label={t(k === 'source' ? 'Source' : k === 'category' ? 'Category' : 'Governorate')} value={params.get(k) || ''} onChange={(v) => set(k, v)} options={[{ value: '', label: t('All') }, ...optionsFor(k)]} />
        ))}
        {canActivity ? <>
          <DateField label={t('Activity day')} value={activityDay} clearable onChange={(v) => set('activity_day', v)} />
          {activityDay ? <>
            <Picker label={t('Activity employee')} value={activityBy} onChange={(v) => set('activity_by', v)} options={[{ value: '', label: t('All activity employees') }, ...names.filter((p) => !awayToday(p) || p.id === activityBy).map((p) => ({ value: p.id, label: p.full_name }))]} />
            <ToggleRow label={t('Added on this day only')} value={params.get('activity_new') === '1'} onChange={(v) => set('activity_new', v ? '1' : '')} />
          </> : null}
        </> : null}
        <ToggleRow label={t('Archived')} value={params.get('archived') === 'true'} onChange={(v) => set('archived', v ? 'true' : '')} />
        <Picker label={t('Saved filters')} value="" onChange={(name) => setParams(new URLSearchParams(saved.data?.[name] || ''))} placeholder={t('Saved filters')}
          options={Object.keys(saved.data ?? {}).map((n) => ({ value: n, label: n }))} />
        <Button kind="soft" icon="bookmark" title={t('Save filter')} onPress={() => setSaveName('')} />
        {kind === 'merchant' && profile?.role === 'administrator' && archivedTotal ? <Button kind="ghost" icon="archive" title={`${t('Empty the archive')} (${archivedTotal})`} onPress={() => setDel('archive')} /> : null}
      </Sheet>

      <Popup visible={saveName !== null} onClose={() => setSaveName(null)}>
        <Txt v="h2">{t('Save filter')}</Txt>
        <SaveNameField value={saveName ?? ''} onChange={setSaveName} />
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setSaveName(null)} />
          <Button title={t('Save')} style={{ flex: 1 }} disabled={!saveName?.trim()} onPress={async () => {
            const next = { ...(saved.data ?? {}), [saveName!.trim().slice(0, 40)]: params.toString() };
            await Storage.setItem(`etsawaa-filters:${me}:${kind}`, JSON.stringify(next)); void saved.refetch(); setSaveName(null); toast(t('Saved successfully'));
          }} /></HRow>
      </Popup>

      <TransferSheet visible={transfer} ids={ids} onClose={() => setTransfer(false)} onDone={() => { setTransfer(false); setSel(null); }} people={people} mutate={mutation.mutateAsync} />
      {compare ? <Compare kind={kind} ids={ids} onClose={() => setCompare(false)} /> : null}

      <Popup visible={!!del} onClose={() => setDel(null)}>
        <Txt v="h2">{del === 'archive' ? t('Empty the archive: delete {{count}} archived merchants permanently?', { count: archivedTotal }) : t('Delete {{count}} merchants permanently?', { count: ids.length })}</Txt>
        <Txt v="body" color={c.inkMuted}>{t(del === 'archive' ? 'Every archived merchant is deleted with its comments, voice notes, photos and appointments. This cannot be undone.' : 'Their comments, voice notes, photos and appointments are deleted too. This cannot be undone. To keep them out of sight instead, archive them.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDel(null)} />
          <Button title={t(del === 'archive' ? 'Empty the archive' : 'Delete permanently')} style={{ flex: 1 }} onPress={() => { remove.mutate(del === 'archive' ? { allArchived: true } : { ids }, { onSuccess: () => setSel(null) }); setDel(null); }} /></HRow>
      </Popup>

      <BusinessForm kind={kind} visible={form} onClose={() => setForm(false)} />
    </Screen>
  );
}

function SaveNameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  return <Field label={t('Filter name')} value={value} onChangeText={onChange} maxLength={40} />;
}

function TransferSheet({ visible, ids, onClose, onDone, people, mutate }: { visible: boolean; ids: string[]; onClose: () => void; onDone: () => void; people: Row[]; mutate: (v: { action: string; payload: Row }) => Promise<Row> }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [to, setTo] = useState('');
  const awayToday = useAwayToday();
  const [appt, setAppt] = useState('reassign');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible={visible} onClose={onClose} title={t('Move to employee')}
      footer={<Button title={t('Move to employee')} style={{ flex: 1 }} disabled={!to || busy} onPress={async () => {
        setBusy(true);
        try { const r = await mutate({ action: 'admin_transfer', payload: { to_id: to, appointment_action: appt, business_ids: ids } }); toast(t('{{count}} records moved', { count: r?.moved ?? ids.length })); onDone(); }
        catch { /* useCommand shows the error */ } finally { setBusy(false); }
      }} />}>
      <Picker label={t('Move to')} required value={to} onChange={setTo} options={people.filter((p) => p.active !== false && p.role !== 'administrator' && !awayToday(p)).map((p) => ({ value: p.id, label: p.full_name }))} />
      <Picker label={t('Appointment handling')} required value={appt} onChange={setAppt} options={[{ value: 'reassign', label: t('Reassign appointments') }, { value: 'cancel', label: t('Cancel appointments') }]} />
      <Txt v="small" color={c.inkMuted}>{t('Both employees get a notification. Records already with this employee are skipped.')}</Txt>
    </Sheet>
  );
}

const ADMIN_FILTER = { bg: '#0F766E', fg: '#FFFFFF' };
const ACTIVITY: Record<string, string> = { comment: 'Last activity: comment', voice: 'Last activity: voice note', photo: 'Last activity: photos', status: 'Last activity: status change' };

/** "3 hours ago" style text; older than a week shows the date. */
function ago(at: string, t: TFunction, lang: string) {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60000));
  if (min < 1) return t('ago.now');
  if (min < 60) return t('ago.min', { count: min });
  const h = Math.round(min / 60);
  if (h < 24) return t('ago.hour', { count: h });
  const d = Math.round(h / 24);
  if (d < 7) return t('ago.day', { count: d });
  return dateText(at, lang);
}

/** Website-style media square: tinted border by tone, small state badge in the corner. */
function MediaIcon({ icon, tone, state, onPress }: { icon: string; tone: string; state: 'check' | 'x' | 'minus'; onPress: () => void }) {
  const { c } = useTheme();
  const color = tone === 'success' ? c.ok : tone === 'danger' ? c.brand : c.inkMuted;
  return (
    <Pressable onPress={onPress} hitSlop={4} style={{ width: 44, height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={20} color={color} />
      <View style={{ position: 'absolute', bottom: -5, start: -5, width: 18, height: 18, borderRadius: 9, backgroundColor: color, borderWidth: 2, borderColor: c.card, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={state} size={10} color="#fff" stroke={3.2} />
      </View>
    </Pressable>
  );
}
