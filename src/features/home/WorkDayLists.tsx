import type { ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { Row } from '../../portal/lib/domain';
import { workTime } from '../../portal/lib/work-activity';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Sheet } from '../../ui/Overlays';
import { Empty, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { SourceLabel } from '../../ui/SourceIcon';
import type { Activity, DayProduct, Merchant } from './TodayActivity';

export type DayList = { kind: 'joined' | 'products'; employee?: string };

/** Merchants that reached "onboarded" on the day (first time), not archived. */
export function joinedOn(businesses: Row[], day: string) {
  return businesses.filter((b) => b.kind === 'merchant' && b.status === 'onboarded' && !b.archived && b.first_onboarded_on === day);
}

/** Every product the store says was added on the day, with its merchant and employee, newest first. */
export function addedProducts(activity?: Activity) {
  const out: { product: DayProduct; merchant: Merchant; staffKey: string | null; staffName: string }[] = [];
  for (const row of activity?.staff || []) for (const m of row.merchants) for (const p of m.products || []) {
    if (p.added) out.push({ product: p, merchant: m, staffKey: row.staff_key, staffName: row.staff_name });
  }
  return out.sort((a, b) => (Date.parse(b.product.created_at) || 0) - (Date.parse(a.product.created_at) || 0));
}

const statusTone: Record<string, 'ok' | 'warn' | 'red' | 'gray'> = { approved: 'ok', pending: 'warn', rejected: 'red', draft: 'gray' };

/** Website 0b3cfbb's day lists: merchants onboarded, or products added, for everyone or one employee. */
export function WorkDayListSheet({ list, onClose, day, businesses, activity, name }: {
  list: DayList | null; onClose: () => void; day: string; businesses: Row[]; activity?: Activity;
  name: (id: string | null | undefined, fallback?: string) => string;
}) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const en = i18n.language === 'en';
  const who = list?.employee ? name(list.employee) : '';
  const joined = list?.kind === 'joined' ? joinedOn(businesses, day).filter((b) => !list.employee || b.owner_id === list.employee) : [];
  const products = list?.kind === 'products' ? addedProducts(activity).filter((x) => !list.employee || x.staffKey === list.employee) : [];
  const title = list?.kind === 'joined'
    ? (who ? t('Merchants {{name}} onboarded', { name: who }) : t('Merchants onboarded'))
    : (who ? t("Products added by {{name}}'s merchants", { name: who }) : t('Products added'));
  const storeName = (m: Merchant) => (en ? m.store_name_en || m.store_name_ar : m.store_name_ar || m.store_name_en) || m.store_slug;
  const productName = (p: DayProduct) => (en ? p.name_en || p.name_ar : p.name_ar || p.name_en) || t('Untitled product');
  const productSlug = (p: DayProduct) => (en ? p.slug_en || p.slug_ar : p.slug_ar || p.slug_en);
  const site = `https://etsawaa.com/${en ? 'en' : 'ar'}`;
  const row = (key: string, children: ReactNode) => <View key={key} style={{ borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 10, gap: 4 }}>{children}</View>;
  return (
    <Sheet visible={!!list} onClose={onClose} title={title}>
      {list?.kind === 'joined' ? (!joined.length ? <Empty icon="store" title={t('No merchants were onboarded on this day')} /> : joined.map((b) => row(b.id, <>
        <Pressable onPress={() => { onClose(); router.push(`/merchants/${b.id}` as Href); }}><Txt v="bodyBold" color={c.blue} style={{ writingDirection: 'auto' }}>{b.name}</Txt></Pressable>
        <Txt v="xs" color={c.inkMuted}>{t('Employee')}: {name(b.owner_id)}</Txt>
        <HRow gap={8} style={{ flexWrap: 'wrap' }}>
          {b.source ? <SourceLabel name={b.source} text={t(b.source)} /> : null}
          {b.category ? <Txt v="xs" color={c.inkMuted}>{t(b.category)}</Txt> : null}
          {b.governorate ? <Txt v="xs" color={c.inkMuted}>{t(b.governorate)}</Txt> : null}
        </HRow>
      </>))) : null}
      {list?.kind === 'products' ? (!products.length ? <Empty icon="package" title={t('No products were added on this day')} /> : products.map(({ product: p, merchant: m, staffKey, staffName }) => row(p.id, <>
        <HRow gap={8} style={{ justifyContent: 'space-between' }}>
          <Pressable style={{ flex: 1 }} disabled={!(p.status === 'approved' && productSlug(p))} onPress={() => void Linking.openURL(`${site}/product/${encodeURIComponent(productSlug(p))}`)}>
            <Txt v="bodyBold" color={p.status === 'approved' && productSlug(p) ? c.blue : c.ink} style={{ writingDirection: 'auto' }}>{productName(p)}</Txt>
          </Pressable>
          <Tag tone={statusTone[p.status] ?? 'gray'} text={t(`Product status ${p.status}`)} />
        </HRow>
        <Pressable onPress={() => void Linking.openURL(`${site}/store/${encodeURIComponent(m.store_slug)}`)}><Txt v="small" color={c.blue} style={{ writingDirection: 'auto' }}>{storeName(m)}</Txt></Pressable>
        <Txt v="xs" color={c.inkMuted}>
          {staffKey ? name(staffKey, staffName) : t('No employee')} · {t('Added at')} <Txt v="xs" style={{ fontFamily: font.bold }}>{p.created_at && !Number.isNaN(Date.parse(p.created_at)) ? workTime(p.created_at, i18n.language) : '—'}</Txt>
        </Txt>
      </>))) : null}
    </Sheet>
  );
}
