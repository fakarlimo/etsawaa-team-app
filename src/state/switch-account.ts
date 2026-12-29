import { clearRecovery, KEY, useSwitchBack, type SwitchBack } from './recovery';
export { useSwitchBack } from './recovery';
import { hug } from '../api/hug';
import { serverCommand } from '../portal/lib/api';
import { secure } from './storage';
import { isAdminRole, hugDone, useSession } from './session';

/**
 * Where the app opens once the other account is ready. While accounts change nobody is signed in for a
 * moment, so the pages close and the welcome screen shows; it alone opens the next page. When this file's
 * callers opened it as well, a finished "Signed in" screen stayed underneath and Back led to it for good.
 */
let landing: { id: string; page: 'home' | 'users' } | null = null;
export function takeLanding(id?: string) {
  const found = landing;
  if (!found || found.id !== id) return null;
  landing = null;
  return found.page;
}

/**
 * "Switch to this account": an administrator opens an employee's account.
 * The administrator's own session stays on this phone (encrypted) so the
 * bar at the bottom can bring them back. Nothing signs the employee out.
 */
export async function switchToAccount(targetId: string, targetName: string, adminName: string) {
  const { data } = await hug.auth.getSession();
  if (!data.session || data.session.user.id !== useSession.getState().profile?.id || !isAdminRole(useSession.getState().profile?.role) || !hugDone(useSession.getState())) throw new Error('NOT_ALLOWED');
  const { session } = await serverCommand<{ session: { access_token: string; refresh_token: string } }>('switch_account', { id: targetId });
  if (data.session.user.id !== useSession.getState().profile?.id || !useSession.getState().mailIn) throw new Error('NOT_ALLOWED');
  const back: SwitchBack = { access_token: data.session.access_token, refresh_token: data.session.refresh_token, admin_name: adminName, target_id: targetId, target_name: targetName };
  await secure.set(KEY, JSON.stringify(back));
  if (data.session.user.id !== useSession.getState().profile?.id || !useSession.getState().mailIn) {
    await clearRecovery();
    throw new Error('NOT_ALLOWED');
  }
  const { data: switched, error } = await hug.auth.setSession(session);
  if (error || switched.user?.id !== targetId) {
    await clearRecovery();
    await hug.auth.setSession({ access_token: back.access_token, refresh_token: back.refresh_token });
    throw new Error('SWITCH_FAILED');
  }
  useSwitchBack.setState({ info: back });
  landing = { id: targetId, page: 'home' };
  await useSession.getState().loadHug();
}

export async function switchBack() {
  const back = useSwitchBack.getState().info;
  if (!back || back.target_id !== useSession.getState().profile?.id) return;
  if ((await hug.auth.getSession()).data.session?.user.id !== back.target_id || back !== useSwitchBack.getState().info) return;
  await clearRecovery();
  const { data, error } = await hug.auth.setSession({ access_token: back.access_token, refresh_token: back.refresh_token });
  if (data.user) landing = { id: data.user.id, page: 'users' };
  if (error) await hug.auth.signOut({ scope: 'local' });
  await useSession.getState().loadHug();
}
