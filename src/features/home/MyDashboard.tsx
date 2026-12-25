import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useRows } from '../../portal/lib/api';
import { dateText, today, type Row } from '../../portal/lib/domain';
import { label as statusLabel } from '../../portal/lib/i18n';
import { displayPct, outcomeFor } from '../../portal/lib/ratings';
import { workTime } from '../../portal/lib/work-activity';
import { useRatings } from '../../portal/features/ratings/useRatings';
import { useStaffGrowthBadges } from '../../portal/features/staff/StaffGrowthApi';
import { useTheme } from '../../theme/ThemeProvider';
import { font, STATUS, type StatusKey } from '../../theme/tokens';
import { Chips, rowsOf } from '../../ui/controls';
import { openPath } from '../../ui/nav';
import { Card, Icon, IconBox, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { LevelStars, RatingOutcome } from '../profile/parts';
import { ProductDetailsSheet } from './ProductDetails';
import { change, monthBefore } from './teamStats';
import { MEASURES, useMyStats, type Measure, type MyStats } from './myStats';
import type { useHome } from './data';

/* An employee's own dashboard on the home page (owner, 2026-12-25): today, this cycle, month by month, since the start. */
// Same digits as the header cards; the Arabic zero reads as a dot.
const nf = new Intl.NumberFormat('en-GB');
type Home = ReturnType<typeof useHome>;

function Head({ icon, tone, title, sub, end }: { icon: string; tone: 'brand' | 'blue' | 'ok' | 'warn'; title: string; sub?: ReactNode; end?: ReactNode }) {
  const { c } = useTheme();
  return (
    <HRow gap={10}>
      <IconBox name={icon} tone={tone} size={38} />
      <View style={{ flex: 1, alignItems: 'flex-start' }}><Txt v="h3">{title}</Txt>{typeof sub === 'string' ? <Txt v="xs" color={c.inkMuted}>{sub}</Txt> : sub}</View>
      {end}
    </HRow>
  );
}

/** Numbers side by side, with thin lines between them. */
function Figures({ items }: { items: { label: string; value: string; onPress?: () => void }[] }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.cardAlt, borderRadius: 18, paddingVertical: 12 }}>
      {items.map((x, i) => (
        <Pressable key={x.label} disabled={!x.onPress} onPress={x.onPress} accessibilityRole={x.onPress ? 'button' : undefined}
          style={{ flex: 1, alignItems: 'center', paddingHorizontal: 6, gap: 2, borderStartWidth: i ? 1 : 0, borderColor: c.line }}>
          <Txt v="h2" center fit>{x.value}</Txt>
          <Txt v="xs" center color={c.inkMuted} lines={2}>{x.label}</Txt>
        </Pressable>
      ))}
    </View>
  );
}

const LEAVE = ['paid_leave', 'unpaid_leave'];

function Today({ h, attendance }: { h: Home; attendance: Row[] }) {
  const { t, i18n } = useTranslation();
  const events = h.myEvents;
  const started = events.length > 0;
  const minutes = started ? Math.max(0, Math.round((Date.parse(events[events.length - 1].created_at) - Date.parse(events[0].created_at)) / 60000)) : 0;
  const off = LEAVE.includes(attendance.find((a) => a.day === h.day)?.status);
  const added = events.filter((e) => e.kind === 'created').length;
  return (
    <Card>
      <Head icon="activity" tone="ok" title={t('Today')} sub={started ? t('First start {{time}}', { time: workTime(events[0].created_at, i18n.language) }) : t(off ? 'On leave today' : 'No activity yet today')}
        end={<Tag tone={started ? 'ok' : off ? 'warn' : 'gray'} text={t(started ? 'Working' : off ? 'Day off' : 'Not started')} />} />
      <Figures items={[
        { label: t('home.merchantsAdded'), value: nf.format(added), onPress: () => openPath('/merchants') },
        // Every comment, photo and voice note. Not "follow-ups": those count a merchant once a day, and only after its first day.
        { label: t('my.notes'), value: nf.format(events.length - added) },
        { label: t('Hours worked today'), value: started ? t('{{hours}} h {{minutes}} m', { hours: nf.format(Math.floor(minutes / 60)), minutes: nf.format(minutes % 60) }) : '—' },
      ]} />
    </Card>
  );
}

