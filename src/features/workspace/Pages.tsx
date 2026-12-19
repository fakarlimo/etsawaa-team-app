import { SourceLabel } from '../../ui/SourceIcon';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useCommand, useDirectory, useEmployeeAccountPauses, usePeopleNames, useRows } from '../../portal/lib/api';
import { awayInPeriod, hideAway } from '../../portal/lib/staff-visibility';
import { SuspendedToggle } from '../staff/SuspendedToggle';
import { dateText, governorates, isAdminRole, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { statusLabel } from '../../portal/lib/status-labels';
import {
  CONDITION_OPS, FILTER_KINDS, addDays, cairoDate, cairoToday, customFilterVisibleTo, dayKind, dayLabel, filterMembers, merchantEmployee,
  parseConditions, sortStatuses, startOfWeek, statusVisibleTo, statusesFor, workspaceStaff, type FilterCondition,
} from '../../portal/lib/workspace';
import { daysLeft, periodLabel, remainingText, workItemsFor, workSummary } from '../../portal/lib/work-lists';
import { useWorkActivity } from '../../portal/lib/use-work-activity';
import { cairoDay, merchantActivity, workTime, type ActivityKind } from '../../portal/lib/work-activity';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Bone, Button, Card, Empty, HeaderButton, Icon, Progress, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Chips, Field, ToggleRow } from '../../ui/controls';
import { Badge, DataCards } from '../../ui/data';
import { DateField } from '../../ui/DateField';
import { Picker } from '../../ui/Picker';
import { Sheet, toast } from '../../ui/Overlays';
import { Screen } from '../../ui/Screen';
import { confirmAction } from '../../ui/confirm';
import { VisibilitySheet } from '../business/Detail';
import { StaffGroupIcon } from '../admin/People';
import { AssignSheet, DayBar, MerchantPicker, openMerchant, useSalesData, useWorkProgress } from './shared';
import { useAwayToday } from '../../features/staff/SuspendedToggle';

type Kind = typeof FILTER_KINDS[number];
const kindLabels: Record<Kind, string> = { merchant: 'Merchants', shipping: 'Shipping', packaging: 'Packaging' };
const kindOf = (v?: string | null): Kind => FILTER_KINDS.find((k) => k === v) || 'merchant';
const audiences = [{ value: 'all', label: 'All employees' }, { value: 'some', label: 'Specific employees' }, { value: 'admin', label: 'Admins only' }];
const conditionFields: Record<string, string> = { status: 'Status', owner: 'Owner', visible_to: 'Visible to', added_by: 'Added by', source: 'Source', category: 'Category', governorate: 'Governorate', last_contact: 'Last contact' };
const operators: Record<string, string> = { eq: 'equals', neq: 'not equals', in: 'one of', none: 'no contact', older_than_days: 'older than (days)' };

/* ------------------------------------------------ manage filters */

