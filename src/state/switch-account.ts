import { create } from 'zustand';
import { hug } from '../api/hug';
import { serverCommand } from '../portal/lib/api';
import { secure } from './storage';
import { useSession } from './session';

/**
 * "Switch to this account": an administrator opens an employee's account.
 * The administrator's own session stays on this phone (encrypted) so the
 * bar at the bottom can bring them back. Nothing signs the employee out.
 */
const KEY = 'etsawaa_switch_back';
export type SwitchBack = { access_token: string; refresh_token: string; admin_name: string; target_name: string };

export const useSwitchBack = create<{ info: SwitchBack | null; load: () => Promise<void> }>((set) => ({
  info: null,
  async load() {
    try { const raw = await secure.get(KEY); set({ info: raw ? (JSON.parse(raw) as SwitchBack) : null }); } catch { set({ info: null }); }
  },
}));

export async function switchToAccount(targetId: string, targetName: string, adminName: string) {
  const { data } = await hug.auth.getSession();
  if (!data.session) throw new Error('NOT_ALLOWED');
  const { session } = await serverCommand<{ session: { access_token: string; refresh_token: string } }>('switch_account', { id: targetId });
  const back: SwitchBack = { access_token: data.session.access_token, refresh_token: data.session.refresh_token, admin_name: adminName, target_name: targetName };
  await secure.set(KEY, JSON.stringify(back));
  const { error } = await hug.auth.setSession(session);
  if (error) {
    await secure.del(KEY);
    await hug.auth.setSession({ access_token: back.access_token, refresh_token: back.refresh_token });
    throw new Error('SWITCH_FAILED');
  }
  useSwitchBack.setState({ info: back });
  await useSession.getState().loadHug();
}

export async function switchBack() {
  const back = useSwitchBack.getState().info;
  if (!back) return;
  await secure.del(KEY);
  useSwitchBack.setState({ info: null });
  const { error } = await hug.auth.setSession({ access_token: back.access_token, refresh_token: back.refresh_token });
  if (error) await hug.auth.signOut({ scope: 'local' });
  await useSession.getState().loadHug();
}
