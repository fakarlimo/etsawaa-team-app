import { useState, type ReactNode } from 'react';
import { I18nManager, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRows } from '../portal/lib/api';
import { cycleName, money, today, type Row } from '../portal/lib/domain';
import { label } from '../portal/lib/i18n';
import { isBuiltInStatus, statusLabel } from '../portal/lib/status-labels';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { Bone, Button, Card, Empty, Icon, Row as HRow, Tag, Txt } from './primitives';
import { CheckCircle } from './controls';

const GOOD = ['approved', 'paid', 'present', 'active', 'ready', 'done', 'completed', 'onboarded', 'success', 'sent'];
const BAD = ['rejected', 'failed', 'absent', 'cancelled', 'canceled', 'overdue', 'error', 'suspended'];
const WAIT = ['pending', 'draft', 'processing', 'scheduled', 'waiting', 'unpaid', 'open'];

/** The website's coloured status badge. */
export function Badge({ value, kind = 'merchant' }: { value?: string | null; kind?: 'merchant' | 'shipping' | 'packaging' }) {
  const { t } = useTranslation();
  const rules = useRows('status_filter_visibility').data ?? [];
  if (!value) return <Txt v="small">—</Txt>;
  const text = t(isBuiltInStatus(kind, value) ? statusLabel(kind, value, rules) : label(value));
  return <Tag text={text} tone={GOOD.includes(value) ? 'ok' : BAD.includes(value) ? 'red' : WAIT.includes(value) ? 'warn' : 'gray'} />;
}

const PAGE = 30;

export type Column = { key: string; label: string; render?: (r: Row) => ReactNode; hide?: boolean;
  /** A short label leaves the rest of the line to a long value (email). */
  narrow?: boolean };

/**
 * A website table on a phone: one card per row. The first column is the card
 * title, the rest are label / value lines. A tap opens the row.
 */
