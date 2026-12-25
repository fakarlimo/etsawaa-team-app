import { Animated, I18nManager, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { ICONS } from './iconset';
import type { ReactNode } from 'react';
import { useTheme } from '../theme/ThemeProvider';
import { font, radius, STATUS, type as T, type StatusKey } from '../theme/tokens';
import { useSkeleton } from './Skeleton';

/* ---------- text ---------- */
type Variant = keyof typeof T;
export function Txt({ v = 'body', color, style, children, lines, center, selectable, onPress, fixed, fit }: {
  v?: Variant; color?: string; style?: StyleProp<TextStyle>; children: ReactNode; lines?: number; center?: boolean; selectable?: boolean; onPress?: () => void;
  /** The given size already includes the phone's text size setting. */
  fixed?: boolean;
  /** One line that shrinks instead of wrapping: numbers in narrow boxes. */
  fit?: boolean;
}) {
  const { c, fontFallback } = useTheme();
  const { loading, pulse } = useSkeleton();
  const base: TextStyle = { ...T[v], color: color ?? c.ink, textAlign: center ? 'center' : 'auto', writingDirection: 'auto' };
  if (loading) {
    return (
      <Animated.Text numberOfLines={lines} style={[base, style, { color: 'transparent', backgroundColor: c.skeleton, borderRadius: 8, overflow: 'hidden', opacity: pulse ?? 1, alignSelf: 'flex-start' }]}>
        {children}
      </Animated.Text>
    );
  }
  return <Text selectable={selectable} allowFontScaling={!fixed} onPress={onPress} suppressHighlighting numberOfLines={fit ? 1 : lines} adjustsFontSizeToFit={fit} minimumFontScale={fit ? 0.7 : undefined} style={[base, style, fontFallback && { fontFamily: undefined }]}>{children}</Text>;
}

/** A block that turns grey while the screen loads (for pictures, bars, rings). */
export function Bone({ style, children }: { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const { c } = useTheme();
  const { loading, pulse } = useSkeleton();
  if (loading) return <Animated.View style={[style, { backgroundColor: c.skeleton, opacity: pulse ?? 1, borderColor: 'transparent' }]} />;
  return <View style={style}>{children}</View>;
}

/* ---------- icon ---------- */
export function Icon({ name, size = 20, color, stroke = 2 }: { name: string; size?: number; color?: string; stroke?: number }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  // Arrows that follow the page direction: "forward" points left in Arabic and right in English.
  const key = name === 'chevron-forward' ? (I18nManager.isRTL ? 'chevron-left' : 'chevron-right') : name === 'chevron-back' ? (I18nManager.isRTL ? 'chevron-right' : 'chevron-left') : name;
  const Cmp = ICONS[key];
  if (!Cmp) { if (__DEV__) console.warn(`icon missing: ${name}`); return null; }
  return <Cmp size={size} color={loading ? 'transparent' : color ?? c.ink} strokeWidth={stroke} />;
}

/** Rounded square holding an icon (quick actions, list leading icons). */
export function IconBox({ name, tone = 'brand', size = 42 }: { name: string; tone?: 'brand' | 'blue' | 'ok' | 'warn' | 'gray'; size?: number }) {
  const { c } = useTheme();
  const map = { brand: [c.brandSoft, c.brand], blue: [c.blueSoft, c.blue], ok: [c.okSoft, c.ok], warn: [c.warnSoft, c.warn], gray: [c.cardAlt, c.inkMuted] } as const;
  const [bg, fg] = map[tone];
  return (
    <Bone style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', boxShadow: tone === 'gray' ? undefined : '0px 3px 7px rgba(0,0,0,0.16)' }}>
      <Icon name={name} size={size * 0.48} color={fg} />
    </Bone>
  );
}

/* ---------- avatar ---------- */
export function Avatar({ uri, name, size = 44, ring }: { uri?: string | null; name?: string; size?: number; ring?: string }) {
  const { c } = useTheme();
  const initials = (name ?? '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
  return (
    <Bone style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2.5 : 0, borderColor: ring }}>
      {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} />
        : <Text style={{ fontFamily: font.heavy, color: '#fff', fontSize: size * 0.36 }}>{initials}</Text>}
    </Bone>
  );
}

