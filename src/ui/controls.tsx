import { useState, type ReactNode } from 'react';
import { dirStyle } from './textDir';
import { Pressable, ScrollView, Switch, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { font, radius, STATUS, type StatusKey } from '../theme/tokens';
import { useSkeleton } from './Skeleton';
import { Bone, Icon, Row, Txt } from './primitives';

/* ---------- search ---------- */
export function SearchField({ value, onChange, placeholder, trailing }: { value: string; onChange: (v: string) => void; placeholder: string; trailing?: ReactNode }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  return (
    <Row gap={8}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 54, borderRadius: 18, paddingHorizontal: 16, backgroundColor: loading ? c.skeletonSoft : c.card, borderWidth: 1.5, borderColor: loading ? 'transparent' : c.line }}>
        <Icon name="search" size={20} color={c.brand} />
        <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.inkFaint} returnKeyType="search"
          style={{ flex: 1, fontFamily: font.medium, fontSize: 16, color: c.ink, ...dirStyle(value) }} />
        {value ? <Pressable accessibilityLabel="clear" onPress={() => onChange('')} hitSlop={8}><Icon name="x" size={18} color={c.inkFaint} /></Pressable> : null}
      </View>
      {trailing}
    </Row>
  );
}

/** Square filter button with a count badge, sits next to the search field. */
export function FilterButton({ count, onPress, label }: { count?: number; onPress: () => void; label: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ width: 54, height: 54, borderRadius: 18, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="sliders-horizontal" size={20} />
      {count ? <View style={{ position: 'absolute', top: -5, end: -5, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
        <Text style={{ fontFamily: font.heavy, fontSize: 11.5, color: '#fff' }}>{count}</Text></View> : null}
    </Pressable>
  );
}

/* ---------- form field ---------- */
export function Field({ label, required, help, error, icon, multiline, ...input }: TextInputProps & { label: string; required?: boolean; help?: string; error?: string; icon?: string }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{label}{required ? <Text style={{ color: c.brand }}> *</Text> : null}</Txt>
      <View style={{ flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', gap: 8, minHeight: multiline ? 96 : 50, borderRadius: 14, borderWidth: 1.5, borderColor: error ? c.brand : focus ? c.brand : c.line, backgroundColor: c.card, paddingHorizontal: 14 }}>
        {icon ? <Icon name={icon} size={18} color={c.inkMuted} /> : null}
        <TextInput {...input} multiline={multiline} placeholderTextColor={c.inkFaint}
          onFocus={(e) => { setFocus(true); input.onFocus?.(e); }} onBlur={(e) => { setFocus(false); input.onBlur?.(e); }}
          style={{ flex: 1, minHeight: multiline ? 92 : 46, fontFamily: font.medium, fontSize: 16, color: c.ink, textAlignVertical: multiline ? 'top' : 'center', paddingVertical: multiline ? 10 : 0, ...dirStyle(typeof input.value === 'string' ? input.value : '') }} />
      </View>
      {error ? <Txt v="xs" color={c.brand}>{error}</Txt> : help ? <Txt v="xs" color={c.inkMuted}>{help}</Txt> : null}
    </View>
  );
}

export function ToggleRow({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1, gap: 2 }}><Txt v="bodyBold">{label}</Txt>{sub ? <Txt v="xs" color={c.inkMuted}>{sub}</Txt> : null}</View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: c.ok, false: c.line }} thumbColor="#fff" />
    </Row>
  );
}

