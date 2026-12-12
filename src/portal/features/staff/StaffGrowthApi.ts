import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "../../../ui/Overlays";
import { errorText, supabase } from "../../lib/api";
import { isDemo } from "../../lib/demo";
import { isAdminRole, type Row } from "../../lib/domain";
import i18n from "../../lib/i18n";
import { useSession as useAppSession } from "../../../state/session";
const useSession = () => ({ profile: useAppSession((s) => s.profile), aal2: useAppSession((s) => s.aal2) });

export type StaffCycleStars = {
  starts_on: string;
  ends_on: string;
  average: string | null;
  rated_days: number;
};
export type StaffServiceYear = {
  service_year: number;
  year_started_on: string;
  ends_on: string;
  total: string;
  rated_days: number;
};
export type StaffGrowth = {
  level: number | null;
  is_eligible?: boolean;
  has_star_history?: boolean;
  max_level?: number | null;
  cycles?: StaffCycleStars[];
  service_years?: StaffServiceYear[];
};
export type StaffGrowthBadge = { level: number | null; stars: string | null };
export type StarCyclePerson = {
  id: string;
  full_name: string;
  role: string;
  avatar_path: string | null;
  job_title: string | null;
  /** Days of the cycle, up to today, on which stars can be given. */
  open_days: string[];
  days: Record<string, { stars: string; entries: number }>;
  total: string;
  rated_days: number;
};
export type StarEntry = {
  id: string;
  stars: string;
  reason: string | null;
  created_by: string;
  created_at: string;
};

type StaffAction = "add_level" | "set_level" | "adjust_stars";

async function staffRequest<T>(rpc: string, args: Row, signal?: AbortSignal) {
  
  const request = supabase.rpc(rpc, args as never);
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw error;
  return data as T;
}

export function useStaffGrowth(profileId?: string, enabled = true) {
  const { profile, aal2 } = useSession();
  return useQuery({
    queryKey: ["staff-growth", profile?.id, profileId, isDemo()],
    queryFn: ({ signal }) => staffRequest<StaffGrowth>("staff_growth", { p_profile_id: profileId }, signal),
    enabled: enabled && !!profileId && !!profile && (isDemo() || profile.role !== "administrator" || aal2),
    staleTime: 30000,
  });
}

export function useStaffGrowthBadges(profileIds: string[], enabled = true) {
  const { profile, aal2 } = useSession();
  const sample = isDemo();
  const canViewStaff = isAdminRole(profile?.role) && (sample || aal2);
  const ids = [...new Set(profileIds)].filter((id) => id === profile?.id || canViewStaff).sort();
  return useQuery({
    queryKey: ["staff-growth", "badges", profile?.id, canViewStaff, sample, ids],
    queryFn: ({ signal }) => staffRequest<Record<string, StaffGrowthBadge>>(
      "staff_growth_badges", { p_profile_ids: ids }, signal,
    ),
    enabled: enabled && !!profile && ids.length > 0,
    staleTime: 30000,
  });
}

export function useCycleStars(cycleId?: string) {
  const { profile, aal2 } = useSession();
  return useQuery({
    queryKey: ["staff-stars-cycle", profile?.id, cycleId, isDemo()],
    queryFn: ({ signal }) => staffRequest<StarCyclePerson[]>("staff_stars_cycle", { p_cycle: cycleId }, signal),
    enabled: !!cycleId && !!profile && (isDemo() || (isAdminRole(profile.role) && aal2)),
    staleTime: 30000,
  });
}

export function useStarHistory(profileId: string, day: string) {
  const { profile } = useSession();
  return useQuery({
    queryKey: ["staff-star-history", profile?.id, profileId, day, isDemo()],
    queryFn: ({ signal }) => staffRequest<{ can_adjust: boolean; entries: StarEntry[] }>(
      "staff_star_history", { p_profile_id: profileId, p_day: day }, signal,
    ),
    enabled: !!profile && !!profileId && !!day,
    staleTime: 30000,
  });
}

export function useStaffCommand() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ action, payload, key }: { action: StaffAction; payload: Row; key: string }) =>
      staffRequest<Row>("staff_growth_command", { p_action: action, p_payload: payload, p_key: key }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["staff-growth"] });
      await cache.invalidateQueries({ queryKey: ["staff-stars-cycle"] });
      await cache.invalidateQueries({ queryKey: ["staff-star-history"] });
      toast(i18n.t("Saved successfully"));
    },
    onError: (error) => toast(errorText(error)),
  });
}
