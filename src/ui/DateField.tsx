import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { Icon, Txt } from './primitives';
import { Sheet } from './Overlays';
import { Button } from './primitives';

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayText = (s: string, lang: string) => (s ? new Date(`${s}T12:00:00`).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Date (YYYY-MM-DD) or date-time (ISO) field with the phone's own picker. */
export function DateField({ label, value, onChange, mode = 'date', required, clearable, min, max }: {
  label: string; value: string; onChange: (v: string) => void; mode?: 'date' | 'datetime'; required?: boolean; clearable?: boolean; min?: string; max?: string;
}) {
  const { c } = useTheme();
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState<'date' | 'time' | null>(null);
  const [draft, setDraft] = useState<Date>(new Date());
  const current = value ? new Date(mode === 'date' ? `${value}T12:00:00` : value) : new Date();
  const shown = !value ? '' : mode === 'date' ? dayText(value, i18n.language)
    : current.toLocaleString(i18n.language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' });
  const commit = (d: Date) => onChange(mode === 'date' ? isoDay(d) : d.toISOString());
  const start = () => { setDraft(current); setOpen('date'); };
  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{label}{required ? ' *' : ''}</Txt> : null}
      <Pressable onPress={start} style={{ minHeight: 50, borderRadius: 14, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={mode === 'date' ? 'calendar' : 'calendar-clock'} size={18} color={c.inkMuted} />
        <Txt v="body" lines={1} color={shown ? c.ink : c.inkFaint} style={{ flex: 1 }}>{shown || t('Choose')}</Txt>
        {clearable && value ? <Pressable onPress={() => onChange('')} hitSlop={8}><Icon name="x" size={17} color={c.inkMuted} /></Pressable> : null}
      </Pressable>
      {Platform.OS === 'android' && open ? (
        <DateTimePicker value={draft} mode={open} is24Hour={false} minimumDate={min ? new Date(min) : undefined} maximumDate={max ? new Date(max) : undefined}
          onChange={(e, d) => {
            if (e.type !== 'set' || !d) { setOpen(null); return; }
            if (open === 'date' && mode === 'datetime') { const n = new Date(d); n.setHours(draft.getHours(), draft.getMinutes()); setDraft(n); setOpen('time'); return; }
            const n = open === 'time' ? new Date(draft.getFullYear(), draft.getMonth(), draft.getDate(), d.getHours(), d.getMinutes()) : d;
            setOpen(null); commit(n);
          }} />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Sheet visible={!!open} onClose={() => setOpen(null)} title={label} footer={<Button title={t('Done')} style={{ flex: 1 }} onPress={() => { setOpen(null); commit(draft); }} />}>
          <DateTimePicker value={draft} mode={mode} display="inline" locale={i18n.language === 'ar' ? 'ar-EG' : 'en-US'} minimumDate={min ? new Date(min) : undefined} maximumDate={max ? new Date(max) : undefined}
            onChange={(_, d) => d && setDraft(d)} />
        </Sheet>
      ) : null}
    </View>
  );
}