export function FiltersPage({ initialKind }: { initialKind?: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const data = useSalesData();
  const command = useCommand();
  const [kind, setKind] = useState<Kind>(kindOf(initialKind));
  const rows = data.business.filter((b) => b.kind === kind && !b.archived);
  const custom = data.filters.filter((f) => f.kind === kind).sort((a, b) => a.position - b.position);
  const builtIns = sortStatuses(kind, data.visibility);
  const send = (action: string, payload: Row) => command.mutateAsync({ action, payload });
  const swap = async (ids: string[], index: number, dir: number, builtIn: boolean) => {
    const other = index + dir;
    if (other < 0 || other >= ids.length) return;
    [ids[index], ids[other]] = [ids[other], ids[index]];
    try { if (builtIn) await send('reorder_status_filters', { kind, statuses: ids }); else await send('reorder_admin_filters', { ids }); } catch { /* reported */ }
  };
  const row = (item: Row, index: number, builtIn: boolean) => {
    const ids = builtIn ? builtIns : custom.map((f) => f.id);
    const name = builtIn ? t(statusLabel(kind, item.status, data.visibility)) : item.name;
    const audience = audiences.find((a) => a.value === item.audience)?.label || 'Admins only';
    const href = builtIn ? `/workspace/filters/status-${item.status}?kind=${kind}` : `/workspace/filters/${item.id}`;
    return (
      <Card key={item.id}>
        <HRow><View style={{ flex: 1 }}><Txt v="bodyBold">{name}</Txt><Txt v="xs" color={c.inkMuted}>{t('{{count}} records', { count: item.count })}</Txt></View>
          <Pressable hitSlop={6} disabled={command.isPending || index === 0} onPress={() => void swap([...ids], index, -1, builtIn)} style={{ padding: 4, opacity: index === 0 ? 0.3 : 1 }} accessibilityLabel={t('Move {{name}} up', { name })}><Icon name="arrow-up" size={18} color={c.ink} /></Pressable>
          <Pressable hitSlop={6} disabled={command.isPending || index === ids.length - 1} onPress={() => void swap([...ids], index, 1, builtIn)} style={{ padding: 4, opacity: index === ids.length - 1 ? 0.3 : 1 }} accessibilityLabel={t('Move {{name}} down', { name })}><Icon name="arrow-down" size={18} color={c.ink} /></Pressable>
        </HRow>
        <Txt v="small"><Txt v="small" color={c.inkMuted}>{t('Visible to')}: </Txt>{t(audience)}{item.audience === 'some' ? ` · ${data.directory.filter((p) => item.employee_ids?.includes(p.id)).map((p) => p.full_name).join(i18n.language === 'ar' ? '، ' : ', ')}` : ''}</Txt>
        <ToggleRow label={t('The employee chooses it when saving')} value={item.usable !== false} onChange={(usable) => void (builtIn ? send('set_status_filter_visibility', { kind, status: item.status, usable }) : send('save_admin_filter', { ...item, usable })).catch(() => {})} />
        <HRow gap={8}>
          <Button small kind="soft" icon="pencil" title={t('Edit')} onPress={() => router.push(href as Href)} />
          {!builtIn ? <Button small kind="ghost" icon="trash-2" title={t('Delete')} disabled={command.isPending} onPress={async () => {
            if (await confirmAction({ title: 'Delete filter', message: 'Delete the filter {{name}}?', values: { name }, danger: true, confirmLabel: 'Delete' })) await send('delete_admin_filter', { id: item.id }).catch(() => {});
          }} /> : null}
        </HRow>
      </Card>
    );
  };
  return (
    <Screen title={t('Manage filters')} sub={t('Choose who can see each filter and use it when saving records.')}
      actions={<HeaderButton icon="plus" label={t('New filter')} onPress={() => router.push(`/workspace/filters/new?kind=${kind}` as Href)} />}>
      <Chips bleed={false} items={FILTER_KINDS.map((k) => ({ key: k, label: t(kindLabels[k]) }))} value={kind} onChange={setKind} />
      <Card tight><Txt v="bodyBold">{t('Who sees the filter')}</Txt><Txt v="xs" color={c.inkMuted}>{t('Choose the people who see this filter in their workspace. The employee sees it only when it is shared with them.')}</Txt></Card>
      <Card tight><Txt v="bodyBold">{t('The employee chooses it when saving')}</Txt><Txt v="xs" color={c.inkMuted}>{t('When it is on, the employee can pick this filter inside the record form to save the record under it.')}</Txt></Card>
      <Txt v="h3">{t('Built-in status filters')}</Txt>
      {builtIns.map((status, i) => {
        const rule = data.visibility.find((r) => r.kind === kind && r.status === status);
        return row({ ...rule, id: status, status, count: rows.filter((r) => r.status === status).length, audience: rule?.visible !== false ? 'all' : rule?.employee_ids?.length ? 'some' : 'admin' }, i, true);
      })}
      <Txt v="h3">{t('Custom filters')}</Txt>
      {custom.length ? custom.map((f, i) => row({ ...f, count: filterMembers(rows, f, data.members, data.lastContact).length }, i, false)) : <Empty icon="filter" title={t('No custom filters yet')} />}
    </Screen>
  );
}

export function FilterEditorPage({ id, initialKind }: { id?: string; initialKind?: string }) {
  const { t } = useTranslation();
  const filters = useRows('admin_filters');
  const members = useRows('admin_filter_members');
  const visibility = useRows('status_filter_visibility');
  const status = id?.startsWith('status-') ? id.slice(7) : undefined;
  const filter = filters.data?.find((r) => r.id === id);
  const kind = kindOf(filter?.kind || initialKind);
  if (id && (filters.isPending || members.isPending || visibility.isPending)) return <Screen title={t('Edit filter')} loading><View /></Screen>;
  if (id && !filter && (!status || !statusesFor(kind).includes(status))) return <Screen title={t('Edit filter')}><Empty icon="filter" title={t('Filter not found')} /></Screen>;
  const selected = (members.data ?? []).filter((r) => r.filter_id === id && r.hand_picked).map((r) => r.business_id);
  const builtIn = visibility.data?.find((r) => r.kind === kind && r.status === status);
  return <FilterEditor key={id || kind} filter={filter} initialKind={kind} status={status} builtIn={builtIn} selected={selected} />;
}

function FilterEditor({ filter, initialKind, status, builtIn, selected }: { filter?: Row; initialKind: Kind; status?: string; builtIn?: Row; selected: string[] }) {
  const awayToday = useAwayToday();
  const { t } = useTranslation();
  const { c } = useTheme();
  const data = useSalesData();
  const command = useCommand();
  const [kind, setKind] = useState(initialKind);
  const [name, setName] = useState(filter?.name || '');
  const [conditions, setConditions] = useState<FilterCondition[]>(parseConditions(filter?.conditions));
  const [audience, setAudience] = useState(filter?.audience || (status ? (builtIn?.visible !== false ? 'all' : builtIn?.employee_ids?.length ? 'some' : 'admin') : 'admin'));
  const [employeeIds, setEmployeeIds] = useState<string[]>(filter?.employee_ids || builtIn?.employee_ids || []);
  const [usable, setUsable] = useState((filter || builtIn)?.usable !== false);
  const [merchantIds, setMerchantIds] = useState(selected);
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState('');
  const rows = data.business.filter((r) => r.kind === kind && !r.archived);
  const pendingHidden = data.business.filter((r) => merchantIds.includes(r.id) && !r.hidden).length;
  const preview = status ? rows.filter((r) => r.status === status).length : filterMembers(rows, { id: filter?.id || 'draft', kind, conditions: conditions.filter((x) => x.op === 'none' || String(x.value).trim()) },
    [...merchantIds.map((id) => ({ business_id: id, filter_id: filter?.id || 'draft' })), ...data.members.filter((r) => r.filter_id === filter?.id && !r.hand_picked)], data.lastContact).length;
  const setCondition = (i: number, ch: Partial<FilterCondition>) => setConditions((cur) => cur.map((x, j) => (j === i ? { ...x, ...ch } : x)));
  const optionsFor = (field: string) => {
    if (field === 'owner' || field === 'visible_to') return [
      ...(field === 'visible_to' ? [{ value: 'owner', label: t('Shown to the owner') }, { value: 'hidden', label: t('Hidden from employees') }] : []),
      ...workspaceStaff(data.directory).filter((p) => !awayToday(p) || conditions.some((x) => (Array.isArray(x.value) ? x.value.includes(p.id) : x.value === p.id))).map((p) => ({ value: p.id, label: p.full_name })),
    ];
    const values = field === 'status' ? statusesFor(kind) : field === 'governorate' ? governorates : [...new Set(rows.map((r) => r[field === 'added_by' ? 'added_by_name' : field]).filter(Boolean))].sort();
    return (values as string[]).map((v) => ({ value: v, label: field === 'status' ? t(label(v)) : t(v) }));
  };
  const save = async () => {
    if (!status && (name.trim().length < 2 || name.trim().length > 60)) return setError('Write a name of 2 to 60 characters.');
    if (conditions.some((x) => x.op !== 'none' && !String(x.value).trim())) return setError('Choose a value for each condition.');
    if (audience === 'some' && !employeeIds.length) return setError('Choose at least one employee.');
    setError('');
    const employees = audience === 'some' ? employeeIds : [];
    try {
      await command.mutateAsync(status ? { action: 'set_status_filter_visibility', payload: { kind, status, usable, visible: audience === 'all', employee_ids: employees } }
        : { action: 'save_admin_filter', payload: { ...(filter ? { id: filter.id } : {}), kind, name: name.trim(), conditions, audience, usable, employee_ids: employees, member_ids: kind === 'merchant' ? merchantIds : [] } });
      router.back();
    } catch { /* reported */ }
  };
  return (
    <Screen title={status ? t(statusLabel(kind, status, data.visibility)) : t(filter ? 'Edit filter' : 'New filter')}
      footer={<View style={{ gap: 6 }}>
        <Txt v="bodyBold">{t('{{count}} records match', { count: preview })}</Txt>
        {error ? <Txt v="small" color={c.brand}>{t(error)}</Txt> : null}
        <HRow gap={8}><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => router.back()} /><Button title={t('Done')} style={{ flex: 1 }} disabled={command.isPending} onPress={() => void save()} /></HRow>
      </View>}>
      {!status ? <>
        <Card>
          <Txt v="h3">{t('Filter details')}</Txt>
          <Field label={t('Filter name')} maxLength={60} value={name} onChangeText={setName} />
          <Picker label={t('Kind')} value={kind} onChange={(v) => { setKind(kindOf(v)); setMerchantIds([]); setConditions([]); }} options={FILTER_KINDS.map((k) => ({ value: k, label: t(kindLabels[k]) }))} />
        </Card>
        <Card>
          <HRow><Txt v="h3" style={{ flex: 1 }}>{t('Conditions (optional)')}</Txt><Button small kind="soft" icon="plus" title={t('Add condition')} onPress={() => setConditions((cur) => [...cur, { field: 'status', op: 'eq', value: '' }])} /></HRow>
          {!conditions.length ? <Txt v="small" color={c.inkMuted}>{t('Use conditions to include matching records automatically.')}</Txt> : null}
          {conditions.map((x, i) => (
            <View key={i} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, gap: 6 }}>
              <HRow><Txt v="small" color={c.inkMuted} style={{ flex: 1 }}>{i + 1}</Txt><Pressable hitSlop={8} accessibilityLabel={t('Remove condition')} onPress={() => setConditions((cur) => cur.filter((_, j) => j !== i))}><Icon name="trash-2" size={17} color={c.brand} /></Pressable></HRow>
              <Picker label={t('Field')} value={x.field} onChange={(field) => setCondition(i, { field, op: CONDITION_OPS[field][0], value: '' })} options={Object.entries(conditionFields).map(([v, l]) => ({ value: v, label: t(l) }))} />
              <Picker label={t('Operator')} value={x.op} onChange={(op) => setCondition(i, { op, value: op === 'in' ? [] : '' })} options={CONDITION_OPS[x.field].map((v) => ({ value: v, label: t(operators[v]) }))} />
              {x.op === 'older_than_days' ? <Field label={t('Value')} keyboardType="number-pad" value={String(x.value)} onChangeText={(v) => setCondition(i, { value: v })} />
                : x.op === 'in' ? <Picker label={t('Values')} multi values={x.value as string[]} onChangeMany={(v) => setCondition(i, { value: v })} options={optionsFor(x.field)} />
                : x.op !== 'none' ? <Picker label={t('Value')} value={String(x.value)} onChange={(v) => setCondition(i, { value: v })} options={optionsFor(x.field)} /> : null}
            </View>
          ))}
        </Card>
        {kind === 'merchant' ? <Card>
          <HRow><Txt v="h3" style={{ flex: 1 }}>{t('Hand-picked merchants')}</Txt><Button small kind="soft" icon="plus" title={t('Choose merchants')} onPress={() => setPicker(true)} /></HRow>
          <Txt v="small">{t('{{count}} selected', { count: merchantIds.length })}</Txt>
          {pendingHidden > 0 ? <HRow gap={6}><Icon name="eye-off" size={16} color={c.warn} /><Txt v="small" color={c.warn} style={{ flex: 1 }}>{t('{{count}} merchants will be hidden from employees. Ownership stays the same.', { count: pendingHidden })}</Txt></HRow> : null}
          {data.business.filter((r) => merchantIds.includes(r.id)).map((r) => (
            <HRow key={r.id}><Txt v="small" style={{ flex: 1 }}>{r.name}</Txt><Pressable hitSlop={8} accessibilityLabel={t('Remove {{name}}', { name: r.name })} onPress={() => setMerchantIds((ids) => ids.filter((x) => x !== r.id))}><Icon name="x" size={16} color={c.brand} /></Pressable></HRow>
          ))}
        </Card> : null}
      </> : null}
      <Card>
        <Txt v="h3">{t('Employee access')}</Txt>
        <Picker label={t('Who sees this filter?')} value={audience} onChange={setAudience} options={audiences.map((a) => ({ value: a.value, label: t(a.label) }))} />
        {audience === 'some' ? workspaceStaff(data.directory).map((p) => <ToggleRow key={p.id} label={p.full_name} value={employeeIds.includes(p.id)} onChange={(on) => setEmployeeIds((ids) => (on ? [...ids, p.id] : ids.filter((x) => x !== p.id)))} />) : null}
        <ToggleRow label={t('Usable by employees')} value={usable} onChange={setUsable} />
      </Card>
      {picker ? <MerchantPicker selected={merchantIds} onClose={() => setPicker(false)} onDone={(ids) => { setMerchantIds(ids); setPicker(false); }} /> : null}
    </Screen>
  );
}

