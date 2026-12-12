import { I18nManager, type TextStyle } from 'react-native';

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LTR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;

/** Direction of a text from its first strong letter (Arabic -> rtl, Latin -> ltr), or null when it has none. */
export function textDirection(text?: string | null): 'rtl' | 'ltr' | null {
  if (!text) return null;
  for (const ch of text) {
    if (RTL.test(ch)) return 'rtl';
    if (LTR.test(ch)) return 'ltr';
  }
  return null;
}

/**
 * Style that writes and aligns a text by its own language, whatever the app language is:
 * Arabic starts at the right even in the English app, English starts at the left in the Arabic app.
 * React Native swaps left/right when the app runs right-to-left, so the physical side is converted.
 * Empty text follows the app direction.
 */
export function dirStyle(text?: string | null): Pick<TextStyle, 'writingDirection' | 'textAlign'> {
  const appRtl = I18nManager.isRTL;
  const dir = textDirection(text) ?? (appRtl ? 'rtl' : 'ltr');
  const physical = dir === 'rtl' ? 'right' : 'left';
  const swap = appRtl && I18nManager.doLeftAndRightSwapInRTL !== false;
  return { writingDirection: dir, textAlign: swap ? (physical === 'right' ? 'left' : 'right') : physical };
}
