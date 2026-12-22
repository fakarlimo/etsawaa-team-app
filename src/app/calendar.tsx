import { useMemo, useState } from 'react';
import { isWebUrl } from '../ui/webUrl';
import { I18nManager, Linking, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useCommand, useDirectory, useRows } from '../portal/lib/api';
import { dateText, isAdminRole, money, type Row } from '../portal/lib/domain';
import { label } from '../portal/lib/i18n';
import { useSession } from '../state/session';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { Screen } from '../ui/Screen';
import { SwipeTabs } from '../ui/SwipeTabs';
import { Button, Card, Empty, HeaderButton, Icon, Row as HRow, Tag, Txt } from '../ui/primitives';
import { Chips, KV, Note } from '../ui/controls';
import { Picker } from '../ui/Picker';
import { Popup, Sheet } from '../ui/Overlays';
import { AppointmentSheet } from '../features/business/Detail';
import { useAwayToday } from '../features/staff/SuspendedToggle';

const emptyRows: Row[] = [];
const cairoDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(iso));
const cairoTime = (iso: string, lang: string) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }).format(new Date(iso));
type Ev = { id: string; day: string; at?: string; title: string; tone: 'red' | 'blue' | 'ok' | 'violet' | 'warn'; kind: 'appt' | 'meeting' | 'payment'; row: Row };

