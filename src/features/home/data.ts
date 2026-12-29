import { useMemo, useState } from 'react';
import { useNotes } from '../notifications/data';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, command, usePrimaryAdmin, useRows } from '../../portal/lib/api';
import { today, type Row } from '../../portal/lib/domain';
import { kindProgress, lastEndedCycle, payrollPeople } from '../../portal/lib/payRun';
import { employeeStarts, staffActivity } from '../../portal/lib/work-activity';
import { useWorkActivity } from '../../portal/lib/use-work-activity';
import { trainingOn, type TrainingPeriod } from '../../portal/lib/training';
import { useTeam } from '../../portal/features/team/team-api';
import { useSession } from '../../state/session';
import { useMyEvents } from './Overview';
import { isAdminRole } from '../../portal/lib/domain';

export function useCycle() {
  const q = useRows('work_cycles');
  const day = today();
  const cycle = useMemo(() => (q.data ?? []).find((c) => c.starts_on <= day && c.ends_on >= day), [q.data, day]);
  return { cycle, cycles: q.data ?? [], loading: q.isLoading };
}

/** Estimate of this cycle's salary or reward, the same server calculation as the earnings page. */
export function useEstimate(kind: 'payroll' | 'incentive', employeeId?: string, cycleId?: string, enabled = true) {
  return useQuery({
    queryKey: ['estimate', employeeId, cycleId, kind],
    queryFn: ({ signal }) => command('calculate_statement', { employee_id: employeeId, cycle_id: cycleId, kind }, undefined, signal),
    enabled: enabled && !!employeeId && !!cycleId,
    staleTime: 60_000,
  });
}