/* ------------------------------------------------ one employee's board */

export function EmployeeBoardPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const people = useDirectory();
  const command = useCommand();
  const cache = useQueryClient();
  const data = useSalesData();
  const [drawer, setDrawer] = useState<'add' | 'settings' | 'day' | ''>('');
  const [blocked, setBlocked] = useState<string[]>([]);
  const [visRow, setVisRow] = useState<Row | null>(null);
  const employee = people.data?.find((p) => p.id === id);
  const rows = data.business.filter((b) => b.kind === 'merchant' && !b.archived && merchantEmployee(b) === id);
  if (!employee) return <Screen title={t('Employee')} loading={people.isPending}><Empty icon="user" title={t('Employee not found')} /></Screen>;
  const setVis = (ids: string[], mode: 'employee' | 'hidden') => command.mutateAsync({ action: 'set_visibility', payload: { ids, mode, employee_id: employee.id, ...(mode === 'hidden' ? { expected_employee_id: employee.id } : {}) } });
  return (
    <Screen title={employee.full_name} sub={t('Merchants currently visible to this employee.')} onRefresh={() => void cache.invalidateQueries()}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Button small icon="plus" title={t('Add merchants')} onPress={() => setDrawer('add')} />
        <Button small kind="soft" icon="calendar-days" title={t('Work on a day')} onPress={() => setDrawer('day')} />
        <Button small kind="soft" icon="settings" title={t('Filter settings')} onPress={() => setDrawer('settings')} />
      </View>
      {blocked.length ? <Card style={{ backgroundColor: c.warnSoft }}>
        <Txt v="small">{t('Some merchants have a status hidden from {{name}}. Show these statuses to them first:', { name: employee.full_name })}</Txt>
        {blocked.map((s) => <Button key={s} small kind="soft" disabled={command.isPending} title={t('Show “{{status}}” to {{name}}', { status: t(label(s)), name: employee.full_name })}
          onPress={() => void command.mutateAsync({ action: 'set_employee_filter_visibility', payload: { employee_id: employee.id, kind: 'merchant', filter_key: `status:${s}`, visible: true } }).then(() => setBlocked((l) => l.filter((x) => x !== s))).catch(() => {})} />)}
      </Card> : null}
      <Txt v="small" color={c.inkMuted}>{t('{{count}} records', { count: rows.length })}</Txt>
      <DataCards rows={rows} onRow={(r) => openMerchant(r.id)} trailing={(r) => <Pressable hitSlop={8} onPress={() => setVisRow(r)} style={{ padding: 4 }}><Icon name="eye" size={18} color={c.blue} /></Pressable>} columns={[
        { key: 'name', label: 'Name' }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
        { key: 'visible', label: 'Who sees it now', render: (r) => t(r.visible_to ? 'Shown to a specific employee' : 'Shown to the owner') },
        { key: 'last_activity', label: 'Last worked on', render: (r) => (r.last_activity_at ? dateText(r.last_activity_at, 'ar', true) : t('Never worked on')) },
      ]} />
      {drawer === 'add' ? <MerchantPicker selected={[]} busy={command.isPending} onClose={() => setDrawer('')} onDone={async (ids) => {
        if (!ids.length) return setDrawer('');
        const hidden = employee.role !== 'employee' ? [] : [...new Set(data.business.filter((r) => ids.includes(r.id)).map((r) => String(r.status)).filter((s) => !statusVisibleTo(employee.id, 'merchant', s, data.visibility, data.overrides)))];
        if (hidden.length) { setBlocked(hidden); setDrawer(''); return; }
        try { await setVis(ids, 'employee'); setBlocked([]); setDrawer(''); } catch { /* reported */ }
      }} /> : null}
      {drawer === 'settings' ? <EmployeeFilterSettings employee={employee} onClose={() => setDrawer('')} /> : null}
      {drawer === 'day' ? <EmployeeDayWork employee={employee} onClose={() => setDrawer('')} /> : null}
      {visRow ? <VisibilitySheet visible row={visRow} onClose={() => { setVisRow(null); void cache.invalidateQueries(); }} /> : null}
    </Screen>
  );
}

