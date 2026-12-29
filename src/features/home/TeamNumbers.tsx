import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRows } from '../../portal/lib/api';
import { money, type Row } from '../../portal/lib/domain';
import { sortStaff } from '../../portal/lib/staff-order';
import { useTheme } from '../../theme/ThemeProvider';
import { font, type CardTone } from '../../theme/tokens';
import { Chips, rowsOf, StatTile } from '../../ui/controls';
import { SuspendedMark } from '../../ui/SuspendedMark';
import { hideAway } from '../../portal/lib/staff-visibility';
import { Button, Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { SkeletonScope } from '../../ui/Skeleton';
import { SuspendedToggle, useAwayToday } from '../staff/SuspendedToggle';
import { PersonAvatar } from '../team/parts';
import { JoinedMerchantsSheet } from './JoinedMerchants';
import { ProductDetailsSheet } from './ProductDetails';
import { change, monthBefore, useJoinedMerchants, useTeamStats, type Sales } from './teamStats';

/** Digits of the app's language, the same as the rest of the home page. */
function useNum() {
  const { i18n } = useTranslation();
  const format = new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB');
  return (n: number) => format.format(n);
}
const useMerchants = () => (useRows('business_records').data ?? []).filter((b) => b.kind === 'merchant' && !b.archived);
const addedBy = (b: Row) => b.added_by || b.original_owner_id || b.owner_id;

/** Up is green, down is red, and the sign says it too. */
function Change({ now, before }: { now: number; before: number }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const num = useNum();
  const pct = change(now, before);
  return <Txt v="xs" center color={pct === null || pct === 0 ? c.inkMuted : pct > 0 ? c.ok : c.brand} style={{ fontFamily: font.bold }}>{pct === null ? '—' : pct === Infinity ? t('home.new') : `${pct > 0 ? '+' : pct < 0 ? '-' : ''}${num(Math.abs(pct))}%`}</Txt>;
}

const NO_SALES: Sales = { orders: 0, total_piastres: 0, completed_orders: 0, completed_piastres: 0, in_progress_orders: 0, in_progress_piastres: 0, shipping_orders: 0, shipping_piastres: 0, paid_orders: 0, paid_piastres: 0, merchants_piastres: 0, commission_piastres: 0, fees_piastres: 0 };
const SALES_BOXES: { label: string; amount: keyof Sales; orders?: keyof Sales; tone?: CardTone }[] = [
  { label: 'home.salesTotal', amount: 'total_piastres', orders: 'orders', tone: 'blue' },
  { label: 'home.salesCompleted', amount: 'completed_piastres', orders: 'completed_orders' },
  { label: 'home.salesInProgress', amount: 'in_progress_piastres', orders: 'in_progress_orders' },
  { label: 'home.salesShipping', amount: 'shipping_piastres', orders: 'shipping_orders' },
  { label: 'home.salesPaid', amount: 'paid_piastres', orders: 'paid_orders', tone: 'green' },
  { label: 'home.salesMerchants', amount: 'merchants_piastres' },
  { label: 'home.salesProfit', amount: 'commission_piastres', tone: 'yellow' },
  { label: 'home.salesFees', amount: 'fees_piastres' },
];

/** The numbers did not arrive: say so, with a way to ask again. It takes the query from its card: a hook of its own would ask again each time it appears, without end. */
function NoNumbers({ stats, text = 'home.notYet' }: { stats: ReturnType<typeof useTeamStats>; text?: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  if (stats.isLoading) return <Txt v="small" color={c.inkMuted}>{t('Loading')}</Txt>;
  return <><Txt v="small" color={c.inkMuted}>{t(text)}</Txt><Button small kind="ghost" icon="rotate-cw" title={t('Retry')} disabled={stats.isFetching} onPress={() => void stats.refetch()} /></>;
}

/** Administrators: the merchants' sales, and how the money customers paid is divided. One period at a time (the website's Sales card). */
export function SalesTotals() {
  const { t, i18n } = useTranslation();
  const num = useNum();
  const { c } = useTheme();
  const stats = useTeamStats();
  const [period, setPeriod] = useState<'month' | 'all'>('month');
  const sales = stats.data?.sales ?? (stats.isLoading ? { all: NO_SALES, month: NO_SALES } : null);
  if (!sales) return <Card><Txt v="h3">{t('home.sales')}</Txt><NoNumbers stats={stats} text="home.salesOff" /></Card>;
  const of = sales[period];
  return (
    <Card>
      <HRow gap={8} style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <Txt v="h3">{t('home.sales')}</Txt>
        <Chips<'month' | 'all'> value={period} onChange={setPeriod} wrap soft items={[{ key: 'month', label: t('home.thisMonth') }, { key: 'all', label: t('home.sinceStart') }]} />
      </HRow>
      <SkeletonScope loading={stats.isLoading}>
        <View style={{ gap: 8 }}>
          {rowsOf(SALES_BOXES, 2).map((row) => (
            <HRow key={row[0].label} gap={8} style={{ alignItems: 'stretch' }}>
              {row.map(({ label, amount, orders, tone }) => (
                <StatTile key={label} style={[{ flexBasis: 0 }, tone ? null : { backgroundColor: c.cardAlt }]} tone={tone} label={t(label)}
                  value={money(of[amount] / 100, 'EGP', i18n.language)} sub={orders ? t('home.salesOrders', { value: num(of[orders]) }) : undefined} />
              ))}
            </HRow>
          ))}
        </View>
      </SkeletonScope>
      <Txt v="xs" color={c.inkMuted}>{t('home.salesNote')}</Txt>
    </Card>
  );
}

/** The merchants that joined, and the approved products in their stores: since the start, and in the running work cycle (owner, 2026-12-25 and 2026-12-28). */
export function Totals() {
  const { t } = useTranslation();
  const num = useNum();
  const merchants = useMerchants();
  const stats = useTeamStats().data;
  const products = stats?.totals.products, waiting = stats?.totals.products_waiting;
  const joined = stats?.totals.onboarded ?? merchants.filter((b) => b.status === 'onboarded').length;
  const inCycle = (n: number | null | undefined) => ({ label: t('This cycle'), value: n == null ? '—' : num(n) });
  return (
    <HRow gap={8} style={{ alignItems: 'stretch' }}>
      <StatTile style={{ flexBasis: 0 }} tone="pink" icon="store" label={t('home.totalMerchants')} value={num(joined)} sub={t('home.sinceStart')} foot={inCycle(stats?.cycle?.joined)} />
      <StatTile style={{ flexBasis: 0 }} tone="orange" icon="package" label={t('home.totalProducts')} value={products == null ? '—' : num(products)} sub={products == null ? t('home.notYet') : waiting ? t('home.waiting', { count: num(waiting) }) : t('home.sinceStart')} foot={inCycle(stats?.cycle?.products)} />
    </HRow>
  );
}

/** One horizontal bar with its name and number. */
function Bar({ label, value, max, color, children }: { label: string; value: number; max: number; color: string; children?: React.ReactNode }) {
  const { c } = useTheme();
  const num = useNum();
  return (
    <View style={{ gap: 4 }}>
      <HRow gap={8}><View style={{ flex: 1, alignItems: 'flex-start' }}><Txt v="small" lines={1}>{label}</Txt></View><Txt v="small" style={{ fontFamily: font.bold }}>{num(value)}</Txt>{children ? <View style={{ minWidth: 52, alignItems: 'flex-end' }}>{children}</View> : null}</HRow>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.cardAlt, overflow: 'hidden' }}><View style={{ height: 8, borderRadius: 4, width: `${max ? Math.max(value ? 2 : 0, (value / max) * 100) : 0}%`, backgroundColor: color }} /></View>
    </View>
  );
}

