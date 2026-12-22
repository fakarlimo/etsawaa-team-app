import { Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/primitives';
import { useTheme } from '../../theme/ThemeProvider';
import { useCalls } from './callStore';

/** Voice and video buttons in a conversation header (direct and group chats). */
export function CallButtons({ chatId, label }: { chatId: string; label: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const start = (kind: 'audio' | 'video') => void useCalls.getState().start({ chat_id: chatId, label }, kind);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Voice call')} hitSlop={8} onPress={() => start('audio')}><Icon name="phone" size={21} color={c.onHero} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Video call')} hitSlop={8} onPress={() => start('video')}><Icon name="video" size={22} color={c.onHero} /></Pressable>
    </>
  );
}
