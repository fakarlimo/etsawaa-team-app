import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, useCommand, useRows } from '../../portal/lib/api';
import { dateText, isAdminRole, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { employeeStatusOptions } from '../../portal/lib/workspace';
import { hasLinkedStore, requireLinkedStore, storeChoicePayload, type StoreChoice } from '../../portal/lib/site-stores';
import { statusLabel } from '../../portal/lib/status-labels';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Popup } from '../../ui/Overlays';
import { Button, Icon, IconBox, Row as HRow, Txt } from '../../ui/primitives';
import { Field, KV, Note } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { StorePicker } from '../business/BusinessForm';
import { toast } from '../../ui/Overlays';
import { ScrollView } from 'react-native';

const SITE_ORIGIN = 'https://etsawaa.com';
const needsSiteLink = (p?: Row | null) => !!p && (p.role === 'employee' || p.role === 'team_leader') && !p.site_user_id;

/** Both locked windows from the website: the appointment outcome, then linking the shopping-site account. */
export function Gates() {
  return <><OutcomeGate /><SiteLinkGate /></>;
}

function OutcomeGate() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const isAdmin = profile?.role === 'administrator';
  const statusRules = useRows('status_filter_visibility').data ?? [];
  const statuses = employeeStatusOptions('merchant', statusRules, isAdminRole(profile?.role));
  const appointments = useRows('appointments', { enabled: !!profile && !isAdmin, columns: 'id,employee_id,status,starts_at,meeting_id,duration_minutes,business_id,kind', filter: { column: 'employee_id', values: [profile?.id ?? ''] } }).data ?? [];
  const linked = appointments.filter((a) => a.status === 'scheduled' && a.meeting_id).map((a) => a.meeting_id);
  const meetingQuery = useRows('meetings', { enabled: !!linked.length, columns: 'id,status', filter: { column: 'id', values: linked } });
  const meetings = meetingQuery.data ?? [];
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(id); }, []);
  const due = appointments.filter((a) => a.employee_id === profile?.id && a.status === 'scheduled' && Date.parse(a.starts_at) <= now && (() => {
    if (!a.meeting_id) return true;
    if (meetingQuery.isLoading) return false;
    const m = meetings.find((x) => x.id === a.meeting_id);
    if (!m || ['ended', 'cancelled'].includes(m.status)) return true;
    return now > Date.parse(a.starts_at) + Number(a.duration_minutes || 30) * 60000 + 15 * 60000;
  })()).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const business = useRows('business_records', { enabled: !!due[0]?.business_id, filter: { column: 'id', values: [due[0]?.business_id] } }).data ?? [];
  const contacts = useRows('contact_numbers', { columns: 'id,business_id,number', enabled: !!due[0]?.business_id, filter: { column: 'business_id', values: [due[0]?.business_id] } }).data ?? [];
  const mutation = useCommand();
  const appt = due[0];
  const merchant = business.find((b) => b.id === appt?.business_id);
  const [v, setV] = useState<Row>({});
  const [store, setStore] = useState<StoreChoice>(undefined);
  const [error, setError] = useState('');
  useEffect(() => { setV({}); setStore(undefined); setError(''); }, [appt?.id]);
  if (!appt || !merchant || isAdmin) return null;
  const contacted = v.outcome === 'contacted';
  const submit = async () => {
    setError('');
    if (!v.outcome) return setError(t('{{field}} is required.', { field: t('Outcome') }));
    const status = contacted ? v.status || null : null;
    if (contacted && status && status !== merchant.status && !String(v.comment ?? '').trim()) return setError(t('{{field}} is required.', { field: t('Comment') }));
    if (status === 'rejected' && !String(v.rejection_reason ?? '').trim()) return setError(t('{{field}} is required.', { field: t('Rejection reason') }));
    try {
      const chosen = status === 'onboarded' ? store : undefined;
      requireLinkedStore(status, chosen, merchant);
      await mutation.mutateAsync({ action: 'resolve_appointment', payload: { ...v, id: appt.id, status, ...(status === 'onboarded' ? storeChoicePayload(chosen) : {}) } });
    } catch (e) { setError(errorText(e)); }
  };
  return (
    <Popup visible locked>
      <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
        <HRow gap={10}><IconBox name="phone-call" tone="warn" /><View style={{ flex: 1 }}><Txt v="h2">{t('Outcome required')}</Txt><Txt v="xs" color={c.inkMuted}>1 / {due.length} · {t('Appointments requiring a response')}</Txt></View></HRow>
        <Txt v="h3">{merchant.name}</Txt>
        <KV rows={[[t('Type'), t(label(appt.kind))], [t('Starts at'), dateText(appt.starts_at, i18n.language, true)], [t('Contact name'), merchant.contact_name || '—']]} />
        {contacts.filter((x) => x.business_id === merchant.id).map((n) => (
          <HRow key={n.id}>
            <Pressable onPress={() => void Linking.openURL(`tel:${n.number}`)} style={{ flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center' }}><Icon name="phone" size={18} color={c.ok} /><Txt v="bodyBold" style={{ writingDirection: 'ltr' }}>{n.number}</Txt></Pressable>
            <Button small kind="ghost" icon="copy" title={t('Copy')} onPress={() => { void Clipboard.setStringAsync(n.number); toast(t('Copied')); }} />
          </HRow>
        ))}
        <Picker label={t('Outcome')} required value={v.outcome ?? ''} onChange={(x) => setV((o) => ({ ...o, outcome: x }))}
          options={[{ value: 'not_contacted', label: t('I did not contact the merchant') }, { value: 'no_answer', label: t('Contacted — no answer') }, { value: 'contacted', label: t('Successfully contacted') }]} />
        <Field label={t('Notes')} multiline value={v.notes ?? ''} onChangeText={(x) => setV((o) => ({ ...o, notes: x }))} />
        {contacted ? <Picker label={t('Change status')} value={v.status ?? ''} onChange={(x) => setV((o) => ({ ...o, status: x }))} options={statuses.map((s) => ({ value: s, label: t(statusLabel('merchant', s, statusRules)) }))} placeholder={t('Select')} /> : null}
        {contacted && v.status && v.status !== merchant.status ? <Field label={t('Comment')} required multiline value={v.comment ?? ''} onChangeText={(x) => setV((o) => ({ ...o, comment: x }))} /> : null}
        {contacted && v.status === 'onboarded' ? <StorePicker record={merchant} value={store} onChange={setStore} editable={!hasLinkedStore(merchant)} joining={merchant.status !== 'onboarded'} /> : null}
        {contacted && v.status === 'rejected' ? <Field label={t('Rejection reason')} required multiline value={v.rejection_reason ?? ''} onChangeText={(x) => setV((o) => ({ ...o, rejection_reason: x }))} /> : null}
        {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
        <Button title={t('Save outcome & continue')} disabled={mutation.isPending} onPress={() => void submit()} />
      </ScrollView>
    </Popup>
  );
}

function SiteLinkGate() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const loadHug = useSession((s) => s.loadHug);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const show = needsSiteLink(profile);
  // Coming back from the browser re-reads the profile, so the window closes by itself.
  useEffect(() => {
    if (!show || !opened) return;
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void loadHug(); });
    return () => sub.remove();
  }, [show, opened, loadHug]);
  if (!show) return null;
  const start = async () => {
    setBusy(true); setError('');
    try {
      const { code } = await rpc<{ code: string }>('start_site_link', {});
      await Linking.openURL(`${SITE_ORIGIN}/${i18n.language === 'en' ? 'en' : 'ar'}/staff-link?code=${encodeURIComponent(code)}`);
      setOpened(true);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Popup visible locked>
      <View style={{ alignItems: 'center' }}><IconBox name="link-2" size={56} /></View>
      <Txt v="h2" center>{t('Link your Etsawaa account')}</Txt>
      <Txt v="body" color={c.inkMuted}>{t('To record the stores you bring to the site under your name, link your account on the Etsawaa shopping site. You do this once.')}</Txt>
      {['gates.step1', 'Sign in there with your own account, then press Confirm link.', 'gates.step3'].map((s, i) => (
        <HRow key={s} gap={8} style={{ alignItems: 'flex-start' }}><Txt v="bodyBold" color={c.brand}>{i + 1}.</Txt><Txt v="small" style={{ flex: 1 }}>{t(s)}</Txt></HRow>
      ))}
      {error ? <Note icon="circle-alert" tone="red">{t(error)}</Note> : null}
      <Button icon="external-link" title={t(opened ? 'Open the link page again' : 'Link my account now')} disabled={busy} onPress={() => void start()} />
      {opened ? <Button kind="soft" icon="refresh-cw" title={t('I confirmed, check again')} onPress={() => void loadHug()} /> : null}
    </Popup>
  );
}