/** Appointments, meetings and (for admins) upcoming payments: month grid + day agenda, and a list tab. */
export default function CalendarPage() {
  const { t, i18n } = useTranslation();
  const awayToday = useAwayToday();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const admin = isAdminRole(profile?.role);
  const query = useRows('appointments');
  const meetings = useRows('meetings').data ?? emptyRows;
  const business = useRows('business_records').data ?? emptyRows;
  const outcomes = useRows('appointment_outcomes').data ?? emptyRows;
  const obligations = useRows('financial_obligations', { enabled: admin }).data ?? emptyRows;
  const payments = useRows('payments', { enabled: admin }).data ?? emptyRows;
  const people = useDirectory().data ?? emptyRows;
  const mutation = useCommand();
  const [employee, setEmployee] = useState('');
  const [kind, setKind] = useState('');
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [day, setDay] = useState(() => cairoDay(new Date().toISOString()));
  const [selected, setSelected] = useState<Ev | null>(null);
  const [form, setForm] = useState<Row | true | null>(null);
  const [cancel, setCancel] = useState<Row | null>(null);
  const [filters, setFilters] = useState(false);

  const rows = useMemo(() => {
    const businesses = new Map(business.map((b) => [b.id, b.name]));
    const employees = new Map(people.map((p) => [p.id, p.full_name]));
    return (query.data ?? []).filter((a) => (!employee || a.employee_id === employee) && (!kind || a.kind === kind)).map<Row>((a) => ({
    ...a, name: businesses.get(a.business_id) || t('Merchants'), employee: employees.get(a.employee_id) || '—',
    }));
  }, [query.data, employee, kind, business, people, t]);
  const paid = useMemo(() => new Set(payments.map((p) => p.obligation_id)), [payments]);
  const events: Ev[] = useMemo(() => [
    ...rows.filter((a) => a.status !== 'cancelled').map<Ev>((a) => ({ id: a.id, day: cairoDay(a.starts_at), at: a.starts_at, title: `${a.name} · ${t(label(a.kind))}`, tone: a.status === 'resolved' ? 'ok' : a.kind === 'meeting' ? 'blue' : 'red', kind: 'appt', row: a })),
    ...meetings.filter((m) => m.status !== 'cancelled').map<Ev>((m) => ({ id: `meeting:${m.id}`, day: cairoDay(m.starts_at), at: m.starts_at, title: `${m.title} · ${t('Meeting')}`, tone: 'violet', kind: 'meeting', row: m })),
    ...(admin ? obligations.filter((o) => !o.voided && !paid.has(o.id)).map<Ev>((o) => ({ id: `payment:${o.id}`, day: o.due_on, title: `${o.label} · ${money(o.amount, o.currency, i18n.language)}`, tone: 'warn', kind: 'payment', row: o })) : []),
  ], [rows, meetings, obligations, paid, admin, t, i18n.language]);
  const toneColor = { red: c.brand, blue: c.blue, ok: c.ok, violet: '#6D28D9', warn: '#B45309' } as const;
  const byDay = useMemo(() => { const m = new Map<string, Ev[]>(); for (const e of events) m.set(e.day, [...(m.get(e.day) ?? []), e]); return m; }, [events]);

  const y = month.getFullYear(); const mo = month.getMonth();
  const firstDow = new Date(y, mo, 1).getDay(); // Sunday first, like Egypt
  const daysIn = new Date(y, mo + 1, 0).getDate();
  const cells = [...Array(firstDow).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const iso = (d: number) => `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const todayIso = cairoDay(new Date().toISOString());
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'narrow' }).format(new Date(2026, 1, 1 + i)));
  const open = (e: Ev) => { if (e.kind === 'meeting') router.push(`/meetings/${e.row.id}` as Href); else setSelected(e); };
  const agenda = (list: Ev[]) => list.sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? ''))).map((e) => (
    <Pressable key={e.id} onPress={() => open(e)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.card, borderRadius: 18, padding: 12 }}>
      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: toneColor[e.tone] }} />
      <View style={{ flex: 1 }}>
        <Txt v="bodyBold" lines={2}>{e.title}</Txt>
        <Txt v="xs" color={c.inkMuted}>{e.at ? cairoTime(e.at, i18n.language) : t('All day')}{e.kind === 'appt' && admin ? ` · ${e.row.employee}` : ''}</Txt>
      </View>
      <Icon name={I18nManager.isRTL ? 'chevron-left' : 'chevron-right'} size={18} color={c.inkFaint} />
    </Pressable>
  ));

  const calendarTab = (
    <View style={{ gap: 12 }}>
      <Card>
        <HRow style={{ justifyContent: 'space-between' }}>
          <Pressable hitSlop={10} onPress={() => setMonth(new Date(y, mo - 1, 1))}><Icon name={I18nManager.isRTL ? 'chevron-right' : 'chevron-left'} size={22} color={c.ink} /></Pressable>
          <Pressable onPress={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setDay(todayIso); }}>
            <Txt v="h3">{new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric' }).format(month)}</Txt>
          </Pressable>
          <Pressable hitSlop={10} onPress={() => setMonth(new Date(y, mo + 1, 1))}><Icon name={I18nManager.isRTL ? 'chevron-left' : 'chevron-right'} size={22} color={c.ink} /></Pressable>
        </HRow>
        <View style={{ flexDirection: 'row' }}>{weekdays.map((w, i) => <Txt key={i} v="xs" color={c.inkMuted} center style={{ flex: 1 }}>{w}</Txt>)}</View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cells.map((d, i) => {
            if (!d) return <View key={i} style={{ width: `${100 / 7}%`, height: 46 }} />;
            const k = iso(d); const evs = byDay.get(k) ?? []; const sel = k === day; const isToday = k === todayIso;
            return (
              <Pressable key={i} onPress={() => setDay(k)} style={{ width: `${100 / 7}%`, height: 46, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? c.hero : 'transparent', borderWidth: isToday && !sel ? 1.5 : 0, borderColor: c.brand }}>
                  <Txt v="small" color={sel ? '#fff' : c.ink} style={{ fontFamily: sel || isToday ? font.heavy : font.medium }}>{d.toLocaleString(i18n.language === 'ar' ? 'ar-EG' : 'en')}</Txt>
                </View>
                <View style={{ flexDirection: 'row', gap: 2, height: 5, marginTop: 1 }}>{evs.slice(0, 3).map((e) => <View key={e.id} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: toneColor[e.tone] }} />)}</View>
              </Pressable>
            );
          })}
        </View>
      </Card>
      <Txt v="h3">{dateText(day, i18n.language)}</Txt>
      {agenda([...(byDay.get(day) ?? [])])}
      {!(byDay.get(day) ?? []).length ? <Empty icon="calendar" title={t('Nothing on this day')} /> : null}
    </View>
  );
  const upcoming = events.filter((e) => e.kind === 'appt').sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const listTab = <View style={{ gap: 10 }}>{agenda(upcoming)}{!upcoming.length ? <Empty icon="calendar" title={t('No records yet')} /> : null}</View>;

  const s = selected?.row;
  const outcome = s ? outcomes.find((o) => o.appointment_id === s.id) : undefined;
  return (
    <Screen title={t('Calendar')} loading={query.isLoading}
      actions={<><HeaderButton icon="sliders-horizontal" label={t('merchants.filters')} dot={!!(employee || kind)} onPress={() => setFilters(true)} /><HeaderButton icon="plus" label={t('Schedule appointment')} onPress={() => setForm(true)} /></>}>
      <Note icon="clock">{t('Saved dates use Cairo time.')}</Note>
      <SwipeTabs items={[{ key: 'cal', label: t('Calendar'), render: () => calendarTab }, { key: 'list', label: t('List'), render: () => listTab }]} />
      <Sheet visible={filters} onClose={() => setFilters(false)} title={t('merchants.filters')} footer={<Button title={t('Done')} style={{ flex: 1 }} onPress={() => setFilters(false)} />}>
        <Chips bleed={false} value={kind || 'all'} onChange={(k) => setKind(k === 'all' ? '' : k)} items={[{ key: 'all', label: t('All') }, { key: 'call', label: t('Call') }, { key: 'meeting', label: t('Meeting') }]} />
        {profile?.role !== 'employee' ? <Picker label={t('Employee')} value={employee} onChange={setEmployee} options={[{ value: '', label: t('All') }, ...people.filter((p) => !awayToday(p) || p.id === employee).map((p) => ({ value: p.id, label: p.full_name }))]} /> : null}
      </Sheet>
      <Sheet visible={!!selected} onClose={() => setSelected(null)} title={t(selected?.kind === 'payment' ? 'Upcoming payments' : 'Appointments')}>
        {s && selected?.kind === 'payment' ? <KV rows={[[t('Name'), s.label], [t('Amount'), money(s.amount, s.currency, i18n.language)], [t('Due date'), dateText(s.due_on, i18n.language)]]} /> : null}
        {s && selected?.kind === 'appt' ? <>
          <Pressable onPress={() => { setSelected(null); router.push(`/merchants/${s.business_id}` as Href); }}><Txt v="h2" color={c.blue}>{s.name}</Txt></Pressable>
          <KV rows={[
            [t('Type'), t(label(s.kind))], [t('Starts at'), dateText(s.starts_at, i18n.language, true)], [t('Duration (minutes)'), String(s.duration_minutes)],
            [t('Employee'), s.employee], [t('Status'), <Tag key="s" text={t(label(s.status))} />], [t('Notes'), s.notes || '—'],
            [t('Outcome'), t(outcome?.outcome === 'contacted' ? 'Successfully contacted' : outcome?.outcome === 'no_answer' ? 'Contacted — no answer' : outcome ? 'I did not contact the merchant' : '—')],
          ]} />
          {s.meeting_url && isWebUrl(s.meeting_url) ? <Button kind="soft" icon="external-link" title={t('Meeting URL')} onPress={() => void Linking.openURL(s.meeting_url)} /> : null}
          {s.status === 'scheduled' && (admin || s.employee_id === profile?.id) ? (
            <HRow><Button kind="soft" title={t('Reschedule')} style={{ flex: 1 }} onPress={() => { setForm(s); setSelected(null); }} /><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => { setCancel(s); setSelected(null); }} /></HRow>
          ) : null}
        </> : null}
      </Sheet>
      <AppointmentSheet visible={!!form} record={form === true ? undefined : form ?? undefined} businessId={form && form !== true ? form.business_id : undefined} onClose={() => setForm(null)} />
      <Popup visible={!!cancel} onClose={() => setCancel(null)}>
        <Txt v="h2">{t('Cancel')}</Txt>
        <Txt v="body" color={c.inkMuted}>{cancel?.name}</Txt>
        <HRow><Button kind="ghost" title={t('Back')} style={{ flex: 1 }} onPress={() => setCancel(null)} /><Button title={t('Cancel')} style={{ flex: 1 }} onPress={() => { mutation.mutate({ action: 'cancel_appointment', payload: { id: cancel!.id } }); setCancel(null); }} /></HRow>
      </Popup>
    </Screen>
  );
}
