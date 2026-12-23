import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRows } from '../../portal/lib/api';
import { type Row } from '../../portal/lib/domain';
import { sortStaff } from '../../portal/lib/staff-order';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Chips, StatTile } from '../../ui/controls';
import { Card, Row as HRow, Txt } from '../../ui/primitives';
import { useAwayToday } from '../staff/SuspendedToggle';
import { PersonAvatar } from '../team/parts';
import { change, monthBefore, useTeamStats } from './teamStats';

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

/** All merchants and all products since the start. */
export function Totals() {
  const { t } = useTranslation();
  const num = useNum();
  const { c } = useTheme();
  const merchants = useMerchants();
  const stats = useTeamStats().data;
  const products = stats?.totals.products;
  return (
    <HRow gap={8} style={{ alignItems: 'stretch' }}>
      <StatTile style={{ flexBasis: 0 }} icon="store" label={t('home.totalMerchants')} value={num(merchants.length)} sub={t('home.onboardedCount', { count: num(merchants.filter((b) => b.status === 'onboarded').length) })} />
      <StatTile style={{ flexBasis: 0 }} icon="package" fg={c.blue} label={t('home.totalProducts')} value={products == null ? '—' : num(products)} sub={t(products == null ? 'home.notYet' : 'home.sinceStart')} />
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
  const stats = useTeamStats().data;
  const stores = (stats?.stores ?? []).slice(0, 10);
  return (
    <Card>
      <Txt v="h3">{t('home.perMerchant')}</Txt>
      {stores.length ? <>
        <Txt v="xs" color={c.inkMuted}>{t('home.merchantsCount', { count: num(stats!.stores_count) })}</Txt>
        {stores.map((s) => <Bar key={s.store_id} label={(i18n.language === 'en' ? s.name_en || s.name_ar : s.name_ar || s.name_en) || '—'} value={s.products} max={stores[0].products} color={c.blue} />)}
      </> : <Txt v="small" color={c.inkMuted}>{t('home.notYet')}</Txt>}
    </Card>
  );
}

const monthName = (month: string, lang: string, long = false) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { timeZone: 'UTC', month: long || lang === 'ar' ? 'long' : 'short', year: long ? undefined : 'numeric' }).format(new Date(`${month}-01T12:00:00Z`));
/** The same day number in the month before (31 becomes the last day it has). */
const sameDayBefore = (day: string) => { const m = monthBefore(day.slice(0, 7)); const last = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate(); return `${m}-${String(Math.min(Number(day.slice(8, 10)), last)).padStart(2, '0')}`; };

/** Merchants or products added in each month, with the change from the month before. */
export function MonthlyChart({ day }: { day: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const merchants = useMerchants();
  const stats = useTeamStats().data;
  const [kind, setKind] = useState<'merchants' | 'products'>('merchants');
  const now = day.slice(0, 7);
  const byMonth = new Map<string, number>();
  for (const b of merchants) { const m = String(b.added_on || '').slice(0, 7); if (m && m <= now) byMonth.set(m, (byMonth.get(m) ?? 0) + 1); }
  const hasProducts = !!stats?.months.some((m) => m.products != null);
  const shown = hasProducts ? kind : 'merchants';
  const values = shown === 'products' ? new Map(stats!.months.map((m) => [m.month, m.products ?? 0])) : byMonth;
  const until = sameDayBefore(day);
  const sameDays = shown === 'products' ? stats!.previous_same_days.products ?? 0 : merchants.filter((b) => String(b.added_on || '').startsWith(until.slice(0, 7)) && String(b.added_on).slice(0, 10) <= until).length;
  const months = [now]; while (months.length < 6) months.push(monthBefore(months[months.length - 1]));
  const first = [...values.keys()].sort()[0] ?? now;
  const rows = months.filter((m) => m >= first);
  const max = Math.max(...rows.map((m) => values.get(m) ?? 0));
  return (
    <Card>
      <Txt v="h3">{t('home.monthly')}</Txt>
      {hasProducts ? <Chips bleed={false} value={kind} onChange={setKind} items={[{ key: 'merchants', label: t('home.merchants') }, { key: 'products', label: t('home.products') }]} /> : <Txt v="xs" color={c.inkMuted}>{t('home.merchants')}</Txt>}
      {rows.map((m) => (
        <Bar key={m} label={monthName(m, i18n.language)} value={values.get(m) ?? 0} max={max} color={shown === 'products' ? c.blue : c.brand}>
          {m === first ? <Txt v="xs" color={c.inkMuted}>—</Txt> : <Change now={values.get(m) ?? 0} before={m === now ? sameDays : values.get(monthBefore(m)) ?? 0} />}
        </Bar>
      ))}
      <Txt v="xs" color={c.inkMuted}>{t('home.sameDays')}</Txt>
    </Card>
  );
}

/** Each employee this calendar month: merchants, products and follow-ups. A new month starts from zero by itself. */
export function EmployeesMonth({ day }: { day: string }) {
  const { t, i18n } = useTranslation();
  const num = useNum();
  const { c } = useTheme();
  const merchants = useMerchants();
  const profiles = useRows('profiles').data ?? [];
  const employees = useRows('employees').data ?? [];
  const away = useAwayToday();
  const stats = useTeamStats().data;
  const month = day.slice(0, 7), until = sameDayBefore(day);
  const people = sortStaff(profiles.filter((p) => p.role !== 'administrator' && !away(p) && employees.some((e) => e.id === p.id && (!e.ended_on || e.ended_on >= day))));
  if (!people.length) return null;
  const added = (id: string, from: string, to: string) => merchants.filter((b) => { const d = String(b.added_on || '').slice(0, 10); return d >= from && d <= to && addedBy(b) === id; }).length;
  const figure = (label: string, now?: number | null, before?: number | null) => (
    <View style={{ flex: 1, backgroundColor: c.cardAlt, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', gap: 1 }}>
      <Txt v="xs" center color={c.inkMuted} lines={1}>{t(label)}</Txt>
      <Txt v="h3" center>{now == null ? '—' : num(now)}</Txt>
      {now == null ? <Txt v="xs"> </Txt> : <Change now={now} before={before ?? 0} />}
    </View>
  );
  return (
    <Card>
      <Txt v="h3">{t('home.employeesMonth', { month: monthName(month, i18n.language, true) })}</Txt>
      <Txt v="xs" color={c.inkMuted}>{t('home.vsLast')}</Txt>
      {people.map((p, i) => {
        const s = stats?.staff.find((x) => x.staff_key === p.id);
        // Someone the store knows nothing about has no products this month; without the server's answer the number is unknown.
        const of = (key: 'products' | 'followups') => (!stats || stats.totals.products == null && key === 'products' ? [null, null] : [s?.[key] ?? 0, s?.previous?.[key] ?? 0]);
        const [products, productsBefore] = of('products'), [follow, followBefore] = of('followups');
        return (
          <View key={p.id} style={{ gap: 8, paddingTop: i ? 10 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <HRow gap={10}><PersonAvatar person={p} size={34} story={p.id} /><View style={{ flex: 1, alignItems: 'flex-start' }}><Txt v="bodyBold" lines={1}>{p.full_name}</Txt></View></HRow>
            <HRow gap={6} style={{ alignItems: 'stretch' }}>
              {figure('home.merchants', added(p.id, `${month}-01`, day), added(p.id, `${until.slice(0, 7)}-01`, until))}
              {figure('home.products', products, productsBefore)}
              {figure('home.followUps', follow, followBefore)}
            </HRow>
          </View>
        );
      })}
    </Card>
  );
}
