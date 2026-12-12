import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCommand, useRows } from '../../portal/lib/api';
import { dateText, today, type Row } from '../../portal/lib/domain';
import { trainingInput, trainingOn, trainingRegularOn, type TrainingPeriod } from '../../portal/lib/training';
import { useTheme } from '../../theme/ThemeProvider';
import { Bone, Button, Card, Empty, Row as HRow, Txt } from '../../ui/primitives';
import { KV } from '../../ui/controls';
import { Popup } from '../../ui/Overlays';
import { FormSheet, type FormField } from '../../ui/RecordForm';

export function useTrainingHistory(employeeId?: string) {
  const q = useRows('employee_training_periods', { enabled: !!employeeId, filter: { column: 'employee_id', values: employeeId ? [employeeId] : [] } });
  return { ...q, data: (q.data ?? []) as TrainingPeriod[] };
}

/** The training fields of the "create account" and "edit training" forms. */
export function trainingFields(addAccount = false): FormField[] {
  const enabled = (v: Row) => !!v.training_enabled && (!addAccount || v.role !== 'administrator');
  return [
    { name: 'training_enabled', label: 'Training period', type: 'checkbox', show: (v) => !addAccount || v.role !== 'administrator' },
    { name: 'training_start', label: 'Training start date', type: 'date', help: 'Leave blank to start on the hiring date.', show: enabled },
    { name: 'training_days', label: 'Planned training days', type: 'number', required: true, show: enabled },
    { name: 'training_pay', label: 'Training pay', required: true, show: enabled, options: [{ value: 'unpaid', label: 'Unpaid training' }, { value: 'paid', label: 'Paid training' }] },
    { name: 'training_note', label: 'Notes', type: 'textarea', show: enabled },
  ];
}

export function TrainingSection({ person, admin }: { person: Row; admin: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const history = useTrainingHistory(person.id);
  const people = useRows('profiles', { enabled: admin }).data ?? [];
  const mutation = useCommand();
  const [editing, setEditing] = useState(false);
  const [ending, setEnding] = useState<TrainingPeriod | null>(null);
  const [cancel, setCancel] = useState<TrainingPeriod | null>(null);
  const day = today();
  const periods = [...history.data].sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  const open = periods.find((p) => !p.cancelled_at && !p.ended_early_on && p.ends_on >= day);
  const active = trainingOn(periods, person.id, day);
  const date = (v: string) => dateText(v, i18n.language);
  const save = (action: string, payload: Row) => mutation.mutateAsync({ action, payload: { ...payload, employee_id: person.id } });
  const canManage = admin && (!person.ended_on || person.ended_on >= day);
  if (history.isPending) return <Bone style={{ height: 160, borderRadius: 20 }} />;
  return (
    <View style={{ gap: 10 }}>
      {canManage ? <HRow>
        <Button kind="soft" icon={open ? 'pencil' : 'plus'} title={t(open ? 'Edit training period' : 'Start training period')} style={{ flex: 1 }} onPress={() => setEditing(true)} />
        {active && active.ends_on > day ? <Button title={t('End training now')} style={{ flex: 1 }} onPress={() => setEnding(active)} /> : null}
      </HRow> : null}
      <Card><KV rows={[[t('Hiring date'), date(person.joined_on)]]} /></Card>
      {!periods.length ? <Empty icon="graduation-cap" title={t('No training periods')} /> : periods.map((p) => {
        const ended = !!p.ended_early_on || p.ends_on < day;
        const cancelled = !!p.cancelled_at;
        const regular = ended ? trainingRegularOn(periods, p.ends_on) : undefined;
        const rows: [string, string][] = [
          [t('Training start date'), date(p.starts_on)], [t('Planned training days'), String(p.planned_days)],
          [t('Training pay'), t(p.paid ? 'Paid training' : 'Unpaid training')], [t('Training end date'), date(p.ends_on)],
          ...(p.ended_early_on ? [[t('Ended early on'), date(p.ended_early_on)], [t('Ended by'), people.find((x) => x.id === p.ended_by)?.full_name || '—']] as [string, string][] : ended ? [[t('Completion'), t('Finished on time')]] as [string, string][] : []),
          [t('Back pay'), p.back_pay === null ? '—' : t(p.back_pay ? 'Yes' : 'No')],
          ...(regular && !cancelled && regular <= day && (!person.ended_on || regular <= person.ended_on) ? [[t('Regular employee since'), date(regular)]] as [string, string][] : []),
          ...(p.note ? [[t('Notes'), p.note]] as [string, string][] : []),
        ];
        return (
          <Card key={p.id}>
            <Txt v="h3">{t(cancelled ? 'Training cancelled' : ended ? 'Training completed' : p.starts_on <= day ? 'In training' : 'Scheduled training')}</Txt>
            <KV rows={rows} />
            {admin && !cancelled ? <Button small kind="ghost" title={t('Cancel training period')} onPress={() => setCancel(p)} /> : null}
          </Card>
        );
      })}
      <FormSheet visible={editing} onClose={() => setEditing(false)} title={open ? 'Edit training period' : 'Start training period'} fields={trainingFields()}
        initial={{ training_enabled: !!open, training_start: open?.starts_on || '', training_days: open?.planned_days ?? 15, training_pay: open?.paid ? 'paid' : 'unpaid', training_note: open?.note || '' }}
        onSubmit={async (v) => {
          const training = trainingInput(v);
          if (training) await save('save_training', { ...training, id: open?.id });
          else if (open) await save('cancel_training', { id: open.id });
          setEditing(false);
        }} />
      <FormSheet visible={!!ending} onClose={() => setEnding(null)} title="End training now" initial={{ back_pay: '' }}
        fields={ending?.paid ? [] : [{ name: 'back_pay', label: 'Pay the training days that have passed?', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] }]}
        onSubmit={async (v) => { await save('end_training', { id: ending!.id, back_pay: ending!.paid ? null : v.back_pay === 'yes' }); setEnding(null); }}>
        <Txt v="small" color={c.inkMuted}>{t('Training ends today. Regular employment starts tomorrow.')}</Txt>
      </FormSheet>
      <Popup visible={!!cancel} onClose={() => setCancel(null)}>
        <Txt v="h2">{t('Cancel training period')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('Cancel this training period and remove it from payroll calculations?')}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setCancel(null)} />
          <Button title={t('Cancel training period')} style={{ flex: 1 }} onPress={() => { const p = cancel!; setCancel(null); void save('cancel_training', { id: p.id }).catch(() => {}); }} /></HRow>
      </Popup>
    </View>
  );
}
