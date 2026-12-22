import { useEffect, useMemo, useRef, useState } from 'react';
import { dirStyle } from '../../ui/textDir';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { mail, MailError } from '../../api/mail';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Avatar, Button, HeaderButton, Icon, Row, Txt } from '../../ui/primitives';
import { Note } from '../../ui/controls';
import { Popup, toast } from '../../ui/Overlays';
import { SignatureMenu, SignaturePreview, type SigAlign } from '../../features/mail/Signature';
import { sizeText, useDirectory, useMailSettings, useMailPhotos, useMailSignatures, type Addr, type Attachment, type FullMessage } from '../../features/mail/data';

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
function messageText(message: FullMessage) {
  if (message.textBody?.trim()) return message.textBody;
  return (message.editableHtml || '').replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
}
const MAX = 25 * 1024 * 1024;
type Field = 'to' | 'cc' | 'bcc';

/** Full-screen message writer: recipients from the staff directory, subject, text, attachments, draft saved by itself. */
export default function Compose() {
  const p = useLocalSearchParams<{ draft?: string; from?: string; mode?: 'reply' | 'all' | 'forward'; to?: string }>();
  const { c } = useTheme();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const me = useSession((s) => s.mailEmail) ?? '';
  const settings = useMailSettings();
  const dir = useDirectory();
  const sigs = useMailSignatures();
  const photoOf = useMailPhotos();
  // undefined = not decided yet; null = no signature. The server adds the chosen one when sending.
  const [sigId, setSigId] = useState<string | null | undefined>(p.draft ? null : undefined);
  const [sigAlign, setSigAlign] = useState<SigAlign | null>(null);
  const [sigMenu, setSigMenu] = useState(false);
  const sig = sigs.data?.items.find((s) => s.id === sigId);
  const [rcpt, setRcpt] = useState<Record<Field, Addr[]>>({ to: p.to ? [{ name: null, email: p.to }] : [], cc: [], bcc: [] });
  const [typing, setTyping] = useState<Record<Field, string>>({ to: '', cc: '', bcc: '' });
  const [focus, setFocus] = useState<Field | null>(null);
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<(Attachment & { uploading?: boolean })[]>([]);
  const [quote, setQuote] = useState<{ head: string; text: string; html: string } | null>(null);
  const [thread, setThread] = useState<{ inReplyTo: string; references: string[] }>({ inReplyTo: '', references: [] });
  const draft = useRef<string | null>(null);
  const [ready, setReady] = useState(!p.draft && !p.from);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const [revision, setRevision] = useState(0);
  const loaded = useRef(false);
  const bodySel = useRef({ start: 0, end: 0 });

  // Prefill from a draft, or as reply / reply all / forward.
  useEffect(() => {
    if (loaded.current) return;
    const id = p.draft || p.from;
    if (!id) { loaded.current = true; return; }
    let active = true;
    void mail.message(id).then((r) => {
      if (!active) return;
      const m = r.message as FullMessage;
      if (p.draft) {
        if (!m.keywords?.$draft) throw new Error('NOT_DRAFT');
        draft.current = id;
        setSavedRevision(0);
        setRcpt({ to: m.to ?? [], cc: m.cc ?? [], bcc: m.bcc ?? [] }); setShowCc(!!(m.cc?.length || m.bcc?.length));
        setSubject(m.subject ?? ''); setBody(messageText(m)); setFiles(m.attachments);
        setThread({ inReplyTo: m.inReplyTo, references: m.references });
        return;
      }
      const from = m.replyTo?.length ? m.replyTo : (m.from ?? []);
      const head = t('mail.quoteHead', { date: new Date(m.receivedAt).toLocaleString(i18n.language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }), name: m.from?.[0]?.name || m.from?.[0]?.email || '' });
      setQuote({ head, text: messageText(m), html: m.editableHtml });
      if (p.mode === 'forward') {
        { const sj = m.subject ?? ''; setSubject(/^fwd?:/i.test(sj) ? sj : `Fwd: ${sj}`); }
        setFiles(m.attachments);
      } else {
        { const sj = m.subject ?? ''; setSubject(/^re:/i.test(sj) ? sj : `Re: ${sj}`); }
        const others = p.mode === 'all' ? [...(m.to ?? []), ...(m.cc ?? [])].filter((a) => a.email.toLowerCase() !== me.toLowerCase() && !from.some((f) => f.email === a.email)) : [];
        setRcpt({ to: from, cc: others, bcc: [] }); setShowCc(!!others.length);
        setThread({ inReplyTo: m.headerMessageId, references: [...m.references, m.headerMessageId].filter(Boolean) });
      }
    }).then(() => { if (active) { loaded.current = true; setReady(true); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt, p.draft, p.from, p.mode, me, t, i18n.language]);

  // Saved signatures: the main one is chosen by itself when the user turned that on (web settings).
  useEffect(() => {
    if (sigId === undefined && sigs.data) setSigId(sigs.data.auto ? sigs.data.defaultId : null);
  }, [sigs.data, sigId]);
  // Old one-line text signature, only for accounts with no saved signatures.
  const noPresets = sigs.isError || (!!sigs.data && !sigs.data.items.length);
  useEffect(() => {
    if (noPresets && !p.draft && settings.data?.signature && !body && !revision) setBody(`\n\n-- \n${settings.data.signature}`);
  }, [noPresets, settings.data, p.draft, body, revision]);

  const recipientsFor = (field: Field) => {
    const addresses = new Map(rcpt[field].map((a) => [a.email.toLowerCase(), a]));
    for (const part of typing[field].split(/[,;\s،]+/).filter(Boolean)) {
      const email = part.includes('@') ? part : `${part}@etsawaa.com`;
      if (!addresses.has(email.toLowerCase())) addresses.set(email.toLowerCase(), { email, name: null });
    }
    return [...addresses.values()];
  };
  const payload = () => ({
    to: recipientsFor('to'), cc: recipientsFor('cc'), bcc: recipientsFor('bcc'), subject, textBody: body,
    inReplyTo: thread.inReplyTo || undefined, references: thread.references,
    attachments: files.filter((f) => !f.uploading).map(({ blobId, name, type, size }) => ({ blobId, name, type, size })),
  });

  const queue = useRef(Promise.resolve());
  const saved = useRef(0);
  const locked = useRef(false);
  const [finished, setFinished] = useState(false);
  const [savedRevision, setSavedRevision] = useState(0);
  const save = () => {
    const version = revision;
    const data = payload();
    const write = queue.current.then(async () => {
      if (saved.current >= version) return;
      const textBody = quote ? [data.textBody, quote.head, quote.text.split('\n').map((line) => '> ' + line).join('\n')].join('\n\n') : data.textBody;
      const result = await mail.saveDraft({ ...data, textBody, replaceServerDraftId: draft.current });
      draft.current = result.serverDraftId;
      saved.current = version;
      setSavedRevision(version);
      setError('');
      void qc.invalidateQueries({ queryKey: ['mail', 'list'] });
    });
    queue.current = write.catch(() => setError(t('mail.saveFailed')));
    return write;
  };
  useEffect(() => {
    if (!ready || !revision || busy || finished || files.some((f) => f.uploading)) return;
    const id = setTimeout(() => { if (!locked.current) void save().catch(() => undefined); }, 4000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, ready, busy, finished, files]);
  const begin = () => {
    if (!ready || locked.current) return false;
    if (files.some((f) => f.uploading)) { toast(t('mail.waitUpload')); return false; }
    locked.current = true;
    setBusy(true);
    return true;
  };
  const unlock = () => { locked.current = false; setSending(false); setBusy(false); };
  const disable = usePreventRemove(ready && !finished && (busy || revision > savedRevision || files.some((f) => f.uploading)), ({ repeat }) => {
    if (!begin()) return;
    void save().then(() => { setFinished(true); repeat(); }).catch(unlock);
  });
  const leave = () => { setFinished(true); disable(); router.back(); };
  const markDirty = () => setRevision((v) => v + 1);
  const change = <T,>(fn: (v: T) => void) => (v: T) => { markDirty(); fn(v); };

  const addAddr = (f: Field, raw: string) => {
    const parts = raw.split(/[,;\s،]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    const next = parts.map((s) => (s.includes('@') ? s : `${s}@etsawaa.com`));
    markDirty();
    setRcpt((r) => ({ ...r, [f]: [...r[f], ...next.filter((e) => !r[f].some((a) => a.email === e)).map((email) => ({ name: dir.data?.find((d) => d.email === email)?.name ?? null, email }))] }));
    setTyping((x) => ({ ...x, [f]: '' }));
  };
  const suggestions = useMemo(() => {
    if (!focus) return [];
    const s = typing[focus].trim().toLowerCase();
    if (!s) return [];
    return (dir.data ?? []).filter((d) => (d.name?.toLowerCase().includes(s) || d.email.toLowerCase().includes(s)) && !rcpt[focus].some((a) => a.email === d.email)).slice(0, 6);
  }, [focus, typing, dir.data, rcpt]);

  const attach = async () => {
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (r.canceled) return;
    const total = files.reduce((n, f) => n + f.size, 0) + r.assets.reduce((n, a) => n + (a.size ?? 0), 0);
    if (total > MAX) { toast(t('mail.tooLarge')); return; }
    for (const a of r.assets) {
      const temp = `u${Date.now()}${a.name}`;
      setFiles((x) => [...x, { blobId: temp, name: a.name, type: a.mimeType ?? 'application/octet-stream', size: a.size ?? 0, uploading: true }]);
      try {
        const up = await mail.upload(a.uri, a.name, a.mimeType ?? 'application/octet-stream');
        markDirty();
        setFiles((x) => x.map((f) => (f.blobId === temp ? up : f)));
      } catch { setFiles((x) => x.filter((f) => f.blobId !== temp)); toast(t('mail.uploadFailed')); }
    }
  };

  const send = async () => {
    const message = payload();
    const all = [...message.to, ...message.cc, ...message.bcc];
    const bad = all.find((a) => !EMAIL.test(a.email));
    if (bad) { setError(t('mail.badAddress', { email: bad.email })); return; }
    if (!all.length) { setError(t('mail.needRecipient')); return; }
    if (files.some((f) => f.uploading)) { toast(t('mail.waitUpload')); return; }
    if (!begin()) return;
    setSending(true);
    setError('');
    await queue.current;
    try {
      await mail.send({ ...message, ...(sig ? { signatureId: sig.id, ...(sigAlign ? { signatureAlign: sigAlign } : {}) } : {}), quoteHead: quote?.head, quoteText: quote?.text, quoteHtml: quote?.html, draftIdToDelete: draft.current });
      await qc.invalidateQueries({ queryKey: ['mail'] });
      toast(t('mail.sentToast')); leave();
    } catch (e) {
      setError(e instanceof MailError ? (e.code === 'TOO_LARGE' ? t('mail.tooLarge') : e.code === 'BAD_ADDRESS' ? e.message : t('mail.sendFailed')) : t('mail.sendFailed'));
      unlock();
    }
  };
  const doDiscard = async () => {
    setDiscard(false);
    if (!begin()) return;
    await queue.current;
    try {
      if (draft.current) await mail.deleteDraft(draft.current);
      await qc.invalidateQueries({ queryKey: ['mail'] });
      leave();
    } catch { setError(t('Something went wrong')); unlock(); }
  };
  const insert = (text: string) => {
    const { start, end } = bodySel.current;
    markDirty();
    setBody((b) => b.slice(0, start) + text + b.slice(end));
  };

  const recipients = (f: Field, label: string) => (
    <View style={{ borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: 8, gap: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Txt v="small" color={c.inkMuted} style={{ width: 44 }}>{label}</Txt>
        {rcpt[f].map((a) => (
          <Pressable key={a.email} onPress={() => { markDirty(); setRcpt((r) => ({ ...r, [f]: r[f].filter((x) => x.email !== a.email) })); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: EMAIL.test(a.email) ? c.blueSoft : c.brandSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Txt v="xs" color={EMAIL.test(a.email) ? c.blue : c.brand} style={{ fontFamily: font.bold }}>{a.name || a.email}</Txt>
            <Icon name="x" size={12} color={c.inkMuted} />
          </Pressable>
        ))}
        <TextInput editable={!busy} value={typing[f]} onChangeText={(v) => { markDirty(); if (/[,;\s،]$/.test(v)) addAddr(f, v); else setTyping((x) => ({ ...x, [f]: v })); }}
          onFocus={() => setFocus(f)} onBlur={() => { if (typing[f]) addAddr(f, typing[f]); }} onSubmitEditing={() => addAddr(f, typing[f])}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder={rcpt[f].length ? '' : t('mail.rcptHint')} placeholderTextColor={c.inkFaint}
          style={{ flex: 1, minWidth: 120, fontFamily: font.medium, fontSize: 15, color: c.ink, paddingVertical: 4, textAlign: 'left' }} />
        {f === 'to' && !showCc ? <Pressable onPress={() => setShowCc(true)} hitSlop={6}><Txt v="xs" color={c.brand} style={{ fontFamily: font.bold }}>{t('mail.ccBcc')}</Txt></Pressable> : null}
      </View>
      {focus === f && suggestions.length ? (
        <View style={{ backgroundColor: c.card, borderRadius: 14, overflow: 'hidden' }}>
          {suggestions.map((d) => (
            <Pressable key={d.email} onPress={() => addAddr(f, d.email)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
              <Avatar uri={photoOf(d.email)} name={d.name || d.email} size={34} />
              <View style={{ flex: 1 }}>
                <Txt v="small" style={{ fontFamily: font.bold }}>{d.name || d.email}</Txt>
                <Txt v="xs" color={c.inkMuted}>{d.email}</Txt>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  if (!ready) return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: c.surface }}>
      <Txt>{failed ? t('Something went wrong') : t('Loading')}</Txt>
      {failed && <Button title={t('Retry')} onPress={() => { setFailed(false); retry((v) => v + 1); }} />}
      <Button kind="ghost" title={t('Close')} onPress={() => router.back()} />
    </View>
  );
  return (
    <KeyboardAvoidingView pointerEvents={busy ? 'none' : 'auto'} behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ backgroundColor: c.hero, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 12 }}>
        <Row gap={8}>
          <HeaderButton icon="x" label={t('Close')} onPress={() => router.back()} />
          <Txt v="title" color={c.onHero} style={{ flex: 1 }}>{t(p.mode === 'forward' ? 'mail.forward' : p.from ? 'mail.reply' : 'mail.compose')}</Txt>
          <HeaderButton icon="trash" label={t('mail.discard')} onPress={() => setDiscard(true)} />
          <Button small kind="hero" icon="send" title={t(sending ? 'mail.sending' : 'mail.send')} disabled={busy} onPress={() => void send()} />
        </Row>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
        <Txt v="xs" color={c.inkMuted}>{t('mail.fromMe', { email: me })}</Txt>
        {recipients('to', t('mail.to'))}
        {showCc ? recipients('cc', t('mail.cc')) : null}
        {showCc ? recipients('bcc', t('mail.bcc')) : null}
        <TextInput editable={!busy} value={subject} onChangeText={change(setSubject)} placeholder={t('mail.subject')} placeholderTextColor={c.inkFaint}
          style={{ fontFamily: font.bold, fontSize: 16, color: c.ink, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line, ...dirStyle(subject) }} />
        <Row gap={6} style={{ paddingVertical: 8, flexWrap: "wrap" }}>
          <Button small kind="ghost" icon="paperclip" title={t('mail.attach')} onPress={() => void attach()} />
          <Button small kind="ghost" icon="link" title={t('mail.link')} onPress={() => insert('https://')} />
          <Button small kind="ghost" icon="list" title={t('mail.bullets')} onPress={() => insert('\n• ')} />
          {sigs.data ? <Button small kind="ghost" icon="signature" title={t('Signature')} onPress={() => setSigMenu(true)} /> : null}
        </Row>
        {files.map((f) => (
          <Row key={f.blobId} gap={10} style={{ backgroundColor: c.card, borderRadius: 14, padding: 10 }}>
            <Icon name={f.uploading ? 'loader' : 'file'} size={18} color={c.blue} />
            <View style={{ flex: 1 }}><Txt v="small" lines={1} style={{ fontFamily: font.bold }}>{f.name}</Txt><Txt v="xs" color={c.inkMuted}>{f.uploading ? t('mail.uploading') : sizeText(f.size)}</Txt></View>
            <Pressable onPress={() => { markDirty(); setFiles((x) => x.filter((y) => y.blobId !== f.blobId)); }} hitSlop={8}><Icon name="x" size={18} color={c.inkMuted} /></Pressable>
          </Row>
        ))}
        <TextInput editable={!busy} value={body} onChangeText={change(setBody)} multiline placeholder={t('mail.bodyHint')} placeholderTextColor={c.inkFaint}
          onSelectionChange={(e) => { bodySel.current = e.nativeEvent.selection; }}
          style={{ minHeight: 260, fontFamily: font.regular, fontSize: 16, lineHeight: 24, color: c.ink, textAlignVertical: 'top', ...dirStyle(body), paddingTop: 8 }} />
        {sig ? <SignaturePreview sig={sig} photo={sigs.data?.photo ?? null} align={sigAlign ?? sig.align} onAlign={setSigAlign} onRemove={() => setSigId(null)} /> : null}
        {quote ? <View style={{ borderStartWidth: 3, borderStartColor: c.line, paddingStart: 10, gap: 4 }}><Txt v="xs" color={c.inkMuted}>{quote.head}</Txt><Txt v="xs" color={c.inkMuted} lines={8}>{quote.text}</Txt></View> : null}
        {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
        {savedRevision === revision && (revision > 0 || p.draft) ? <Txt v="xs" color={c.inkFaint}>{t('mail.draftSaved')}</Txt> : null}
      </ScrollView>
      <SignatureMenu visible={sigMenu} onClose={() => setSigMenu(false)} items={sigs.data?.items ?? []} chosen={sigId ?? null} defaultId={sigs.data?.defaultId ?? null}
        onPick={(id) => { setSigId(id); setSigAlign(null); }} />
      <Popup visible={discard} onClose={() => setDiscard(false)}>
        <Txt v="h2">{t('mail.discardTitle')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('mail.discardBody')}</Txt>
        <Row><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDiscard(false)} /><Button title={t('mail.discard')} style={{ flex: 1 }} onPress={() => void doDiscard()} /></Row>
      </Popup>
    </KeyboardAvoidingView>
  );
}
