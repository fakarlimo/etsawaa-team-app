import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCommand, useRows } from '../../portal/lib/api';
import { dateText, isAdminRole, money, today, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { useSession } from '../../state/session';
import { Button, Card, Row as HRow, Txt } from '../../ui/primitives';
import { Chips, KV } from '../../ui/controls';
import { Badge, DataCards } from '../../ui/data';
import { Sheet } from '../../ui/Overlays';
import { FormSheet } from '../../ui/RecordForm';
import { Screen } from '../../ui/Screen';

export function ApprovalsPage() {
  const { t, i18n } = useTranslation();
  const profile = useSession((s) => s.profile);
  const query = useRows('approval_requests');
  const profiles = useRows('profiles').data ?? [];
  const duplicates = useRows('duplicate_reviews', { enabled: isAdminRole(profile?.role) }).data ?? [];
  const [status, setStatus] = useState('pending');
  const [selected, setSelected] = useState<Row | null>(null);
  const [reject, setReject] = useState(false);
  const mutation = useCommand();
  const admin = isAdminRole(profile?.role);
  const names = (id: string) => profiles.find((p) => p.id === id)?.full_name || t('Employee');
  const rows = (query.data ?? []).filter((r) => r.kind === 'document').filter((r) => !status || r.status === status)
    .map<Row>((r) => ({ ...r, name: names(r.employee_id), submitter: names(r.submitted_by), amount: r.payload.amount, reason: r.payload.reason || r.payload.note, day: r.payload.day || r.payload.effective_on }));
  const dups = duplicates.filter((r) => !status || r.status === status).map<Row>((r) => ({ ...r, name: r.candidate?.name }));
  return (
    <Screen title={t(admin ? 'Employee requests' : 'My requests')} loading={query.isPending} onRefresh={() => void query.refetch()}
      top={<Chips bleed={false} value={status} onChange={setStatus} items={[{ key: '', label: t('All') }, ...['pending', 'approved', 'rejected'].map((v) => ({ key: v, label: t(label(v)) }))]} />}>
      <DataCards rows={rows} error={query.isError} retry={() => void query.refetch()} onRow={setSelected} columns={[
        { key: 'name', label: 'Employee' },
        { key: 'kind', label: 'Type', render: (r) => t(label(r.kind)) },
        { key: 'submitter', label: 'Submitted by' },
        { key: 'day', label: 'Effective date', render: (r) => (r.day ? dateText(r.day, i18n.language) : '—') },
        { key: 'amount', label: 'Amount', render: (r) => (r.amount ? money(r.amount, 'EGP', i18n.language) : '—') },
        { key: 'reason', label: 'Reason' },
        { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
      ]} />
      {admin ? <View style={{ gap: 10 }}>
        <Txt v="h3">{t('Duplicate review')}</Txt>
        <DataCards rows={dups} columns={[
          { key: 'name', label: 'Name' }, { key: 'kind', label: 'Type' }, { key: 'reason', label: 'Reason' },
          { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
          { key: 'actions', label: 'Actions', hide: false, render: (r) => (r.status === 'pending' ? <HRow gap={6}>
            <Button small kind="soft" title={t('Approve')} onPress={() => mutation.mutate({ action: 'review_duplicate', payload: { id: r.id, approve: true } })} />
            <Button small kind="ghost" title={t('Reject')} onPress={() => mutation.mutate({ action: 'review_duplicate', payload: { id: r.id, approve: false } })} />
          </HRow> : '—') },
        ]} />
      </View> : null}
      <Sheet visible={!!selected} onClose={() => { setSelected(null); setReject(false); }} title={t('Review')}>
        {selected ? <>
          <Card><KV rows={[
            [t('Employee'), selected.name], [t('Type'), t(label(selected.kind))], [t('Effective date'), selected.day ? dateText(selected.day, i18n.language) : '—'],
            [t('Status'), <Badge key="b" value={selected.status} />], [t('Amount'), selected.amount ? money(selected.amount, 'EGP', i18n.language) : '—'],
            [t('Reason'), selected.reason || '—'], [t('Notes'), selected.note || '—'], [t('Attendance'), selected.payload.status ? t(label(selected.payload.status)) : '—'],
          ]} /></Card>
          {admin && selected.status === 'pending' ? <HRow>
            <Button title={t('Approve')} style={{ flex: 1 }} disabled={mutation.isPending} onPress={async () => { await mutation.mutateAsync({ action: 'approve_request', payload: { id: selected.id } }); setSelected(null); }} />
            <Button kind="ghost" title={t('Reject')} style={{ flex: 1 }} onPress={() => setReject(true)} />
          </HRow> : null}
        </> : null}
      </Sheet>
      <FormSheet visible={reject && !!selected} onClose={() => setReject(false)} title="Reject" submitLabel="Reject" fields={[{ name: 'note', label: 'Review note', type: 'textarea', required: true }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'reject_request', payload: { id: selected!.id, ...v } }); setSelected(null); setReject(false); }} />
    </Screen>
  );
}

/** A bonus or a deduction for one employee; it applies right away. */
export function AdjustmentSheet({ kind, visible, onClose, employeeId }: { kind: 'bonus' | 'penalty'; visible: boolean; onClose: () => void; employeeId?: string }) {
  const profile = useSession((s) => s.profile);
  const employees = useRows('employees').data ?? [];
  const profiles = useRows('profiles').data ?? [];
  const mutation = useCommand();
  return (
    <FormSheet visible={visible} onClose={onClose} title={kind === 'bonus' ? 'Add bonus' : 'Add penalty'}
      initial={{ effective_on: today(), employee_id: employeeId || '' }}
      fields={[
        { name: 'employee_id', label: 'Employee', required: true, show: () => !employeeId, options: employees.filter((e) => isAdminRole(profile?.role) || e.id !== profile?.id).map((e) => ({ value: e.id, label: profiles.find((p) => p.id === e.id)?.full_name || '—' })) },
        { name: 'amount', label: 'Amount', type: 'number', required: true },
        { name: 'effective_on', label: 'Effective date', type: 'date', required: true },
        { name: 'reason', label: 'Reason', type: 'textarea', required: true },
      ]}
      onSubmit={async (v) => { await mutation.mutateAsync({ action: 'submit_adjustment', payload: { ...v, employee_id: employeeId || v.employee_id, kind } }); onClose(); }} />
  );
}