/** How many products each merchant has, the largest first. */
export function ProductsPerMerchant() {
  const { t, i18n } = useTranslation();
  const num = useNum();
  const { c } = useTheme();
  const query = useTeamStats(), stats = query.data;
  const stores = (stats?.stores ?? []).slice(0, 10);
  return (
    <Card>
      <Txt v="h3">{t('home.perMerchant')}</Txt>
      {stores.length ? <>
        <Txt v="xs" color={c.inkMuted}>{t('home.merchantsCount', { count: num(stats!.stores_count) })}</Txt>
        {stores.map((s) => <Bar key={s.store_id} label={(i18n.language === 'en' ? s.name_en || s.name_ar : s.name_ar || s.name_en) || '—'} value={s.products} max={stores[0].products} color={c.blue} />)}
      </> : <NoNumbers stats={query} />}
    </Card>
  );
}

const monthName = (month: string, lang: string, long = false) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { timeZone: 'UTC', month: long || lang === 'ar' ? 'long' : 'short', year: long ? undefined : 'numeric' }).format(new Date(`${month}-01T12:00:00Z`));
/** Products added in each month, with the change from the month before. Merchants are not compared (owner, 2026-12-24). */
export function ProductsByMonth({ day }: { day: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const query = useTeamStats(), stats = query.data;
  const now = day.slice(0, 7);
  const values = new Map((stats?.months ?? []).filter((m) => m.products != null && m.month <= now).map((m) => [m.month, m.products!]));
  const months = [now]; while (months.length < 6) months.push(monthBefore(months[months.length - 1]));
  const first = [...values.keys()].sort()[0] ?? now;
  const rows = months.filter((m) => m >= first);
  const max = Math.max(...rows.map((m) => values.get(m) ?? 0));
  return (
    <Card>
      <Txt v="h3">{t('home.productsByMonth')}</Txt>
      {values.size ? <>
        {rows.map((m) => (
          <Bar key={m} label={monthName(m, i18n.language)} value={values.get(m) ?? 0} max={max} color={c.blue}>
            {m === first ? <Txt v="xs" color={c.inkMuted}>—</Txt> : <Change now={values.get(m) ?? 0} before={m === now ? stats!.previous_same_days.products ?? 0 : values.get(monthBefore(m)) ?? 0} />}
          </Bar>
        ))}
        <Txt v="xs" color={c.inkMuted}>{t('home.sameDays')}</Txt>
      </> : <NoNumbers stats={query} />}
    </Card>
  );
}

/** Each employee this calendar month: merchants who joined, products, merchants added and follow-ups. A new month starts from zero by itself. */
export function EmployeesMonth({ day }: { day: string }) {
  const { t, i18n } = useTranslation();
  const num = useNum();
  const { c } = useTheme();
  const merchants = useMerchants();
  const profiles = useRows('profiles').data ?? [];
  const employees = useRows('employees').data ?? [];
  const away = useAwayToday();
  const stats = useTeamStats().data;
  const joinedLists = useJoinedMerchants(stats?.as_of).data;
  const [shown, setShown] = useState<string | null>(null);
  const [merchantsOf, setMerchantsOf] = useState<string | null>(null);
  const [showAway, setShowAway] = useState(false);
  const month = day.slice(0, 7);
  const listOf = (id: string | null) => joinedLists?.find((x) => x.staff_key === id)?.merchants ?? [];
  const team = hideAway(profiles.filter((p) => p.role !== 'administrator' && employees.some((e) => e.id === p.id && (!e.ended_on || e.ended_on >= day))), { away, show: showAway });
  const people = sortStaff(team.shown);
  if (!people.length && !team.count) return null;
  const added = (id: string) => merchants.filter((b) => { const d = String(b.added_on || '').slice(0, 10); return d >= `${month}-01` && d <= day && addedBy(b) === id; }).length;
  /** Without `before` the number stands alone, or has a `note`; the empty line keeps the boxes of a row even. */
  const figure = (label: string, now: number | null, before: number | null, onPress?: () => void, note?: string) => (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} style={{ flex: 1, backgroundColor: c.cardAlt, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', gap: 1 }}>
      <HRow gap={4} style={{ justifyContent: 'center' }}><Txt v="xs" center color={c.inkMuted} lines={1}>{t(label)}</Txt>{onPress ? <Icon name="info" size={13} color={c.inkMuted} /> : null}</HRow>
      <Txt v="h3" center>{now == null ? '—' : num(now)}</Txt>
      {note ? <Txt v="xs" center color={c.inkMuted}>{note}</Txt> : now == null || before == null || (!now && !before) ? <Txt v="xs"> </Txt> : <Change now={now} before={before} />}
    </Pressable>
  );
  return (
    <Card>
      <Txt v="h3">{t('home.employeesMonth', { month: monthName(month, i18n.language, true) })}</Txt>
      <Txt v="xs" color={c.inkMuted}>{t('home.vsLast')}</Txt>
      {people.map((p, i) => {
        const s = stats?.staff.find((x) => x.staff_key === p.id);
        // Someone the store knows nothing about has no products this month; without the server's answer the number is unknown.
        const of = (key: 'products' | 'followups') => (!stats || stats.totals.products == null && key === 'products' ? [null, null] : [s?.[key] ?? 0, s?.previous?.[key] ?? 0]);
        const joined = !stats || (s && s.joined == null) ? null : s?.joined ?? 0;
        const list = listOf(String(p.id));
        const onSite = list.filter((m) => m.joined && m.site === 'accepted').length;
        const [products, productsBefore] = of('products'), [follow, followBefore] = of('followups');
        return (
          <View key={p.id} style={{ gap: 8, paddingTop: i ? 10 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <HRow gap={10}><PersonAvatar person={p} size={34} story={p.id} /><Txt v="bodyBold" lines={1} style={{ flexShrink: 1 }}>{p.full_name}</Txt>{away(p) ? <SuspendedMark /> : null}</HRow>
            <HRow gap={6} style={{ alignItems: 'stretch' }}>
              {figure('home.joined', joined, null, list.length ? () => setMerchantsOf(String(p.id)) : undefined, joinedLists && joined ? t('{{value}} on Etsawaa', { value: num(onSite) }) : undefined)}
              {figure('home.merchantsProducts', products, productsBefore, s?.product_details ? () => setShown(String(p.id)) : undefined)}
            </HRow>
            <HRow gap={6} style={{ alignItems: 'stretch' }}>
              {figure('home.merchantsAdded', stats ? s?.merchants ?? 0 : added(p.id), null)}
              {figure('home.followUps', follow, followBefore)}
            </HRow>
          </View>
        );
      })}
      <SuspendedToggle count={team.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
      <JoinedMerchantsSheet name={people.find((p) => p.id === merchantsOf)?.full_name ?? ''} list={merchantsOf ? listOf(merchantsOf) : null} month={monthName(month, i18n.language, true)} onClose={() => setMerchantsOf(null)} />
      <ProductDetailsSheet name={people.find((p) => p.id === shown)?.full_name ?? ''} details={stats?.staff.find((x) => x.staff_key === shown)?.product_details ?? null} onClose={() => setShown(null)} />
    </Card>
  );
}
