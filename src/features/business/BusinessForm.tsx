import { useEffect, useState } from 'react';
import { dirStyle } from '../../ui/textDir';
import { Pressable, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, serverCommand, useCommand, useDirectory, useRows } from '../../portal/lib/api';
import { businessSchema, governorates, isAdminRole, today, webUrl, type Row } from '../../portal/lib/domain';
import { customFilterVisibleTo, employeeStatusOptions } from '../../portal/lib/workspace';
import { hasLinkedStore, requireLinkedStore, siteStoreUrl, storeChoicePayload, type SiteStore, type StoreChoice } from '../../portal/lib/site-stores';
import { statusLabel } from '../../portal/lib/status-labels';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Sheet, toast } from '../../ui/Overlays';
import { Button, Icon, Row as HRow, Section, Txt } from '../../ui/primitives';
import { Field, Note, SearchField, ToggleRow } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { DateField } from '../../ui/DateField';
import type { Kind } from './ListScreen';
import { useAwayToday } from '../../features/staff/SuspendedToggle';

/** Add or edit a merchant / shipping company / packaging supplier: the website form, field for field. */
export function BusinessForm({ kind, visible, onClose, record, onSaved }: { kind: Kind; visible: boolean; onClose: () => void; record?: Row; onSaved?: () => void }) {
  const awayToday = useAwayToday();
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const admin = isAdminRole(profile?.role);
  const mutation = useCommand();
  const directory = useDirectory().data ?? [];
  const lookups = useRows('lookup_values').data ?? [];
  const statusRules = useRows('status_filter_visibility').data ?? [];
  const customFilters = useRows('admin_filters').data ?? [];
  const overrides = useRows('employee_filter_visibility').data ?? [];
  const numbers = useRows('contact_numbers').data ?? [];
  const links = useRows('business_links').data ?? [];
  const platformRows = useRows('merchant_platforms').data ?? [];
  const shipping = useRows('shipping_companies', { enabled: kind === 'shipping' }).data ?? [];
  const packaging = useRows('packaging_suppliers', { enabled: kind === 'packaging' }).data ?? [];
  const coverageRows = useRows('shipping_coverage', { enabled: kind === 'shipping' }).data ?? [];
  const allowed = employeeStatusOptions(kind, statusRules, admin);
  const keepCurrent = !!record?.id && !allowed.includes(record.status);
  const assignOptions = customFilters.filter((f) => f.kind === kind && (admin || (f.usable !== false && customFilterVisibleTo(profile?.id, f, overrides))));
  const options = (k: string) => lookups.filter((x) => x.kind === k && x.active).map((x) => ({ value: x.name as string, label: (i18n.language === 'ar' && x.name_ar) || x.name }));
  const [v, setV] = useState<Row>({});
  const [contacts, setContacts] = useState<Row[]>([]);
  const [platforms, setPlatforms] = useState<Row[]>([]);
  const [coverage, setCoverage] = useState<Row[]>([]);
  const [store, setStore] = useState<StoreChoice>(undefined);
  const [candidate, setCandidate] = useState<Row | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!visible) return;
    const phones = numbers.filter((x) => x.business_id === record?.id);
    setV({
      business_type: 'trader', source: 'Other', added_on: today(), onboarded_on: today(), pickup_type: 'not_available', return_fee: 0, min_order: 0, shipping_cost: 0,
      ...record, ...shipping.find((x) => x.business_id === record?.id), ...packaging.find((x) => x.business_id === record?.id),
      status: keepCurrent ? '' : record?.status && allowed.includes(record.status) ? record.status : allowed.includes(kind === 'merchant' ? 'lead' : 'on_hold') ? (kind === 'merchant' ? 'lead' : 'on_hold') : '',
      admin_filter_id: '', phone: phones[0]?.number || '',
      url: links.find((x) => x.business_id === record?.id && x.kind === 'website')?.url || '',
      social_url: links.find((x) => x.business_id === record?.id && x.kind === 'social')?.url || '',
      comment: '',
    });
    setContacts(phones.slice(1)); setPlatforms(platformRows.filter((x) => x.business_id === record?.id));
    setCoverage(coverageRows.filter((x) => x.business_id === record?.id)); setStore(undefined); setCandidate(null); setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, record?.id]);
  const f = (k: string) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const status = v.status || (keepCurrent ? record?.status : '');
  const needStore = kind === 'merchant' && (status === 'onboarded' || hasLinkedStore(record));
  const submit = async () => {
    setError('');
    try {
      const { admin_filter_id: filterId, ...fields } = v;
      const chosen = needStore ? store : undefined;
      requireLinkedStore(status, chosen, record);
      const payload = {
        ...fields, ...(filterId ? { admin_filter_id: filterId } : {}), status,
        url: webUrl(v.url), social_url: webUrl(v.social_url),
        ...(kind === 'merchant' ? storeChoicePayload(chosen) : {}),
        kind, contacts: contacts.filter((x) => x.number?.trim()), platforms, coverage,
        ...(record?.id ? { id: record.id } : {}),
      };
      const parsed = businessSchema.safeParse({ ...payload, store_url: chosen ? siteStoreUrl(chosen.slug) : null });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        if (['SITE_STORE_REQUIRED', 'REJECTION_REASON_REQUIRED'].includes(issue.message)) throw new Error(issue.message);
        throw new Error(`FIELD_REQUIRED:${String(issue.path[0] ?? '')}`);
      }
      try { await mutation.mutateAsync({ action: 'save_business', payload }); onSaved?.(); onClose(); }
      catch (e) { if (String((e as Error).message).includes('DUPLICATE')) setCandidate(payload); throw e; }
    } catch (e) { setError(errorText(e)); }
  };
  const nameLabel = kind === 'merchant' ? 'Merchant name' : kind === 'shipping' ? 'Company name' : 'Supplier name';
  const title = record?.id ? t('Edit') : t(kind === 'merchant' ? 'Add merchant' : kind === 'shipping' ? 'Add company' : 'Add supplier');
  return (
    <Sheet visible={visible} onClose={onClose} title={title}
      footer={<Button title={t('Save')} style={{ flex: 1 }} disabled={mutation.isPending} onPress={() => void submit()} />}>
      <Field label={t(nameLabel)} required value={v.name ?? ''} onChangeText={f('name')} />
      {admin ? <Picker label={t('Owner')} required value={v.owner_id} onChange={f('owner_id')} options={directory.filter((x) => !awayToday(x) || x.id === v.owner_id).map((x) => ({ value: x.id, label: x.full_name }))} /> : null}
      <Picker label={t('Business type')} value={v.business_type} onChange={f('business_type')} options={[{ value: 'trader', label: t('Trader') }, { value: 'brand', label: t('Brand') }, { value: 'company', label: t('Company') }]} />
      {kind === 'merchant' ? <>
        <Picker label={t('Source')} value={v.source} onChange={f('source')} options={options('source')} />
        <Picker label={t('Category')} value={v.category} onChange={f('category')} options={options('category')} />
      </> : null}
      <Field label={t('Phone')} required value={v.phone ?? ''} onChangeText={f('phone')} keyboardType="phone-pad" icon="phone" />
      <Field label={t('Contact name')} value={v.contact_name ?? ''} onChangeText={f('contact_name')} />
      <Field label={t('Website')} value={v.url ?? ''} onChangeText={f('url')} autoCapitalize="none" keyboardType="url" />
      <Field label={t('Website or social page')} value={v.social_url ?? ''} onChangeText={f('social_url')} autoCapitalize="none" keyboardType="url" />
      <Picker label={t('Governorate')} value={v.governorate} onChange={f('governorate')} options={governorates.map((g) => ({ value: g, label: t(g) }))} />
      <Field label={t('Address')} value={v.address ?? ''} onChangeText={f('address')} />
      <Picker label={t('Status')} required={!keepCurrent} value={v.status} onChange={f('status')}
        options={[...(keepCurrent ? [{ value: '', label: t('Keep current status') }] : []), ...allowed.map((s) => ({ value: s, label: t(statusLabel(kind, s, statusRules)) }))]} />
      {assignOptions.length ? <Picker label={t('Add to filter')} value={v.admin_filter_id} onChange={f('admin_filter_id')} options={[{ value: '', label: t('None') }, ...assignOptions.map((x) => ({ value: x.id, label: x.name }))]} /> : null}
      <DateField label={t('Added on')} required value={v.added_on ?? ''} onChange={f('added_on')} />
      {needStore ? <StorePicker record={record} value={store} onChange={setStore} editable={admin || !hasLinkedStore(record)} joining={status === 'onboarded' && record?.status !== 'onboarded'} /> : null}
      {kind === 'merchant' && v.status === 'onboarded' && !record?.first_onboarded_on ? <DateField label={t('Onboarded on')} value={v.onboarded_on ?? ''} onChange={f('onboarded_on')} /> : null}
      {v.status === 'rejected' ? <Field label={t('Rejection reason')} required multiline value={v.rejection_reason ?? ''} onChangeText={f('rejection_reason')} /> : null}
      <Field label={t(record ? 'Comment' : 'First comment')} multiline value={v.comment ?? ''} onChangeText={f('comment')} />
      {kind === 'shipping' ? <>
        <Picker label={t('Pickup type')} required value={v.pickup_type} onChange={f('pickup_type')} options={['not_available', 'free', 'paid', 'conditional_free'].map((x) => ({ value: x, label: t(x === 'paid' ? 'Paid pickup' : x === 'not_available' ? 'Not available' : x === 'free' ? 'Free' : 'Conditional free') }))} />
        {['paid', 'conditional_free'].includes(v.pickup_type) ? <Field label={t('Pickup cost')} keyboardType="decimal-pad" value={String(v.pickup_cost ?? '')} onChangeText={f('pickup_cost')} /> : null}
        {v.pickup_type === 'conditional_free' ? <Field label={t('Minimum orders')} keyboardType="number-pad" value={String(v.pickup_min_orders ?? '')} onChangeText={f('pickup_min_orders')} /> : null}
        <Field label={t('Return fee')} keyboardType="decimal-pad" value={String(v.return_fee ?? '')} onChangeText={f('return_fee')} />
      </> : null}
      {kind === 'packaging' ? <>
        <ToggleRow label={t('Custom printing')} value={!!v.custom_printing} onChange={(x) => setV((o) => ({ ...o, custom_printing: x }))} />
        <ToggleRow label={t('Samples available')} value={!!v.samples_available} onChange={(x) => setV((o) => ({ ...o, samples_available: x }))} />
        {v.custom_printing ? <Field label={t('Printing details')} value={v.printing_details ?? ''} onChangeText={f('printing_details')} /> : null}
        <Field label={t('Minimum order')} keyboardType="number-pad" value={String(v.min_order ?? '')} onChangeText={f('min_order')} />
        <Field label={t('Shipping cost')} keyboardType="decimal-pad" value={String(v.shipping_cost ?? '')} onChangeText={f('shipping_cost')} />
        <Field label={t('Shipping terms')} multiline value={v.shipping_terms ?? ''} onChangeText={f('shipping_terms')} />
      </> : null}
      <Section title={t('Contact information')} />
      {contacts.map((x, i) => (
        <HRow key={i} gap={8}>
          <TextInput value={x.label ?? ''} onChangeText={(s) => setContacts(contacts.map((y, j) => (j === i ? { ...y, label: s } : y)))} placeholder={t('Label')} placeholderTextColor={c.inkFaint}
            style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 10, color: c.ink, fontFamily: font.medium, ...dirStyle(x.label) }} />
          <TextInput value={x.number ?? ''} onChangeText={(s) => setContacts(contacts.map((y, j) => (j === i ? { ...y, number: s } : y)))} placeholder={t('Phone')} keyboardType="phone-pad" placeholderTextColor={c.inkFaint}
            style={{ flex: 1.3, height: 46, borderRadius: 12, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 10, color: c.ink, fontFamily: font.medium, textAlign: 'left' }} />
          <Pressable onPress={() => setContacts(contacts.filter((_, j) => j !== i))} hitSlop={8}><Icon name="trash" size={18} color={c.brand} /></Pressable>
        </HRow>
      ))}
      <Button small kind="ghost" icon="plus" title={t('Add contact')} onPress={() => setContacts([...contacts, { label: t('Contact'), number: '' }])} />
      {kind === 'merchant' ? <>
        <Section title={t('Competitor platforms')} />
        {platforms.map((p, i) => (
          <HRow key={i} gap={8}>
            <View style={{ flex: 1.4 }}><Picker value={p.platform} onChange={(s) => setPlatforms(platforms.map((y, j) => (j === i ? { ...y, platform: s } : y)))} options={options('platform')} placeholder={t('Select')} /></View>
            <TextInput value={String(p.commission ?? '')} onChangeText={(s) => setPlatforms(platforms.map((y, j) => (j === i ? { ...y, commission: s } : y)))} placeholder={t('Commission %')} keyboardType="decimal-pad" placeholderTextColor={c.inkFaint}
              style={{ flex: 1, height: 50, borderRadius: 14, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 10, color: c.ink, fontFamily: font.medium }} />
            <Pressable onPress={() => setPlatforms(platforms.filter((_, j) => j !== i))} hitSlop={8}><Icon name="trash" size={18} color={c.brand} /></Pressable>
          </HRow>
        ))}
        <Button small kind="ghost" icon="plus" title={t('Add')} onPress={() => setPlatforms([...platforms, { platform: '', commission: '' }])} />
      </> : null}
      {kind === 'shipping' ? (['shipping', 'pickup'] as const).map((k) => (
        <Picker key={k} label={t(k === 'shipping' ? 'Shipping coverage' : 'Pickup coverage')} multi values={coverage.filter((x) => x.kind === k).map((x) => x.governorate as string)}
          onChangeMany={(vals) => setCoverage([...coverage.filter((x) => x.kind !== k), ...vals.map((g) => ({ kind: k, governorate: g }))])}
          options={governorates.map((g) => ({ value: g, label: t(g) }))} placeholder={t('None')} />
      )) : null}
      {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
      {candidate ? (
        <View style={{ gap: 10, backgroundColor: c.warnSoft, borderRadius: 18, padding: 14 }}>
          <Txt v="bodyBold">{t('Duplicate review')}</Txt>
          <Txt v="small" color={c.inkMuted}>{t('Explain why this is a different business.')}</Txt>
          <Field label={t('Reason')} multiline value={reason} onChangeText={setReason} />
          <Button title={t('Request review')} disabled={!reason.trim() || mutation.isPending} onPress={async () => {
            await mutation.mutateAsync({ action: 'request_duplicate_review', payload: { candidate, reason } });
            toast(t('Review requested')); onSaved?.(); onClose();
          }} />
        </View>
      ) : null}
    </Sheet>
  );
}

