import { create } from 'zustand';
import { secure } from './storage';

export const KEY = 'etsawaa_switch_back';
export type SwitchBack = { access_token: string; refresh_token: string; admin_name: string; target_id: string; target_name: string };

export const useSwitchBack = create<{ info: SwitchBack | null; load: (id: string) => Promise<void> }>((set) => ({
  info: null,
  async load(id) {
    const revision = generation;
    const raw = await secure.get(KEY).catch(() => null);
    if (revision !== generation || !raw) return;
    try {
      const info = JSON.parse(raw) as SwitchBack;
      if (info.target_id === id) { set({ info }); return; }
    } catch { /* Discard incompatible recovery data. */ }
    await clearRecovery();
  },
}));

let generation = 0;
export function clearRecovery() {
  generation++;
  useSwitchBack.setState({ info: null });
  return secure.del(KEY).catch(() => secure.del(KEY));
}
