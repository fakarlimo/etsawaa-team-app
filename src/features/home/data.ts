import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { command, usePrimaryAdmin, useRows } from '../../portal/lib/api';
import { today, type Row } from '../../portal/lib/domain';
import { kindProgress, lastEndedCycle, payrollPeople } from '../../portal/lib/payRun';
import { employeeStarts, staffActivity } from '../../portal/lib/work-activity';
import { useWorkActivity } from '../../portal/lib/use-work-activity';
import { trainingOn, type TrainingPeriod } from '../../portal/lib/training';
import { useTeam } from '../../portal/features/team/team-api';
import { useSession } from '../../state/session';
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
  const notifications = useRows('notifications');
  const appointments = useRows('appointments');
  const meetings = useRows('meetings');
  const list = useRows('work_list_items', { enabled: !admin });
  const training = useRows('employee_training_periods');
  const employees = useRows('employees');
  const announcement = useTeam<Row | null>('team_announcement_latest', {}, true);
  const activity = useWorkActivity(day);
  const profiles = useRows('profiles', { enabled: admin });
  const statements = useRows('statements', { enabled: admin });
  const credits = useRows('target_credits', { enabled: admin });
  const requests = useRows('approval_requests', { enabled: admin });
  const primary = usePrimaryAdmin();
  const hasPay = !!employees.data?.some((e) => e.id === me) && me !== primary;
  const payroll = useEstimate('payroll', me, cycle?.id, hasPay && !admin);
  const reward = useEstimate('incentive', me, cycle?.id, hasPay && !admin);

  const myNotes = (notifications.data ?? []).filter((n) => n.recipient_id === me).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const upcoming = (appointments.data ?? [])
    .filter((a) => (admin || a.employee_id === me) && a.status === 'scheduled' && Date.parse(a.starts_at) > Date.now() - 30 * 60_000)
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
  const nextMeeting = (meetings.data ?? [])
    .filter((m) => (m.status === 'scheduled' || m.status === 'live') && Date.parse(m.starts_at) + m.duration_minutes * 60_000 > Date.now())
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))[0];
  const todayList = (list.data ?? []).filter((i) => i.employee_id === me && i.starts_on <= day && i.ends_on >= day && !i.ended_at);
  const workedIds = new Set((activity.data ?? []).filter((a) => a.author_id === me).map((a) => a.business_id));
  const workedFromList = todayList.filter((i) => workedIds.has(i.business_id)).length;
  const myTraining = trainingOn((training.data ?? []) as TrainingPeriod[], me, day);

  // Administration numbers.
  const starts = employeeStarts(staffActivity(activity.data ?? [], profiles.data ?? []));
  const activeStaff = (profiles.data ?? []).filter((p) => p.role === 'employee' && p.active && (employees.data ?? []).some((e) => e.id === p.id && e.joined_on <= day && (!e.ended_on || e.ended_on >= day)));
  const firstStart = starts.map((s) => s.first.created_at).sort()[0];
  const prev = lastEndedCycle(cycles, day);
  const people = payrollPeople(prev, employees.data ?? [], profiles.data ?? [], primary);
  const unfixedPay = prev ? kindProgress(prev, people, statements.data ?? [], 'payroll').unfixed : 0;
  const unfixedReward = prev ? kindProgress(prev, people, statements.data ?? [], 'incentive').unfixed : 0;
  const waitingReview = (credits.data ?? []).filter((c) => !c.excluded && !c.reviewed_at && !c.settled).length;
  const pendingRequests = (requests.data ?? []).filter((r) => r.status === 'pending').length;

  const businessIds = [...new Set(upcoming.slice(0, 6).map((a) => a.business_id))];
  const names = useRows('business_records', { filter: { column: 'id', values: businessIds }, enabled: businessIds.length > 0 });
  const nameOf = (id: string) => (names.data ?? []).find((b) => b.id === id)?.name ?? '';

  return {
    profile, admin, cycle, prev, day, hasPay,
    loading: cyclesLoading || notifications.isLoading || appointments.isLoading,
    notes: myNotes, unread: myNotes.filter((n) => !n.read_at).length,
    upcoming, nextMeeting, nameOf,
    todayList, workedFromList, myTraining,
    payroll: payroll.data, reward: reward.data,
    announcement: announcement.data,
    starts, activeStaff, firstStart, unfixedPay, unfixedReward, waitingReview, pendingRequests,
    refetch: () => Promise.all([notifications.refetch(), appointments.refetch(), meetings.refetch(), announcement.refetch(), activity.refetch()]),
  };
}