const storeStatus: Record<string, string> = { draft: 'Store draft', pending: 'Pending review', active: 'Active', rejected: 'Rejected', declined: 'Declined', suspended: 'Suspended' };

/** Link the merchant to its store on etsawaa.com: search by name, phone or @username. */
/** `joining`: the merchant is being marked as joined now, so say when its store is not accepted yet. */
export function StorePicker({ record, value, onChange, editable, joining = false }: { record?: Row; value: StoreChoice; onChange: (s: StoreChoice) => void; editable: boolean; joining?: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const id = setTimeout(() => setDebounced(q.trim()), 350); return () => clearTimeout(id); }, [q]);
  const search = useQuery({
    queryKey: ['site-store-search', record?.id ?? null, debounced], enabled: editable && debounced.length >= 2,
    queryFn: async () => (await serverCommand<{ stores: SiteStore[] }>('site_store_search', { query: debounced, business_id: record?.id })).stores,
  });
  const saved = value === undefined && record?.site_vendor_id ? String(record.site_vendor_id) : '';
  const current = useQuery({
    queryKey: ['site-store', saved], enabled: joining && !!saved, staleTime: 60_000, retry: false,
    queryFn: async () => (await serverCommand<{ stores: SiteStore[] }>('site_store_search', { vendor_id: saved })).stores[0] ?? null,
  });
  const waiting = joining && (value ?? current.data)?.accepted === false;
  const linked = value ?? (record?.site_store_id ? { id: record.site_store_id, slug: record.site_store_slug, name_ar: record.site_store_name_ar ?? record.site_store_name, name_en: record.site_store_name_en, logo_url: record.site_store_logo_url, phone: null, status: record.site_store_status } as SiteStore : null);
  const name = (s: Partial<SiteStore>) => (i18n.language === 'ar' ? s.name_ar || s.name_en : s.name_en || s.name_ar) || t('Linked store');
  const card = (s: Partial<SiteStore>, onPress?: () => void, sel?: boolean) => (
    <Pressable key={s.id} onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 10, borderRadius: 14, backgroundColor: sel ? c.okSoft : c.card, borderWidth: 1, borderColor: sel ? c.ok : c.line }}>
      {s.logo_url ? <Image source={{ uri: s.logo_url }} style={{ width: 36, height: 36, borderRadius: 10 }} /> : <Icon name="store" size={22} color={c.inkMuted} />}
      <View style={{ flex: 1 }}>
        <Txt v="bodyBold" lines={1}>{name(s)}</Txt>
        <Txt v="xs" color={c.inkMuted}>{[s.slug ? `@${s.slug}` : '', s.phone ?? '', s.status ? t(storeStatus[s.status] || 'Unknown status') : ''].filter(Boolean).join(' · ')}</Txt>
        {s.linked_to ? <Txt v="xs" color={c.brand}>{t('merchants.storeTaken', { merchant: s.linked_to.merchant })}</Txt> : null}
      </View>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{t('Store on Etsawaa')} *</Txt>
      {linked ? card(linked, undefined, true) : null}
      {waiting ? <Note icon="id-card" tone="warn">{t('You can choose Joined only after the store registration and ID card are accepted on etsawaa.com.')}</Note> : null}
      {linked && editable ? <Button small kind="ghost" icon="x" title={t('Remove')} onPress={() => onChange(null)} /> : null}
      {editable ? <>
        <SearchField value={q} onChange={setQ} placeholder={t('merchants.storeSearch')} />
        {(search.data ?? []).map((s) => card(s, s.linked_to ? undefined : () => { onChange(s); setQ(''); }))}
        {debounced.length >= 2 && search.data && !search.data.length ? <Txt v="small" color={c.inkMuted}>{t('No results')}</Txt> : null}
      </> : null}
    </View>
  );
}
