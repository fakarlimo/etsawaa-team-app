import { useTeamLabel } from '../../portal/lib/team-names';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { randomUUID } from 'expo-crypto';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, serverCommand, supabase, useCommand, useRows, usePrimaryAdmin } from '../../portal/lib/api';
import { dateText, isAdminRole, money, normalizePhone, staffPhone, localPhone, today, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { uploadFile } from '../../portal/lib/media-store';
import { detectProvider, payoutName, payoutProviders, validatePayout, walletPhone, type PayoutMethod } from '../../portal/lib/payout';
import { displayPct, outcomeFor, ratingDays, scoreTone, type RatingSettings } from '../../portal/lib/ratings';
import { trainingOn, type TrainingPeriod } from '../../portal/lib/training';
import { notificationEnabled } from '../../portal/lib/staff-batch';
import { useStaffCommand, useStaffGrowth, useStaffGrowthBadges, type StaffGrowthBadge } from '../../portal/features/staff/StaffGrowthApi';
import { useRatings } from '../../portal/features/ratings/useRatings';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, Card, Empty, Icon, IconBox, Progress, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { KV, Note } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { Popup, toast } from '../../ui/Overlays';
import { FormSheet } from '../../ui/RecordForm';
import { EmailChallenge, MfaFlow, RecoveryQuestionForm } from '../auth/MfaFlow';

/* ---------- level and stars ---------- */
export function localizedStars(value: string, lang: string) {
  const neg = value.startsWith('-');
  const [whole, fraction] = (neg ? value.slice(1) : value).split('.');
  const integer = (neg ? '−' : '') + new Intl.NumberFormat(lang).format(Number(whole || '0'));
  const trimmed = fraction?.replace(/0+$/, '');
  if (!trimmed) return integer;
  const dec = new Intl.NumberFormat(lang).formatToParts(1.1).find((p) => p.type === 'decimal')?.value || '.';
  const digits = new Intl.NumberFormat(lang, { useGrouping: false });
  return integer + dec + Array.from(trimmed, (d) => digits.format(Number(d))).join('');
}
export function LevelBadge({ level }: { level?: number | null }) {
  const { t, i18n } = useTranslation();
  if (!level) return null;
  return <Tag icon="shield" tone="blue" text={t('Level {{number}}', { number: new Intl.NumberFormat(i18n.language).format(level) })} />;
}
export function LevelStars({ growth, onPhoto }: { growth?: StaffGrowthBadge | null; onPhoto?: boolean }) {
  const { i18n } = useTranslation();
  const { c } = useTheme();
  if (!growth) return null;
  const total = growth.stars === null ? null : Number(growth.stars);
  const color = onPhoto ? '#FFD34D' : '#F5B301';
  return (
    <HRow gap={6}>
      <LevelBadge level={growth.level} />
      {total !== null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, minHeight: 24, backgroundColor: onPhoto ? 'rgba(255,255,255,0.22)' : c.warnSoft }}>
          <Icon name="star" size={14} color={total > 0 ? color : onPhoto ? 'rgba(255,255,255,0.75)' : c.warn} />
          <Text style={{ fontFamily: font.bold, fontSize: 12, lineHeight: 16, includeFontPadding: false, color: onPhoto ? '#fff' : c.warn }}>{localizedStars(String(growth.stars), i18n.language)}</Text>
        </View>
      ) : null}
    </HRow>
  );
}
export function Stars({ value, signed }: { value: string | null; signed?: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  if (value === null) return <Txt v="xs" color={c.inkMuted}>{t('Not rated')}</Txt>;
  const neg = value.startsWith('-');
  return <HRow gap={3}><Txt v="small" color={neg ? c.brand : '#B45309'} style={{ fontFamily: font.bold }}>{(signed && !neg ? '+' : '') + localizedStars(value, i18n.language)}</Txt><Icon name="star" size={14} color={neg ? c.brand : '#F5B301'} /></HRow>;
}
export function StaffGrowthDetails({ profileId, canManage }: { profileId: string; canManage?: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const q = useStaffGrowth(profileId);
  const mutation = useStaffCommand();
  const [edit, setEdit] = useState(false);
  if (q.isPending) return <Empty icon="loader" title={t('Loading…')} />;
  if (q.isError || !q.data) return <Button kind="soft" title={t('Retry')} onPress={() => void q.refetch()} />;
  const g = q.data;
  const range = (s: string, e: string) => t('{{start}} to {{end}}', { start: dateText(s, i18n.language), end: dateText(e, i18n.language) });
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <HRow style={{ justifyContent: 'space-between' }}><Txt v="h3">{t('Level')}</Txt><LevelBadge level={g.level} /></HRow>
        <Txt v="small" color={c.inkMuted}>{t(g.level === null ? 'A level appears when the employee has a salary.' : 'The level goes up after each full year of paid service.')}</Txt>
        {canManage && g.level !== null ? <Button kind="soft" title={t('Save level')} onPress={() => setEdit(true)} /> : null}
      </Card>
      {g.cycles ? <>
        <Card>
          <Txt v="h3">{t('Average stars by pay cycle')}</Txt>
          {g.cycles.length ? g.cycles.map((cy) => <HRow key={cy.starts_on} style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><Txt v="small" style={{ fontFamily: font.bold }}>{range(cy.starts_on, cy.ends_on)}</Txt><Txt v="xs" color={c.inkMuted}>{t('Days with stars: {{number}}', { number: new Intl.NumberFormat(i18n.language).format(cy.rated_days) })}</Txt></View><Stars value={cy.average} /></HRow>)
            : <Txt v="small" color={c.inkMuted}>{t('No stars yet.')}</Txt>}
        </Card>
        <Card>
          <Txt v="h3">{t('Stars by service year')}</Txt>
          {(g.service_years ?? []).length ? (g.service_years ?? []).map((y) => <HRow key={y.service_year} style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><Txt v="small" style={{ fontFamily: font.bold }}>{t('Service year {{number}}', { number: new Intl.NumberFormat(i18n.language).format(y.service_year) })}</Txt><Txt v="xs" color={c.inkMuted}>{range(y.year_started_on, y.ends_on)}</Txt></View><Stars value={y.total} /></HRow>)
            : <Txt v="small" color={c.inkMuted}>{t('The total appears when a service year ends.')}</Txt>}
        </Card>
      </> : null}
      <FormSheet visible={edit} onClose={() => setEdit(false)} title="Level" submitLabel="Save level" initial={{ level: g.level }} fields={[{ name: 'level', label: 'Level', type: 'number', required: true }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'set_level', payload: { profile_id: profileId, level: Number(v.level), previous_level: g.level }, key: randomUUID() }); setEdit(false); }} />
    </View>
  );
}

