import { useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import type { Row } from '../../portal/lib/domain';
import { merchantActivity, workTime, type ActivityKind, type MerchantActivity, type WorkActivity } from '../../portal/lib/work-activity';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Chips } from '../../ui/controls';
import { Sheet } from '../../ui/Overlays';
import { Empty, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { SourceLabel } from '../../ui/SourceIcon';
import { PersonAvatar } from '../team/parts';
import type { Activity, DayProduct, Merchant } from './TodayActivity';

/** Which list a top stat card opens (website 54f3239). */
export type DayList = 'worked' | 'joined' | 'products';
export type DayTab = 'work' | 'merchants' | 'products';

/** Merchants that reached "onboarded" on the day (first time), not archived. */
export function joinedOn(businesses: Row[], day: string) {
  return businesses.filter((b) => b.kind === 'merchant' && b.status === 'onboarded' && !b.archived && b.first_onboarded_on === day);
}

type ProductEntry = { product: DayProduct; merchant: Merchant; staffKey: string | null; staffName: string };

/** Every product the store says was added on the day, with its merchant and employee, newest first. */
export function addedProducts(activity?: Activity) {
  const out: ProductEntry[] = [];
  for (const row of activity?.staff || []) for (const m of row.merchants) for (const p of m.products || []) {
    if (p.added) out.push({ product: p, merchant: m, staffKey: row.staff_key, staffName: row.staff_name });
  }
  return out.sort((a, b) => (Date.parse(b.product.created_at) || 0) - (Date.parse(a.product.created_at) || 0));
}

export type DayShared = {
  day: string; rows: WorkActivity[]; businesses: Row[]; activity?: Activity; storeError?: boolean; storeLoading?: boolean;
  person: (id: string) => Row | undefined;
  name: (id: string | null | undefined, fallback?: string) => string;
};
type MerchantItem = { b: Row; activity?: MerchantActivity; joined?: boolean; added?: boolean };

const statusTone: Record<string, 'ok' | 'warn' | 'red' | 'gray'> = { approved: 'ok', pending: 'warn', rejected: 'red', draft: 'gray' };
const kinds: Record<ActivityKind, { icon: string; label: string; tone: 'ok' | 'blue' | 'warn' | 'red' }> = {
  created: { icon: 'store', label: 'New merchant', tone: 'red' },
  comment: { icon: 'message-square', label: 'Activity comment', tone: 'blue' },
  photo: { icon: 'image', label: 'Activity photo', tone: 'ok' },
  voice: { icon: 'mic', label: 'Activity voice note', tone: 'warn' },
};
const timeOf = (iso: string, lang: string) => (iso && !Number.isNaN(Date.parse(iso)) ? workTime(iso, lang) : '—');

function DayCard({ thumb, children }: { thumb: ReactNode; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, padding: 10 }}>
      <View style={{ width: 64, height: 64, borderRadius: 12, overflow: 'hidden', backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>{thumb}</View>
      <View style={{ flex: 1, gap: 6 }}>{children}</View>
    </View>
  );
}

function PersonChip({ id, fallback, shared }: { id?: string | null; fallback?: string; shared: DayShared }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  if (!id) return <Txt v="xs" color={c.inkMuted}>{t('No employee')}</Txt>;
  const name = shared.name(id, fallback);
  return <HRow gap={5} style={{ flexShrink: 1 }}><PersonAvatar person={{ full_name: name, avatar_path: shared.person(id)?.avatar_path }} size={22} /><Txt v="xs" lines={1} style={{ flexShrink: 1 }}>{name}</Txt></HRow>;
}

function KindTags({ counts }: { counts: Record<ActivityKind, number> }) {
  const { t } = useTranslation();
  return <>{(['comment', 'photo', 'voice'] as const).filter((k) => counts[k]).map((k) => <Tag key={k} icon={kinds[k].icon} tone={kinds[k].tone} text={`${t(kinds[k].label)}: ${counts[k]}`} />)}</>;
}

function ProductCards({ items, shared }: { items: ProductEntry[]; shared: DayShared }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const en = i18n.language === 'en';
  const site = `https://etsawaa.com/${en ? 'en' : 'ar'}`;
  if (shared.storeError) return <Txt v="small" color={c.inkMuted}>{t("The store's activity is not available right now.")}</Txt>;
  if (shared.storeLoading) return <Txt v="small" color={c.inkMuted}>{t('Loading')}</Txt>;
  if (!items.length) return <Empty icon="package" title={t('No products were added on this day')} />;
  return <>{items.map(({ product: p, merchant: m, staffKey, staffName }) => {
    const slug = en ? p.slug_en || p.slug_ar : p.slug_ar || p.slug_en;
    const open = p.status === 'approved' && !!slug;
    return (
      <DayCard key={p.id} thumb={p.image ? <Image source={{ uri: `https://etsawaa.com/api/media?path=${encodeURIComponent(p.image)}` }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="image-off" size={22} color={c.inkFaint} />}>
        <Pressable disabled={!open} accessibilityRole={open ? 'link' : undefined} onPress={() => void Linking.openURL(`${site}/product/${encodeURIComponent(slug)}`)}>
          <Txt v="bodyBold" lines={3} color={open ? c.blue : c.ink}>{(en ? p.name_en || p.name_ar : p.name_ar || p.name_en) || t('Untitled product')}</Txt>
        </Pressable>
        <HRow gap={10} style={{ flexWrap: 'wrap' }}>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`${site}/store/${encodeURIComponent(m.store_slug)}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
            <Icon name="store" size={14} color={c.blue} /><Txt v="xs" lines={1} color={c.blue} style={{ flexShrink: 1 }}>{(en ? m.store_name_en || m.store_name_ar : m.store_name_ar || m.store_name_en) || m.store_slug}</Txt>
          </Pressable>
          <PersonChip id={staffKey} fallback={staffName} shared={shared} />
        </HRow>
        <HRow gap={8}><Tag tone={statusTone[p.status] ?? 'gray'} text={t(`Product status ${p.status}`)} /><Txt v="xs" color={c.inkMuted}>{timeOf(p.created_at, i18n.language)}</Txt></HRow>
      </DayCard>
    );
  })}</>;
}

function MerchantCards({ items, shared, owner, onClose }: { items: MerchantItem[]; shared: DayShared; owner: (b: Row) => string | null | undefined; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  if (!items.length) return <Empty icon="store" title={t('No merchants on this day')} />;
  return <>{items.map(({ b, activity, joined, added }) => (
    <DayCard key={b.id} thumb={<Icon name="store" size={24} color={c.brand} />}>
      <Pressable disabled={!b.kind} accessibilityRole={b.kind ? 'link' : undefined} onPress={() => { onClose(); router.push(`/merchants/${b.id}` as Href); }}><Txt v="bodyBold" lines={2} color={b.kind ? c.blue : c.ink}>{b.name}</Txt></Pressable>
      <HRow gap={8} style={{ flexWrap: 'wrap' }}>
        <PersonChip id={owner(b)} shared={shared} />
        {b.source ? <SourceLabel name={b.source} text={t(b.source)} /> : null}
        {b.category ? <Txt v="xs" color={c.inkMuted}>{t(b.category)}</Txt> : null}
        {b.governorate ? <Txt v="xs" color={c.inkMuted}>{t(b.governorate)}</Txt> : null}
      </HRow>
      {added || joined || activity ? <HRow gap={6} style={{ flexWrap: 'wrap' }}>
        {added ? <Tag icon="user-plus" tone="red" text={t('Added on this day')} /> : null}
        {joined ? <Tag icon="badge-check" tone="ok" text={t('Onboarded')} /> : null}
        {activity ? <KindTags counts={activity.counts} /> : null}
      </HRow> : null}
      {activity ? <Txt v="xs" color={c.inkMuted}>{t('From {{start}} to {{end}}', { start: timeOf(activity.first.created_at, i18n.language), end: timeOf(activity.last.created_at, i18n.language) })}</Txt> : null}
    </DayCard>
  ))}</>;
}

/** The lists behind the three top stat cards: merchants worked on, merchants onboarded, products added. */
export function DayListSheet({ list, onClose, shared }: { list: DayList; onClose: () => void; shared: DayShared }) {
  const { t } = useTranslation();
  const byId = new Map(shared.businesses.map((b) => [b.id, b]));
  const groups = merchantActivity(shared.rows);
  const worked = [...groups.entries()]
    .sort((a, b) => Date.parse(b[1].last.created_at) - Date.parse(a[1].last.created_at))
    .map<MerchantItem>(([id, activity]) => ({ b: byId.get(id) || { id, name: activity.first.business_name }, activity, added: activity.counts.created > 0 }));
  const joined = joinedOn(shared.businesses, shared.day).map<MerchantItem>((b) => ({ b, joined: true, activity: groups.get(b.id) }));
  return (
    <Sheet visible onClose={onClose} title={t(list === 'worked' ? 'Merchants worked on' : list === 'joined' ? 'Merchants onboarded' : 'Products added')}>
      {list === 'worked' ? <MerchantCards items={worked} shared={shared} onClose={onClose} owner={(b) => groups.get(b.id)?.authors[0] || b.owner_id} /> : null}
      {list === 'joined' ? <MerchantCards items={joined} shared={shared} onClose={onClose} owner={(b) => b.owner_id} /> : null}
      {list === 'products' ? <ProductCards items={addedProducts(shared.activity)} shared={shared} /> : null}
    </Sheet>
  );
}

/** One employee's whole day: numbers on top, then their work, their merchants and their merchants' products. */
export function EmployeeDaySheet({ employee, onClose, shared, jobTitle, initialTab = 'work' }: { employee: string; onClose: () => void; shared: DayShared; jobTitle?: string; initialTab?: DayTab }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const [tab, setTab] = useState<DayTab>(initialTab);
  const mine = shared.rows.filter((r) => r.author_id === employee).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const groups = merchantActivity(mine);
  const byId = new Map(shared.businesses.map((b) => [b.id, b]));
  const joinedIds = new Set(joinedOn(shared.businesses, shared.day).filter((b) => b.owner_id === employee).map((b) => b.id));
  const addedIds = new Set(mine.filter((r) => r.kind === 'created').map((r) => r.business_id));
  const merchants = [...new Set([...addedIds, ...joinedIds])].map<MerchantItem>((id) => ({
    b: byId.get(id) || { id, name: groups.get(id)?.first.business_name || '' }, added: addedIds.has(id), joined: joinedIds.has(id), activity: groups.get(id) }));
  const products = addedProducts(shared.activity).filter((x) => x.staffKey === employee);
  // The store lists up to 100 products per merchant; its own count is the full number.
  const productCount = shared.activity?.staff.find((x) => x.staff_key === employee)?.products_added || 0;
  const num = (n: number) => new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB').format(n);
  const stats: [string, string, string][] = [
    ['clock-3', 'Started', mine[0] ? timeOf(mine[0].created_at, i18n.language) : '—'],
    ['clock-3', 'Last activity', mine.length ? timeOf(mine[mine.length - 1].created_at, i18n.language) : '—'],
    ['store', 'Merchants worked on', num(groups.size)],
    ['message-square', 'Activities', num(mine.length)],
    ['user-plus', 'Merchants added', num(addedIds.size)],
    ['badge-check', 'Merchants onboarded', num(joinedIds.size)],
    ['package-plus', 'Products added', shared.storeError ? '—' : shared.storeLoading ? '…' : num(productCount)],
  ];
  const name = shared.name(employee);
  const open = (id: string) => { onClose(); router.push(`/merchants/${id}` as Href); };
  return (
    <Sheet visible onClose={onClose} title={name}>
      <HRow gap={10}><PersonAvatar person={{ full_name: name, avatar_path: shared.person(employee)?.avatar_path }} size={48} />{jobTitle ? <Txt v="small" color={c.inkMuted} style={{ flex: 1 }}>{t(jobTitle)}</Txt> : null}</HRow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {stats.map(([icon, label, value]) => (
          <View key={label} style={{ flexGrow: 1, flexBasis: '46%', backgroundColor: c.cardAlt, borderRadius: 14, padding: 10, gap: 2 }}>
            <HRow gap={5}><Icon name={icon} size={14} color={c.brand} /><Txt v="xs" color={c.inkMuted} style={{ flexShrink: 1 }}>{t(label)}</Txt></HRow>
            <Txt v="bodyBold">{value}</Txt>
          </View>
        ))}
      </View>
      <Chips<DayTab> bleed={false} value={tab} onChange={setTab} items={[{ key: 'work', label: t("Day's work") }, { key: 'merchants', label: t('Merchants added') }, { key: 'products', label: t('Products added') }]} />
      {tab === 'work' ? (!mine.length ? <Empty icon="activity" title={t('No work activity')} /> : mine.map((r, i) => {
        const known = byId.has(r.business_id);
        return (
          <View key={`${r.business_id}-${r.kind}-${i}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderBottomWidth: 1, borderBottomColor: c.line, paddingBottom: 8 }}>
            <Txt v="small" style={{ fontFamily: font.bold, minWidth: 66 }}>{timeOf(r.created_at, i18n.language)}</Txt>
            <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
              <Pressable disabled={!known} accessibilityRole={known ? 'link' : undefined} onPress={() => open(r.business_id)}><Txt v="body" color={known ? c.blue : c.ink}>{r.business_name}</Txt></Pressable>
              <Tag icon={kinds[r.kind].icon} tone={kinds[r.kind].tone} text={t(kinds[r.kind].label)} />
            </View>
          </View>
        );
      })) : null}
      {tab === 'merchants' ? <MerchantCards items={merchants} shared={shared} onClose={onClose} owner={() => employee} /> : null}
      {tab === 'products' ? <ProductCards items={products} shared={shared} /> : null}
    </Sheet>
  );
}
