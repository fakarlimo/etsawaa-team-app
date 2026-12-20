import { useQuery } from '@tanstack/react-query';
import { serverCommand } from '../../portal/lib/api';

/** `image` is a store media path ("u/<uid>/<file>"), shown through https://etsawaa.com/api/media?path=. */
export type DayProduct = { id: string; name_ar: string; name_en: string; slug_ar: string; slug_en: string; status: string; created_at: string; published_at: string; added: boolean; published: boolean; image?: string };
export type Merchant = { store_id: string; store_slug: string; store_name_ar: string; store_name_en: string; products_added: number; products_published: number; products?: DayProduct[] };
export type StaffRow = { staff_key: string | null; staff_name: string; products_added: number; products_published: number; merchants: Merchant[] };
export type Activity = { day: string; totals: { products_added: number; products_published: number; merchants_active: number }; staff: StaffRow[] };

/** The store's activity for one Cairo day (administrators and team leaders only; the server refuses others). */
export function useDayActivity(day: string, today: string, enabled = true) {
  return useQuery({
    queryKey: ['today-activity', day],
    queryFn: () => serverCommand<Activity>('today_activity', { day }),
    enabled,
    staleTime: 60_000,
    refetchInterval: day === today ? 120_000 : false,
    retry: false,
  });
}
