import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, type Palette, type ThemeName } from './tokens';
import { usePrefs } from '../state/prefs';

type Theme = { name: ThemeName; c: Palette; dark: boolean; fontFallback: boolean };
const ThemeCtx = createContext<Theme>({ name: 'light', c: palettes.light, dark: false, fontFallback: false });

export function ThemeProvider({ children, fontFallback = false }: { children: ReactNode; fontFallback?: boolean }) {
  const system = useColorScheme();
  const choice = usePrefs((s) => s.theme);
  const name: ThemeName = choice === 'system' ? (system === 'dark' ? 'dark' : 'light') : choice;
  const value = useMemo(() => ({ name, c: palettes[name], dark: name === 'dark', fontFallback }), [name, fontFallback]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);

/** Inside the page header: cards, fields and chips turn soft grey, because the header is as white as a card. */
export function HeroTheme({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const value = useMemo(() => ({ ...theme, c: { ...theme.c, card: theme.c.onHeroSoft, cardAlt: theme.c.heroPress, line: theme.c.heroTrack } }), [theme]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

/** Sheets and popups opened from the header go back to the normal page colours. */
export function PageTheme({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const value = useMemo(() => ({ ...theme, c: palettes[theme.name] }), [theme]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}