function Ring({ pct }: { pct: number | null }) {
  const { c } = useTheme();
  const size = 108, w = 12, r = (size - w) / 2, len = 2 * Math.PI * r;
  const part = Math.max(0, Math.min(100, pct ?? 0)) / 100;
  return (
    <View accessible accessibilityLabel={pct == null ? '—' : `${pct}%`} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.blueSoft} strokeWidth={w} fill="none" />
        {part ? <Circle cx={size / 2} cy={size / 2} r={r} stroke={part >= 1 ? c.ok : c.blue} strokeWidth={w} fill="none" strokeLinecap="round" strokeDasharray={`${len * part} ${len}`} /> : null}
      </Svg>
      <Txt v="h2">{pct == null ? '—' : `${nf.format(pct)}%`}</Txt>
    </View>
  );
}

function Cycle({ h, ratings }: { h: Home; ratings: ReturnType<typeof useRatings> }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const { settings } = ratings;
  const commission = h.reward?.pay_mode === 'commission';
  const approved = Number(h.reward?.approved_merchants) || 0, target = commission ? 0 : Number(h.reward?.target) || 0;
  const mine = ratings.summary.data?.find((s) => s.employee_id === h.profile?.id);
  const latest = (ratings.ratings.data ?? []).filter((r) => r.employee_id === h.profile?.id && r.day <= today()).sort((a, b) => b.day.localeCompare(a.day))[0];
  const outcome = !mine ? null : mine.review || mine.pct === mine.pct_to_date ? mine : outcomeFor(mine.pct_to_date ?? null, settings);
  const left = h.cycle ? Math.round((Date.parse(`${h.cycle.ends_on}T00:00:00Z`) - Date.parse(`${h.day}T00:00:00Z`)) / 86400000) : null;
  const rate = () => openPath('/(tabs)/account?tab=ratings');
  return (
    <Card>
      <Head icon="target" tone="blue" title={t('This cycle')} sub={h.cycle ? `${t('Cycle ends')}: ${dateText(h.cycle.ends_on, i18n.language)}` : undefined}
        end={left != null && left >= 0 ? <Tag tone="blue" text={left ? t('{{count}} days left', { count: left }) : t('Last day')} /> : null} />
      <Pressable accessibilityRole="button" onPress={() => openPath('/performance')} style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Ring pct={target ? Math.round((approved / target) * 100) : null} />
        <View style={{ flex: 1, alignItems: 'flex-start', gap: 4 }}>
          <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{t('Target')}</Txt>
          <Txt v="h2">{target ? t('home.ofN', { a: nf.format(approved), b: nf.format(target) }) : nf.format(approved)}</Txt>
          <Txt v="small" color={c.inkMuted}>{t('home.approvedThisCycle')}</Txt>
          {target ? null : <Txt v="xs" color={c.inkMuted}>{t('No target set')}</Txt>}
        </View>
      </Pressable>
      {mine ? <>
        <Figures items={[
          { label: t('Cycle rating so far'), value: mine.pct_to_date == null ? '—' : `${displayPct(mine.pct_to_date, settings.show_over_100).value}%`, onPress: rate },
          { label: t('Latest rating'), value: latest ? `${latest.score} / ${settings.normal_max}` : '—', onPress: rate },
          { label: t('Rated days'), value: nf.format(mine.counted_days), onPress: rate },
        ]} />
        {outcome ? <RatingOutcome outcome={outcome.outcome} amount={outcome.amount} expected={!mine.review} /> : null}
      </> : null}
    </Card>
  );
}

const NAMES: Record<Measure, string> = { joined: 'home.joined', merchants: 'home.merchantsAdded', followups: 'home.followUps', products: 'home.products' };
const monthText = (month: string, lang: string, long?: boolean) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { timeZone: 'UTC', month: long || lang === 'ar' ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}) }).format(new Date(`${month}-15T12:00:00Z`));

