import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { AppModal } from '../../ui/AppModal';
import { router, type Href } from 'expo-router';
import { Image } from 'expo-image';
import * as DocumentPicker from 'expo-document-picker';
import { randomUUID } from 'expo-crypto';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, supabase, useRows } from '../../portal/lib/api';
import { money, today, type Row } from '../../portal/lib/domain';
import { payoutName, receiptTypes } from '../../portal/lib/payout';
import { uploadFile } from '../../portal/lib/media-store';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { DateField } from '../../ui/DateField';
import { Sheet, toast } from '../../ui/Overlays';
import { MethodCard, usePayoutMethods } from '../profile/parts';
import { PersonAvatar } from '../team/parts';

export type PickedFile = { uri: string; name: string; type: string; size: number };
const BUCKET = 'payment-receipts';

export async function receiptUrl(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}
export function receiptPath(owner: string, file: PickedFile, name = randomUUID()) { return `${owner}/${name}.${receiptTypes[file.type]}`; }
export async function uploadReceipt(path: string, file: PickedFile) {
  if (!receiptTypes[file.type] || file.size <= 0 || file.size > 10 * 1024 * 1024) throw new Error('RECEIPT_FILE');
  await uploadFile(BUCKET, path, file.uri, file.type);
}
export async function removeReceipt(path: string) {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) throw error;
}

/** Choose a receipt photo or PDF (JPG, PNG, WebP or PDF up to 10 MB). */
export function ReceiptPick({ file, onChange, disabled, optional }: { file: PickedFile | null; onChange: (f: PickedFile | null) => void; disabled?: boolean; optional?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [error, setError] = useState('');
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: Object.keys(receiptTypes), copyToCacheDirectory: true });
    if (r.canceled) return;
    const a = r.assets[0];
    const f = { uri: a.uri, name: a.name, type: a.mimeType ?? '', size: a.size ?? 0 };
    if (!receiptTypes[f.type] || f.size <= 0 || f.size > 10 * 1024 * 1024) { setError(t('JPG, PNG, WebP or PDF · up to 10 MB')); return; }
    setError(''); onChange(f);
  };
  return (
    <View style={{ gap: 6 }}>
      <Pressable disabled={disabled} onPress={() => void pick()} style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.line, borderRadius: 18, padding: 16, alignItems: 'center', gap: 6 }}>
        {file?.type.startsWith('image/') ? <Image source={{ uri: file.uri }} style={{ width: 120, height: 120, borderRadius: 12 }} contentFit="cover" /> : <Icon name={file ? 'file-text' : 'upload'} size={28} color={c.inkMuted} />}
        <Txt v="bodyBold" center>{file ? file.name : t('Drop a receipt here or choose a file')}</Txt>
        <Txt v="xs" color={c.inkMuted}>{t('JPG, PNG, WebP or PDF · up to 10 MB')}</Txt>
        {optional ? <Txt v="xs" color={c.inkMuted} center>{t('You can confirm without a receipt and add it later from the payment history.')}</Txt> : null}
      </Pressable>
      {file ? <Button small kind="ghost" icon="x" title={t('Remove file')} disabled={disabled} onPress={() => onChange(null)} /> : null}
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
    </View>
  );
}

