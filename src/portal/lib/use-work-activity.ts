import { useQuery } from "@tanstack/react-query";
import { supabase } from "./api";
import { demoRpc, isDemo } from "./demo";
import { validActivityDay, type WorkActivity } from "./work-activity";

export function useWorkActivity(day: string, enabled = true) {
  return useQuery<WorkActivity[]>({
    queryKey: ["work-activity", day, isDemo() ? "sample" : "live"],
    enabled: enabled && validActivityDay(day),
    queryFn: async ({ signal }) => {
      if (isDemo()) return demoRpc("work_activity", { p_day: day }) as WorkActivity[];
      const rows: WorkActivity[] = [];
      // PostgREST caps responses. Fetch every activity, not just the first page.
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.rpc("work_activity", { p_day: day })
          .range(offset, offset + 999).abortSignal(signal);
        if (error) throw error;
        rows.push(...data as WorkActivity[]);
        if (data.length < 1000) return rows;
      }
    },
    staleTime: 30000,
  });
}

/** Merchants worked on that day that an employee had already worked on before it. */
export function useWorkActivityPrior(day: string, enabled = true) {
  return useQuery<Set<string>>({
    queryKey: ["work-activity-prior", day, isDemo() ? "sample" : "live"],
    enabled: enabled && validActivityDay(day),
    queryFn: async ({ signal }) => {
      if (isDemo()) return new Set();
      const ids = new Set<string>();
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.rpc("work_activity_prior", { p_day: day })
          .range(offset, offset + 999).abortSignal(signal);
        if (error) throw error;
        for (const r of data as { business_id: string }[]) ids.add(r.business_id);
        if (data.length < 1000) return ids;
      }
    },
    staleTime: 30000,
  });
}
