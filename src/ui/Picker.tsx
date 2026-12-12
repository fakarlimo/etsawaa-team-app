import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { Sheet } from './Overlays';
import { Icon, Txt } from './primitives';
import { SearchField } from './controls';

export type Option<T extends string = string> = { value: T; label: string; sub?: string; icon?: string };

/** A select field: shows the chosen label, opens a sheet with the options (searchable when long). */
export function Picker<T extends string>({ label, value, options, onChange, placeholder, required, disabled, multi, values, onChangeMany }: {
  label?: string; value?: T | null; options: Option<T>[]; onChange?: (v: T) => void; placeholder?: string; required?: boolean; disabled?: boolean;
  multi?: boolean; values?: T[]; onChangeMany?: (v: T[]) => void;
}) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const shown = multi
    ? options.filter((o) => values?.includes(o.value)).map((o) => o.label).join('، ')
    : options.find((o) => o.value === value)?.label;
  const list = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{label}{required ? ' *' : ''}</Txt> : null}
      <Pressable disabled={disabled} onPress={() => setOpen(true)} accessibilityRole="button"
        style={{ minHeight: 50, borderRadius: 14, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: disabled ? 0.6 : 1 }}>
        <Txt v="body" color={shown ? c.ink : c.inkFaint} style={{ flex: 1 }} lines={1}>{shown || placeholder || '—'}</Txt>
        <Icon name="chevron-down" size={18} color={c.inkMuted} />
      </Pressable>
      <Sheet visible={open} onClose={() => { setOpen(false); setQ(''); }} title={label ?? ''}>
        {options.length > 8 ? <SearchField value={q} onChange={setQ} placeholder="" /> : null}
        <View style={{ backgroundColor: c.card, borderRadius: 20, overflow: 'hidden' }}>
          {list.map((o, i) => {
            const on = multi ? !!values?.includes(o.value) : o.value === value;
            return (
              <Pressable key={o.value} onPress={() => {
                if (multi) { const cur = values ?? []; onChangeMany?.(on ? cur.filter((x) => x !== o.value) : [...cur, o.value]); return; }
                onChange?.(o.value); setOpen(false); setQ('');
              }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed ? c.cardAlt : 'transparent' })}>
                {o.icon ? <Icon name={o.icon} size={18} color={c.inkMuted} /> : null}
                <View style={{ flex: 1 }}>
                  <Txt v="bodyBold">{o.label}</Txt>
                  {o.sub ? <Txt v="xs" color={c.inkMuted}>{o.sub}</Txt> : null}
                </View>
                {on ? <Icon name="check" size={20} color={c.brand} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
}