function EmployeeFilterSettings({ employee, onClose }: { employee: Row; onClose: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { filters, visibility, overrides } = useSalesData();
  const command = useCommand();
  const [kind, setKind] = useState<string>('merchant');
  const options = [
    ...sortStatuses(kind, visibility).map((s) => ({ key: `status:${s}`, name: t(label(s)), global: statusVisibleTo(employee.id, kind, s, visibility, []) })),
    ...filters.filter((f) => f.kind === kind).sort((a, b) => a.position - b.position).map((f) => ({ key: `filter:${f.id}`, name: f.name, global: customFilterVisibleTo(employee.id, f, []) })),
  ];
  return (
    <Sheet visible onClose={onClose} title={t('Filter settings')} footer={<Button title={t('Done')} style={{ flex: 1 }} onPress={onClose} />}>
      <Txt v="small" color={c.inkMuted}>{t('Choose which filters {{name}} sees.', { name: employee.full_name })}</Txt>
      <Picker label={t('Kind')} value={kind} onChange={setKind} options={FILTER_KINDS.map((v) => ({ value: v, label: t(kindLabels[v]) }))} />
      {options.map((o) => {
        const ov = overrides.find((r) => r.employee_id === employee.id && r.kind === kind && r.filter_key === o.key);
        return (
          <View key={o.key} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, gap: 4 }}>
            <Txt v="bodyBold">{o.name}</Txt>
            <Txt v="xs" color={c.inkMuted}>{t(o.global ? 'Shown by default' : 'Hidden by default')}</Txt>
            <Chips bleed={false} items={[{ key: '', label: t('Use default') }, { key: 'true', label: t('Show') }, { key: 'false', label: t('Hide') }]} value={ov ? String(ov.visible) : ''}
              onChange={(v) => void command.mutateAsync({ action: 'set_employee_filter_visibility', payload: { employee_id: employee.id, kind, filter_key: o.key, visible: v === '' ? null : v === 'true' } }).catch(() => {})} />
          </View>
        );
      })}
    </Sheet>
  );
}

