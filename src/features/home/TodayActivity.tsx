import { useMemo, useState } from 'react';
import { I18nManager, Linking, Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, serverCommand, useTeamDirectory } from '../../portal/lib/api';
import { shiftWorkDay, workDate } from '../../portal/lib/work-activity';
import { useCairoDay } from '../../portal/lib/use-cairo-day';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { DateField } from '../../ui/DateField';
import { Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { PersonAvatar } from '../team/parts';

export type DayProduct = { id: string; name_ar: string; name_en: string; slug_ar: string; slug_en: string; status: string; created_at: string; published_at: string; added: boolean; published: boolean };
export type Merchant = { store_id: string; store_slug: string; store_name_ar: string; store_name_en: string; products_added: number; products_published: number; products?: DayProduct[] };
export type StaffRow = { staff_key: string | null; staff_name: string; products_added: number; products_published: number; merchants: Merchant[] };
export type Activity = { day: string; totals: { products_added: number; products_published: number; merchants_active: number }; staff: StaffRow[] };

/** The store's activity for one Cairo day, shared by the work-start card and the activity card (website 0b3cfbb). */
export function useDayActivity(day: string, today: string) {
  return useQuery({
    queryKey: ['today-activity', day],
    queryFn: () => serverCommand<Activity>('today_activity', { day }),
    staleTime: 60_000,
    refetchInterval: day === today ? 120_000 : false,
    retry: false,
  });
}

/** Website cd5a91b "Today's activity" (admins): products each employee's merchants added and published on the store. */
export function TodayActivity() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const today = useCairoDay();
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const setDay = (v: string) => setPicked(v === today ? null : v);
  const [open, setOpen] = useState<string | null>(null);
  const directory = useTeamDirectory().data;
  const query = useDayActivity(day, today);
  const person = useMemo(() => new Map((directory ?? []).map((p) => [p.id, p])), [directory]);
  const en = i18n.language === 'en';
  const storeName = (m: Merchant) => (en ? m.store_name_en || m.store_name_ar : m.store_name_ar || m.store_name_en) || m.store_slug;
  const data = query.data;
  const dayButton = (dir: -1 | 1) => (
    <Pressable accessibilityLabel={t(dir < 0 ? 'Previous activity day' : 'Next activity day')} disabled={dir > 0 && day >= today} onPress={() => setDay(shiftWorkDay(day, dir))}
      style={{ width: 44, height: 48, borderRadius: 14, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center', opacity: dir > 0 && day >= today ? 0.4 : 1 }}>
      <Icon name={(dir < 0) === I18nManager.isRTL ? 'chevron-right' : 'chevron-left'} size={20} color={c.ink} />
    </Pressable>
  );
  const total = (icon: string, value: number, label: string) => (
    <View style={{ flex: 1, alignItems: 'center', gap: 2, backgroundColor: c.cardAlt, borderRadius: 14, padding: 10 }}>
      <Icon name={icon} size={18} color={c.brand} />
      <Txt v="h3">{value}</Txt>
      <Txt v="xs" color={c.inkMuted}>{t(label)}</Txt>
    </View>
  );
  return (
    <Card style={{ gap: 12 }}>
      <Txt v="h3">{day === today ? t("Today's activity") : t('Activity on {{date}}', { date: workDate(day, i18n.language) })}</Txt>
      <Txt v="xs" color={c.inkMuted}>{t("Products that each employee's merchants added and published on the store.")}</Txt>
      <HRow gap={8} style={{ alignItems: 'flex-end' }}>
        {dayButton(-1)}
        <View style={{ flex: 1 }}><DateField label="" value={day} max={today} onChange={(v) => { if (v && v <= today) setDay(v); }} /></View>
        {dayButton(1)}
      </HRow>
      {query.isLoading ? <Txt v="small" color={c.inkMuted}>{t('Loading')}</Txt>
        : query.isError ? <Txt v="small" color={c.inkMuted}>{t("The store's activity is not available right now.")} {errorText(query.error)}</Txt>
        : !data?.staff.length ? <Txt v="small" color={c.inkMuted}>{t('No products were added or published on this day')}</Txt> : <>
          <HRow gap={8}>
            {total('package-check', data.totals.products_published, 'published')}
            {total('package-plus', data.totals.products_added, 'added')}
            {total('store', data.totals.merchants_active, 'active merchants')}
          </HRow>
          {data.staff.map((row) => {
            const p = row.staff_key ? person.get(row.staff_key) : undefined;
            const name = row.staff_key ? (en ? p?.full_name_en || p?.full_name : p?.full_name) || row.staff_name : t('Merchants without an employee');
            const key = row.staff_key ?? 'none';
            const expanded = open === key;
            return (
              <View key={key} style={{ borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 10, gap: 8 }}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <PersonAvatar person={{ full_name: name, avatar_path: p?.avatar_path }} size={36} />
                  <View style={{ flex: 1 }}>
                    <Txt v="bodyBold">{row.staff_key ? t("{{name}}'s merchants published {{count}} products", { name, count: row.products_published }) : t('Merchants without an employee published {{count}} products', { count: row.products_published })}</Txt>
                    <Txt v="xs" color={c.inkMuted}>{t('{{merchants}} merchants · {{added}} products added', { merchants: row.merchants.length, added: row.products_added })}</Txt>
                  </View>
                  <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={c.inkMuted} />
                </Pressable>
                {expanded ? row.merchants.map((m) => (
                  <HRow key={m.store_id} gap={8} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 }}>
                    <Pressable style={{ flex: 1 }} onPress={() => void Linking.openURL(`https://etsawaa.com/store/${encodeURIComponent(m.store_slug)}`)}>
                      <Txt v="small" color={c.blue} style={{ fontFamily: font.bold, writingDirection: 'auto' }}>{storeName(m)}</Txt>
                    </Pressable>
                    <Txt v="xs" color={c.inkMuted}>{t('{{published}} published · {{added}} added', { published: m.products_published, added: m.products_added })}</Txt>
                  </HRow>
                )) : null}
              </View>
            );
          })}
        </>}
    </Card>
  );
}