/** Pay one statement (or attach a receipt to a past payment) with the person's payout method. */
export function TransferSheet({ person, statement, payment, onClose }: { person: Row; statement?: Row; payment?: Row; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const cache = useQueryClient();
  const methods = usePayoutMethods(person.id);
  const [slot, setSlot] = useState('primary');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [paidOn, setPaidOn] = useState(today());
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const attach = !!payment;
  const method = methods.data?.find((m) => m.slot === slot);
  const confirm = async () => {
    if (busy || (attach ? !file : !method || !statement)) return;
    setBusy(true); setError('');
    let uploaded = false; let saved = false;
    const path = file ? receiptPath(person.id, file) : null;
    try {
      if (!attach && (!paidOn || paidOn > today())) throw new Error('INVALID_PAYMENT_DATE');
      if (file && path) { setStage('Uploading receipt…'); await uploadReceipt(path, file); uploaded = true; }
      setStage('Recording payment…');
      if (attach) await rpc('attach_payment_receipt', { p_payment: payment!.id, p_path: path });
      else await rpc('pay_with_receipt', { p: { statement_id: statement!.id, slot, receipt_path: path, paid_on: paidOn } });
      saved = true; await cache.invalidateQueries(); toast(t('Saved successfully')); onClose();
    } catch (e) {
      if (uploaded && !saved && path) { try { await removeReceipt(path); } catch { toast(t('Could not remove the unused upload. Contact the administrator.')); } }
      setError(errorText(e));
    } finally { setBusy(false); setStage(''); }
  };
  const amount = statement?.amount ?? payment?.amount;
  return (
    <Sheet visible onClose={() => { if (!busy) onClose(); }} title={t(attach ? 'Add receipt' : 'Transfer')}
      footer={<Button icon="receipt-text" title={t(attach ? 'Save receipt' : 'Confirm transfer')} style={{ flex: 1 }} disabled={busy || (attach ? !file : !method || !paidOn || paidOn > today())} onPress={() => void confirm()} />}>
      <HRow gap={12}>
        <PersonAvatar person={person} size={56} />
        <View style={{ flex: 1 }}><Txt v="h3">{person.full_name}</Txt><Txt v="h2" color={c.brand}>{money(amount, 'EGP', i18n.language)}</Txt></View>
      </HRow>
      {!attach ? <>
        <Txt v="bodyBold">{t('Receiving method')}</Txt>
        {methods.isPending ? <Txt v="small">{t('Loading…')}</Txt> : !methods.data?.length ? <Txt v="small" color={c.brand}>{t('{{name}} has not added a payout method yet', { name: person.full_name })}</Txt>
          : methods.data.map((m) => <Pressable key={m.slot} onPress={() => !busy && setSlot(m.slot)} style={{ opacity: methods.data!.length > 1 && slot !== m.slot ? 0.55 : 1 }}><MethodCard method={m} copy /></Pressable>)}
      </> : null}
      <Txt v="bodyBold">{t('Transfer receipt')}{!attach ? ` · ${t('Optional')}` : ''}</Txt>
      <ReceiptPick file={file} onChange={setFile} disabled={busy} optional={!attach} />
      {!attach ? <DateField label={t('Payment date')} value={paidOn} onChange={setPaidOn} max={today()} /> : null}
      {stage ? <Txt v="small">{t(stage)}</Txt> : null}
      {error ? <Txt v="small" color={c.brand}>{error}</Txt> : null}
    </Sheet>
  );
}

export function PaymentReceipt({ payment, admin = false, person }: { payment?: Row; admin?: boolean; person?: Row }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [viewer, setViewer] = useState(false);
  const [attach, setAttach] = useState(false);
  const q = useQuery({ queryKey: ['receipt-url', payment?.receipt_path], queryFn: () => receiptUrl(payment!.receipt_path), enabled: viewer && !!payment?.receipt_path, staleTime: 60000, gcTime: 60000 });
  const pdf = String(payment?.receipt_path || '').endsWith('.pdf');
  return (
    <View style={{ gap: 6 }}>
      {payment?.payout_snapshot ? <Txt v="small">{t('Transferred to')} {t(payoutName(payment.payout_snapshot))} · {payment.payout_snapshot.account}</Txt> : null}
      <HRow gap={6} style={{ flexWrap: 'wrap' }}>
        {payment?.receipt_path ? <Button small kind="soft" icon="receipt-text" title={t(admin ? 'Receipt' : 'View transfer receipt')} onPress={() => { if (pdf) void receiptUrl(payment.receipt_path).then((u) => Linking.openURL(u)).catch((e) => toast(errorText(e))); else setViewer(true); }} /> : <Txt v="small" color={c.inkMuted}>{t('No receipt attached')}</Txt>}
        {admin && payment && person ? <Button small kind="ghost" title={t(payment.receipt_path ? 'Replace receipt' : 'Add receipt')} onPress={() => setAttach(true)} /> : null}
      </HRow>
      <AppModal visible={viewer} transparent animationType="fade" onRequestClose={() => setViewer(false)}>
        <Pressable onPress={() => setViewer(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}>
          {q.data ? <Image source={{ uri: q.data }} style={{ width: '100%', height: '80%' }} contentFit="contain" /> : <Txt v="body" color="#fff" center>{t(q.isError ? 'Could not load receipt. Close and try again.' : 'Loading…')}</Txt>}
        </Pressable>
      </AppModal>
      {attach && person ? <TransferSheet person={person} payment={payment} onClose={() => setAttach(false)} /> : null}
    </View>
  );
}

export function StatementReceipt({ statement }: { statement: Row }) {
  const obligations = useRows('financial_obligations');
  const payments = useRows('payments');
  const ob = obligations.data?.find((o) => o.source_kind === 'statement' && o.source_id === statement.id);
  if (obligations.isPending || payments.isPending) return null;
  return <PaymentReceipt payment={payments.data?.find((p) => p.obligation_id === ob?.id)} />;
}

export function PayoutSummary() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profile = useSession((s) => s.profile);
  const { data = [], isError } = usePayoutMethods(profile?.id);
  const method = data.find((m) => m.slot === 'primary');
  return (
    <Card onPress={() => router.navigate('/(tabs)/account?tab=payout' as Href)}>
      <HRow gap={10}>
        <Icon name="wallet" size={20} color={c.brand} />
        <Txt v="small" style={{ flex: 1 }}>{t('Payments reach you at:')} {method ? `${t(payoutName(method))} · ${method.account}` : t(isError ? 'Could not load payout details' : 'No payout method added')}</Txt>
        <Txt v="small" color={c.blue}>{t('Change')}</Txt>
      </HRow>
    </Card>
  );
}
