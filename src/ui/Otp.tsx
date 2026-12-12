import { useRef, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';
import { useTranslation } from 'react-i18next';
import { Icon } from './primitives';

const digits = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/\D/g, '').slice(0, 6);

/**
 * Six boxes for a verification code. One real (nearly transparent) field takes typing,
 * long-press paste and one-time-code autofill. Pasted text may hold spaces or dashes
 * ("123 456"), so there is no maxLength: the digits are cleaned instead.
 */
export function OtpInput({ value, onChange, onComplete, disabled }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  const take = (text: string) => { const v = digits(text); onChange(v); if (v.length === 6) onComplete?.(v); };
  const paste = async () => { const text = await Clipboard.getStringAsync().catch(() => ''); if (digits(text)) take(text); else ref.current?.focus(); };
  return (
    <View style={{ gap: 10, alignSelf: 'stretch' }}>
      <Pressable onPress={() => ref.current?.focus()} style={{ flexDirection: 'row', gap: 6, direction: 'ltr', alignSelf: 'stretch' }} accessibilityLabel="code">
        {Array.from({ length: 6 }, (_, i) => {
          const active = i === Math.min(value.length, 5);
          return (
            <View key={i} style={{ flex: 1, maxWidth: 52, aspectRatio: 0.82, borderRadius: 14, borderWidth: 2, borderColor: active ? c.brand : c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: font.heavy, fontSize: 24, color: c.ink }}>{value[i] ?? ''}</Text>
            </View>
          );
        })}
        <TextInput ref={ref} value={value} editable={!disabled} autoFocus keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code"
          onChangeText={take} contextMenuHidden={false}
          style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, opacity: 0.02, color: 'transparent' }} caretHidden selectionColor="transparent" />
      </Pressable>
      <Pressable onPress={() => void paste()} disabled={disabled} hitSlop={8}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 6 }}>
        <Icon name="clipboard-paste" size={18} color={c.brand} />
        <Text style={{ fontFamily: font.bold, fontSize: 15, color: c.brand }}>{t('pasteCode')}</Text>
      </Pressable>
    </View>
  );
}
