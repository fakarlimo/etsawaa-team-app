import { useRef, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { font } from '../theme/tokens';

const digits = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/\D/g, '').slice(0, 6);

/** Six boxes for a verification code. One hidden field takes typing and paste (and SMS/one-time-code autofill). */
export function OtpInput({ value, onChange, onComplete, disabled }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean }) {
  const { c } = useTheme();
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', direction: 'ltr' }} accessibilityLabel="code">
      {Array.from({ length: 6 }, (_, i) => {
        const active = i === Math.min(value.length, 5);
        return (
          <View key={i} style={{ width: 46, height: 56, borderRadius: 14, borderWidth: 2, borderColor: active ? c.brand : c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: font.heavy, fontSize: 24, color: c.ink }}>{value[i] ?? ''}</Text>
          </View>
        );
      })}
      <TextInput ref={ref} value={value} editable={!disabled} autoFocus keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6}
        onChangeText={(t) => { const v = digits(t); onChange(v); if (v.length === 6) onComplete?.(v); }}
        style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%' }} caretHidden />
    </Pressable>
  );
}
