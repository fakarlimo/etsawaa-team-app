import { useState, type ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Icon } from '../../ui/primitives';

/**
 * The six reactions the website and database know (keys stay the same), shown as real emoji.
 * The owner asked for real, animated emoji here (2026-12-12), unlike the rest of the UI.
 */
export const REACTIONS = [
  { key: 'like', emoji: '\u{1F44D}', code: '1f44d', label: 'Like' },
  { key: 'heart', emoji: '\u{2764}\u{FE0F}', code: '2764_fe0f', label: 'Love' },
  { key: 'laugh', emoji: '\u{1F602}', code: '1f602', label: 'Funny' },
  { key: 'wow', emoji: '\u{1F62E}', code: '1f62e', label: 'Surprised' },
  { key: 'sad', emoji: '\u{1F622}', code: '1f622', label: 'Sad' },
  { key: 'thanks', emoji: '\u{1F64F}', code: '1f64f', label: 'Thanks' },
] as const;
export const emojiOf = (key: string) => REACTIONS.find((r) => r.key === key)?.emoji ?? '';

/** Google Noto animated emoji (loaded once, then kept in the image cache); the plain emoji shows until it loads. */
export function AnimatedEmoji({ code, emoji, size }: { code: string; emoji: string; size: number }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {!ready || failed ? <Text style={{ fontSize: size * 0.8, lineHeight: size }}>{emoji}</Text> : null}
      {!failed ? (
        <Image source={{ uri: `https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.webp` }} cachePolicy="disk" autoplay
          onLoad={() => setReady(true)} onError={() => setFailed(true)}
          style={{ position: 'absolute', width: size, height: size, opacity: ready ? 1 : 0 }} contentFit="contain" />
      ) : null}
    </View>
  );
}

export type MenuItem = { id: string; label: string; icon: string; danger?: boolean };

/**
 * Long-press menu like WhatsApp: the screen blurs, the reaction bar floats above the message,
 * the message itself stays visible, and the actions sit in a card under it.
 */
export function MessageSheet({ own, preview, items, mine, canReact, onReact, onAction, onClose }: {
  own: boolean; preview: ReactNode; items: MenuItem[]; mine: string[]; canReact: boolean;
  onReact: (key: string) => void; onAction: (id: string) => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const side = own ? 'flex-end' : 'flex-start';
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} style={{ flex: 1 }}>
        <BlurView intensity={dark ? 40 : 30} tint={dark ? 'dark' : 'light'} style={{ position: 'absolute', inset: 0 }} />
        <Pressable accessibilityLabel="close" onPress={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.35)' }} />
        <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 12, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12, gap: 10 }}>
          {canReact ? (
            <Animated.View entering={ZoomIn.springify().damping(15).stiffness(180)}
              style={{ alignSelf: side, flexDirection: 'row', gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 999, backgroundColor: c.card, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 10 }}>
              {REACTIONS.map((r, i) => (
                <Animated.View key={r.key} entering={ZoomIn.delay(40 + i * 35).springify().damping(12)}>
                  <Pressable accessibilityLabel={t(r.label)} onPress={() => { void Haptics.selectionAsync(); onReact(r.key); onClose(); }}
                    style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: mine.includes(r.key) ? c.cardAlt : 'transparent', transform: [{ scale: pressed ? 1.25 : 1 }] })}>
                    <AnimatedEmoji code={r.code} emoji={r.emoji} size={34} />
                  </Pressable>
                </Animated.View>
              ))}
            </Animated.View>
          ) : null}
          <View pointerEvents="none" style={{ maxHeight: '45%' }}>{preview}</View>
          <Animated.View entering={ZoomIn.delay(60).springify().damping(18).stiffness(200)}
            style={{ alignSelf: side, minWidth: 230, borderRadius: 20, backgroundColor: c.card, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 }}>
            {items.map((it, i) => (
              <Pressable key={it.id} onPress={() => { onClose(); onAction(it.id); }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 13, backgroundColor: pressed ? c.cardAlt : 'transparent', borderTopWidth: i ? 0.5 : 0, borderColor: c.line })}>
                <Icon name={it.icon} size={21} color={it.danger ? c.brand : c.ink} />
                <Text style={{ fontFamily: font.medium, fontSize: 16, color: it.danger ? c.brand : c.ink }}>{t(it.label)}</Text>
              </Pressable>
            ))}
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}
