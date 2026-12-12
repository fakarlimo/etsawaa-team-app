import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { mail, MailError } from '../../api/mail';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Screen } from '../../ui/Screen';
import { Button, Card, Icon, Row, Section, Txt } from '../../ui/primitives';
import { Field, KV, Note, ToggleRow } from '../../ui/controls';
import { DateField } from '../../ui/DateField';
import { Popup, toast } from '../../ui/Overlays';
import { useMailSettings } from '../../features/mail/data';
import { PasswordField } from '../../features/auth/parts';
import { LanguageSwitch } from '../../features/settings/LanguageSwitch';

/** Webmail settings: profile and signature, password, automatic reply, language, phone/computer setup, sign out. */
export default function MailSettings() {
  const { c } = useTheme();
  const { t } = useTranslation();
  const s = useMailSettings();
  const d = s.data;
  const [name, setName] = useState('');
  const [sig, setSig] = useState('');
  const [vac, setVac] = useState({ enabled: false, subject: '', body: '', fromDate: '', untilDate: '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwErr, setPwErr] = useState('');
  const [busy, setBusy] = useState('');
  const [out, setOut] = useState(false);
  useEffect(() => { if (d) { setName(d.displayName ?? ''); setSig(d.signature ?? ''); setVac(d.vacation); } }, [d]);
  const save = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try { await fn(); toast(t('Saved successfully')); void s.refetch(); } catch { toast(t('Something went wrong')); } finally { setBusy(''); }
  };
  const changePw = async () => {
    setPwErr('');
    if (pw.newPassword.length < 10) { setPwErr(t('mail.pwShort')); return; }
    if (pw.newPassword !== pw.confirmPassword) { setPwErr(t('mail.pwMismatch')); return; }
    setBusy('pw');
    try {
      const r = await mail.savePassword(pw);
      // The server rotates the phone session after a password change.
      if (r?.accessToken) await mail.adoptTokens(r);
      setPw({ currentPassword: '', newPassword: '', confirmPassword: '' }); toast(t('mail.pwChanged'));
    } catch (e) { setPwErr(e instanceof MailError && e.code === 'PASSWORD_WRONG' ? t('mail.pwWrong') : t('Something went wrong')); }
    finally { setBusy(''); }
  };
  const copy = (v: string) => { void Clipboard.setStringAsync(v); toast(t('Copied')); };
  return (
    <Screen title={t('mail.settings')} sub={d?.email} loading={s.isLoading}>
      <Section title={t('mail.profile')} />
      <Card>
        <Field label={t('mail.displayName')} value={name} onChangeText={setName} maxLength={80} />
        <Field label={t('mail.signature')} value={sig} onChangeText={setSig} multiline maxLength={2000} />
        <Button title={t('Save')} disabled={busy === 'p'} onPress={() => void save('p', () => mail.saveProfile({ displayName: name, signature: sig }))} />
      </Card>
      <Section title={t('mail.vacation')} />
      <Card>
        <ToggleRow label={t('mail.vacationOn')} sub={t('mail.vacationHint')} value={vac.enabled} onChange={(v) => setVac({ ...vac, enabled: v })} />
        <Field label={t('mail.subject')} value={vac.subject} onChangeText={(v) => setVac({ ...vac, subject: v })} maxLength={300} />
        <Field label={t('mail.vacationText')} value={vac.body} onChangeText={(v) => setVac({ ...vac, body: v })} multiline maxLength={5000} />
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><DateField label={t('mail.fromDate')} value={vac.fromDate} onChange={(v) => setVac({ ...vac, fromDate: v })} clearable /></View>
          <View style={{ flex: 1 }}><DateField label={t('mail.untilDate')} value={vac.untilDate} onChange={(v) => setVac({ ...vac, untilDate: v })} clearable /></View>
        </Row>
        <Button title={t('Save')} disabled={busy === 'v'} onPress={() => void save('v', () => mail.saveVacation(vac))} />
      </Card>
      <Section title={t('mail.changePassword')} />
      <Card>
        <PasswordField label={t('mail.currentPw')} value={pw.currentPassword} onChange={(v) => setPw({ ...pw, currentPassword: v })} />
        <PasswordField label={t('mail.newPw')} value={pw.newPassword} onChange={(v) => setPw({ ...pw, newPassword: v })} />
        <PasswordField label={t('mail.confirmPw')} value={pw.confirmPassword} onChange={(v) => setPw({ ...pw, confirmPassword: v })} />
        <Txt v="xs" color={c.inkMuted}>{t('mail.pwRule')}</Txt>
        {pwErr ? <Note icon="circle-alert" tone="red">{pwErr}</Note> : null}
        <Button title={t('mail.changePassword')} disabled={busy === 'pw' || !pw.currentPassword || !pw.newPassword} onPress={() => void changePw()} />
      </Card>
      <Section title={t('language')} />
      <Card><LanguageSwitch /></Card>
      <Section title={t('mail.setup')} />
      <Card>
        <Txt v="small" color={c.inkMuted}>{t('mail.setupHint')}</Txt>
        {d ? <KV rows={[
          [t('mail.username'), <Pressable key="u" onPress={() => copy(d.mailSetup.username)}><Row gap={6}><Txt v="small">{d.mailSetup.username}</Txt><Icon name="copy" size={14} color={c.inkMuted} /></Row></Pressable>],
          [t('mail.incoming'), `IMAP ${d.mailSetup.imapHost}`],
          [t('mail.port'), `${d.mailSetup.imapPort} · ${d.mailSetup.imapSecurity}`],
          [t('mail.outgoing'), `SMTP ${d.mailSetup.smtpHost}`],
          [t('mail.port'), `${d.mailSetup.smtpPort} · ${d.mailSetup.smtpSecurity}`],
        ]} /> : null}
      </Card>
      <Button kind="soft" icon="log-out" title={t('mail.signOut')} onPress={() => setOut(true)} />
      <Popup visible={out} onClose={() => setOut(false)}>
        <Txt v="h2">{t('mail.signOutTitle')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('mail.signOutBody')}</Txt>
        <Row>
          <Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setOut(false)} />
          <Button title={t('mail.signOut')} style={{ flex: 1 }} onPress={() => { setOut(false); void mail.logout().then(() => { useSession.getState().setMail(null); router.replace('/welcome'); }); }} />
        </Row>
      </Popup>
    </Screen>
  );
}
