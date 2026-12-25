import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { serverCommand, supabase, useRows, useTeamDirectory } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { cairoDate } from '../../portal/lib/workspace';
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

/**
 * The website's rule (src/lib/my-day.ts there) and the one of the monthly numbers: a merchant counts once a day,
 * and only when an employee had already worked on it on an earlier day.
 */
export const followUpsOf = (worked: Set<string>, earlier: Row[], day: string, isEmployee: (id: string) => boolean) =>
  new Set(earlier.filter((r) => worked.has(String(r.business_id)) && isEmployee(String(r.author_id)) && cairoDate(r.created_at) < day).map((r) => String(r.business_id))).size;

/** Today's follow-ups from the merchants this person wrote about today. Null while loading or when it cannot be read. */
export function useFollowUpsToday(events: { business_id: string; kind: string }[], day: string) {
  const ids = [...new Set(events.filter((e) => e.kind !== 'created').map((e) => e.business_id))].sort();
  const roles = new Map((useTeamDirectory().data ?? []).map((p) => [String(p.id), p.role]));
  const earlier = useQuery({
    queryKey: ['rows', 'my-day-earlier', day, ids], enabled: ids.length > 0, staleTime: 60_000, placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const parts = [];
      for (let i = 0; i < ids.length; i += 40) parts.push(ids.slice(i, i + 40));
      const rows = await Promise.all(parts.flatMap((part) => [
        ...(['business_comments', 'business_photo_posts', 'business_voice_notes'] as const).map(async (table) => {
          const { data, error } = await supabase.from(table).select('business_id,author_id,created_at').in('business_id', part).lt('created_at', `${day}T00:00:00Z`).order('created_at').abortSignal(signal);
          if (error) throw error;
          return data as Row[];
        }),
      ]));
      const known = await Promise.all(parts.map(async (part) => {
        const { data, error } = await supabase.from('business_records').select('id').in('id', part).eq('kind', 'merchant').eq('archived', false).abortSignal(signal);
        if (error) throw error;
        return (data as Row[]).map((r) => String(r.id));
      }));
      return { rows: rows.flat(), known: known.flat() };
    },
  });
  if (!ids.length) return 0;
  if (!earlier.data) return null;
  const known = new Set(earlier.data.known);
  return followUpsOf(new Set(ids.filter((id) => known.has(id))), earlier.data.rows, day, (id) => (roles.get(id) ?? 'employee') === 'employee');
}
