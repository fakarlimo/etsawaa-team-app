import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, type Palette, type ThemeName } from './tokens';
import { usePrefs } from '../state/prefs';

type Theme = { name: ThemeName; c: Palette; dark: boolean };
const ThemeCtx = createContext<Theme>({ name: 'light', c: palettes.light, dark: false });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const choice = usePrefs((s) => s.theme);
  const name: ThemeName = choice === 'system' ? (system === 'dark' ? 'dark' : 'light') : choice;
  const value = useMemo(() => ({ name, c: palettes[name], dark: name === 'dark' }), [name]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);
