import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { kv } from './storage';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type LangChoice = 'system' | 'ar' | 'en';

type Prefs = {
  theme: ThemeChoice;
  lang: LangChoice;
  /** Home sections the person folded away, by id. Sections start open. */
  folded: Record<string, boolean>;
  toggleFold: (id: string) => void;
  setTheme: (t: ThemeChoice) => void;
  setLang: (l: LangChoice) => void;
};

/** Small user preferences kept on the device. */
export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      theme: 'system',
      lang: 'system',
      folded: {},
      toggleFold: (id) => set((s) => ({ folded: { ...s.folded, [id]: !s.folded[id] } })),
      setTheme: (theme) => set({ theme }),
      setLang: (lang) => set({ lang }),
    }),
    { name: 'prefs', storage: createJSONStorage(() => kv) },
  ),
);