/* ---------- payout methods ---------- */
export function useHasPay() {
  const profile = useSession((s) => s.profile);
  const primary = usePrimaryAdmin();
  const staff = useRows('employees', { enabled: isAdminRole(profile?.role) }).data ?? [];
  return !!profile && (!isAdminRole(profile.role) || (profile.id !== primary && staff.some((e) => e.id === profile.id)));
}
export const usePayoutMethods = (profileId?: string) => useQuery({ queryKey: ['payout-methods', profileId], queryFn: () => rpc<PayoutMethod[]>('payout_methods_for', { p_profile: profileId }), enabled: !!profileId });
export function MethodCard({ method, actions, copy }: { method: PayoutMethod; actions?: ReactNode; copy?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <Card style={{ borderWidth: 1.5, borderColor: method.slot === 'primary' ? c.brand : c.line }}>
      <HRow style={{ justifyContent: 'space-between' }}>
        <HRow gap={8}><IconBox name={method.kind === 'wallet' ? 'wallet' : 'arrow-left-right'} size={36} /><Txt v="bodyBold">{t(payoutName(method))}</Txt></HRow>
        <Tag text={t(method.slot === 'primary' ? 'Primary method' : 'Backup method')} tone={method.slot === 'primary' ? 'red' : 'gray'} />
      </HRow>
      <HRow><Txt v="h3" style={{ flex: 1, writingDirection: 'ltr' }}>{method.account}</Txt>
        {copy ? <Pressable hitSlop={8} onPress={() => { void Clipboard.setStringAsync(method.account); toast(t('Copied')); }}><Icon name="copy" size={18} color={c.blue} /></Pressable> : null}</HRow>
      <Txt v="small" color={c.inkMuted}>{method.holder_name}</Txt>
      {actions}
    </Card>
  );
}
export function PayoutMethods({ profileId, readOnly }: { profileId: string; readOnly?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = usePayoutMethods(profileId);
  const cache = useQueryClient();
  const [editing, setEditing] = useState<PayoutMethod | null>(null);
  const [del, setDel] = useState<PayoutMethod | null>(null);
  const [busy, setBusy] = useState(false);
  const methods = q.data ?? [];
  const change = async (name: string, args: Row) => { setBusy(true); try { await rpc(name, args); await cache.invalidateQueries(); toast(t('Saved successfully')); } catch (e) { toast(errorText(e)); } finally { setBusy(false); } };
  const add = (slot: 'primary' | 'backup') => setEditing({ slot, kind: 'wallet', provider: null, account: '', holder_name: '' } as PayoutMethod);
  if (q.isPending) return <Empty icon="loader" title={t('Loading…')} />;
  return (
    <View style={{ gap: 10 }}>
      {!methods.length ? (readOnly ? <Txt v="small" color={c.inkMuted}>{t('No payout method added')}</Txt> : (
        <Card style={{ alignItems: 'center' }}>
          <IconBox name="wallet" size={56} />
          <Txt v="h3" center>{t('Add your salary payout method')}</Txt>
          <Button icon="plus" title={t('Add method')} onPress={() => add('primary')} />
        </Card>
      )) : methods.map((m) => (
        <MethodCard key={m.slot} method={m} copy={readOnly} actions={!readOnly ? <HRow>
          <Button small kind="soft" title={t('Edit')} disabled={busy} onPress={() => setEditing(m)} />
          {m.slot === 'backup' ? <Button small kind="soft" title={t('Make primary')} disabled={busy} onPress={() => void change('make_payout_primary', { p_slot: m.slot })} /> : null}
          <Button small kind="ghost" icon="trash" title={t('Delete')} disabled={busy} onPress={() => setDel(m)} />
        </HRow> : undefined} />
      ))}
      {!readOnly && methods.length === 1 ? <Button kind="ghost" icon="plus" title={t('Add a backup method')} onPress={() => add('backup')} /> : null}
      {editing ? <MethodEditor initial={editing} onClose={() => setEditing(null)} /> : null}
      <Popup visible={!!del} onClose={() => setDel(null)}>
        <Txt v="h2">{t('Delete')}</Txt>
        <Txt v="body">{del ? `${t(payoutName(del))} · ${del.account}` : ''}</Txt>
        <HRow><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDel(null)} /><Button title={t('Delete')} style={{ flex: 1 }} onPress={() => { const d = del!; setDel(null); void change('delete_payout_method', { p_slot: d.slot }); }} /></HRow>
      </Popup>
    </View>
  );
}
function MethodEditor({ initial, onClose }: { initial: PayoutMethod; onClose: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const cache = useQueryClient();
  const [v, setV] = useState<PayoutMethod>(initial);
  const found = v.kind === 'wallet' && walletPhone(v.account).length >= 3 ? detectProvider(v.account) : undefined;
  return (
    <FormSheet visible onClose={onClose} title={initial.id ? 'Edit payout method' : 'Add method'} fields={[]}
      onSubmit={async () => { const m = validatePayout(v); await rpc('save_payout_method', { p: m }); await cache.invalidateQueries(); toast(t('Saved successfully')); onClose(); }}>
      <HRow>{(['wallet', 'instapay'] as const).map((k) => <Button key={k} kind={v.kind === k ? 'primary' : 'soft'} title={t(k === 'wallet' ? 'Electronic wallet' : 'InstaPay')} style={{ flex: 1 }} onPress={() => setV({ ...v, kind: k, provider: null })} />)}</HRow>
      <PayoutField label={t(v.kind === 'wallet' ? 'Mobile number' : 'InstaPay address or phone number')} value={v.account} onChange={(x) => setV({ ...v, account: x })} ltr />
      {found !== undefined ? <Txt v="small" color={found ? c.ok : c.inkMuted}>{found ? t('Detected wallet {{name}}', { name: t(payoutProviders[found]) }) : t('Enter a number starting with 010, 011, 012 or 015')}</Txt> : null}
      <PayoutField label={t('Account holder name')} value={v.holder_name} onChange={(x) => setV({ ...v, holder_name: x })} />
      <Note icon="info" tone="warn">{t('Check these details carefully. Transfers go directly to this account. Every change notifies the administration.')}</Note>
    </FormSheet>
  );
}
import { Field } from '../../ui/controls';
const PayoutField = ({ label, value, onChange, ltr }: { label: string; value: string; onChange: (v: string) => void; ltr?: boolean }) =>
  <Field label={label} value={value} onChangeText={onChange} keyboardType={ltr ? 'phone-pad' : 'default'} autoCapitalize="none" style={ltr ? { textAlign: 'left' } : undefined} />;

/* ---------- personal details ---------- */
/** Empty details are left out, not shown as a dash. */
const filled = (rows: [string, unknown][]) => rows.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== '—').map(([k, v]) => [k, String(v)] as [string, string]);
export function ProfileDetails({ person, own, onSaved }: { person: Row; own: boolean; onSaved: () => Promise<unknown> }) {
  const { t, i18n } = useTranslation();
  const teamLabel = useTeamLabel();
  const mutation = useCommand();
  const [edit, setEdit] = useState(false);
  const date = (v?: string | null) => (v ? dateText(v, i18n.language) : '');
  const growth = useStaffGrowthBadges(person.id && person.role !== 'administrator' ? [person.id] : []).data?.[person.id];
  const training = useTrainingText(person.joined_on ? person.id : '');
  const contact = filled([[t('Email'), person.email], [t('Phone'), localPhone(person.phone)]]);
  return (
    <View style={{ gap: 12 }}>
      {own ? <Button kind="soft" icon="pencil" title={t('Edit')} onPress={() => setEdit(true)} /> : null}
      <Card><Txt v="h3">{t('Basic information')}</Txt><KV rows={filled([[t('Full name'), person.full_name], [t('ID number'), person.staff_number], [t('Date of birth'), date(person.birth_date)]])} /></Card>
      <Card><Txt v="h3">{t('Work')}</Txt><KV rows={filled([[t('Job title'), person.job_title ? t(person.job_title) : ''], [t('Permission'), person.role ? t(label(person.role)) : ''], [t('Team'), teamLabel(person.team)], [t('Level'), growth?.level ? new Intl.NumberFormat(i18n.language).format(growth.level) : ''], [t('Hiring date'), date(person.joined_on)], [t('Training'), training]])} /></Card>
      {contact.length ? <Card><Txt v="h3">{t('Contact information')}</Txt><KV rows={contact} /></Card> : null}
      <FormSheet visible={edit} onClose={() => setEdit(false)} title="Edit personal details" initial={{ full_name: person.full_name, birth_date: person.birth_date || '', phone: localPhone(person.phone) }}
        fields={[{ name: 'full_name', label: 'Full name', required: true }, { name: 'birth_date', label: 'Date of birth', type: 'date' }, { name: 'phone', label: 'Phone number for WhatsApp and SMS', type: 'tel', help: 'Write the number without the country code.' }]}
        onSubmit={async (v) => {
          if (v.birth_date && v.birth_date > today()) throw new Error('INVALID_INPUT');
          await mutation.mutateAsync({ action: 'save_profile', payload: { full_name: v.full_name, birth_date: v.birth_date, phone: staffPhone(v.phone ?? '') } });
          await onSaved(); setEdit(false);
        }} />
    </View>
  );
}
/** The person's current, last or next training in words; empty when there is none. */
function useTrainingText(employeeId: string) {
  const { t, i18n } = useTranslation();
  const h = useRows('employee_training_periods', { enabled: !!employeeId, filter: { column: 'employee_id', values: [employeeId] } });
  const list = (h.data ?? []) as TrainingPeriod[];
  const d = (v: string) => dateText(v, i18n.language);
  const day = today();
  const active = trainingOn(list, employeeId, day);
  if (!employeeId || h.isPending) return '';
  if (active) return t(active.paid ? 'Paid training until {{date}}' : 'Unpaid training until {{date}}', { date: d(active.ends_on) });
  const latest = list.filter((p) => !p.cancelled_at && p.ends_on < day).sort((a, b) => b.ends_on.localeCompare(a.ends_on))[0];
  if (latest) return t('Training ended on {{date}}', { date: d(latest.ends_on) });
  const up = list.find((p) => !p.cancelled_at && p.starts_on > day);
  return up ? t('Training starts on {{date}}', { date: d(up.starts_on) }) : '';
}
export function TrainingBadge({ employeeId }: { employeeId?: string }) {
  const { t } = useTranslation();
  const profile = useSession((s) => s.profile);
  const q = useQuery({ queryKey: ['staff-in-training', profile?.id], queryFn: () => rpc<string[]>('staff_in_training', {}), enabled: !!profile && !!employeeId, staleTime: 60000 });
  return employeeId && q.data?.includes(employeeId) ? <Tag icon="graduation-cap" tone="warn" text={t('In training')} /> : null;
}

