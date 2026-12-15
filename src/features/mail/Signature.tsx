import { Linking, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Sheet } from '../../ui/Overlays';
import { Icon, Row, Txt } from '../../ui/primitives';
import type { MailSignature } from './data';

export type SigAlign = 'left' | 'center' | 'right';
const MANAGE_URL = 'https://mail.etsawaa.com/settings?tab=signatures';
const ALIGNS: { key: SigAlign; icon: string; label: string }[] = [
  { key: 'left', icon: 'text-align-start', label: 'Left' },
  { key: 'center', icon: 'text-align-center', label: 'Center' },
  { key: 'right', icon: 'text-align-end', label: 'Right' },
];

/** How the chosen signature will look under the message (the server adds the real one when sending). */
export function SignaturePreview({ sig, photo, align, onAlign, onRemove }: {
  sig: MailSignature; photo: string | null; align: SigAlign; onAlign: (a: SigAlign) => void; onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const width = Math.min(240, sig.imageWidth || 220);
  const lines = (sig.details ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const items = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10 }}>
      <Row gap={8}>
        <Txt v="xs" color={c.inkMuted} style={{ flex: 1 }}>{t('Signature')}: {sig.name}</Txt>
        <Pressable accessibilityLabel={t('Remove signature')} onPress={onRemove} hitSlop={8}><Icon name="x" size={16} color={c.inkMuted} /></Pressable>
      </Row>
      {/* Mail goes out left-to-right, so the preview is laid out left-to-right too. */}
      <View style={{ direction: 'ltr', alignItems: items, gap: 6, backgroundColor: '#fff', borderRadius: 12, padding: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {sig.showPhoto && photo ? <Image source={{ uri: photo }} style={{ width: 48, height: 48, borderRadius: 24 }} contentFit="cover" /> : null}
          <View style={{ gap: 2, alignItems: items }}>
            {sig.imageAbsoluteUrl ? <Image source={{ uri: sig.imageAbsoluteUrl }} style={{ width, height: width / 3.2 }} contentFit="contain" />
              : !lines.length ? <Txt v="bodyBold" color="#1F1A1B">{sig.name}</Txt> : null}
            {lines.map((l, i) => <Txt key={i} v="small" color="#4B4245">{l}</Txt>)}
          </View>
        </View>
      </View>
      <Row gap={6}>
        {ALIGNS.map((a) => (
          <Pressable key={a.key} accessibilityLabel={t(a.label)} onPress={() => onAlign(a.key)}
            style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4, paddingVertical: 6, borderRadius: 10, backgroundColor: align === a.key ? c.blueSoft : c.cardAlt }}>
            <Icon name={a.icon} size={15} color={align === a.key ? c.blue : c.inkMuted} />
            <Txt v="xs" color={align === a.key ? c.blue : c.inkMuted} style={{ fontFamily: font.bold }}>{t(a.label)}</Txt>
          </Pressable>
        ))}
      </Row>
    </View>
  );
}

/** The saved signatures (made on the web), "No signature", and a link to manage them. */
export function SignatureMenu({ visible, onClose, items, chosen, defaultId, onPick }: {
  visible: boolean; onClose: () => void; items: MailSignature[]; chosen: string | null; defaultId: string | null; onPick: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const row = (id: string | null, title: string, sub?: string) => (
    <Pressable key={id ?? 'none'} onPress={() => { onPick(id); onClose(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
      <Icon name={chosen === id ? 'circle-check' : 'circle'} size={20} color={chosen === id ? c.blue : c.inkFaint} />
      <View style={{ flex: 1 }}><Txt v="body">{title}</Txt>{sub ? <Txt v="xs" color={c.inkMuted}>{sub}</Txt> : null}</View>
    </Pressable>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title={t('Signature')}>
      {row(null, t('No signature'))}
      {items.map((s) => row(s.id, s.name, s.id === defaultId ? t('Main signature') : undefined))}
      {!items.length ? <Txt v="small" color={c.inkMuted}>{t('You have no saved signatures yet.')}</Txt> : null}
      <Pressable onPress={() => void Linking.openURL(MANAGE_URL)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}>
        <Icon name="external-link" size={16} color={c.blue} /><Txt v="small" color={c.blue} style={{ fontFamily: font.bold }}>{t('Manage signatures')}</Txt>
      </Pressable>
    </Sheet>
  );
}
