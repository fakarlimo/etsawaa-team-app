import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import { hug } from '../../api/hug';
import { errorText, rpc, serverCommand } from '../../portal/lib/api';
import { normalizeRecoveryAnswer, recoveryQuestions } from '../../portal/lib/staff-batch';
import { useSession, type SecurityStatus } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, IconBox, Txt } from '../../ui/primitives';
import { Field, Note } from '../../ui/controls';
import { OtpInput } from '../../ui/Otp';
import { Picker } from '../../ui/Picker';

type Step = 'loading' | 'intro' | 'qr' | 'code' | 'question' | 'recovery';

/** Same steps as the portal's MfaPanel: set up or enter the authenticator code, then the recovery question. */
export function MfaFlow({ initialQuestion = false, forceSetup = false, onDone, showSignOut = true }: {
  initialQuestion?: boolean; forceSetup?: boolean; onDone?: () => void | Promise<void>; showSignOut?: boolean;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const [step, setStep] = useState<Step>(initialQuestion ? 'question' : 'loading');
  const [factor, setFactor] = useState('');
  const [qr, setQr] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function run(task: () => Promise<void>) {
    if (lock.current) return; lock.current = true; setBusy(true); setError('');
    try { await task(); } catch (e) { setError(errorText(e)); } finally { lock.current = false; setBusy(false); }
  }
  const load = () => run(async () => {
    if (initialQuestion) { setStep('question'); return; }
    const { data, error: e } = await hug.auth.mfa.listFactors(); if (e) throw e;
    const verified = data.totp.find((f) => f.status === 'verified');
    if (verified && !forceSetup) { setFactor(verified.id); setStep('code'); } else setStep('intro');
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);
  const finish = async () => { await useSession.getState().loadHug(); await onDone?.(); };
  const setup = () => run(async () => {
    const existing = await hug.auth.mfa.listFactors(); if (existing.error) throw existing.error;
    for (const f of existing.data.all) if (f.factor_type === 'totp' && f.status === 'unverified') { const { error: e } = await hug.auth.mfa.unenroll({ factorId: f.id }); if (e) throw e; }
    const { data, error: e } = await hug.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Hug app ${new Date().toISOString()}` });
    if (e) throw e; setFactor(data.id); setQr(data.totp.qr_code); setSecret(data.totp.secret); setStep('qr');
  });
  const verify = (input = code) => run(async () => {
    const { error: e } = await hug.auth.mfa.challengeAndVerify({ factorId: factor, code: input });
    if (e) { setCode(''); throw new Error('CODE_INVALID'); }
    const status = await rpc<SecurityStatus>('security_status', {});
    if (!status.has_question) setStep('question'); else await finish();
  });
  const title = step === 'question' ? 'Set your recovery question' : step === 'recovery' ? 'Recover your authenticator' : step === 'intro' || step === 'qr' ? 'Set up authenticator' : 'Enter verification code';
  const svg = qr.startsWith('data:image/svg+xml') ? decodeURIComponent(qr.replace(/^data:image\/svg\+xml;(utf-8|charset=utf-8)?,?/, '')) : '';
  return (
    <View style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <IconBox name="shield-check" size={60} />
        <Txt v="xs" color={c.inkMuted}>{t('Step 2 of 2: account security')}</Txt>
        <Txt v="h2" center>{t(title)}</Txt>
        {step !== 'recovery' && profile?.email ? <Txt v="small" color={c.inkMuted}>{profile.email}</Txt> : null}
      </View>
      {step === 'loading' && (error ? <Button kind="ghost" title={t('Retry')} onPress={() => void load()} /> : <Txt v="small" center color={c.inkMuted}>{t('Loading')}</Txt>)}
      {step === 'intro' && <>
        <Txt v="small" color={c.inkMuted} center>{t('Protect your account with an authenticator app. Install Google Authenticator or Microsoft Authenticator on your phone.')}</Txt>
        <Button title={t('Continue')} disabled={busy} onPress={() => void setup()} />
      </>}
      {step === 'qr' && <>
        <Txt v="small" color={c.inkMuted} center>{t('Scan this QR code in your authenticator app, or copy the setup key.')}</Txt>
        {svg ? <View style={{ alignSelf: 'center', backgroundColor: '#fff', padding: 10, borderRadius: 16 }}><SvgXml xml={svg} width={170} height={170} /></View> : null}
        <Pressable onPress={() => void Clipboard.setStringAsync(secret)} style={{ alignSelf: 'center', backgroundColor: c.cardAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Txt v="bodyBold" style={{ letterSpacing: 1, writingDirection: 'ltr' }}>{secret.match(/.{1,4}/g)?.join(' ')}</Txt>
        </Pressable>
        <Button kind="ghost" icon="copy" title={t('Copy setup key')} onPress={() => void Clipboard.setStringAsync(secret)} />
        <Button title={t('Continue')} onPress={() => { setCode(''); setStep('code'); }} />
      </>}
      {step === 'code' && <>
        <Txt v="small" color={c.inkMuted} center>{t('Verification code')}</Txt>
        <OtpInput value={code} onChange={setCode} onComplete={(v) => void verify(v)} disabled={busy} />
        <Button title={t(busy ? 'Verifying…' : 'Verify')} disabled={busy || !/^\d{6}$/.test(code)} onPress={() => void verify()} />
        <Button kind="ghost" title={t('I cannot use my authenticator app')} disabled={busy} onPress={() => { setError(''); setStep('recovery'); }} />
      </>}
      {step === 'question' && <RecoveryQuestionForm onSaved={finish} />}
      {step === 'recovery' && <EmailChallenge purpose="recovery" onCancel={() => setStep('code')} onDone={() => { setFactor(''); setQr(''); setSecret(''); setCode(''); setStep('intro'); }} />}
      {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
      {showSignOut ? <Button kind="ghost" icon="log-out" title={t('Sign out')} onPress={() => void useSession.getState().signOutHug()} /> : null}
    </View>
  );
}

export function RecoveryQuestionForm({ onSaved }: { onSaved: () => void | Promise<void> }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const [choice, setChoice] = useState<string>(recoveryQuestions[0]);
  const [custom, setCustom] = useState('');
  const [answer, setAnswer] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (busy) return; setError('');
    if (normalizeRecoveryAnswer(answer).length < 3 || normalizeRecoveryAnswer(answer) !== normalizeRecoveryAnswer(again) || (choice === 'other' && !custom.trim())) {
      setError(t('Enter an answer of at least 3 characters and repeat it correctly.')); return;
    }
    setBusy(true);
    try { await rpc('save_security_question', { p_question: choice === 'other' ? custom : i18n.getFixedT(i18n.language)(choice), p_answer: answer }); await onSaved(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      <Picker label={t('Recovery question')} value={choice} onChange={setChoice}
        options={[...recoveryQuestions.map((q) => ({ value: q as string, label: t(q) })), { value: 'other', label: t('Another question') }]} />
      {choice === 'other' ? <Field label={t('Your question')} value={custom} onChangeText={setCustom} maxLength={200} /> : null}
      <Field label={t('Recovery answer')} value={answer} onChangeText={setAnswer} secureTextEntry maxLength={200} autoComplete="off" />
      <Field label={t('Repeat recovery answer')} value={again} onChangeText={setAgain} secureTextEntry maxLength={200} autoComplete="off" />
      <Txt v="xs" color={c.inkMuted}>{t('Choose an answer you will remember. Both email verification and this answer are needed to recover your account.')}</Txt>
      {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
      <Button title={t(busy ? 'Saving…' : 'Save recovery question')} disabled={busy} onPress={() => void save()} />
    </View>
  );
}

export function EmailChallenge({ purpose, onDone, onCancel }: { purpose: 'recovery' | 'authenticator' | 'question'; onDone: () => void | Promise<void>; onCancel: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [code, setCode] = useState('');
  const [answer, setAnswer] = useState('');
  const [question, setQuestion] = useState('');
  const [email, setEmail] = useState('');
  const [until, setUntil] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const started = useRef(false);
  async function run(task: () => Promise<void>) {
    if (lock.current) return; lock.current = true; setBusy(true); setError('');
    try { await task(); } catch (e) { setError(errorText(e)); } finally { lock.current = false; setBusy(false); }
  }
  const send = () => run(async () => {
    const result = await serverCommand<{ email: string }>(purpose === 'recovery' ? 'mfa_recovery_send' : 'mfa_change_send', { purpose });
    setEmail(result.email); setUntil(Date.now() + 60000); setCode(''); setQuestion(''); setAnswer('');
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!started.current) { started.current = true; void send(); } }, []);
  useEffect(() => { const tick = () => setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000))); tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer); }, [until]);
  const verify = (input = code) => run(async () => {
    if (purpose === 'recovery' && !question) { const r = await serverCommand<{ question: string }>('mfa_recovery_question', { code: input }); setQuestion(r.question); return; }
    await serverCommand(purpose === 'recovery' ? 'mfa_recovery_verify' : 'mfa_change_verify', { purpose, code: input, answer });
    await onDone();
  });
  return (
    <View style={{ gap: 12 }}>
      {email ? <Txt v="small" center color={c.inkMuted}>{t('We sent a code to {{email}}', { email })}</Txt> : null}
      <Txt v="small" center style={{ fontFamily: 'Tajawal_700Bold' }}>{t('Email verification code')}</Txt>
      <OtpInput value={code} onChange={setCode} onComplete={!question ? (v) => void verify(v) : undefined} disabled={busy} />
      {question ? <>
        <Txt v="bodyBold">{t(question)}</Txt>
        <Field label={t('Recovery answer')} value={answer} onChangeText={setAnswer} secureTextEntry maxLength={200} autoComplete="off" />
      </> : null}
      {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
      <Button title={t(busy ? 'Verifying…' : 'Verify')} disabled={busy || !/^\d{6}$/.test(code) || (!!question && !answer.trim())} onPress={() => void verify()} />
      <Button kind="ghost" disabled={busy || remaining > 0} onPress={() => void send()}
        title={remaining ? t('Resend in {{seconds}} seconds', { seconds: remaining }) : t('Resend code')} />
      <Button kind="ghost" title={t('Back')} disabled={busy} onPress={onCancel} />
    </View>
  );
}