const activityKinds: Record<ActivityKind, [string, string]> = { created: ['store', 'New merchant'], comment: ['message-square', 'Activity comment'], photo: ['image', 'Activity photo'], voice: ['mic', 'Activity voice note'] };
function ActivityBadges({ counts }: { counts: Record<ActivityKind, number> }) {
  const { t, i18n } = useTranslation();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>{(Object.keys(activityKinds) as ActivityKind[]).filter((k) => counts[k] > 0).map((k) => (
    <Tag key={k} tone="blue" text={`${k !== 'created' ? new Intl.NumberFormat(i18n.language).format(counts[k]) + ' ' : ''}${t(activityKinds[k][1])}`} />
  ))}</View>;
}

function EmployeeDayWork({ employee, onClose }: { employee: Row; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const [day, setDay] = useState(cairoDay());
  const [status, setStatus] = useState('');
  const [where, setWhere] = useState('');
  const activity = useWorkActivity(day);
  const { business } = useSalesData();
  const people = useDirectory().data ?? [];
  const nameOf = (id?: string | null) => people.find((p) => p.id === id)?.full_name || t('Unknown person');
  const groups = useMemo(() => merchantActivity(activity.data ?? [], employee.id), [activity.data, employee.id]);
  const all = [...groups.entries()].map(([id, g]) => {
    const m = business.find((b) => b.id === id);
    const now = m ? merchantEmployee(m) : null;
    const place = !m ? 'gone' : m.hidden ? 'hidden' : now === employee.id ? 'still' : 'moved';
    return { ...(m || {}), id, name: m?.name || g.first.business_name, status: m?.status || g.first.business_status, work: g, place, now, first_at: g.first.created_at } as Row;
  }).sort((a, b) => Date.parse(a.first_at) - Date.parse(b.first_at));
  const rows = all.filter((r) => (!status || r.status === status) && (!where || r.place === where));
  const moved = all.filter((r) => r.place !== 'still').length;
  return (
    <Sheet visible onClose={onClose} title={t('Work of {{name}} on a day', { name: employee.full_name })}>
      <Txt v="small" color={c.inkMuted}>{t('Merchants {{name}} worked on that day, including ones moved or hidden afterwards. The work stays credited to them.', { name: employee.full_name })}</Txt>
      <DateField label={t('Day')} value={day} max={cairoDay()} onChange={(v) => v && setDay(v)} />
      <Picker label={t('Status')} value={status} onChange={setStatus} options={[{ value: '', label: t('All') }, ...statusesFor('merchant').map((s) => ({ value: s, label: t(label(s)) }))]} />
      <Picker label={t('Where it is now')} value={where} onChange={setWhere} options={[{ value: '', label: t('All') }, { value: 'still', label: t('Still with them') }, { value: 'moved', label: t('Moved to another employee') }, { value: 'hidden', label: t('Hidden from employees now') }]} />
      {activity.isPending ? <Bone style={{ height: 120, borderRadius: 20 }} /> : <>
        <HRow gap={8}>
          <Card tight style={{ flex: 1 }}><Txt v="h3">{all.length}</Txt><Txt v="xs" color={c.inkMuted}>{t('merchants worked on')}</Txt></Card>
          <Card tight style={{ flex: 1 }}><Txt v="h3" color={c.warn}>{moved}</Txt><Txt v="xs" color={c.inkMuted}>{t('no longer with them')}</Txt></Card>
        </HRow>
        <DataCards rows={rows} onRow={(r) => { if (r.place !== 'gone') { onClose(); openMerchant(r.id); } }} columns={[
          { key: 'name', label: 'Name' }, { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
          { key: 'source', label: 'Source', render: (r) => <SourceLabel name={r.source} text={r.source ? t(r.source) : undefined} /> }, { key: 'category', label: 'Category', render: (r) => t(r.category || '-') },
          { key: 'work', label: 'Work done', render: (r) => <ActivityBadges counts={r.work.counts} /> },
          { key: 'first_at', label: 'Time', render: (r) => t('From {{start}} to {{end}}', { start: workTime(r.work.first.created_at, i18n.language), end: workTime(r.work.last.created_at, i18n.language) }) },
          { key: 'place', label: 'Where it is now', render: (r) => (r.place === 'still' ? t('Still with them') : r.place === 'hidden' ? t('Hidden from employees now') : r.place === 'moved' ? t('Moved to {{name}}', { name: nameOf(r.now) }) : t('No longer available')) },
        ]} />
      </>}
    </Sheet>
  );
}

/* ------------------------------------------------ schedule (weekly grid) */

export function SchedulePage({ initialDay }: { initialDay?: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const cache = useQueryClient();
  const mutation = useCommand();
  const data = useSalesData();
  const [week, setWeek] = useState(() => startOfWeek(initialDay || cairoToday()));
  const [cell, setCell] = useState<{ employee: string; day: string } | null>(initialDay ? { employee: '', day: initialDay } : null);
  const [assign, setAssign] = useState<{ employee?: string } | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const pauses = useEmployeeAccountPauses().data ?? [];
  const [showAway, setShowAway] = useState(false);
  const today = cairoToday();
  const todayProgress = useWorkProgress(today).data ?? [];
  const cellProgress = useWorkProgress(cell?.day || today).data ?? [];
  const doneToday = useMemo(() => new Set(todayProgress.filter((r) => r.worked_on_day).map((r) => `${r.business_id}|${r.employee_id}`)), [todayProgress]);
  const itemsFor = (day: string, employee: string) => workItemsFor(data.workItems, employee).filter((i) => i.starts_on <= day && i.ends_on >= day && (!i.ended_at || cairoDate(String(i.ended_at)) >= day));
  const cellItems = cell?.employee ? itemsFor(cell.day, cell.employee) : [];
  // People suspended during this week are hidden unless they have a list in it.
  const awayList = hideAway(workspaceStaff(data.directory), { show: showAway, away: (p) => awayInPeriod(p, pauses, days[0], days[6]),
    hasRecords: (p) => days.some((d) => itemsFor(d, p.id).length > 0), keep: (p) => p.id === cell?.employee });
  const people = awayList.shown;
  const merchantName = (id: string) => data.business.find((r) => r.id === id)?.name || id;
  // Like the website: removing one merchant or ending the list early asks first.
  const endList = async (ids: string[], whole = false) => {
    const ok = await confirmAction(whole
      ? { title: 'End this list', message: 'End the list early for {{count}} merchants?', values: { count: String(ids.length) }, danger: true, confirmLabel: 'End this list' }
      : { title: 'Remove', message: 'Remove this merchant from the open list?', danger: true, confirmLabel: 'Remove' });
    if (!ok) return;
    try { const r = await mutation.mutateAsync({ action: 'remove_work_list_items', payload: { ids } }); toast(t('{{count}} removed from the list', { count: Number(r?.removed ?? 0) })); void cache.invalidateQueries(); } catch { /* reported */ }
  };
  const rtl = i18n.dir() === 'rtl';
  const badge = (d: string) => <Tag tone={d === today ? 'blue' : d < today ? 'gray' : 'warn'} text={t(d === today ? 'Today' : d < today ? 'Past day' : 'Upcoming day')} />;
  return (
    <Screen title={t('Distribution schedule')} sub={t("Put merchants on an employee's list for a period, from a filter or by name. The list returns the merchants to how they were when the period ends.")}
      actions={<HeaderButton icon="calendar-plus" label={t('Add to a work list')} onPress={() => setAssign({})} />} onRefresh={() => void cache.invalidateQueries()}>
      <Card tight style={{ padding: 10 }}>
        <HRow>
          <Pressable hitSlop={8} onPress={() => setWeek(addDays(week, -7))} accessibilityLabel={t('Previous week')} style={{ padding: 6 }}><Icon name={rtl ? 'chevron-right' : 'chevron-left'} size={22} color={c.ink} /></Pressable>
          <Txt v="bodyBold" style={{ flex: 1, textAlign: 'center' }}>{t('From {{from}} to {{to}}', { from: dayLabel(days[0], i18n.language, false), to: dayLabel(days[6], i18n.language, false) })}</Txt>
          <Pressable hitSlop={8} onPress={() => setWeek(addDays(week, 7))} accessibilityLabel={t('Next week')} style={{ padding: 6 }}><Icon name={rtl ? 'chevron-left' : 'chevron-right'} size={22} color={c.ink} /></Pressable>
        </HRow>
        <Button small kind="ghost" title={t('This week')} onPress={() => setWeek(startOfWeek(today))} />
      </Card>
      <HRow gap={10} style={{ flexWrap: 'wrap' }}>
        {[[c.okSoft, 'Completed'], [c.blueSoft, 'Today'], [c.warnSoft, 'Scheduled'], [c.cardAlt, 'Empty']].map(([bg, k]) => <HRow key={k} gap={4}><View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: bg }} /><Txt v="xs" color={c.inkMuted}>{t(k)}</Txt></HRow>)}
      </HRow>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ gap: 6 }}>
          <HRow gap={6}><View style={{ width: 110 }} />{days.map((d) => <Txt key={d} v="xs" color={d === today ? c.blue : c.inkMuted} style={{ width: 52, textAlign: 'center' }}>{dayLabel(d, i18n.language)}</Txt>)}</HRow>
          {people.map((p) => (
            <HRow key={p.id} gap={6}>
              <Txt v="small" lines={1} style={{ width: 110 }}>{p.full_name}</Txt>
              {days.map((d) => {
                const items = itemsFor(d, p.id);
                const assigned = items.length;
                const done = items.filter((i) => doneToday.has(`${i.business_id}|${p.id}`)).length;
                const k = d === today ? 'today' : d < today ? 'past' : 'fut';
                const on = cell?.employee === p.id && cell?.day === d;
                const bg = k === 'past' && assigned ? c.okSoft : k === 'today' ? c.blueSoft : k === 'fut' && assigned ? c.warnSoft : c.cardAlt;
                return (
                  <Pressable key={d} onPress={() => setCell({ employee: p.id, day: d })} accessibilityLabel={`${p.full_name} ${dayLabel(d, i18n.language)}`}
                    style={{ width: 52, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: on ? 2 : 0, borderColor: c.hero }}>
                    <Txt v="small">{assigned === 0 ? '+' : k === 'fut' ? String(assigned) : `${done}/${assigned}`}</Txt>
                  </Pressable>
                );
              })}
            </HRow>
          ))}
        </View>
      </ScrollView>
      <SuspendedToggle count={awayList.count} show={showAway} onToggle={() => setShowAway(!showAway)} />
      {!people.length ? <Txt v="small" color={c.inkMuted}>{t('No employees in this cycle.')}</Txt> : null}
      {!cell ? <Txt v="small" color={c.inkMuted}>{t('Click any cell in the grid to see the list or prepare it.')}</Txt> : (
        <Card>
          {!cell.employee ? <>
            <HRow gap={8}><Txt v="h3">{dayLabel(cell.day, i18n.language)}</Txt>{badge(cell.day)}</HRow>
            <Picker label={t('Employee')} value="" onChange={(v) => setCell({ employee: v, day: cell.day })} options={people.map((p) => ({ value: p.id, label: p.full_name }))} />
          </> : <>
            <HRow gap={8} style={{ flexWrap: 'wrap' }}><Txt v="h3">{t("{{name}}'s list · {{day}}", { name: people.find((p) => p.id === cell.employee)?.full_name || '', day: dayLabel(cell.day, i18n.language) })}</Txt>{badge(cell.day)}</HRow>
            <Txt v="xs" color={c.inkMuted}>{dateText(cell.day, i18n.language)}</Txt>
            {cell.day < today ? <>
              <Txt v="small" color={c.inkMuted}>{t('This past day is read-only. Numbers and comments are shown as they were recorded.')}</Txt>
              <Button small kind="soft" icon="history" title={t('Open this day in day history')} onPress={() => router.push(`/workspace/days?day=${cell.day}` as Href)} />
            </> : <>
              {cellItems.length ? cellItems.map((item) => {
                const left = daysLeft(item.ends_on, cell.day);
                const rem = left === null ? null : remainingText(left);
                const worked = cellProgress.some((r) => r.item_id === item.id && r.worked_on_day);
                const period = periodLabel(item, i18n.language);
                return (
                  <HRow key={item.id} gap={8} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 6 }}>
                    <Pressable style={{ flex: 1 }} onPress={() => openMerchant(item.business_id)}>
                      <Txt v="bodyBold" color={c.blue}>{merchantName(item.business_id)}</Txt>
                      <Txt v="xs" color={c.inkMuted}>{t(period.key, period.values)}{rem ? ` · ${t(rem.key, rem.count !== undefined ? { count: rem.count } : {})}` : ''}</Txt>
                    </Pressable>
                    {worked ? <Tag tone="ok" text={t('Worked on')} /> : null}
                    <Pressable hitSlop={8} disabled={mutation.isPending} accessibilityLabel={t('Remove {{name}} from the open list?', { name: merchantName(item.business_id) })} onPress={() => void endList([item.id])}><Icon name="x" size={16} color={c.brand} /></Pressable>
                  </HRow>
                );
              }) : <Txt v="small" color={c.inkMuted}>{t('No work list for this employee on this day.')}</Txt>}
              <Card tight><Txt v="bodyBold">{t('Distribution schedule')}</Txt><Txt v="xs" color={c.inkMuted}>{t('Add merchants from a filter or by name for a chosen period.')}</Txt>
                <Button small icon="calendar-plus" title={t('Add to a work list')} onPress={() => setAssign({ employee: cell.employee })} /></Card>
              <Card tight><Txt v="bodyBold">{t('End the list early')}</Txt><Txt v="xs" color={c.inkMuted}>{t("The merchants go back to the employee's previous visibility right away.")}</Txt>
                <Button small kind="ghost" icon="trash-2" title={t('End this list')} disabled={mutation.isPending || !cellItems.length} onPress={() => void endList(cellItems.map((i) => i.id), true)} /></Card>
            </>}
          </>}
        </Card>
      )}
      {assign ? <AssignSheet employeeId={assign.employee} onClose={() => setAssign(null)} onDone={() => void cache.invalidateQueries()} /> : null}
    </Screen>
  );
}