/* ---------- security ---------- */
export function SecurityPanel() {
  const { t, i18n } = useTranslation();
  const profile = useSession((s) => s.profile);
  const cache = useQueryClient();
  const [pw, setPw] = useState(false);
  const [mail, setMail] = useState(false);
  const [mode, setMode] = useState<'' | 'authenticator' | 'question' | 'setup' | 'answer'>('');
  const admin = isAdminRole(profile?.role);
  const status = useQuery({ queryKey: ['mfa-status', profile?.id], enabled: admin, queryFn: () => serverCommand<Row>('mfa_status', {}) });
  return (
    <View style={{ gap: 12 }}>
      <Card><Txt v="h3">{t('Change password')}</Txt><Button kind="soft" icon="key-round" title={t('Change password')} onPress={() => setPw(true)} /></Card>
      <Card><Txt v="h3">{t('Change email')}</Txt><Button kind="soft" icon="mail" title={t('Change email')} onPress={() => setMail(true)} /></Card>
      {admin ? (
        <Card>
          <Txt v="h3">{t('Two-factor authentication')}</Txt>
          <Txt v="small">{status.data?.active_since ? t('Authenticator active since {{date}}', { date: dateText(status.data.active_since, i18n.language, true) }) : t('Set up authenticator')}</Txt>
          {mode === '' ? <HRow><Button small kind="soft" title={t('Change authenticator app')} style={{ flex: 1 }} onPress={() => setMode('authenticator')} /><Button small kind="soft" title={t('Change recovery question')} style={{ flex: 1 }} onPress={() => setMode('question')} /></HRow> : null}
          {mode === 'authenticator' || mode === 'question' ? <EmailChallenge key={mode} purpose={mode} onCancel={() => setMode('')} onDone={() => setMode(mode === 'question' ? 'answer' : 'setup')} /> : null}
          {mode === 'setup' ? <MfaFlow forceSetup showSignOut={false} onDone={async () => { setMode(''); await status.refetch(); }} /> : null}
          {mode === 'answer' ? <RecoveryQuestionForm onSaved={async () => { setMode(''); await cache.invalidateQueries({ queryKey: ['security-status'] }); await status.refetch(); }} /> : null}
        </Card>
      ) : null}
      <FormSheet visible={pw} onClose={() => setPw(false)} title="Change password" submitLabel="Change password" fields={[{ name: 'password', label: 'New password', type: 'password', required: true, help: 'At least 6 characters' }]}
        onSubmit={async (v) => { if (String(v.password).length < 6) throw new Error('INVALID_INPUT'); const { error } = await supabase.auth.updateUser({ password: v.password }); if (error) throw error; toast(t('Saved successfully')); setPw(false); }} />
      <FormSheet visible={mail} onClose={() => setMail(false)} title="Change email" submitLabel="Change email" fields={[{ name: 'email', label: 'New email', type: 'email', required: true }]}
        onSubmit={async (v) => { const { error } = await supabase.auth.updateUser({ email: v.email }); if (error) throw error; toast(t('Saved successfully')); setMail(false); }} />
    </View>
  );
}

