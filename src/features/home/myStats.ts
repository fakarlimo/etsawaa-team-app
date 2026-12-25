import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { serverCommand, useRows } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { monthBefore, type ProductDetails } from './teamStats';

export const MEASURES = ['joined', 'merchants', 'followups', 'products'] as const;
export type Measure = (typeof MEASURES)[number];
/** Null or missing: the server does not know this number, so its box or chip is left out. */
type Counts = Partial<Record<Measure, number | null>>;
export type MyStats = {
  as_of?: string;
  since?: string | null;
  totals: Counts & { statuses?: Partial<Record<string, number>> };
  best_month?: { month: string; merchants: number } | null;
  /** Oldest first, the current month included. */
  months: ({ month: string } & Counts)[];
  previous_same_days: Counts;
  product_details?: ProductDetails | null;
};

const mine = (b: Row, me: string) => (b.added_by || b.original_owner_id || b.owner_id) === me;
/** Until the server has `my_stats`: merchants only, from the records this person may read. */
export function fromRecords(records: Row[], me: string, day: string): MyStats {
  const own = records.filter((b) => b.kind === 'merchant' && !b.archived && mine(b, me));
  const added = (b: Row) => String(b.added_on ?? '').slice(0, 10);
  const joined = (b: Row) => (b.status === 'onboarded' ? String(b.first_onboarded_on ?? '').slice(0, 10) : '');
  const count = (of: (b: Row) => string, from: string, to: string) => own.filter((b) => of(b) >= from && of(b) <= to).length;
  const now = day.slice(0, 7), last = monthBefore(now);
  const months = [now]; while (months.length < 6) months.unshift(monthBefore(months[0]));
  const first = own.map(added).filter(Boolean).sort()[0]?.slice(0, 7) ?? now;
  const statuses: Record<string, number> = {};
  const perMonth: Record<string, number> = {};
  own.forEach((b) => { statuses[b.status] = (statuses[b.status] ?? 0) + 1; const m = added(b).slice(0, 7); if (m) perMonth[m] = (perMonth[m] ?? 0) + 1; });
  const best = Object.entries(perMonth).sort((a, b) => b[1] - a[1])[0];
  return {
    totals: { merchants: own.length, joined: own.filter((b) => b.status === 'onboarded').length, statuses },
    best_month: best ? { month: best[0], merchants: best[1] } : null,
    months: months.filter((m) => m >= first).map((month) => ({ month, merchants: count(added, `${month}-01`, `${month}-31`), joined: count(joined, `${month}-01`, `${month}-31`) })),
    previous_same_days: { merchants: count(added, `${last}-01`, `${last}-${day.slice(8, 10)}`), joined: count(joined, `${last}-01`, `${last}-${day.slice(8, 10)}`) },
  };
}

/** The signed-in person's own numbers: by month, and since they started. */
export function useMyStats(me: string, day: string) {
  const server = useQuery({ queryKey: ['my-stats', me], enabled: !!me, staleTime: 300_000, retry: false, queryFn: async () => {
    const r = await serverCommand<Partial<MyStats> | null>('my_stats', {});
    if (!r?.totals || !Array.isArray(r.months) || !r.previous_same_days) throw new Error('MY_STATS_UNAVAILABLE');
    return r as MyStats;
  } });
  const records = useRows('business_records', { enabled: server.isError, columns: 'id,kind,status,archived,added_by,original_owner_id,owner_id,added_on,first_onboarded_on' });
  return useMemo(() => server.data ?? (records.data ? fromRecords(records.data, me, day) : null), [server.data, records.data, me, day]);
}