/* ------------------------------------------------ day history */

export function DaysPage({ initialDay }: { initialDay?: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const directory = useDirectory().data ?? [];
  const { business, comments, changes, visibility } = useSalesData();
  const [day, setDay] = useState(initialDay || cairoToday());
  const progress = useWorkProgress(day).data ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const [shown, setShown] = useState(10);
  const kind = dayKind(day);
  const admin = isAdminRole(profile?.role);
  const name = (id: string) => directory.find((p) => p.id === id)?.full_name || t('Administrator');
  const merchant = (id: string) => business.find((x) => x.id === id)?.name || id;
  const dayChanges = changes.filter((x) => cairoDate(x.created_at) === day).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const awayOnDay = useEmployeeAccountPauses().data ?? [];
  const employeeRows = workspaceStaff(directory).filter((p) => !awayInPeriod(p, awayOnDay, day, day) || progress.some((x) => x.employee_id === p.id)).map((p) => { const items = progress.filter((x) => x.employee_id === p.id); return { person: p, assigned: items.length, done: items.filter((x) => x.worked).length }; }).filter((x) => x.assigned > 0 || admin);
  const active = selected || employeeRows[0]?.person.id || null;
  const activeItems = progress.filter((x) => x.employee_id === active);
  const activeChanges = dayChanges.filter((x) => x.actor_id === active);
  const statusThatDay = (id: string) => dayChanges.filter((x) => x.business_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.to_status || business.find((b) => b.id === id)?.status || '';
  const workNote = (row: Row) => {
    const s = workSummary([
      ...comments.filter((x) => x.business_id === row.business_id && x.author_id === active && cairoDate(x.created_at) === day).map((x) => ({ kind: 'comment', created_at: x.created_at })),
      ...dayChanges.filter((x) => x.business_id === row.business_id && x.actor_id === active).map((x) => ({ kind: 'status', created_at: x.created_at })),
    ]);
    return s ? `${t(s.kind)} ${dateText(s.at, i18n.language, true)}` : '';
  };
  return (
    <Screen title={t('Day history')} sub={t('Choose any day to see it as it was recorded: who was on a list, what was done and the merchants left without contact.')}>
      <DayBar day={day} setDay={(v) => { setDay(v); setSelected(null); setShown(10); }} />
      {kind !== 'today' ? <Txt v="small" color={c.inkMuted}>{kind === 'past' ? t('This past day is read-only. Numbers and comments are shown as they were recorded.') : t('Upcoming day: the scheduled lists appear for employees at midnight Cairo time, and the counters start from zero.')}</Txt> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {employeeRows.map(({ person, assigned, done }) => {
          const pct = assigned ? Math.round((done / assigned) * 100) : 0;
          return (
            <Card key={person.id} onPress={() => { setSelected(person.id); setShown(10); }} style={{ width: 200, borderWidth: active === person.id ? 2 : 0, borderColor: c.hero }}>
              <Txt v="bodyBold" lines={1}>{person.full_name}</Txt>
              {assigned === 0 ? <Txt v="xs" color={c.inkMuted}>{t('No list')}</Txt> : <>
                <Progress value={pct / 100} tone={pct >= 80 ? 'ok' : 'brand'} />
                <Txt v="xs" color={c.inkMuted}>{t('Worked on {{done}} of {{total}} · {{left}} not worked yet', { done, total: assigned, left: assigned - done })}</Txt>
              </>}
            </Card>
          );
        })}
      </ScrollView>
      {active ? <>
        <Txt v="h3">{t('Status changes and comments')} · {name(active)}</Txt>
        {!activeChanges.length ? <Txt v="small" color={c.inkMuted}>{t('No records yet')}</Txt> : activeChanges.slice(0, shown).map((x) => (
          <Card key={x.id} tight onPress={() => openMerchant(x.business_id)}>
            <HRow><Txt v="bodyBold" style={{ flex: 1 }}>{merchant(x.business_id)}</Txt><Txt v="xs" color={c.inkMuted}>{dateText(x.created_at, i18n.language, true)}</Txt></HRow>
            <Txt v="small">{t(statusLabel('merchant', x.from_status, visibility))} ← {t(statusLabel('merchant', x.to_status, visibility))}</Txt>
            <Txt v="small" color={c.inkMuted}>{comments.find((y) => y.id === x.comment_id)?.body || '—'}</Txt>
          </Card>
        ))}
        {activeChanges.length > shown ? <Button small kind="ghost" title={t('Show more')} onPress={() => setShown((n) => n + 10)} /> : null}
        <Txt v="h3">{t('The lists of that day')}</Txt>
        {activeItems.length ? activeItems.map((r) => (
          <HRow key={r.item_id} gap={6} style={{ flexWrap: 'wrap' }}>
            <Txt v="small" style={{ fontWeight: '700' }}>{merchant(r.business_id)}</Txt><Badge value={statusThatDay(r.business_id)} />
            <Txt v="xs" color={c.inkMuted}>{r.worked ? `${t('Worked on')}${workNote(r) ? ` · ${workNote(r)}` : ''}` : t('Not worked on')}</Txt>
          </HRow>
        )) : <Txt v="small" color={c.inkMuted}>{t('No list for this day.')}</Txt>}
        <Txt v="h3">{t('Left without contact')}</Txt>
        {activeItems.some((x) => !x.worked) ? activeItems.filter((x) => !x.worked).map((x) => (
          <HRow key={x.item_id} gap={6}><Txt v="small">{merchant(x.business_id)}</Txt><Badge value={statusThatDay(x.business_id)} /></HRow>
        )) : <Txt v="small" color={c.inkMuted}>{activeItems.length ? t('Completed') : '—'}</Txt>}
        {kind === 'upcoming' ? <Button small kind="soft" icon="calendar-plus" title={t('Schedule')} onPress={() => router.push(`/workspace/schedule?day=${day}` as Href)} /> : null}
      </> : <Txt v="small" color={c.inkMuted}>{t('No work lists for this day')}</Txt>}
    </Screen>
  );
}

/* ------------------------------------------------ my workspace activity */

const actions: Record<string, [string, string]> = {
  merchant_hidden: ['Merchants hidden', 'eye-off'], merchant_shown: ['Merchants shown to employees', 'eye'], merchant_returned: ['Merchants returned to owners', 'arrow-left-right'],
  filter_created: ['Filters created', 'sliders-horizontal'], filter_changed: ['Filters changed', 'sliders-horizontal'], filter_deleted: ['Filters deleted', 'sliders-horizontal'],
};

export function WorkspaceActivityPage() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const [day, setDay] = useState(cairoToday());
  const [employee, setEmployee] = useState('');
  const [action, setAction] = useState('');
  const logs = useRows('workspace_actions');
  const records = useRows('business_records');
  const directory = usePeopleNames().data ?? [];
  const names = new Map(directory.map((r) => [r.id, r.full_name]));
  const ids = new Set((records.data ?? []).map((r) => r.id));
  const allRows = (logs.data ?? []).filter((r) => r.actor_id === profile?.id && cairoDate(r.created_at) === day).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const groups = new Map<string, Row[]>();
  for (const r of allRows) { if (!r.employee_id) continue; groups.set(r.employee_id, [...(groups.get(r.employee_id) ?? []), r]); }
  const rows = allRows.filter((r) => (!employee || r.employee_id === employee) && (!action || r.action === action)).map((r) => ({ ...r, employee: names.get(r.employee_id), activity: t(actions[r.action]?.[0] || r.action) }));
  return (
    <Screen title={t('My activity')} sub={t('Review your merchant visibility and filter changes by Cairo date.')} loading={logs.isPending} onRefresh={() => void logs.refetch()}>
      <DayBar day={day} setDay={(v) => { setDay(v); setEmployee(''); setAction(''); }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {Object.entries(actions).map(([key, [title, icon]]) => (
          <Pressable key={key} onPress={() => setAction(action === key ? '' : key)} style={{ flexBasis: '47%', flexGrow: 1, padding: 10, borderRadius: 16, backgroundColor: action === key ? c.hero : c.card, gap: 2 }}>
            <HRow gap={6}><Icon name={icon} size={16} color={action === key ? '#fff' : c.blue} /><Txt v="h3" color={action === key ? '#fff' : c.ink}>{allRows.filter((r) => r.action === key && (!employee || r.employee_id === employee)).length}</Txt></HRow>
            <Txt v="xs" color={action === key ? '#fff' : c.inkMuted}>{t(title)}</Txt>
          </Pressable>
        ))}
      </View>
      {groups.size ? <>
        <Txt v="h3">{t('Activity by employee')}</Txt>
        {[...groups].map(([id, group]) => (
          <Card key={id} tight onPress={() => setEmployee(employee === id ? '' : id)} style={{ borderWidth: employee === id ? 2 : 0, borderColor: c.hero }}>
            <HRow gap={6}><Txt v="bodyBold">{names.get(id) || t('Unknown person')}</Txt><StaffGroupIcon profileId={id} /></HRow>
            <Txt v="xs" color={c.inkMuted}>{Object.entries(actions).filter(([k]) => group.some((r) => r.action === k)).map(([k, [title]]) => `${t(title)} ${group.filter((r) => r.action === k).length}`).join(' · ')}</Txt>
          </Card>
        ))}
      </> : null}
      <DataCards rows={rows} error={logs.isError} retry={() => void logs.refetch()} onRow={(r) => { if (r.business_id && ids.has(r.business_id)) openMerchant(r.business_id); }} columns={[
        { key: 'activity', label: 'Action' }, { key: 'created_at', label: 'Date', render: (r) => dateText(r.created_at, i18n.language, true) },
        { key: 'subject', label: 'Merchant or filter', render: (r) => (r.subject?.startsWith('status:') && !r.filter_id ? t(label(r.subject.slice(7))) : r.subject || '—') },
        { key: 'employee', label: 'Employee' },
      ]} />
    </Screen>
  );
}