/* ---------- chips ---------- */
export function Chips<T extends string>({ items, value, onChange, bleed = true }: { items: { key: T; label: string; count?: number }[]; value: T; onChange: (k: T) => void; bleed?: boolean }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={bleed ? { marginHorizontal: -16 } : undefined} contentContainerStyle={{ gap: 8, paddingHorizontal: bleed ? 16 : 0 }}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: loading ? c.skeletonSoft : on ? c.ink : c.card, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Text style={{ fontFamily: font.bold, fontSize: 13, color: loading ? 'transparent' : on ? c.surface : c.inkMuted }}>{it.label}</Text>
            {it.count != null ? <Text style={{ fontFamily: font.bold, fontSize: 11.5, color: loading ? 'transparent' : on ? c.surface : c.inkFaint }}>{it.count}</Text> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/* ---------- status boxes (merchants, workspace) ---------- */
export function StatusBoxes({ items, value, onChange }: { items: { key: 'all' | StatusKey; label: string; count: number }[]; value: string; onChange: (k: 'all' | StatusKey) => void }) {
  const { c, dark } = useTheme();
  const { loading } = useSkeleton();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((it) => {
        const col = it.key === 'all' ? { bg: c.ink, fg: c.surface } : STATUS[it.key];
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ width: '23.4%', minHeight: 64, borderRadius: 16, padding: 10, gap: 2, backgroundColor: loading ? c.skeletonSoft : on ? col.bg : mix(col.bg, c.card, dark ? 0.22 : 0.13) }}>
            <Text style={{ fontFamily: font.heavy, fontSize: 19, color: loading ? 'transparent' : on ? col.fg : it.key === 'all' ? c.ink : col.bg }}>{it.count}</Text>
            <Text style={{ fontFamily: font.bold, fontSize: 11.5, lineHeight: 14, color: loading ? 'transparent' : on ? col.fg : c.ink }}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Blend a hex colour into a background (for soft tinted boxes). */
function mix(fg: string, bg: string, a: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  if (!fg.startsWith('#') || !bg.startsWith('#')) return bg;
  const [r1, g1, b1] = p(fg), [r2, g2, b2] = p(bg);
  const m = (x: number, y: number) => Math.round(x * a + y * (1 - a)).toString(16).padStart(2, '0');
  return `#${m(r1, r2)}${m(g1, g2)}${m(b1, b2)}`;
}

/* ---------- list row ---------- */
export function ListRow({ leading, title, sub, trailing, onPress, onLongPress, chevron = true, selected }: {
  leading?: ReactNode; title: string; sub?: string; trailing?: ReactNode; onPress?: () => void; onLongPress?: () => void; chevron?: boolean; selected?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={450} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: selected ? c.brandSoft : pressed ? c.cardAlt : 'transparent' })}>
      {leading}
      <View style={{ flex: 1, gap: 1 }}>
        <Txt v="bodyBold" lines={1}>{title}</Txt>
        {sub ? <Txt v="xs" color={c.inkMuted} lines={2}>{sub}</Txt> : null}
      </View>
      {trailing}
      {chevron && onPress ? <Icon name="chevron-left" size={18} color={c.inkFaint} /> : null}
    </Pressable>
  );
}

export function CheckCircle({ on }: { on: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? c.brand : c.line, backgroundColor: on ? c.brand : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {on ? <Icon name="check" size={15} color="#fff" /> : null}
    </View>
  );
}

/* ---------- selection bar (long-press selection) ---------- */
export function SelectionBar({ actions, tabbed }: { actions: { icon: string; label: string; onPress: () => void }[]; tabbed?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: tabbed ? 96 : 16, backgroundColor: c.ink, borderRadius: 22, flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8, paddingHorizontal: 4 }}>
      {actions.map((a) => (
        <Pressable key={a.label} onPress={a.onPress} accessibilityRole="button" accessibilityLabel={a.label} style={{ alignItems: 'center', gap: 2, minWidth: 54, padding: 4 }}>
          <Icon name={a.icon} size={20} color={c.surface} />
          <Text style={{ fontFamily: font.bold, fontSize: 11.5, color: c.surface }}>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/* ---------- floating action button ---------- */
export function Fab({ icon, label, onPress, tabbed = true }: { icon: string; label: string; onPress: () => void; tabbed?: boolean }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  if (loading) return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => ({ position: 'absolute', start: 18, bottom: tabbed ? 100 : 24, height: 54, borderRadius: 18, backgroundColor: pressed ? c.heroDeep : c.hero, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8 })}>
      <Icon name={icon} size={22} color="#fff" />
      <Text style={{ fontFamily: font.heavy, fontSize: 15, color: '#fff' }}>{label}</Text>
    </Pressable>
  );
}

export function KV({ rows }: { rows: [string, ReactNode][] }) {
  const { c } = useTheme();
  return (
    <View>
      {rows.map(([k, v], i) => (
        <Row key={k} style={{ justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
          <Txt v="small" color={c.inkMuted}>{k}</Txt>
          {typeof v === 'string' ? <Txt v="small" selectable style={{ fontFamily: font.bold, flexShrink: 1, textAlign: 'left' }}>{v}</Txt> : v}
        </Row>
      ))}
    </View>
  );
}

export function Note({ icon = 'info', tone = 'blue', children }: { icon?: string; tone?: 'blue' | 'warn' | 'red' | 'ok'; children: ReactNode }) {
  const { c } = useTheme();
  const map = { blue: [c.blueSoft, c.blue], warn: [c.warnSoft, c.warn], red: [c.brandSoft, c.brand], ok: [c.okSoft, c.ok] } as const;
  const [bg, fg] = map[tone];
  return (
    <Bone style={{ backgroundColor: bg, borderRadius: 16, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <Icon name={icon} size={18} color={fg} />
      <Txt v="small" color={fg} style={{ flex: 1, fontFamily: font.bold }}>{children}</Txt>
    </Bone>
  );
}
