import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Avatar, Icon, Txt } from '../../ui/primitives';
import { CheckCircle } from '../../ui/controls';
import { isStarred, isUnread, mailTime, senderOf, useMailPhotos, type ListItem } from './data';

/** One message in a list. Swipe one way to archive, the other to delete; long press starts selection. */
export const MailRow = memo(function MailRow({ m, selecting, selected, onPress, onLongPress, onArchive, onDelete, showTo }: {
  m: ListItem; selecting?: boolean; selected?: boolean; onPress: () => void; onLongPress?: () => void;
  onArchive?: () => void; onDelete?: () => void; showTo?: boolean;
}) {
  const { c } = useTheme();
  const { t, i18n } = useTranslation();
  const unread = isUnread(m);
  const photoOf = useMailPhotos();
  const who = showTo ? (m.to?.[0]?.name || m.to?.[0]?.email || '') : senderOf(m);
  const action = (icon: string, label: string, bg: string) => (
    <View style={{ width: 96, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
      <Icon name={icon} size={22} color="#fff" />
      <Text style={{ fontFamily: font.bold, color: '#fff', fontSize: 12 }}>{label}</Text>
    </View>
  );
  const row = (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={420}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: selected ? c.brandSoft : pressed ? c.cardAlt : c.card, alignItems: 'flex-start' })}>
      {selecting ? <View style={{ paddingTop: 10 }}><CheckCircle on={!!selected} /></View> : <Avatar uri={photoOf(showTo ? m.to?.[0]?.email : m.from?.[0]?.email)} name={who} size={42} />}
      <View style={{ flex: 1, gap: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Txt v={unread ? 'bodyBold' : 'body'} lines={1} style={{ flex: 1, fontFamily: unread ? font.heavy : font.medium }}>{who || t('mail.noSender')}</Txt>
          <Txt v="xs" color={unread ? c.brand : c.inkMuted}>{mailTime(m.receivedAt, i18n.language)}</Txt>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Txt v="small" lines={1} style={{ flex: 1, fontFamily: unread ? font.bold : font.regular }}>{m.subject || t('mail.noSubject')}</Txt>
          {m.hasAttachment ? <Icon name="paperclip" size={14} color={c.inkFaint} /> : null}
          {isStarred(m) ? <Icon name="star" size={15} color="#F5B301" /> : null}
          {unread ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.brand }} /> : null}
        </View>
        <Txt v="xs" color={c.inkMuted} lines={1}>{m.preview}</Txt>
      </View>
    </Pressable>
  );
  if (selecting || (!onArchive && !onDelete)) return row;
  return (
    <ReanimatedSwipeable friction={2} overshootFriction={8} rightThreshold={60} leftThreshold={60}
      renderLeftActions={onArchive ? () => action('archive', t('mail.archive'), c.blue) : undefined}
      renderRightActions={onDelete ? () => action('trash', t('Delete'), c.brand) : undefined}
      onSwipeableOpen={(dir) => { if (dir === 'right') onArchive?.(); else onDelete?.(); }}>
      {row}
    </ReanimatedSwipeable>
  );
});
