import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { usePathname } from 'expo-router';
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Row, Txt } from '../../ui/primitives';
import { useBarSpace } from './barSpace';

type Note = { id: string; icon: string; title: string; hint: string; onPress: () => void };
/** One short message over the page: a missed call, or a chat message that arrives during a call. */
export const useBanner = create<{ note: Note | null }>(() => ({ note: null }));

export function Banner() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const space = useBarSpace();
  const onCall = usePathname() === '/call';
  const note = useBanner((s) => s.note);
  const id = note?.id;
  useEffect(() => {
    if (!id) return;
    const timer = setTimeout(() => useBanner.setState({ note: null }), 7_000);
    return () => clearTimeout(timer);
  }, [id]);
  if (!note) return null;
  const close = () => useBanner.setState({ note: null });
  return (
    <Animated.View key={note.id} entering={FadeInUp.duration(200)} exiting={FadeOut.duration(150)} pointerEvents="box-none"
      style={{ position: 'absolute', left: 12, right: 12, top: insets.top + (onCall ? 76 : 8 + space), zIndex: 30 }}>
      <Row gap={10} style={{ backgroundColor: c.card, borderRadius: 18, padding: 10, borderWidth: 1, borderColor: c.line, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 14 }}>
        <Pressable accessibilityRole="button" onPress={() => { close(); note.onPress(); }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
          <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={note.icon} size={20} color={c.brand} /></View>
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <Txt v="bodyBold" lines={1}>{note.title}</Txt>
            <Txt v="xs" color={c.inkMuted} lines={1}>{note.hint}</Txt>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={close} hitSlop={6} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={18} color={c.inkMuted} /></Pressable>
      </Row>
    </Animated.View>
  );
}