/* ---------- identity documents ---------- */
export function IdentityDocuments() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const docs = useRows('identity_documents').data ?? [];
  const cache = useQueryClient();
  const mutation = useCommand();
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState('');
  const mine = docs.filter((d) => d.employee_id === profile?.id);
  const upload = async (side: string) => {
    if (!profile) return;
    const r = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], copyToCacheDirectory: true });
    if (r.canceled) return;
    const f = r.assets[0];
    const type = f.mimeType ?? '';
    if ((f.size ?? 0) > 10485760 || !['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(type)) { toast(t('Please complete the required fields.')); return; }
    setBusy(true);
    try {
      const path = `${profile.id}/${side}/${randomUUID()}.${type === 'application/pdf' ? 'pdf' : type.split('/')[1]}`;
      await uploadFile('identity', path, f.uri, type);
      await serverCommand('register_identity', { side, object_path: path });
      await cache.invalidateQueries(); toast(t('Saved successfully'));
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      <Note icon="lock">{t('Only you and authorized administrators can access these documents.')}</Note>
      {['front', 'back'].map((side) => {
        const doc = mine.find((d) => d.side === side);
        return (
          <Card key={side}>
            <HRow style={{ justifyContent: 'space-between' }}><Txt v="h3">{t(side === 'front' ? 'Front' : 'Back side')}</Txt><Icon name="file-check" size={22} color={doc ? c.ok : c.inkFaint} /></HRow>
            {doc ? <>
              <Txt v="small">{t(doc.unlocked ? 'Replacement allowed' : 'Locked')} · {dateText(doc.created_at, i18n.language)}</Txt>
              <Button small kind="soft" icon="external-link" title={t('View document')} onPress={async () => { try { const d = await serverCommand<Row>('signed_document', { id: doc.id }); await Linking.openURL(d.url); } catch (e) { toast(errorText(e)); } }} />
              {!doc.unlocked ? <Button small kind="ghost" title={t('Request replacement')} onPress={() => setReplace(side)} /> : null}
            </> : null}
            {!doc || doc.unlocked ? <Button small icon="upload" title={t('Upload document')} disabled={busy} onPress={() => void upload(side)} /> : null}
          </Card>
        );
      })}
      <Txt v="xs" color={c.inkMuted}>{t('Signed document links expire after one minute.')}</Txt>
      <FormSheet visible={!!replace} onClose={() => setReplace('')} title="Request replacement" fields={[{ name: 'reason', label: 'Reason', type: 'textarea', required: true }]}
        onSubmit={async (v) => { await mutation.mutateAsync({ action: 'request_document_change', payload: { side: replace, ...v } }); setReplace(''); }} />
    </View>
  );
}

/* ---------- notification preferences (admins) ---------- */

export function NotificationPreferences({ userId, events, channels }: { userId: string; events: [string, 'employee' | 'admin'][]; channels: readonly string[] }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const cache = useQueryClient();
  const people = useRows('profiles').data ?? [];
  const settings = useRows('system_settings').data ?? [];
  const [draft, setDraft] = useState<Record<string, Record<string, boolean | null>>>({});
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['notification-preferences', userId], queryFn: async () => { const { data, error } = await supabase.from('notification_preferences').select('*').eq('user_id', userId); if (error) throw error; return (data ?? []) as Row[]; } });
  const person = people.find((p) => p.id === userId);
  const global = settings.find((s) => s.key === 'notification_channels')?.value || {};
  const list = events.filter(([, a]) => person?.role === 'team_leader' || (person?.role === 'administrator' ? a === 'admin' : a === 'employee'));
  const value = (e: string, ch: string) => (draft[e]?.[ch] !== undefined ? draft[e][ch] : q.data?.find((p) => p.event === e && p.channel === ch)?.enabled ?? null);
  const name = (ch: string) => t(ch === 'email' ? 'Email' : ch === 'sms' ? 'SMS' : 'WhatsApp');
  return (
    <View style={{ gap: 10 }}>
      <Note>{t('In-app notifications are always on.')}</Note>
      {!person?.phone ? <Note tone="warn">{t('No phone number. WhatsApp and SMS messages cannot be delivered.')}</Note> : null}
      {list.map(([e]) => (
        <Card key={e}>
          <Txt v="bodyBold">{t(e)}</Txt>
          {channels.map((ch) => (
            <Picker key={ch} label={name(ch)} value={String(value(e, ch))} onChange={(x) => setDraft((o) => ({ ...o, [e]: { ...o[e], [ch]: x === 'null' ? null : x === 'true' } }))}
              options={[{ value: 'null', label: t(notificationEnabled(ch as never, null, global[e]?.[ch]) ? 'Default (enabled)' : 'Default (disabled)') }, { value: 'true', label: t('Enabled') }, { value: 'false', label: t('Disabled') }]} />
          ))}
        </Card>
      ))}
      <Button title={t(busy ? 'Saving…' : 'Save')} disabled={busy} onPress={async () => {
        setBusy(true);
        try {
          const prefs = Object.fromEntries(list.map(([e]) => [e, Object.fromEntries(channels.map((ch) => [ch, value(e, ch)]))]));
          await rpc('save_notification_preferences', { p_user: userId, p_prefs: prefs });
          await cache.invalidateQueries({ queryKey: ['notification-preferences', userId] }); setDraft({}); toast(t('Saved successfully'));
        } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
      }} />
      <Txt v="xs" color={c.inkMuted}> </Txt>
    </View>
  );
}