/** Everything the home page shows, from the same tables as the website home. */
export function useHome() {
  const profile = useSession((s) => s.profile);
  const me = profile?.id ?? '';
  const admin = isAdminRole(profile?.role);
  const day = today();
  const { cycle, cycles, loading: cyclesLoading } = useCycle();
  const cache = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const prev = lastEndedCycle(cycles, day);
  const notifications = useNotes(me);
  const unread = useNotes(me, true);
  const mine = { column: 'employee_id', values: [me] };
  const appointments = useQuery({
    queryKey: ['rows', 'appointments', 'home', me, admin, day],
    queryFn: async ({ signal }) => {
      let query = supabase.from('appointments').select('id,kind,business_id,starts_at')
        .eq('status', 'scheduled').gt('starts_at', new Date(Date.now() - 1800000).toISOString());
      if (!admin) query = query.eq('employee_id', me);
      const { data, error } = await query.order('starts_at').limit(4).abortSignal(signal);
      if (error) throw error;
      return data as Row[];
    },
  });
  const meetings = useRows('meetings', { columns: 'id,title,starts_at,duration_minutes,status,created_by', filter: { column: 'status', values: ['scheduled', 'live'] } });
  const list = useRows('work_list_items', { enabled: !admin, filter: mine, activeOn: day, columns: 'id,business_id,employee_id,starts_on,ends_on,ended_at' });
  const training = useRows('employee_training_periods', { filter: mine, activeOn: day, columns: 'id,employee_id,starts_on,ends_on,paid,cancelled_at' });
  const employees = useRows('employees', { columns: 'id,joined_on,ended_on', filter: admin ? undefined : { column: 'id', values: [me] } });
  const announcement = useTeam<Row | null>('team_announcement_latest', {}, true);
  // The full activity list is for administrators; everyone else reads their own records.
  const activity = useWorkActivity(day, admin);
  const events = useMyEvents(me, day, !admin);
  const profiles = useRows('profiles', { enabled: admin, columns: 'id,role,active,full_name,staff_number' });
  const statements = useRows('statements', { enabled: admin && !!prev, columns: 'id,employee_id,cycle_id,kind,status', filter: { column: 'cycle_id', values: [prev?.id] } });
  const credits = useQuery({
    queryKey: ['rows', 'target_credits', 'count', me], enabled: admin,
    queryFn: async ({ signal }) => {
      const { count, error } = await supabase.from('target_credits').select('business_id', { count: 'exact', head: true })
        .eq('excluded', false).is('reviewed_at', null).eq('settled', false).abortSignal(signal);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const requests = useQuery({
    queryKey: ['rows', 'approval_requests', 'count', me], enabled: admin,
    queryFn: async ({ signal }) => {
      const { count, error } = await supabase.from('approval_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending').abortSignal(signal);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const primary = usePrimaryAdmin();
  const hasPay = !!employees.data?.some((e) => e.id === me) && me !== primary;
  const payroll = useEstimate('payroll', me, cycle?.id, hasPay && !admin);
  const reward = useEstimate('incentive', me, cycle?.id, hasPay && !admin);

  const myNotes = notifications.data?.pages[0]?.items ?? [];
  const upcoming = appointments.data ?? [];
  const nextMeeting = (meetings.data ?? [])
    .filter((m) => m.status === 'on_hold' || ((m.status === 'scheduled' || m.status === 'live') && Date.parse(m.starts_at) + m.duration_minutes * 60_000 > Date.now()))
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))[0];
  const todayList = (list.data ?? []).filter((i) => i.employee_id === me && i.starts_on <= day && i.ends_on >= day && !i.ended_at);
  const myEvents = events.data ?? [];
  const workedIds = new Set(myEvents.map((a) => a.business_id));
  const workedFromList = todayList.filter((i) => workedIds.has(i.business_id)).length;
  const myTraining = trainingOn((training.data ?? []) as TrainingPeriod[], me, day);

  // Administration numbers.
  const starts = employeeStarts(staffActivity(activity.data ?? [], profiles.data ?? []));
  const activeStaff = (profiles.data ?? []).filter((p) => p.role === 'employee' && p.active && (employees.data ?? []).some((e) => e.id === p.id && e.joined_on <= day && (!e.ended_on || e.ended_on >= day)));
  const firstStart = starts.map((s) => s.first.created_at).sort()[0];

  const people = payrollPeople(prev, employees.data ?? [], profiles.data ?? [], primary);
  const unfixedPay = prev ? kindProgress(prev, people, statements.data ?? [], 'payroll').unfixed : 0;
  const unfixedReward = prev ? kindProgress(prev, people, statements.data ?? [], 'incentive').unfixed : 0;
  const waitingReview = credits.data ?? 0;
  const pendingRequests = requests.data ?? 0;

  const businessIds = [...new Set(upcoming.slice(0, 6).map((a) => a.business_id))];
  const names = useRows('business_records', { columns: 'id,name', filter: { column: 'id', values: businessIds }, enabled: businessIds.length > 0 });
  const nameOf = (id: string) => (names.data ?? []).find((b) => b.id === id)?.name ?? '';

  return {
    profile, admin, cycle, prev, day, hasPay,
    joinedOn: String(employees.data?.find((e) => e.id === me)?.joined_on ?? '').slice(0, 10),
    loading: cyclesLoading || notifications.isLoading || appointments.isLoading,
    notes: myNotes, unread: unread.data?.pages[0]?.count ?? 0,
    upcoming, nextMeeting, nameOf,
    todayList, workedFromList, myTraining, myEvents,
    payroll: payroll.data, reward: reward.data,
    announcement: announcement.data,
    starts, activeStaff, firstStart, unfixedPay, unfixedReward, waitingReview, pendingRequests,
    refreshing,
    refetch: async () => {
      setRefreshing(true);
      try {
        const sources = [notifications, unread, appointments, meetings, list, training, employees, announcement, activity, events, profiles, statements, credits, requests, payroll, reward, names];
        await Promise.all([
          ...sources.filter((q) => q.isEnabled).map((q) => q.refetch()),
          ...[['rows', 'work_cycles'], ['rows', 'system_settings'], ['rows', 'attendance_records'], ['my-stats'], ['team-stats'], ['team-joined-merchants'], ['mail'], ['hug-chat', me, 'stories']].map((queryKey) => cache.invalidateQueries({ queryKey })),
        ]);
      } finally { setRefreshing(false); }
    },
  };
}
