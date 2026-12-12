import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { kv } from './storage';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type LangChoice = 'system' | 'ar' | 'en';

type Prefs = {
  theme: ThemeChoice;
  lang: LangChoice;
  setTheme: (t: ThemeChoice) => void;
  setLang: (l: LangChoice) => void;
};

/** Small user preferences kept on the device. */
export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      theme: 'system',
      lang: 'system',
      setTheme: (theme) => set({ theme }),
      setLang: (lang) => set({ lang }),
    }),
    { name: 'prefs', storage: createJSONStorage(() => kv) },
  ),
);