/* ---------- my rating ---------- */
export function RatingPct({ pct, settings }: { pct: number | null; settings: RatingSettings }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const d = displayPct(pct, settings.show_over_100);
  const tone = pct == null ? 'muted' : scoreTone(pct, 100);
  const color = tone === 'green' || tone === 'over' ? c.ok : tone === 'amber' ? '#B45309' : tone === 'red' ? c.brand : c.inkMuted;
  return (
    <View style={{ gap: 6 }}>
      <HRow gap={8}><Txt v="h2" color={color}>{d.value == null ? '—' : `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(d.value)}%`}</Txt>{d.aboveTarget ? <Tag tone="ok" text={t('Above target')} /> : null}</HRow>
      <Progress value={Math.max(0, Math.min(pct ?? 0, 100)) / 100} tone={tone === 'red' ? 'brand' : 'ok'} />
    </View>
  );
}
export function RatingOutcome({ outcome, amount, expected }: { outcome: string; amount?: number | null; expected?: boolean }) {
  const { t, i18n } = useTranslation();
  const a = money(amount ?? 0, 'EGP', i18n.language);
  const text = outcome === 'bonus' ? t(expected ? 'Expected bonus {{amount}}' : 'Rating bonus {{amount}}', { amount: a }) : outcome === 'none' ? t('No deduction')
    : outcome === 'commission' ? t(expected ? 'Below the required level' : 'Suggested: move to commission') : t(expected ? 'Expected deduction {{amount}}' : 'Deduction {{amount}}', { amount: a });
  return <Tag text={text} tone={outcome === 'none' || outcome === 'bonus' ? 'ok' : outcome === 'penalty' ? 'warn' : 'red'} />;
}
export function MyRatings() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const data = useRatings();
  const profile = useSession((s) => s.profile);
  const { settings, cycle } = data;
  const mine = isAdminRole(profile?.role) ? undefined : data.summary.data?.find((s: Row) => s.employee_id === profile?.id);
  const own = (data.ratings.data ?? []).filter((r) => r.employee_id === profile?.id && r.day >= cycle.starts_on && r.day <= cycle.ends_on && r.day <= today()).sort((a, b) => b.day.localeCompare(a.day));
  const latest = own[0];
  if (isAdminRole(profile?.role)) return null;
  const outcome = mine && (mine.review || mine.pct === mine.pct_to_date) ? mine : outcomeFor(mine?.pct_to_date ?? null, settings);
  const shift = (n: number) => { const d = new Date(`${n < 0 ? cycle.starts_on : cycle.ends_on}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); void data.go(d.toISOString().slice(0, 10)).catch(() => {}); };
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <HRow style={{ justifyContent: 'space-between' }}>
          <Pressable hitSlop={8} onPress={() => shift(-1)}><Icon name="chevron-back" size={22} color={c.ink} /></Pressable>
          <Txt v="bodyBold">{t('{{start}} to {{end}}', { start: dateText(cycle.starts_on, i18n.language), end: dateText(cycle.ends_on, i18n.language) })}</Txt>
          <Pressable hitSlop={8} onPress={() => shift(1)}><Icon name="chevron-forward" size={22} color={c.ink} /></Pressable>
        </HRow>
        <Txt v="h3">{t('My rating this cycle')}</Txt>
        {!own.length ? <Txt v="small" color={c.inkMuted}>{t('You have not been rated yet this cycle')}</Txt> : <>
          <Txt v="small">{t('Latest rating')} · {dateText(latest.day, i18n.language)}: {t('{{score}} of {{max}}', { score: latest.score, max: settings.normal_max })}</Txt>
          <RatingPct pct={mine?.pct_to_date ?? null} settings={settings} />
          <RatingOutcome outcome={outcome.outcome} amount={outcome.amount} expected={!mine?.review} />
        </>}
      </Card>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {ratingDays(cycle.starts_on, cycle.ends_on).map((day) => {
            const r = own.find((x) => x.day === day);
            const a = data.attendance.data?.find((x) => x.employee_id === profile?.id && x.day === day);
            const off = profile && data.tracks(profile.id) && a && a.status !== 'present';
            const tone = off ? 'muted' : r ? scoreTone(r.score, settings.normal_max) : 'empty';
            const bg = tone === 'green' || tone === 'over' ? c.okSoft : tone === 'amber' ? c.warnSoft : tone === 'red' ? c.brandSoft : c.cardAlt;
            return (
              <View key={day} style={{ width: 44, alignItems: 'center', paddingVertical: 6, borderRadius: 10, backgroundColor: bg, borderWidth: day === today() ? 1.5 : 0, borderColor: c.brand }}>
                <Txt v="xs" color={c.inkMuted}>{new Intl.DateTimeFormat(i18n.language, { day: 'numeric', timeZone: 'Africa/Cairo' }).format(new Date(`${day}T12:00:00Z`))}</Txt>
                <Txt v="small" style={{ fontFamily: font.bold }}>{day > today() ? '–' : off ? t('Off') : r ? String(r.score) : '·'}</Txt>
              </View>
            );
          })}
        </View>
      </Card>
      {own.some((r) => r.note) ? <Card><Txt v="h3">{t('Manager notes')}</Txt>{own.filter((r) => r.note).map((r) => <Txt key={r.id} v="small"><Txt v="small" style={{ fontFamily: font.bold }}>{dateText(r.day, i18n.language)} · {t('{{score}} of {{max}}', { score: r.score, max: settings.normal_max })}</Txt> — {r.note}</Txt>)}</Card> : null}
    </View>
  );
}