/* ---------- layout ---------- */
export const Row = ({ children, gap = 12, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) =>
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
export const Col = ({ children, gap = 4, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) =>
  <View style={[{ flex: 1, gap }, style]}>{children}</View>;

export function Card({ children, style, tight, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; tight?: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  const s = [{ backgroundColor: loading ? c.skeletonSoft : c.card, borderRadius: radius.card, padding: tight ? 0 : 16, paddingVertical: tight ? 6 : 16, gap: 10 }, style];
  if (onPress) return <Pressable onPress={onPress} disabled={loading} style={({ pressed }) => [s, pressed && { opacity: 0.85 }]}>{children}</Pressable>;
  return <View style={s}>{children}</View>;
}

/* ---------- buttons ---------- */
type BtnKind = 'primary' | 'soft' | 'ghost' | 'blue' | 'ok' | 'hero';
export function Button({ title, icon, kind = 'primary', small, onPress, style, disabled, full }: {
  title: string; icon?: string; kind?: BtnKind; small?: boolean; onPress?: () => void; style?: StyleProp<ViewStyle>; disabled?: boolean; full?: boolean;
}) {
  const { c, dark, fontFallback } = useTheme();
  const { loading } = useSkeleton();
  const onAccent = dark ? '#101828' : '#fff';
  const map: Record<BtnKind, [string, string]> = { primary: [c.red, '#fff'], soft: [c.brandSoft, c.brand], ghost: [c.cardAlt, c.ink], blue: [c.blue, onAccent], ok: [c.ok, onAccent], hero: [c.onHeroSoft, c.onHero] };
  const [bg, fg] = map[kind];
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [{ minHeight: small ? 38 : 48, borderRadius: small ? 12 : radius.button, paddingHorizontal: small ? 14 : 18, backgroundColor: loading ? c.skeleton : bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, alignSelf: full ? 'stretch' : undefined }, style]}>
      {icon ? <View style={{ flexShrink: 0 }}><Icon name={icon} size={small ? 16 : 18} color={loading ? 'transparent' : fg} /></View> : null}
      <Text style={{ flexShrink: 1, textAlign: 'center', fontFamily: fontFallback ? undefined : font.heavy, fontSize: small ? 13.5 : 15, color: loading ? 'transparent' : fg }}>{title}</Text>
    </Pressable>
  );
}

/** Round icon button for the red header (always 44pt touch target). */
export function HeaderButton({ icon, label, onPress, dot, count }: { icon: string; label: string; onPress?: () => void; dot?: boolean; count?: number }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 14, backgroundColor: pressed ? c.heroPress : c.onHeroSoft, alignItems: 'center', justifyContent: 'center' })}>
      <Icon name={icon} size={21} color={c.onHero} />
      {dot ? <View style={{ position: 'absolute', top: 7, end: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: c.badge, borderWidth: 2, borderColor: c.hero }} /> : null}
      {count ? <View style={{ position: 'absolute', top: -4, end: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: c.badge, borderWidth: 2, borderColor: c.hero, alignItems: 'center', justifyContent: 'center' }}><Txt v="xs" color="#fff" style={{ fontSize: 10, lineHeight: 14 }}>{count > 99 ? '99+' : count}</Txt></View> : null}
    </Pressable>
  );
}

/* ---------- pills and tags ---------- */
export function StatusPill({ status, label }: { status: StatusKey; label: string }) {
  const s = STATUS[status];
  const { c } = useTheme();
  const { loading } = useSkeleton();
  return (
    <View style={{ backgroundColor: loading ? c.skeleton : s.bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ fontFamily: font.bold, fontSize: 12, color: loading ? 'transparent' : s.fg }}>{label}</Text>
    </View>
  );
}

export function Tag({ text, tone = 'gray', icon }: { text: string; tone?: 'gray' | 'red' | 'blue' | 'ok' | 'warn'; icon?: string }) {
  const { c } = useTheme();
  const { loading } = useSkeleton();
  const map = { gray: [c.cardAlt, c.inkMuted], red: [c.brandSoft, c.brand], blue: [c.blueSoft, c.blue], ok: [c.okSoft, c.ok], warn: [c.warnSoft, c.warn] } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: loading ? c.skeleton : bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' }}>
      {icon ? <Icon name={icon} size={13} color={loading ? 'transparent' : fg} /> : null}
      <Text style={{ fontFamily: font.bold, fontSize: 12, color: loading ? 'transparent' : fg }}>{text}</Text>
    </View>
  );
}

export function Progress({ value, tone = 'brand', onHero }: { value: number; tone?: 'brand' | 'blue' | 'ok'; onHero?: boolean }) {
  const { c } = useTheme();
  const fill = onHero ? c.accent : tone === 'blue' ? c.blue : tone === 'ok' ? c.ok : c.brand;
  return (
    <Bone style={{ height: 10, borderRadius: 6, backgroundColor: onHero ? c.heroTrack : c.cardAlt, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(100, value))}%`, height: '100%', borderRadius: 6, backgroundColor: fill }} />
    </Bone>
  );
}

export const Divider = () => {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />;
};

export function Section({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
      <Txt v="h3">{title}</Txt>
      {action ? <Pressable onPress={onAction} hitSlop={8}><Txt v="small" color={c.brand} style={{ fontFamily: font.bold }}>{action}</Txt></Pressable> : null}
    </Row>
  );
}

export function Empty({ icon, title, text }: { icon: string; title: string; text?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 8, paddingVertical: 26, paddingHorizontal: 12 }}>
      <IconBox name={icon} tone="gray" size={56} />
      <Txt v="bodyBold" center>{title}</Txt>
      {text ? <Txt v="small" color={c.inkMuted} center>{text}</Txt> : null}
    </View>
  );
}

export function Pressy({ children, style, ...rest }: PressableProps & { style?: StyleProp<ViewStyle> }) {
  return <Pressable {...rest} style={({ pressed }) => [style, pressed && { opacity: 0.8 }]}>{children}</Pressable>;
}
