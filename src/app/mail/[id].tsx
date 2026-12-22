import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { mail } from '../../api/mail';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Screen } from '../../ui/Screen';
import { Avatar, Button, Card, HeaderButton, Icon, Row, Txt } from '../../ui/primitives';
import { Note } from '../../ui/controls';
import { Sheet, toast } from '../../ui/Overlays';
import { GROUP_COLORS, ROLE_ICON, ROLE_LABEL, isStarred, sizeText, useMailboxes, useMailPhotos, useMessage, type Addr } from '../../features/mail/data';

const addrText = (list: Addr[]) => list.map((a) => (a.name ? `${a.name} <${a.email}>` : a.email)).join('، ');

export default function MailRead() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c, dark } = useTheme();
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [images, setImages] = useState(false);
  const q = useMessage(id, images);
  const photoOf = useMailPhotos();
  const boxes = useMailboxes();
  const [height, setHeight] = useState(200);
  const [details, setDetails] = useState(false);
  const [more, setMore] = useState(false);
  const [move, setMove] = useState(false);
  const m = q.data;
  const list = boxes.data ?? [];
  const inJunk = !!m && list.some((b) => b.role === 'junk' && m.mailboxIds[b.id]);
  useEffect(() => {
    if (m && !m.keywords.$seen) void mail.action('seen', [m.id]).then(() => qc.invalidateQueries({ queryKey: ['mail', 'list'] }));
  }, [m, qc]);
  const act = async (action: string, msg: string, target?: string, back = false) => {
    if (!m) return;
    try {
      await mail.action(action, [m.id], target);
      await qc.invalidateQueries({ queryKey: ['mail'] });
      toast(msg);
      if (back) router.back();
    } catch { toast(t('Something went wrong')); }
  };
  const open = async (a: { blobId: string; name: string; type: string }) => {
    try { toast(t('mail.downloading')); const uri = await mail.download(a.blobId, a.name, a.type); await Sharing.shareAsync(uri, { mimeType: a.type, dialogTitle: a.name }); }
    catch { toast(t('Something went wrong')); }
  };
  const reply = (mode: 'reply' | 'all' | 'forward') => router.push({ pathname: '/mail/compose', params: { from: m?.id, mode } });
  const css = `body{margin:0;padding:0;font-family:-apple-system,Roboto,sans-serif;font-size:15px;line-height:1.55;color:${dark ? '#F2F2F3' : '#1B1416'};background:transparent;word-wrap:break-word}img{max-width:100%;height:auto}a{color:${c.blue}}table{max-width:100%}pre{white-space:pre-wrap}`;
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body dir="auto">${m?.html ?? ''}</body></html>`;
  const measure = `(function(){function s(){window.ReactNativeWebView.postMessage(String(document.documentElement.scrollHeight))}s();new ResizeObserver(s).observe(document.body);window.addEventListener('load',s)})();true;`;
  return (
    <Screen title={m?.subject || t('mail.noSubject')} loading={q.isLoading}
      actions={<>
        <HeaderButton icon={m && isStarred(m) ? 'star-off' : 'star'} label={t('mail.star')} onPress={() => m && void act(isStarred(m) ? 'unflag' : 'flag', t('Saved successfully'))} />
        <HeaderButton icon="ellipsis-vertical" label={t('More')} onPress={() => setMore(true)} />
      </>}
      footer={m ? (
        <Row gap={8} style={{ padding: 12, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.surface }}>
          <Button small kind="primary" icon="reply" title={t('mail.reply')} style={{ flex: 1 }} onPress={() => reply('reply')} />
          <Button small kind="ghost" icon="reply-all" title={t('mail.replyAll')} style={{ flex: 1 }} onPress={() => reply('all')} />
          <Button small kind="ghost" icon="forward" title={t('mail.forward')} style={{ flex: 1 }} onPress={() => reply('forward')} />
        </Row>
      ) : undefined}>
      {q.isError ? <Note icon="circle-alert" tone="red">{t('Something went wrong')}</Note> : null}
      <Txt v="h2">{m?.subject || t('mail.noSubject')}</Txt>
      <Card>
        <Pressable onPress={() => setDetails(!details)}>
          <Row>
            <Avatar uri={photoOf(m?.from?.[0]?.email)} name={m?.from?.[0]?.name || m?.from?.[0]?.email || 'Mail'} size={44} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt v="bodyBold" lines={1}>{m?.from?.[0]?.name || m?.from?.[0]?.email || 'Loading sender'}</Txt>
              <Txt v="xs" color={c.inkMuted} lines={1}>{m ? new Date(m.receivedAt).toLocaleString(i18n.language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }) : 'Loading date'}</Txt>
            </View>
            <Icon name={details ? 'chevron-up' : 'chevron-down'} size={18} color={c.inkMuted} />
          </Row>
        </Pressable>
        {details && m ? (
          <View style={{ gap: 6 }}>
            {[['mail.from', m.from ?? []], ['mail.to', m.to ?? []], ['mail.cc', m.cc], ['mail.bcc', m.bcc]].filter(([, l]) => (l as Addr[]).length).map(([k, l]) => (
              <Row key={k as string} gap={8} style={{ alignItems: 'flex-start' }}>
                <Txt v="xs" color={c.inkMuted} style={{ width: 50 }}>{t(k as string)}</Txt>
                <Txt v="xs" style={{ flex: 1, writingDirection: 'ltr' }}>{addrText(l as Addr[])}</Txt>
              </Row>
            ))}
          </View>
        ) : null}
      </Card>
      {m?.blockedImages && !images ? (
        <Pressable onPress={() => setImages(true)}><Note icon="image">{t('mail.imagesHidden')}</Note></Pressable>
      ) : null}
      <View style={{ backgroundColor: c.card, borderRadius: 24, padding: 14, minHeight: 120 }}>
        {m ? (
          <WebView originWhitelist={['*']} source={{ html }} style={{ height, backgroundColor: 'transparent' }} scrollEnabled={false}
            injectedJavaScript={measure} onMessage={(e) => { const h = Number(e.nativeEvent.data); if (h > 0) setHeight(Math.min(h + 8, 20000)); }}
            onShouldStartLoadWithRequest={(r) => { if (r.url.startsWith('http') || r.url.startsWith('mailto:')) { void Linking.openURL(r.url); return false; } return true; }}
            javaScriptEnabled setSupportMultipleWindows={false} />
        ) : q.isLoading ? <ActivityIndicator accessibilityLabel={t('Loading')} color={c.brand} /> : null}
      </View>
      {m?.attachments.length ? (
        <Card style={{ gap: 4 }}>
          <Txt v="bodyBold">{t('mail.attachments', { count: m.attachments.length })}</Txt>
          {m.attachments.map((a) => (
            <Pressable key={a.blobId} onPress={() => void open(a)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
              <Icon name={a.type.startsWith('image/') ? 'image' : 'file'} size={20} color={c.blue} />
              <View style={{ flex: 1 }}><Txt v="small" lines={1} style={{ fontFamily: font.bold }}>{a.name}</Txt><Txt v="xs" color={c.inkMuted}>{sizeText(a.size)}</Txt></View>
              <Icon name="download" size={19} color={c.inkMuted} />
            </Pressable>
          ))}
        </Card>
      ) : null}
      <Sheet visible={more} onClose={() => setMore(false)} title={t('More')}>
        <View style={{ backgroundColor: c.card, borderRadius: 20, overflow: 'hidden' }}>
          {[
            ['mail', t('mail.markUnread'), () => act('unread', t('Saved successfully'), undefined, true)],
            ['folder-input', t('mail.moveTo'), () => setMove(true)],
            [inJunk ? 'shield-check' : 'shield-alert', t(inJunk ? 'mail.notSpam' : 'mail.reportSpam'), () => act(inJunk ? 'notspam' : 'spam', t('Saved successfully'), undefined, true)],
            ['trash', t('Delete'), () => act('trash', t('mail.movedToTrash'), undefined, true)],
          ].map(([icon, label, fn], i) => (
            <Pressable key={label as string} onPress={() => { setMore(false); void (fn as () => void)(); }} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 15, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              <Icon name={icon as string} size={20} color={icon === 'trash' ? c.brand : c.ink} />
              <Txt v="bodyBold" color={icon === 'trash' ? c.brand : c.ink}>{label as string}</Txt>
            </Pressable>
          ))}
        </View>
      </Sheet>
      <Sheet visible={move} onClose={() => setMove(false)} title={t('mail.moveTo')}>
        <View style={{ backgroundColor: c.card, borderRadius: 20, overflow: 'hidden' }}>
          {list.filter((b) => !m?.mailboxIds[b.id] && b.role !== 'drafts').map((b, i) => (
            <Pressable key={b.id} onPress={() => { setMove(false); void act('move', t('mail.movedTo', { name: b.role ? t(ROLE_LABEL[b.role] ?? b.name) : b.name }), b.id, true); }}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 15, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              {b.role ? <Icon name={ROLE_ICON[b.role] ?? 'folder'} size={20} color={c.inkMuted} /> : <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: GROUP_COLORS[b.color ?? 'slate'] }} />}
              <Txt v="bodyBold">{b.role ? t(ROLE_LABEL[b.role] ?? b.name) : b.name}</Txt>
            </Pressable>
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}