export function DataCards({ rows, columns, onRow, loading, error, retry, empty = 'No records yet', emptyText, trailing, selection, onSelection, totalKey, card }: {
  rows: Row[]; columns: Column[]; onRow?: (r: Row) => void; loading?: boolean; error?: boolean; retry?: () => void;
  empty?: string; emptyText?: string; trailing?: (r: Row) => ReactNode;
  /** Selectable cards: the ids picked, and the setter. A circle at the start of each card toggles it. */
  selection?: string[]; onSelection?: (ids: string[]) => void;
  /** Money lists (website 35535c7): the row field to add up; the total of the rows shown sits above the cards. */
  totalKey?: string;
  /** Draws the inside of a card itself, instead of the label and value lines. */
  card?: (r: Row) => ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const cols = columns.filter((x) => !x.hide);
  // Thousands of cards at once freeze the phone: draw one page, then more on request.
  const [limit, setLimit] = useState(PAGE);
  if (loading) return <View style={{ gap: 10 }}>{[0, 1, 2, 3].map((i) => <Bone key={i} style={{ height: 96, borderRadius: 20 }} />)}</View>;
  if (error) return <View style={{ gap: 10, alignItems: 'center' }}><Empty icon="cloud-off" title={t('Something went wrong')} />{retry ? <Button kind="soft" title={t('Retry')} onPress={retry} /> : null}</View>;
  const totals = totalKey ? Object.entries(rows.reduce<Record<string, number>>((sum, r) => {
    const cur = String(r.currency || 'EGP');
    sum[cur] = (sum[cur] || 0) + (Number(r[totalKey]) || 0);
    return sum;
  }, {})) : [];
  const totalBar = totalKey ? (
    <HRow gap={10} style={{ backgroundColor: c.brandSoft, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }}>
      <Txt v="small" style={{ fontFamily: font.bold }}>{t('Total')}</Txt>
      <Txt v="bodyBold" style={{ flex: 1 }}>{(totals.length ? totals : [['EGP', 0] as [string, number]]).map(([cur, amount]) => money(amount, cur, i18n.language)).join(' · ')}</Txt>
      <Txt v="xs" color={c.inkMuted}>{t('{{count}} items', { count: rows.length })}</Txt>
    </HRow>
  ) : null;
  if (!rows.length) return <View style={{ gap: 10 }}>{totalBar}<Empty icon="inbox" title={t(empty)} text={emptyText ? t(emptyText) : undefined} /></View>;
  const value = (col: Column, r: Row): ReactNode => {
    const v = col.render ? col.render(r) : r[col.key];
    if (v === null || v === undefined || v === '') return '—';
    return v;
  };
  const [head, ...rest] = cols;
  return (
    <View style={{ gap: 10 }}>
      {totalBar}
      {rows.slice(0, limit).map((r, i) => {
        if (card) return <Card key={r.id ?? i} style={{ padding: 14 }} onPress={onRow ? () => onRow(r) : undefined}>{card(r)}</Card>;
        const title = value(head, r);
        return (
          <Card key={r.id ?? i} onPress={onRow ? () => onRow(r) : undefined}>
            <HRow style={{ justifyContent: 'space-between' }}>
              {onSelection ? <Pressable hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: !!selection?.includes(r.id) }}
                onPress={() => onSelection(selection?.includes(r.id) ? selection.filter((x) => x !== r.id) : [...(selection ?? []), r.id])}>
                <CheckCircle on={!!selection?.includes(r.id)} />
              </Pressable> : null}
              <View style={{ flex: 1 }}>{typeof title === 'string' || typeof title === 'number' ? <Txt v="bodyBold">{String(title)}</Txt> : title}</View>
              {trailing?.(r)}
              {onRow ? <Icon name="chevron-forward" size={16} color={c.inkFaint} /> : null}
            </HRow>
            {rest.map((col) => {
              const v = value(col, r);
              return (
                <HRow key={col.key} gap={8} style={{ alignItems: 'flex-start' }}>
                  <Txt v="small" color={c.inkMuted} style={{ width: col.narrow && !I18nManager.isRTL ? 54 : 110 }}>{t(col.label)}</Txt>
                  <View style={{ flex: 1, alignItems: 'flex-start' }}>{typeof v === 'string' || typeof v === 'number' ? <Txt v="small" style={{ fontFamily: font.medium }}>{String(v)}</Txt> : v}</View>
                </HRow>
              );
            })}
          </Card>
        );
      })}
      {rows.length > limit ? <Button kind="soft" title={t('Show more')} onPress={() => setLimit(limit + PAGE)} /> : null}
    </View>
  );
}

const shift = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Moves between work cycles: onGo gets a day inside the wanted cycle. */
export function CycleNav({ cycle, onGo, disabled }: { cycle: { starts_on?: string; ends_on?: string }; onGo: (day: string) => void; disabled?: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const now = today();
  const starts = String(cycle.starts_on);
  const ends = String(cycle.ends_on);
  const current = starts <= now && ends >= now;
  const rtl = i18n.dir() === 'rtl';
  return (
    <Card tight style={{ padding: 10, gap: 6 }}>
      <HRow>
        <Pressable disabled={disabled} hitSlop={8} onPress={() => onGo(shift(starts, -1))} accessibilityLabel={t('Previous cycle')} style={{ padding: 6 }}><Icon name={rtl ? 'chevron-right' : 'chevron-left'} size={22} color={c.ink} /></Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Txt v="bodyBold">{cycleName({ ends_on: ends }, i18n.language)}</Txt>
          <Txt v="xs" color={c.inkMuted}>{t('Work cycle')}</Txt>
        </View>
        <Pressable disabled={disabled} hitSlop={8} onPress={() => onGo(shift(ends, 1))} accessibilityLabel={t('Next cycle')} style={{ padding: 6 }}><Icon name={rtl ? 'chevron-left' : 'chevron-right'} size={22} color={c.ink} /></Pressable>
      </HRow>
      {!current ? <Button small kind="ghost" title={t('Current cycle')} disabled={disabled} onPress={() => onGo(now)} /> : null}
    </Card>
  );
}

export const shiftDay = shift;
