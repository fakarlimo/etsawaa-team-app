import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { mail, MailError } from '../../api/mail';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Button, HeaderButton, Icon, Row, Txt } from '../../ui/primitives';
import { Note } from '../../ui/controls';
import { Popup, toast } from '../../ui/Overlays';
import { sizeText, useDirectory, useMailSettings, type Addr, type Attachment, type FullMessage } from '../../features/mail/data';

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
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
  const [rcpt, setRcpt] = useState<Record<Field, Addr[]>>({ to: p.to ? [{ name: null, email: p.to }] : [], cc: [], bcc: [] });
  const [typing, setTyping] = useState<Record<Field, string>>({ to: '', cc: '', bcc: '' });
  const [focus, setFocus] = useState<Field | null>(null);
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<(Attachment & { uploading?: boolean })[]>([]);
  const [quote, setQuote] = useState<{ head: string; text: string; html: string } | null>(null);
  const [thread, setThread] = useState<{ inReplyTo: string; references: string[] }>({ inReplyTo: '', references: [] });
  const [draftId, setDraftId] = useState<string | null>(p.draft ?? null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const dirty = useRef(false);
  const loaded = useRef(false);
  const bodySel = useRef({ start: 0, end: 0 });

  // Prefill from a draft, or as reply / reply all / forward.
  useEffect(() => {
    if (loaded.current) return;
    const id = p.draft || p.from;
    if (!id) { loaded.current = true; return; }
    void mail.message(id).then((r) => {
      const m = r.message as FullMessage;
      loaded.current = true;
      if (p.draft) {
        setRcpt({ to: m.to ?? [], cc: m.cc ?? [], bcc: m.bcc ?? [] }); setShowCc(!!(m.cc?.length || m.bcc?.length));
        setSubject(m.subject ?? ''); setBody(m.textBody ?? ''); setFiles(m.attachments);
        setThread({ inReplyTo: m.inReplyTo, references: m.references });
        return;
      }
      const from = m.replyTo?.length ? m.replyTo : (m.from ?? []);
      const head = t('mail.quoteHead', { date: new Date(m.receivedAt).toLocaleString(i18n.language === 'ar' ? 'ar-EG' : 'en-GB'), name: m.from?.[0]?.name || m.from?.[0]?.email || '' });
      setQuote({ head, text: m.textBody, html: m.editableHtml });
      if (p.mode === 'forward') {
        { const sj = m.subject ?? ''; setSubject(/^fwd?:/i.test(sj) ? sj : `Fwd: ${sj}`); }
        setFiles(m.attachments);
      } else {
        { const sj = m.subject ?? ''; setSubject(/^re:/i.test(sj) ? sj : `Re: ${sj}`); }
        const others = p.mode === 'all' ? [...(m.to ?? []), ...(m.cc ?? [])].filter((a) => a.email.toLowerCase() !== me.toLowerCase() && !from.some((f) => f.email === a.email)) : [];
        setRcpt({ to: from, cc: others, bcc: [] }); setShowCc(!!others.length);
        setThread({ inReplyTo: m.headerMessageId, references: [...m.references, m.headerMessageId].filter(Boolean) });
      }
    }).catch(() => { loaded.current = true; });
  }, [p.draft, p.from, p.mode, me, t, i18n.language]);

  // Signature once for new messages.
  useEffect(() => {
    if (!p.draft && settings.data?.signature && !body && !dirty.current) setBody(`\n\n-- \n${settings.data.signature}`);
  }, [settings.data, p.draft, body]);

  const payload = () => ({
    to: rcpt.to, cc: rcpt.cc, bcc: rcpt.bcc, subject, textBody: body,
    inReplyTo: thread.inReplyTo || undefined, references: thread.references,
    attachments: files.filter((f) => !f.uploading).map(({ blobId, name, type, size }) => ({ blobId, name, type, size })),
  });

  // Save the draft by itself a few seconds after each change.
  useEffect(() => {
    if (!dirty.current) return;
    const id = setTimeout(() => {
      void mail.saveDraft({ ...payload(), replaceServerDraftId: draftId }).then((r) => { setDraftId(r.serverDraftId); void qc.invalidateQueries({ queryKey: ['mail', 'list'] }); }).catch(() => undefined);
    }, 4000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rcpt, subject, body, files]);
  const change = <T,>(fn: (v: T) => void) => (v: T) => { dirty.current = true; fn(v); };

  const addAddr = (f: Field, raw: string) => {
    const parts = raw.split(/[,;\s،]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    const next = parts.map((s) => (s.includes('@') ? s : `${s}@etsawaa.com`));
    dirty.current = true;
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
        dirty.current = true;
        setFiles((x) => x.map((f) => (f.blobId === temp ? up : f)));
      } catch { setFiles((x) => x.filter((f) => f.blobId !== temp)); toast(t('mail.uploadFailed')); }
    }
  };

  const send = async () => {
    const all = [...rcpt.to, ...rcpt.cc, ...rcpt.bcc];
    (['to', 'cc', 'bcc'] as Field[]).forEach((f) => typing[f] && addAddr(f, typing[f]));
    const bad = all.find((a) => !EMAIL.test(a.email));
    if (bad) { setError(t('mail.badAddress', { email: bad.email })); return; }
    if (!all.length && !typing.to.trim()) { setError(t('mail.needRecipient')); return; }
    if (files.some((f) => f.uploading)) { toast(t('mail.waitUpload')); return; }
    setSending(true); setError('');
    try {
      await mail.send({ ...payload(), quoteHead: quote?.head, quoteText: quote?.text, quoteHtml: quote?.html, draftIdToDelete: draftId });
      await qc.invalidateQueries({ queryKey: ['mail'] });
      toast(t('mail.sentToast')); router.back();
    } catch (e) {
      setError(e instanceof MailError ? (e.code === 'TOO_LARGE' ? t('mail.tooLarge') : e.code === 'BAD_ADDRESS' ? e.message : t('mail.sendFailed')) : t('mail.sendFailed'));
    } finally { setSending(false); }
  };
  const doDiscard = async () => {
    setDiscard(false);
    if (draftId) await mail.deleteDraft(draftId).catch(() => undefined);
    await qc.invalidateQueries({ queryKey: ['mail'] });
    router.back();
  };
  const insert = (text: string) => {
    const { start, end } = bodySel.current;
    dirty.current = true;
    setBody((b) => b.slice(0, start) + text + b.slice(end));
  };

  const recipients = (f: Field, label: string) => (
    <View style={{ borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: 8, gap: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Txt v="small" color={c.inkMuted} style={{ width: 44 }}>{label}</Txt>
        {rcpt[f].map((a) => (
          <Pressable key={a.email} onPress={() => { dirty.current = true; setRcpt((r) => ({ ...r, [f]: r[f].filter((x) => x.email !== a.email) })); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: EMAIL.test(a.email) ? c.blueSoft : c.brandSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Txt v="xs" color={EMAIL.test(a.email) ? c.blue : c.brand} style={{ fontFamily: font.bold }}>{a.name || a.email}</Txt>
            <Icon name="x" size={12} color={c.inkMuted} />
          </Pressable>
        ))}
        <TextInput value={typing[f]} onChangeText={(v) => { if (/[,;\s،]$/.test(v)) addAddr(f, v); else setTyping((x) => ({ ...x, [f]: v })); }}
          onFocus={() => setFocus(f)} onBlur={() => { if (typing[f]) addAddr(f, typing[f]); }} onSubmitEditing={() => addAddr(f, typing[f])}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder={rcpt[f].length ? '' : t('mail.rcptHint')} placeholderTextColor={c.inkFaint}
          style={{ flex: 1, minWidth: 120, fontFamily: font.medium, fontSize: 15, color: c.ink, paddingVertical: 4, textAlign: 'left' }} />
        {f === 'to' && !showCc ? <Pressable onPress={() => setShowCc(true)} hitSlop={6}><Txt v="xs" color={c.brand} style={{ fontFamily: font.bold }}>{t('mail.ccBcc')}</Txt></Pressable> : null}
      </View>
      {focus === f && suggestions.length ? (
        <View style={{ backgroundColor: c.card, borderRadius: 14, overflow: 'hidden' }}>
          {suggestions.map((d) => (
            <Pressable key={d.email} onPress={() => addAddr(f, d.email)} style={{ padding: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
              <Txt v="small" style={{ fontFamily: font.bold }}>{d.name || d.email}</Txt>
              <Txt v="xs" color={c.inkMuted}>{d.email}</Txt>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ backgroundColor: c.hero, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 12 }}>
        <Row gap={8}>
          <HeaderButton icon="x" label={t('Close')} onPress={() => router.back()} />
          <Txt v="title" color="#fff" style={{ flex: 1 }}>{t(p.mode === 'forward' ? 'mail.forward' : p.from ? 'mail.reply' : 'mail.compose')}</Txt>
          <HeaderButton icon="trash" label={t('mail.discard')} onPress={() => setDiscard(true)} />
          <Button small kind="ghost" icon="send" title={t(sending ? 'mail.sending' : 'mail.send')} disabled={sending} onPress={() => void send()} />
        </Row>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
        <Txt v="xs" color={c.inkMuted}>{t('mail.fromMe', { email: me })}</Txt>
        {recipients('to', t('mail.to'))}
        {showCc ? recipients('cc', t('mail.cc')) : null}
        {showCc ? recipients('bcc', t('mail.bcc')) : null}
        <TextInput value={subject} onChangeText={change(setSubject)} placeholder={t('mail.subject')} placeholderTextColor={c.inkFaint}
          style={{ fontFamily: font.bold, fontSize: 16, color: c.ink, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line, textAlign: 'auto' }} />
        <Row gap={6} style={{ paddingVertical: 8 }}>
          <Button small kind="ghost" icon="paperclip" title={t('mail.attach')} onPress={() => void attach()} />
          <Button small kind="ghost" icon="link" title={t('mail.link')} onPress={() => insert('https://')} />
          <Button small kind="ghost" icon="list" title={t('mail.bullets')} onPress={() => insert('\n• ')} />
        </Row>
        {files.map((f) => (
          <Row key={f.blobId} gap={10} style={{ backgroundColor: c.card, borderRadius: 14, padding: 10 }}>
            <Icon name={f.uploading ? 'loader' : 'file'} size={18} color={c.blue} />
            <View style={{ flex: 1 }}><Txt v="small" lines={1} style={{ fontFamily: font.bold }}>{f.name}</Txt><Txt v="xs" color={c.inkMuted}>{f.uploading ? t('mail.uploading') : sizeText(f.size)}</Txt></View>
            <Pressable onPress={() => { dirty.current = true; setFiles((x) => x.filter((y) => y.blobId !== f.blobId)); }} hitSlop={8}><Icon name="x" size={18} color={c.inkMuted} /></Pressable>
          </Row>
        ))}
        <TextInput value={body} onChangeText={change(setBody)} multiline placeholder={t('mail.bodyHint')} placeholderTextColor={c.inkFaint}
          onSelectionChange={(e) => { bodySel.current = e.nativeEvent.selection; }}
          style={{ minHeight: 260, fontFamily: font.regular, fontSize: 16, lineHeight: 24, color: c.ink, textAlignVertical: 'top', textAlign: 'auto', paddingTop: 8 }} />
        {quote ? <View style={{ borderStartWidth: 3, borderStartColor: c.line, paddingStart: 10, gap: 4 }}><Txt v="xs" color={c.inkMuted}>{quote.head}</Txt><Txt v="xs" color={c.inkMuted} lines={8}>{quote.text}</Txt></View> : null}
        {error ? <Note icon="circle-alert" tone="red">{error}</Note> : null}
        {draftId ? <Txt v="xs" color={c.inkFaint}>{t('mail.draftSaved')}</Txt> : null}
      </ScrollView>
      <Popup visible={discard} onClose={() => setDiscard(false)}>
        <Txt v="h2">{t('mail.discardTitle')}</Txt>
        <Txt v="body" color={c.inkMuted}>{t('mail.discardBody')}</Txt>
        <Row><Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => setDiscard(false)} /><Button title={t('mail.discard')} style={{ flex: 1 }} onPress={() => void doDiscard()} /></Row>
      </Popup>
    </KeyboardAvoidingView>
  );
}
