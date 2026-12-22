import { Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/primitives';
import { useCalls } from './callStore';

/** Voice and video buttons in a conversation header (direct and group chats). */
export function CallButtons({ chatId, label, color = '#fff' }: { chatId: string; label: string; color?: string }) {
  const { t } = useTranslation();
  const start = (kind: 'audio' | 'video') => void useCalls.getState().start({ chat_id: chatId, label }, kind);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Voice call')} hitSlop={8} onPress={() => start('audio')}><Icon name="phone" size={21} color={color} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Video call')} hitSlop={8} onPress={() => start('video')}><Icon name="video" size={22} color={color} /></Pressable>
    </>
  );
}
