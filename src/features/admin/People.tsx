import { SuspendedMark } from '../../ui/SuspendedMark';
import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, serverCommand, useCommand, useDirectory, usePrimaryAdmin, useRows } from '../../portal/lib/api';
import { cycleFor, cycleName, dateText, isAdminRole, money, normalizePhone, staffPhone, localPhone, teamName, today, type Row } from '../../portal/lib/domain';
import { sortStaff } from '../../portal/lib/staff-order';
import { label } from '../../portal/lib/i18n';
import { trainingInput } from '../../portal/lib/training';
import { useSession } from '../../state/session';
import { switchToAccount } from '../../state/switch-account';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, HeaderButton, Icon, Progress, Row as HRow, Txt } from '../../ui/primitives';
import { Fab, KV, SearchField } from '../../ui/controls';
import { Badge, DataCards } from '../../ui/data';
import { DateField } from '../../ui/DateField';
import { Picker } from '../../ui/Picker';
import { Popup, Sheet, toast } from '../../ui/Overlays';
import { FormSheet } from '../../ui/RecordForm';
import { Screen } from '../../ui/Screen';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { NotificationPreferences, PayoutMethods, StaffGrowthDetails, TrainingBadge, LevelBadge } from '../profile/parts';
import { NOTIFY_CHANNELS, NOTIFY_EVENTS } from '../profile/notify-events';
import { PersonAvatar } from '../team/parts';
import { useStaffGrowthBadges } from '../../portal/features/staff/StaffGrowthApi';
import { ruleFor } from '../staff/Attendance';
import { targetFor as shownTarget } from '../staff/target';
import { EmployeeNotes } from './EmployeeNotes';
import { SuspendedToggle, useAwayToday } from '../staff/SuspendedToggle';
import { hideAway } from '../../portal/lib/staff-visibility';
import { SuspendAccount } from './SuspendAccount';
import { TrainingSection, trainingFields } from './Training';

