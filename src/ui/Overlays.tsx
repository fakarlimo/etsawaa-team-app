import { useEffect, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { PageTheme, useTheme } from '../theme/ThemeProvider';
import { font, radius } from '../theme/tokens';
import { AppModal } from './AppModal';
import { Icon, Row, Txt } from './primitives';

/**
 * Bottom sheet for every form. It only ever opens from a button.
 * Closes with the X, a tap outside, or the phone's back.
 */
type SheetProps = { visible: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode };
export function Sheet(props: SheetProps) {
  return <PageTheme><SheetBody {...props} /></PageTheme>;
}
function SheetBody({ visible, onClose, title, children, footer }: SheetProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="close" onPress={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: c.scrim }} />
        <Animated.View entering={SlideInDown.duration(240)} exiting={SlideOutDown.duration(200)}
          style={{ maxHeight: '90%', backgroundColor: c.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet }}>
          <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: c.line, alignSelf: 'center', marginTop: 10 }} />
          <Row style={{ justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 }}>
            <Txt v="h2" style={{ flex: 1 }}>{title}</Txt>
            <Pressable accessibilityRole="button" accessibilityLabel="close" onPress={onClose}
              style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="x" size={20} />
            </Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 18, gap: 14 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer ? (
            <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 14 + insets.bottom, borderTopWidth: 1, borderTopColor: c.line }}>{footer}</View>
          ) : <View style={{ height: insets.bottom }} />}
        </Animated.View>
      </KeyboardAvoidingView>
    </AppModal>
  );
}

/** Centred popup. `locked` popups cannot be dismissed (mandatory windows). */
type PopupProps = { visible: boolean; onClose?: () => void; locked?: boolean; children: ReactNode };
export function Popup(props: PopupProps) {
  return <PageTheme><PopupBody {...props} /></PageTheme>;
}
function PopupBody({ visible, onClose, locked, children }: PopupProps) {
  const { c } = useTheme();
  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!locked) onClose?.(); }} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
        <Pressable disabled={locked} onPress={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: c.scrim }} />
        <Animated.View entering={ZoomIn.duration(200)} style={{ backgroundColor: c.surface, borderRadius: 28, padding: 22, gap: 14, maxHeight: '92%' }}>
          <ScrollView contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </Animated.View>
      </View>
    </AppModal>
  );
}

/* ---------- toast ---------- */
type ToastAction = { label: string; onPress: () => void };
const useToastStore = create<{ text: string | null; action: ToastAction | null; seq: number; show: (t: string, a?: ToastAction) => void; hide: () => void }>((set) => ({
  text: null, action: null, seq: 0,
  show: (text, action) => set((s) => ({ text, action: action ?? null, seq: s.seq + 1 })),
  hide: () => set({ text: null, action: null }),
}));
/** Short message at the bottom. Pass an action for an "Undo" button. */
/**
 * Wait until a closing Sheet/Popup is gone. iOS cannot show the photo, camera or file picker
 * while another screen (our modal) is still closing: the picker then silently never opens.
 */
export const afterModal = () => new Promise<void>((resolve) => setTimeout(resolve, Platform.OS === 'ios' ? 600 : 80));

export const clearToast = () => useToastStore.getState().hide();
export const toast = (t: string, action?: ToastAction) => useToastStore.getState().show(t, action);

export function ToastHost() {
  const { c, dark } = useTheme();
  const { text, action, seq, hide } = useToastStore();
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(hide, action ? 5000 : 1900);
    return () => clearTimeout(id);
  }, [text, seq, hide, action]);
  if (!text) return null;
  return (
    <Animated.View key={seq} entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} pointerEvents="box-none"
      style={{ position: 'absolute', bottom: 110, left: 16, right: 16, alignItems: 'center' }}>
      <View style={{ backgroundColor: c.ink, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Txt v="bodyBold" color={c.surface} style={{ fontFamily: font.bold, flexShrink: 1 }}>{text}</Txt>
        {action ? <Pressable onPress={() => { action.onPress(); hide(); }} hitSlop={8}><Txt v="bodyBold" color={!dark ? '#FF8A8F' : '#C8101A'} style={{ fontFamily: font.heavy }}>{action.label}</Txt></Pressable> : null}
      </View>
    </Animated.View>
  );
}
