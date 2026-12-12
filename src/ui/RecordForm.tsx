import { useEffect, useState, type ReactNode } from 'react';
import { isWebUrl } from './webUrl';
import { useTranslation } from 'react-i18next';
import { errorText } from '../portal/lib/api';
import type { Row } from '../portal/lib/domain';
import { View } from 'react-native';
import { Sheet, toast } from './Overlays';
import { Button } from './primitives';
import { Field, Note, ToggleRow } from './controls';
import { Picker } from './Picker';
import { DateField } from './DateField';

export type FormField = {
  name: string; label: string; required?: boolean;
  type?: 'text' | 'textarea' | 'number' | 'date' | 'datetime' | 'checkbox' | 'tel' | 'email' | 'url' | 'password';
  options?: (string | { value: string; label: string })[];
  multi?: boolean;
  show?: (v: Row) => boolean;
  help?: string;
};

function useFormState(fields: FormField[], onSubmit: (v: Row) => Promise<unknown> | void) {
  const { t } = useTranslation();
  const [v, setV] = useState<Row>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const submit = async () => {
    const missing = fields.find((f) => f.required && (!f.show || f.show(v)) && f.type !== 'checkbox' && (v[f.name] === undefined || v[f.name] === null || String(v[f.name]).trim() === ''));
    if (missing) { setError(t('{{field}} is required.', { field: t(missing.label) })); return false; }
    if (fields.some((f) => f.name === 'meeting_url' && v[f.name] && !isWebUrl(v[f.name]))) {
      setError(t('invalidMeetingUrl'));
      return false;
    }
    setSaving(true); setError('');
    try {
      const out: Row = { ...v };
      for (const f of fields) if (f.type === 'number' && out[f.name] !== undefined && out[f.name] !== '') out[f.name] = Number(String(out[f.name]).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)));
      await onSubmit(out);
      return true;
    } catch (e) { setError(errorText(e)); return false; } finally { setSaving(false); }
  };
  return { v, setV, set, error, setError, saving, submit };
}

function FieldList({ fields, v, set }: { fields: FormField[]; v: Row; set: (k: string) => (x: unknown) => void }) {
  const { t } = useTranslation();
  return <>{fields.filter((f) => !f.show || f.show(v)).map((f) => {
    const label = t(f.label);
    if (f.options) {
      const opts = f.options.map((o) => (typeof o === 'string' ? { value: o, label: t(o) } : { value: o.value, label: t(o.label) }));
      return f.multi
        ? <Picker key={f.name} label={label} required={f.required} multi values={v[f.name] ?? []} onChangeMany={set(f.name)} options={opts} />
        : <Picker key={f.name} label={label} required={f.required} value={v[f.name] ?? ''} onChange={set(f.name)} options={opts} />;
    }
    if (f.type === 'date' || f.type === 'datetime') return <DateField key={f.name} label={label} required={f.required} mode={f.type} value={v[f.name] ?? ''} onChange={set(f.name)} clearable={!f.required} />;
    if (f.type === 'checkbox') return <ToggleRow key={f.name} label={label} value={!!v[f.name]} onChange={set(f.name)} />;
    return (
      <Field key={f.name} label={label} required={f.required} help={f.help ? t(f.help) : undefined} value={v[f.name] == null ? '' : String(v[f.name])} onChangeText={set(f.name)}
        multiline={f.type === 'textarea'} secureTextEntry={f.type === 'password'} autoCapitalize={['email', 'url', 'password'].includes(f.type ?? '') ? 'none' : undefined}
        keyboardType={f.type === 'number' ? 'decimal-pad' : f.type === 'tel' ? 'phone-pad' : f.type === 'email' ? 'email-address' : f.type === 'url' ? 'url' : 'default'} />
    );
  })}</>;
}

/** The website's RecordForm as a bottom sheet: fields from a list, one submit button. Labels go through i18n. */
export function FormSheet({ visible, onClose, title, fields, initial, onSubmit, submitLabel = 'Save', children, busy }: {
  visible: boolean; onClose: () => void; title: string; fields: FormField[]; initial?: Row; onSubmit: (v: Row) => Promise<unknown> | void;
  submitLabel?: string; children?: ReactNode; busy?: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormState(fields, onSubmit);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (visible) { f.setV({ ...(initial ?? {}) }); f.setError(''); } }, [visible]);
  return (
    <Sheet visible={visible} onClose={onClose} title={t(title)}
      footer={<Button title={t(submitLabel)} style={{ flex: 1 }} disabled={f.saving || busy} onPress={() => void f.submit()} />}>
      <FieldList fields={fields} v={f.v} set={f.set} />
      {children}
      {f.error ? <Note icon="circle-alert" tone="red">{f.error}</Note> : null}
    </Sheet>
  );
}

/** The same form placed inside a page (settings panels). Give it a key to reset it from new data. */
export function InlineForm({ fields, initial, onSubmit, submitLabel = 'Save', children, busy, savedText = null }: {
  fields: FormField[]; initial?: Row; onSubmit: (v: Row) => Promise<unknown> | void; submitLabel?: string; children?: ReactNode; busy?: boolean; savedText?: string | null;
}) {
  const { t } = useTranslation();
  const f = useFormState(fields, onSubmit);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { f.setV({ ...(initial ?? {}) }); }, []);
  return (
    <View style={{ gap: 10 }}>
      <FieldList fields={fields} v={f.v} set={f.set} />
      {children}
      {f.error ? <Note icon="circle-alert" tone="red">{f.error}</Note> : null}
      <Button title={t(submitLabel)} disabled={f.saving || busy} onPress={async () => { if (await f.submit() && savedText) toast(t(savedText)); }} />
    </View>
  );
}
