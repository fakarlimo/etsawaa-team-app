import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeOut } from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeProvider';
import { HugMeaning } from '../../ui/HugMeaning';
import { useCalls } from '../calls/callStore';

const SHOWN_MS = 2200;

/** First thing after the phone's own splash: the HUG logo and what its letters mean. A tap skips it; a call hides it. */
export function HugSplash() {
  const { c, dark } = useTheme();
  const [on, setOn] = useState(true);
  const calling = useCalls((s) => !!s.active);
  useEffect(() => { const id = setTimeout(() => setOn(false), SHOWN_MS); return () => clearTimeout(id); }, []);
  if (!on || calling) return null;
  return (
    <Animated.View exiting={FadeOut.duration(300)} style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, zIndex: 50, elevation: 50, backgroundColor: dark ? c.surface : c.hero }}>
      <Pressable accessibilityRole="button" onPress={() => setOn(false)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 26 }}>
        <View style={{ width: '100%', maxWidth: 420, alignItems: 'center', gap: 26 }}>
          <Image source={require('../../../assets/brand/hug-logo.webp')} style={{ width: 210, height: 199 }} contentFit="contain" />
          <HugMeaning title={false} />
        </View>
      </Pressable>
    </Animated.View>
  );
}
