import { useQuery } from '@tanstack/react-query';
import { rpc, serverCommand } from '../../portal/lib/api';

/** `products` are approved products in merchants' stores; `joined` are merchants, by the day they first joined. */
type Counts = { merchants: number; products: number | null; followups?: number | null; joined?: number | null };
/** Products by state; drafts are not counted. */
export type ProductCounts = { published: number; waiting: number; rejected: number };
type Split = { month: ProductCounts; all: ProductCounts };
/** `own` is null when the person has no account on the store site. */
export type ProductDetails = { merchants: Split; own: Split | null };
/** Merchants' orders on the store site, in piastres. `shipping` is a part of `in_progress`; paid = merchants + commission + fees. */
export type Sales = {
  orders: number; total_piastres: number;
  completed_orders: number; completed_piastres: number;
  in_progress_orders: number; in_progress_piastres: number;
  shipping_orders: number; shipping_piastres: number;
  paid_orders: number; paid_piastres: number;
  merchants_piastres: number; commission_piastres: number; fees_piastres: number;
};
export type TeamStats = {
  as_of: string;
  /** Administrators only; null when the store site does not answer. */
  sales?: { all: Sales; month: Sales } | null;
  totals: { merchants: number; onboarded: number; products: number | null; products_waiting?: number | null };
  /** The running work cycle, from its first day (the 26th). Older servers do not send it. */
  cycle?: { starts_on: string; joined: number; products: number | null } | null;
  /** Oldest first, the current month included. */
  months: { month: string; joined?: number; merchants: number; products: number | null }[];
  /** The same days of the month before, for a fair comparison with a month that is still running. */
  previous_same_days: { merchants: number; products: number | null };
  stores: { store_id: string; name_ar: string; name_en: string; products: number }[];
  stores_count: number;
  staff: (Counts & { staff_key: string; product_details?: ProductDetails | null; previous: Counts })[];
};

/** Products and follow-ups per month. Hug may not have this action yet: the page then shows merchants only. */
export function useTeamStats(enabled = true) {
  return useQuery({ queryKey: ['team-stats'], queryFn: async () => {
    const r = await serverCommand<Partial<TeamStats> | null>('team_stats', {});
    // Anything but the expected answer counts as "not available": the home page must never break over it.
    if (!r?.totals || !Array.isArray(r.months) || !Array.isArray(r.stores) || !Array.isArray(r.staff) || !r.previous_same_days) throw new Error('TEAM_STATS_UNAVAILABLE');
    return r as TeamStats;
  }, enabled, staleTime: 300_000, retry: false });
}

/** Where a joined merchant stands on Etsawaa: an accepted store, a store not accepted yet, or no store found. */
export type JoinedMerchant = { business_id: string; name: string; joined_on: string | null; joined: boolean; store_slug: string | null; site: 'accepted' | 'review' | 'none' };
/** Administrators: each employee's merchants joined in the month of `day`, and those with a store not joined in Hug. */
export const useJoinedMerchants = (day: string | undefined) => useQuery({
  queryKey: ['team-joined-merchants', day], enabled: !!day, staleTime: 300_000, retry: false,
  queryFn: () => rpc<{ staff_key: string; merchants: JoinedMerchant[] }[]>('staff_joined_merchants', { p_day: day }),
});

/** Change against an earlier number: null when there is nothing to compare, Infinity when it started from zero. */
export const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : now ? Infinity : null);

/** The month before "2026-12" is "2026-11". */
export const monthBefore = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