/** One column for each month. A tap on a month shows its number and its change above the chart. */
function Months({ stats, day }: { stats: MyStats; day: string }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const lang = i18n.language;
  const known = MEASURES.filter((m) => stats.months.some((x) => x[m] != null));
  const [picked, setPicked] = useState<Measure>('merchants');
  const [month, setMonth] = useState<string | null>(null);
  if (!known.length) return null;
  const by = known.includes(picked) ? picked : known[0];
  const now = day.slice(0, 7);
  const rows = stats.months.filter((x) => x.month <= now).slice(-6);
  const chosen = rows.find((x) => x.month === month) ?? rows[rows.length - 1];
  if (!chosen) return null;
  const value = chosen[by] ?? 0;
  const running = chosen.month === now;
  const before = rows.length < 2 || chosen === rows[0] ? null : running ? stats.previous_same_days[by] ?? null : rows.find((x) => x.month === monthBefore(chosen.month))?.[by] ?? null;
  const pct = before == null ? null : change(value, before);
  const up = pct != null && pct > 0;
  const max = Math.max(1, ...rows.map((x) => x[by] ?? 0));
  const HEIGHT = 120;
  return (
    <Card>
      <Head icon="chart-no-axes-column-increasing" tone="blue" title={t('my.months')} sub={t('my.monthsSub')} />
      <Chips<Measure> value={by} onChange={setPicked} wrap soft items={known.map((m) => ({ key: m, label: t(NAMES[m]) }))} />
      <HRow gap={10} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          <Txt v="xs" color={c.inkMuted}>{monthText(chosen.month, lang, true)}</Txt>
          <Txt v="number">{nf.format(value)}</Txt>
        </View>
        {pct == null || pct === 0 ? null : <View style={{ alignItems: 'flex-end', gap: 2, maxWidth: '58%' }}>
          <Tag tone={up ? 'ok' : 'red'} icon={up ? 'arrow-up' : 'arrow-down'} text={pct === Infinity ? t('home.new') : `${nf.format(Math.abs(pct))}%`} />
          <Txt v="xs" color={c.inkMuted} style={{ textAlign: 'auto' }}>{t(running ? 'my.vsSameDays' : 'my.vsBefore')}</Txt>
        </View>}
      </HRow>
      {rows.length < 2 ? <Txt v="small" color={c.inkMuted}>{t('my.firstMonth')}</Txt> : (
        <View style={{ flexDirection: 'row' }}>
          {rows.map((x) => {
            const n = x[by] ?? 0, on = x === chosen;
            return (
              <Pressable key={x.month} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${monthText(x.month, lang, true)}: ${nf.format(n)}`} onPress={() => setMonth(x.month)} style={{ flex: 1, alignItems: 'center' }}>
                <View style={{ height: HEIGHT + 20, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 1, borderBottomColor: c.line }}>
                  <Txt v="xs" center color={on ? c.ink : c.inkMuted} style={{ fontFamily: on ? font.heavy : font.medium }}>{nf.format(n)}</Txt>
                  <View style={{ width: 24, height: n ? Math.max(4, (n / max) * HEIGHT) : 0, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: c.blue, opacity: on ? 1 : 0.45 }} />
                </View>
                <Txt v="xs" center fit color={on ? c.ink : c.inkMuted} style={{ marginTop: 6, marginHorizontal: -5, fontFamily: on ? font.heavy : font.medium }}>{monthText(x.month, lang)}</Txt>
              </Pressable>
            );
          })}
        </View>
      )}
    </Card>
  );
}

const ORDER: StatusKey[] = ['onboarded', 'initial_approval', 'awaiting_response', 'lead', 'on_hold', 'rejected'];

/** Everything since the first day: the person's own totals, where their merchants stand, and their merchants' products. */
function SinceStart({ h, stats, attendance, ratings }: { h: Home; stats: MyStats | null; attendance: Row[]; ratings: ReturnType<typeof useRatings> }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const [details, setDetails] = useState(false);
  const me = h.profile?.id ?? '';
  const growth = useStaffGrowthBadges(me ? [me] : []).data?.[me];
  const since = stats?.since || h.joinedOn;
  const days = since ? Math.max(1, Math.round((Date.parse(`${h.day}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86400000) + 1) : null;
  const worked = attendance.filter((a) => a.status === 'present').length;
  const scores = (ratings.ratings.data ?? []).filter((r) => r.employee_id === me && r.score != null).map((r) => Number(r.score));
  const average = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const totals = stats?.totals;
  const best = stats?.best_month;
  const tiles = ([
    totals?.merchants != null && ['store', 'brand', 'home.merchantsAdded', nf.format(totals.merchants)],
    totals?.joined != null && ['badge-check', 'ok', 'home.joined', nf.format(totals.joined)],
    totals?.followups != null && ['message-square', 'blue', 'home.followUps', nf.format(totals.followups)],
    totals?.products != null && ['package', 'blue', 'home.products', nf.format(totals.products)],
    worked && ['calendar-check', 'ok', 'my.workingDays', nf.format(worked)],
    average != null && ['award', 'warn', 'my.avgRating', `${nf.format(Math.round(average * 10) / 10)} / ${ratings.settings.normal_max}`],
    best?.merchants && ['trophy', 'warn', 'my.bestMonth', nf.format(best.merchants), monthText(best.month, i18n.language, true)],
  ] as (false | 0 | null | undefined | [string, 'brand' | 'blue' | 'ok' | 'warn', string, string, string?])[]).filter((x) => !!x);
  const states = ORDER.map((key) => ({ key, n: totals?.statuses?.[key] ?? 0 })).filter((x) => x.n > 0);
  const products = stats?.product_details?.merchants.all;
  if (!since && !tiles.length) return null;
  return (
    <Card style={{ gap: 14 }}>
      <Head icon="rocket" tone="warn" title={t('my.start')} sub={growth ? <View style={{ marginTop: 4 }}><LevelStars growth={growth} /></View> : undefined} />
      {days ? <HRow gap={10} style={{ alignItems: 'center', backgroundColor: c.warnSoft, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 10 }}>
        <Txt v="number" color={c.warn} style={{ fontSize: 40, lineHeight: 50 }}>{nf.format(days)}</Txt>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          <Txt v="bodyBold" color={c.warn}>{t('my.daysWithUs')}</Txt>
          {since ? <Txt v="xs" color={c.warn}>{t('my.hired', { date: dateText(since, i18n.language) })}</Txt> : null}
        </View>
      </HRow> : null}
      {rowsOf(tiles, 2).map((row) => (
        <HRow key={row[0][2]} gap={10} style={{ alignItems: 'stretch' }}>
          {row.map(([icon, tone, name, value, sub]) => (
            <View key={name} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.cardAlt, borderRadius: 18, padding: 12 }}>
              <Icon name={icon} size={20} color={tone === 'brand' ? c.brand : tone === 'ok' ? c.ok : tone === 'warn' ? c.warn : c.blue} />
              <View style={{ flex: 1, alignItems: 'flex-start' }}>
                <Txt v="h2" fit>{value}</Txt>
                <Txt v="xs" color={c.inkMuted}>{t(name)}{sub ? ` · ${sub}` : ''}</Txt>
              </View>
            </View>
          ))}
        </HRow>
      ))}
      {states.length ? <View style={{ gap: 10 }}>
        <Txt v="bodyBold">{t('my.statusNow')}</Txt>
        <View style={{ flexDirection: 'row', gap: 2, height: 12, borderRadius: 6, overflow: 'hidden' }}>
          {states.map((x) => <View key={x.key} style={{ flex: x.n, minWidth: 4, backgroundColor: STATUS[x.key].bg }} />)}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 8 }}>
          {states.map((x) => (
            <HRow key={x.key} gap={6}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: STATUS[x.key].bg }} />
              <Txt v="small" color={c.inkMuted}>{t(statusLabel(x.key))}</Txt><Txt v="small" style={{ fontFamily: font.heavy }}>{nf.format(x.n)}</Txt>
            </HRow>
          ))}
        </View>
      </View> : null}
      {products ? <Pressable accessibilityRole="button" onPress={() => setDetails(true)} style={{ gap: 10 }}>
        <HRow gap={6}><Txt v="bodyBold" style={{ flex: 1 }}>{t('my.productsState')}</Txt><Txt v="small" color={c.blue} style={{ fontFamily: font.bold }}>{t('home.details')}</Txt></HRow>
        <Figures items={[
          { label: t('home.published'), value: nf.format(products.published) },
          { label: t('home.underReview'), value: nf.format(products.waiting) },
          { label: t('home.rejected'), value: nf.format(products.rejected) },
        ]} />
      </Pressable> : null}
      <ProductDetailsSheet own name={h.profile?.full_name ?? ''} details={details ? stats?.product_details ?? null : null} onClose={() => setDetails(false)} />
    </Card>
  );
}

export function MyDashboard({ h }: { h: Home }) {
  const me = h.profile?.id ?? '';
  const attendance = useRows('attendance_records', { filter: { column: 'employee_id', values: [me] } }).data ?? [];
  const ratings = useRatings();
  const stats = useMyStats(me, h.day);
  return (
    <>
      <Today h={h} attendance={attendance} />
      <Cycle h={h} ratings={ratings} />
      {stats ? <Months stats={stats} day={h.day} /> : null}
      <SinceStart h={h} stats={stats} attendance={attendance} ratings={ratings} />
    </>
  );
}