const ICONS: Record<string, [string, string]> = {
  users: ['users', 'People'], briefcase: ['briefcase-business', 'Briefcase'], store: ['store', 'Store'], target: ['target', 'Target'], star: ['star', 'Star'],
  shield: ['shield', 'Shield'], rocket: ['rocket', 'Rocket'], 'heart-handshake': ['heart-handshake', 'Partnership'], headset: ['headset', 'Headset'],
  chart: ['chart-no-axes-column-increasing', 'Chart'], truck: ['truck', 'Truck'], package: ['package', 'Package'],
};
export function GroupIcon({ name }: { name: string }) {
  const { c } = useTheme();
  return <View style={{ backgroundColor: c.blueSoft, borderRadius: 10, padding: 4 }}><Icon name={(ICONS[name] ?? ICONS.users)[0]} size={14} color={c.blue} /></View>;
}
export function StaffGroupIcon({ profileId }: { profileId?: string | null }) {
  const profile = useSession((s) => s.profile);
  const q = useQuery({ queryKey: ['staff-group-icons', profile?.id], queryFn: async () => Object.fromEntries((await rpc<Array<{ profile_id: string; icon: string }>>('staff_group_icons', {})).map((i) => [i.profile_id, i.icon])), enabled: !!profile?.id && !!profileId, staleTime: 60_000 });
  const name = profileId && q.data?.[profileId];
  return name ? <GroupIcon name={name} /> : null;
}
function GroupIconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt v="bodyBold">{t('Group icon')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {Object.entries(ICONS).map(([k, [icon, desc]]) => (
          <Pressable key={k} accessibilityLabel={t(desc)} onPress={() => onChange(k)} style={{ width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: value === k ? c.red : c.cardAlt }}>
            <Icon name={icon} size={20} color={value === k ? '#fff' : c.ink} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function SiteAccount({ person }: { person: Row }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  if (person.role !== 'employee' && person.role !== 'team_leader') return null;
  return <Txt v="xs" lines={1} color={person.site_user_id ? c.ok : c.inkMuted}>{person.site_user_id ? t('Etsawaa account: {{name}}', { name: person.full_name || person.site_name || '—' }) : t('Etsawaa account not linked yet')}</Txt>;
}

export function useJobTitles(enabled = true) {
  return useQuery<Row[]>({ queryKey: ['job-titles'], queryFn: () => rpc<Row[]>('job_title_options', {}), enabled, staleTime: 30000 });
}
function JobTitle({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const profile = useSession((s) => s.profile);
  const loadHug = useSession((s) => s.loadHug);
  const cache = useQueryClient();
  const command = useCommand();
  const profiles = useRows('profiles').data ?? [];
  const titles = useJobTitles(profile?.role === 'administrator').data ?? [];
  const current = profiles.find((r) => r.id === userId);
  const [draft, setDraft] = useState<string | null>(null);
  const selected = draft ?? (current?.job_title_id || '');
  const name = current?.job_title || titles.find((x) => x.id === selected)?.name;
  if (profile?.role !== 'administrator') return <Txt v="small">{t('Job title')}: {name || t('No job title')}</Txt>;
  return (
    <HRow gap={8} style={{ alignItems: 'flex-end' }}>
      <View style={{ flex: 1 }}><Picker label={t('Job title')} value={selected} onChange={setDraft} options={[{ value: '', label: t('No job title') }, ...titles.map((x) => ({ value: x.id, label: x.name }))]} /></View>
      <Button small title={t('Save')} disabled={draft === null} onPress={async () => { await command.mutateAsync({ action: 'set_person_job_title', payload: { profile_id: userId, job_title_id: selected || '' } }); setDraft(null); await cache.invalidateQueries(); if (userId === profile.id) await loadHug(); }} />
    </HRow>
  );
}

function StartDate({ person, attendance, editable }: { person: Row; attendance: Row[]; editable: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const cache = useQueryClient();
  const command = useCommand();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(person.joined_on);
  const [error, setError] = useState('');
  return (
    <>
      <HRow gap={6}><Txt v="small">{t('Hiring date')}: {dateText(person.joined_on, i18n.language)}</Txt>{editable ? <Pressable hitSlop={8} onPress={() => { setDate(person.joined_on); setError(''); setOpen(true); }}><Icon name="pencil" size={14} color={c.blue} /></Pressable> : null}</HRow>
      <Popup visible={open} onClose={() => !command.isPending && setOpen(false)}>
        <Txt v="h2">{t('Edit hiring date')}</Txt>
        <DateField label={t('Hiring date')} value={date} onChange={setDate} max={person.ended_on || undefined} />
        {attendance.some((a) => a.employee_id === person.id && a.day < date) ? <Txt v="small">{t('Attendance recorded before this date will be kept.')}</Txt> : null}
        {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
        <Button title={t(command.isPending ? 'Saving…' : 'Save')} disabled={command.isPending || !date} onPress={async () => { setError(''); try { await command.mutateAsync({ action: 'set_start_date', payload: { employee_id: person.id, joined_on: date } }); await cache.invalidateQueries(); setOpen(false); } catch (e) { setError(errorText(e)); } }} />
      </Popup>
    </>
  );
}

export function PeoplePage({ users = false }: { users?: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const query = useRows('profiles');
  const employees = useRows('employees').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  const credits = useRows('target_credits').data ?? [];
  const business = useRows('business_records').data ?? [];
  const terms = useRows('employee_cycle_terms').data ?? [];
  const rules = useRows('compensation_rules').data ?? [];
  const cache = useQueryClient();
  const mutation = useCommand();
  const admin = isAdminRole(profile?.role);
  const primary = usePrimaryAdmin();
  const [create, setCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [switching, setSwitching] = useState<Row | null>(null);
  const [showAway, setShowAway] = useState(false);
  const awayToday = useAwayToday();
  const numbers = useQuery({ queryKey: ['profile-addresses'], queryFn: () => rpc<Record<string, string>>('profile_addresses', {}), enabled: users && admin, staleTime: 300_000 }).data;
  const day = today();
  const cycle = cycles.find((x) => x.starts_on <= day && x.ends_on >= day);
  const achievedFor = (id: string) => (cycle ? credits.filter((x) => { if (x.employee_id !== id || x.cycle_id !== cycle.id || x.excluded) return false; const b = business.find((y) => y.id === x.business_id); return !b || (b.status === 'onboarded' && !b.archived); }).length : 0);
  const targetFor = (id: string) => Number((cycle && terms.find((x) => x.employee_id === id && x.cycle_id === cycle.id)?.target) ?? ruleFor(rules, id, cycle?.starts_on || day)?.target ?? 0);
  const rows = (query.data ?? []).filter((p) => users || p.role !== 'administrator')
    .map<Row>((p) => ({ ...p, ...employees.find((e) => e.id === p.id), target: employees.some((e) => e.id === p.id) ? shownTarget(p, targetFor(p.id)) || null : null, achieved: employees.some((e) => e.id === p.id) ? achievedFor(p.id) : null }))
    .filter((p) => !search.trim() || `${p.full_name} ${p.email}`.toLowerCase().includes(search.trim().toLowerCase()));
  // Deactivated or suspended accounts are hidden by default; the button shows them again.
  const canSwitch = (r: Row) => users && admin && r.active && r.role === 'employee' && r.id !== profile?.id && r.id !== primary;
  const awayList = hideAway(sortStaff(rows), { show: showAway, away: awayToday });
  return (
    <Screen title={t(users ? 'Users' : 'Employees')} sub={t(users ? 'Everyone who has an account, administrators included. Employees shows the team only.' : 'The team only. Users shows everyone who has an account, administrators included.')} loading={query.isPending} onRefresh={() => void query.refetch()}
      actions={admin && !users ? <HeaderButton icon="briefcase" label={t('Job descriptions')} onPress={() => router.push('/job-descriptions' as Href)} /> : undefined}
      below={<SearchField value={search} onChange={setSearch} placeholder={t('Search by name')} />}
      fab={admin ? <Fab tabbed={false} icon="user-plus" label={t(users ? 'Create account' : 'Add employee')} onPress={() => setCreate(true)} /> : undefined}>
      <SuspendedToggle count={awayList.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
      <DataCards rows={awayList.shown} error={query.isError} retry={() => void query.refetch()} onRow={(r) => router.push(`/employees/${r.id}${users ? '?users=1' : ''}` as Href)} columns={[
        { key: 'full_name', label: 'Full name', render: (r) => (
          <HRow gap={10}><PersonAvatar person={r} size={42} story={r.id} /><View style={{ flex: 1, gap: 1 }}><HRow gap={6}><Txt v="bodyBold">{r.full_name}</Txt><StaffGroupIcon profileId={r.id} /></HRow><SiteAccount person={r} /></View></HRow>
        ) },
        { key: 'number', label: 'ID', hide: !users, render: (r) => numbers?.[r.id] ?? '—' },
        { key: 'email', label: 'Email', render: (r) => <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: font.medium, fontSize: 13, color: c.ink }}>{r.email || '—'}</Text>, narrow: true },
        { key: 'job_title', label: 'Job title', render: (r) => (r.job_title || r.title ? t(r.job_title || r.title) : '—') },
        { key: 'role', label: 'Permission', render: (r) => (canSwitch(r) ? <HRow gap={8} style={{ alignSelf: 'stretch', justifyContent: 'space-between' }}><View style={{ flexShrink: 1 }}><Badge value={r.role} /></View><Button small kind="soft" icon="log-in" title={t('pay.switch')} style={{ minHeight: 32, paddingHorizontal: 10, gap: 5 }} onPress={() => setSwitching(r)} /></HRow> : <Badge value={r.role} />) },
        ...(users ? [] : [
          { key: 'target', label: 'Target', render: (r: Row) => (r.target == null ? t('pay.noTarget') : String(r.target)) },
          { key: 'achieved', label: 'Target achieved', render: (r: Row) => { if (r.target == null) return r.achieved == null ? '—' : String(r.achieved); const pct = r.target ? Math.round((r.achieved / r.target) * 100) : 0; return <View style={{ gap: 3, alignSelf: 'stretch' }}><Txt v="small" style={{ fontFamily: font.bold }}>{r.achieved}{r.target ? ` (${pct}%)` : ''}</Txt>{r.target ? <Progress value={Math.min(100, pct) / 100} tone={pct >= 100 ? 'ok' : 'brand'} /> : null}</View>; } },
        ]),
        { key: 'joined_on', label: 'Hiring date', render: (r) => (r.joined_on ? dateText(r.joined_on, i18n.language) : '—') },
        { key: 'active', label: 'Status', render: (r) => <HRow gap={6}>{!awayToday(r) ? <Badge value="active" /> : <SuspendedMark />}<TrainingBadge employeeId={r.id} /></HRow> },
      ]} />
      <Popup visible={!!switching} onClose={() => setSwitching(null)}>
        <Txt v="h2">{t('Switch to this account')}</Txt>
        <Txt v="body">{t("Open {{name}}'s account now?", { name: switching?.full_name || '' })}</Txt>
        <Txt v="small" color={c.inkMuted}>{t('You can come back to your account at any time from the bar at the bottom of the page.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setSwitching(null)} />
          <Button title={t('Switch')} style={{ flex: 1 }} onPress={async () => { const r = switching!; setSwitching(null); try { await switchToAccount(r.id, r.full_name, profile?.full_name || ''); await cache.clear(); router.navigate('/(tabs)' as Href); } catch (e) { toast(errorText(e)); } }} /></HRow>
      </Popup>
      <FormSheet visible={create} onClose={() => setCreate(false)} title="Create account" submitLabel="Create account"
        initial={{ role: 'employee', joined_on: today(), training_enabled: false, training_days: 15, training_pay: 'unpaid' }}
        fields={[
          { name: 'full_name', label: 'Full name', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true },
          { name: 'password', label: 'Initial password', type: 'password', help: 'At least 6 characters', required: true },
          { name: 'role', label: 'Permission', required: true, options: [{ value: 'employee', label: 'Employee' }, { value: 'team_leader', label: 'Sales manager' }, ...(users ? [{ value: 'administrator', label: 'Administrator' }] : [])] },
          { name: 'joined_on', label: 'Hiring date', type: 'date', required: true, show: (v) => v.role !== 'administrator' },
          ...trainingFields(true),
        ]}
        onSubmit={async (v) => {
          if (String(v.password).length < 6) throw new Error('INVALID_INPUT');
          const { full_name, email, password, role, joined_on } = v;
          await serverCommand('create_user', { full_name, email, password, role, joined_on, training: role === 'administrator' ? null : trainingInput(v) });
          await cache.invalidateQueries(); toast(t('Saved successfully')); setCreate(false);
        }} />
    </Screen>
  );
}

/** One person: overview, work records, pay, training, notes and settings, in tabs. */
export function EmployeeDetailPage({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const aal2 = useSession((s) => s.aal2);
  const profilesQ = useRows('profiles');
  const employees = useRows('employees').data ?? [];
  const merchantDirectory = useDirectory().data ?? [];
  const business = useRows('business_records').data ?? [];
  const attendance = useRows('attendance_records').data ?? [];
  const appointments = useRows('appointments').data ?? [];
  const statements = useRows('statements').data ?? [];
  const adjustments = useRows('employee_adjustments').data ?? [];
  const credits = useRows('target_credits').data ?? [];
  const documents = useRows('identity_documents').data ?? [];
  const rules = useRows('compensation_rules').data ?? [];
  const cycles = useRows('work_cycles').data ?? [];
  const growth = useStaffGrowthBadges(id ? [id] : [], profile?.role === 'administrator');
  const mutation = useCommand();
  const cache = useQueryClient();
  const primary = usePrimaryAdmin();
  const [edit, setEdit] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  /** Fixed when the window opens: a list that refreshes while it saves must not turn "suspend" into "enable". */
  const [toggle, setToggle] = useState<'suspend' | 'enable' | null>(null);
  const [resetAsk, setResetAsk] = useState(false);
  const base = profilesQ.data?.find((x) => x.id === id);
  const p: Row = base ? { ...base, ...employees.find((e) => e.id === id) } : { id, full_name: '' };
  const admin = isAdminRole(profile?.role);
  const canManageLevels = profile?.role === 'administrator';
  const canSetPassword = admin && (p.id !== primary || p.id === profile?.id);
  const rule = [...rules].filter((x) => x.employee_id === p.id || !x.employee_id).sort((a, b) => (b.employee_id ? 1 : 0) - (a.employee_id ? 1 : 0) || b.effective_on.localeCompare(a.effective_on))[0];
  const jobTitle = p.job_title || p.title;
  const d = (v?: string) => (v ? dateText(v, i18n.language) : '—');
  const tabs: string[] = [
    ...(p.role === 'administrator' ? ['Overview', 'Personal details'] : ['Overview', 'Merchants', 'Shipping', 'Packaging', 'Appointments', 'Attendance', 'Performance', 'Payroll', 'Bonus', 'Work cycles', 'Personal details', ...(admin ? ['Employment'] : [])]),
    ...(p.joined_on && (admin || p.id === profile?.id) ? ['Training'] : []),
    ...(admin ? ['Notifications'] : []),
  ];
  if (canManageLevels) tabs.push('Level and stars');
  if (profile?.role === 'administrator') tabs.splice(1, 0, 'Notes');
  const kindOf = (tab: string) => (tab === 'Merchants' ? 'merchant' : tab === 'Shipping' ? 'shipping' : 'packaging');
  const render = (tab: string) => {
    if (tab === 'Overview') return (
      <View style={{ gap: 10 }}>
        {admin ? <JobTitle userId={p.id} /> : null}
        <Card><KV rows={[
          [t('Email'), p.email || '—'], [t('Permission'), t(label(p.role))], [t('Hiring date'), d(p.joined_on)],
          [t('Total merchants'), String(business.filter((b) => b.owner_id === p.id && b.kind === 'merchant').length)],
          [t('Merchants onboarded'), String(business.filter((b) => b.owner_id === p.id && b.status === 'onboarded').length)],
          ...(rule ? [[t('Base salary'), money(rule.base_salary, 'EGP', i18n.language)], [t('Target'), String(shownTarget(p, rule.target) || t('pay.noTarget'))]] as [string, string][] : []),
        ]} /></Card>
        {profile?.role === 'administrator' ? <PayoutMethods profileId={p.id} readOnly /> : null}
        {profile?.role === 'administrator' && aal2 && p.id !== profile.id && isAdminRole(p.role) && (p.id !== primary || profile.id === primary) ? <Button kind="ghost" icon="shield-off" title={t('Reset authenticator')} onPress={() => setResetAsk(true)} /> : null}
        {admin && p.id !== profile?.id && p.id !== primary ? <Button kind={p.active ? 'ghost' : 'soft'} icon={p.active ? 'ban' : 'user-check'} title={t(p.active ? 'Suspend account' : 'Enable account')} onPress={() => setToggle(p.active ? 'suspend' : 'enable')} /> : null}
      </View>
    );
    if (['Merchants', 'Shipping', 'Packaging'].includes(tab)) {
      const kind = kindOf(tab);
      const path = kind === 'merchant' ? 'merchants' : kind;
      return <DataCards rows={business.filter((b) => b.owner_id === p.id && b.kind === kind)} onRow={(r) => router.push(`/${path}/${r.id}` as Href)} columns={[
        { key: 'name', label: 'Name' }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} kind={kind as 'merchant'} /> },
        ...(tab === 'Merchants' && admin ? [{ key: 'visibility', label: 'Visible to', render: (r: Row) => (r.visible_to ? merchantDirectory.find((x) => x.id === r.visible_to)?.full_name || '—' : t('Everyone')) }] : []),
        { key: 'source', label: 'Source' }, { key: 'created_at', label: 'Date', render: (r) => d(r.created_at) },
      ]} />;
    }
    if (tab === 'Appointments') return <DataCards rows={appointments.filter((a) => a.employee_id === p.id).map<Row>((a) => ({ ...a, name: business.find((b) => b.id === a.business_id)?.name }))} columns={[{ key: 'name', label: 'Name' }, { key: 'starts_at', label: 'Starts at', render: (r) => dateText(r.starts_at, i18n.language, true) }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> }]} />;
    if (tab === 'Attendance') return <DataCards rows={attendance.filter((a) => a.employee_id === p.id).sort((a, b) => b.day.localeCompare(a.day))} columns={[{ key: 'day', label: 'Date', render: (r) => d(r.day) }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> }, { key: 'note', label: 'Notes' }]} />;
    if (tab === 'Performance') return <DataCards rows={credits.filter((x) => x.employee_id === p.id).map<Row>((x) => ({ ...x, id: `${x.business_id}:${x.cycle_id}`, name: business.find((b) => b.id === x.business_id)?.name, cycle: cycles.find((y) => y.id === x.cycle_id)?.starts_on, status: x.excluded ? 'rejected' : x.settled ? 'approved' : 'pending' }))} columns={[{ key: 'name', label: 'Name' }, { key: 'cycle', label: 'Cycle', render: (r) => cycleName(cycles.find((x) => x.starts_on === r.cycle), i18n.language) }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> }, { key: 'exclusion_reason', label: 'Reason' }]} />;
    if (tab === 'Payroll' || tab === 'Work cycles') return <DataCards rows={statements.filter((s) => s.employee_id === p.id).map<Row>((s) => ({ ...s, cycle: cycles.find((x) => x.id === s.cycle_id)?.starts_on }))} columns={[{ key: 'cycle', label: 'Cycle', render: (r) => cycleName(cycles.find((x) => x.starts_on === r.cycle), i18n.language) }, { key: 'kind', label: 'Type', render: (r) => t(label(r.kind)) }, { key: 'amount', label: 'Amount', render: (r) => money(r.amount, 'EGP', i18n.language) }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> }]} />;
    if (tab === 'Bonus') return <DataCards rows={adjustments.filter((a) => a.employee_id === p.id)} columns={[{ key: 'kind', label: 'Type', render: (r) => t(label(r.kind)) }, { key: 'amount', label: 'Amount', render: (r) => money(r.amount, 'EGP', i18n.language) }, { key: 'reason', label: 'Reason' }, { key: 'effective_on', label: 'Date', render: (r) => d(r.effective_on) }]} />;
    if (tab === 'Personal details') return (
      <View style={{ gap: 10 }}>
        <Card><KV rows={[[t('Full name'), p.full_name], [t('Email'), p.email || '—'], [t('Date of birth'), d(p.birth_date)]]} /></Card>
        {admin || profile?.id === p.id ? <>
          <Txt v="h3">{t('Identity documents')}</Txt>
          {documents.filter((x) => x.employee_id === p.id).map((doc) => (
            <Card key={doc.id}><HRow gap={10}><Icon name="shield-check" size={20} color={c.ok} /><Txt v="bodyBold" style={{ flex: 1 }}>{t(doc.side === 'front' ? 'Front' : 'Back side')}</Txt>
              <Button small kind="soft" icon="external-link" title={t('View document')} onPress={async () => { try { const r = await serverCommand<Row>('signed_document', { id: doc.id }); await Linking.openURL(r.url); } catch (e) { toast(errorText(e)); } }} /></HRow></Card>
          ))}
        </> : null}
      </View>
    );
    if (tab === 'Employment') return (
      <View style={{ gap: 10 }}>
        <Card><KV rows={[[t('Job title'), jobTitle ? t(jobTitle) : t('No job title')], [t('Hiring date'), d(p.joined_on)], [t('Ended on'), d(p.ended_on)],
          ...(rule ? [[t('Base salary'), money(rule.base_salary, 'EGP', i18n.language)], [t('Target'), String(shownTarget(p, rule.target) || t('pay.noTarget'))], [t('Reward per extra merchant'), money(rule.reward, 'EGP', i18n.language)]] as [string, string][] : [])]} /></Card>
        <Button kind="soft" icon="pencil" title={t('Edit')} onPress={() => setEdit(true)} />
        <Txt v="h3">{t('Activity')}</Txt>
        <DataCards rows={rules.filter((x) => x.employee_id === p.id)} columns={[{ key: 'effective_on', label: 'Effective on', render: (r) => d(r.effective_on) }, { key: 'base_salary', label: 'Base salary' }, { key: 'target', label: 'Target' }, { key: 'reward', label: 'Reward per extra merchant' }]} />
      </View>
    );
    if (tab === 'Training') return <TrainingSection person={p} admin={admin} />;
    if (tab === 'Level and stars') return <StaffGrowthDetails profileId={p.id} canManage />;
    if (tab === 'Notes' && profile) return <EmployeeNotes employeeId={p.id} userId={profile.id} />;
    if (tab === 'Notifications') return <NotificationPreferences userId={p.id} events={NOTIFY_EVENTS} channels={NOTIFY_CHANNELS} />;
    return null;
  };
  return (
    <Screen title={p.full_name || t('Employee')} loading={profilesQ.isPending} onRefresh={() => void profilesQ.refetch()}
      hero={base ? <View style={{ gap: 8 }}>
        <HRow gap={12}>
          <PersonAvatar person={p} size={64} story={p.id} />
          <View style={{ flex: 1, gap: 2 }}>
            <HRow gap={6}><Txt v="h3" color={c.onHero}>{p.full_name}</Txt><StaffGroupIcon profileId={p.id} /></HRow>
            {jobTitle ? <Txt v="small" color={c.onHeroMuted}>{t(jobTitle)}</Txt> : null}
            <SiteAccount person={p} />
          </View>
        </HRow>
        <HRow gap={6} style={{ flexWrap: 'wrap' }}>
          {p.active ? <Badge value="active" /> : <SuspendedMark />}
          {canManageLevels ? <LevelBadge level={growth.data?.[p.id]?.level} /> : null}
          <TrainingBadge employeeId={p.id} />
        </HRow>
        {p.joined_on ? <View style={{ backgroundColor: c.onHeroSoft, borderRadius: 12, padding: 8 }}><StartDate person={p} attendance={attendance} editable={profile?.role === 'administrator'} /></View> : null}
        {canSetPassword ? <HRow><Button small kind="hero" title={t('Edit personal details')} style={{ flex: 1 }} onPress={() => setAccountOpen(true)} /><Button small kind="hero" title={t('Change password')} style={{ flex: 1 }} onPress={() => setPasswordOpen(true)} /></HRow> : null}
      </View> : undefined}>
      {base ? <SwipeTabs key={tabs.join()} items={tabs.map((x) => ({ key: x, label: t(x), render: () => render(x) }))} /> : <View style={{ height: 300 }} />}
      {toggle === 'suspend' ? <SuspendAccount person={p} withPay={profile?.role === 'administrator' && p.role === 'employee'} onClose={() => setToggle(null)} /> : null}
      <Popup visible={toggle === 'enable'} onClose={() => setToggle(null)}>
        <Txt v="h2">{t('Enable account')}</Txt>
        <Txt v="body">{p.full_name}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setToggle(null)} />
          <Button title={t('Confirm')} style={{ flex: 1 }} onPress={() => { setToggle(null); mutation.mutate({ action: 'set_user_active', payload: { id: p.id, active: true } }); }} /></HRow>
      </Popup>
      <FormSheet visible={accountOpen} onClose={() => setAccountOpen(false)} title="Edit personal details" initial={{ full_name: p.full_name, email: p.email, birth_date: p.birth_date || '', phone: localPhone(p.phone) }}
        fields={[{ name: 'full_name', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'birth_date', label: 'Date of birth', type: 'date' }, { name: 'phone', label: 'Phone number for WhatsApp and SMS', type: 'tel', help: 'Write the number without the country code.' }]}
        onSubmit={async (v) => { await serverCommand('update_account', { id: p.id, ...v, phone: staffPhone(v.phone ?? '') }); await cache.invalidateQueries(); toast(t('Saved successfully')); setAccountOpen(false); }} />
      <FormSheet visible={passwordOpen} onClose={() => setPasswordOpen(false)} title="Change password" submitLabel="Change password" fields={[{ name: 'password', label: 'New password', type: 'password', required: true, help: 'At least 6 characters' }]}
        onSubmit={async (v) => { if (String(v.password).length < 6) throw new Error('INVALID_INPUT'); await serverCommand('set_password', { id: p.id, password: v.password }); toast(t('Password changed')); setPasswordOpen(false); }} />
      <FormSheet visible={edit} onClose={() => setEdit(false)} title="Employment"
        initial={{ title: p.title, role: p.role, joined_on: p.joined_on || '', ended_on: p.ended_on || '', base_salary: rule?.base_salary || 3000, target: rule?.target ?? 80, reward: rule?.reward ?? 100, effective_on: cycleFor(today()).starts_on }}
        fields={[
          { name: 'role', label: 'Permission', required: true, options: [{ value: 'employee', label: 'Employee' }, { value: 'team_leader', label: 'Sales manager' }] },
          { name: 'joined_on', label: 'Hiring date', type: 'date', required: true }, { name: 'ended_on', label: 'Ended on', type: 'date' },
          { name: 'effective_on', label: 'Effective from cycle', type: 'date', required: true },
          { name: 'base_salary', label: 'Base salary', type: 'number', required: true }, { name: 'target', label: 'Target', type: 'number' }, { name: 'reward', label: 'Reward per extra merchant', type: 'number' },
        ]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'save_employment', payload: { ...v, target: Number(v.target) || 0, reward: Number(v.reward) || 0, employee_id: p.id } }); setEdit(false); }} />
      <Popup visible={resetAsk} onClose={() => setResetAsk(false)}>
        <Txt v="h2">{t('Reset authenticator')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('This person must set up their authenticator again at the next login.')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setResetAsk(false)} />
          <Button title={t('Confirm')} style={{ flex: 1 }} onPress={() => { setResetAsk(false); void serverCommand('mfa_admin_reset', { id: p.id }).then(() => { toast(t('Authenticator reset')); return cache.invalidateQueries(); }).catch((e) => toast(errorText(e))); }} /></HRow>
      </Popup>
    </Screen>
  );
}

export function TeamsPage() {
  const { t } = useTranslation();
  const awayToday = useAwayToday();
  const profile = useSession((s) => s.profile);
  const query = useRows('teams');
  const directory = useDirectory().data ?? [];
  const members = useRows('team_memberships').data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const mutation = useCommand();
  const [form, setForm] = useState<Row | true | null>(null);
  const [icon, setIcon] = useState('users');
  const [assignment, setAssignment] = useState(false);
  const admin = isAdminRole(profile?.role);
  const rows = (query.data ?? []).map<Row>((team) => ({ ...team, label: teamName(team), leader: (profiles.find((p) => p.id === team.leader_id) || directory.find((p) => p.id === team.leader_id))?.full_name,
    members: members.filter((m) => m.team_id === team.id && !m.ended_on).map((m) => directory.find((p) => p.id === m.employee_id)?.full_name).filter(Boolean).join('، ') }));
  return (
    <Screen title={t('Teams')} loading={query.isPending} onRefresh={() => void query.refetch()}
      fab={admin ? <Fab tabbed={false} icon="plus" label={t('Add team')} onPress={() => { setIcon('users'); setForm(true); }} /> : undefined}>
      {admin ? <Button kind="soft" icon="users-round" title={t('Assign team')} onPress={() => setAssignment(true)} /> : null}
      <DataCards rows={rows} error={query.isError} retry={() => void query.refetch()} onRow={admin ? (r) => { setIcon(r.icon || 'users'); setForm(r); } : undefined} columns={[
        { key: 'name', label: 'Arabic name', render: (r) => <HRow gap={8}><GroupIcon name={r.icon || 'users'} /><Txt v="bodyBold">{r.name}</Txt></HRow> },
        { key: 'name_en', label: 'English name' }, { key: 'leader', label: 'Sales manager' }, { key: 'members', label: 'Members' },
      ]} />
      <FormSheet key={typeof form === 'object' && form ? form.id : 'new'} visible={!!form} onClose={() => setForm(null)} title="Teams" initial={form === true || !form ? {} : form}
        fields={[
          { name: 'name', label: 'Arabic name', required: true }, { name: 'name_en', label: 'English name', required: true },
          { name: 'leader_id', label: 'Sales manager', required: true, options: profiles.filter((p) => isAdminRole(p.role) && p.active && (!awayToday(p) || (form && form !== true && form.leader_id === p.id))).map((p) => ({ value: p.id, label: p.full_name })) },
        ]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'save_team', payload: { ...v, icon } }); setForm(null); }}>
        <GroupIconPicker value={icon} onChange={setIcon} />
      </FormSheet>
      <FormSheet visible={assignment} onClose={() => setAssignment(false)} title="Assign team" initial={{ started_on: today() }}
        fields={[
          { name: 'employee_id', label: 'Employee', required: true, options: directory.filter((p) => !awayToday(p)).map((p) => ({ value: p.id, label: p.full_name })) },
          { name: 'team_id', label: 'Teams', options: [{ value: '', label: 'No team' }, ...rows.map((r) => ({ value: r.id, label: r.label }))] },
          { name: 'started_on', label: 'Effective on', type: 'date', required: true },
        ]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'assign_team', payload: v }); setAssignment(false); }} />
    </Screen>
  );
}
