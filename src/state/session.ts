import { resetFiles } from './private-files';
import { clearRecovery } from './recovery';
import { create } from 'zustand';
import { hug } from '../api/hug';
import { mail, setMailRevokedHandler } from '../api/mail';
import { isAdminRole as portalIsAdmin, type Profile, type Role } from '../portal/lib/domain';
import { unregisterPush } from '../features/calls/push';
import { rpc } from '../portal/lib/api';

export type { Role };
export type SecurityStatus = { has_question: boolean; has_factor?: boolean; active_since?: string | null };

type Session = {
  ready: boolean;
  mailIn: boolean;
  mailEmail: string | null;
  mailName: string | null;
  /** Hug password accepted (a Supabase session exists). */
  hugSession: boolean;
  profile: Profile | null;
  profileError: string;
  aal2: boolean;
  security: SecurityStatus | null;
  load: () => Promise<void>;
  loadHug: () => Promise<void>;
  setMail: (email: string | null, name?: string | null) => void;
  signOutHug: () => Promise<void>;
  signOutAll: () => Promise<void>;
};

/** Admins and sales managers must finish two-step sign-in and the recovery question. */
export const needsMfa = (s: Pick<Session, 'profile' | 'aal2' | 'security'>) =>
  !!s.profile && portalIsAdmin(s.profile.role) && (!s.aal2 || !s.security?.has_question || !s.security?.has_factor);

/** Hug is "done" when the profile is loaded and any required two-step check passed. */
export const hugDone = (s: Pick<Session, 'hugSession' | 'profile' | 'aal2' | 'security'>) => s.hugSession && !!s.profile && !needsMfa(s);

let revision = 0;
const signedOut = { hugSession: false, profile: null, profileError: '', aal2: false, security: null };
export const useSession = create<Session>((set, get) => ({
  ready: false, mailIn: false, mailEmail: null, mailName: null,
  hugSession: false, profile: null, profileError: '', aal2: false, security: null,
  async load() {
    resetFiles('');
    const [mailIn, mailEmail] = await Promise.all([mail.hasSession(), mail.signedInEmail()]);
    if (!mailIn) await clearRecovery();
    set({ mailIn, mailEmail });
    await get().loadHug().catch(() => undefined);
    set({ ready: true });
  },
  async loadHug() {
    const request = ++revision;
    const { data: { session } } = await hug.auth.getSession();
    if (request !== revision) return;
    if (!session) { set(signedOut); await clearRecovery(); return; }
    if (get().profile && get().profile?.id !== session.user.id) set(signedOut);
    const { data, error } = await hug.from('profiles').select('*').eq('id', session.user.id).single();
    if (request !== revision) return;
    if (error || !data?.active) {
      set({ hugSession: true, profile: null, profileError: 'profileUnavailable' });
      return;
    }
    const { data: level } = await hug.auth.mfa.getAuthenticatorAssuranceLevel();
    let security: SecurityStatus | null = null;
    if (portalIsAdmin(data.role)) security = await rpc<SecurityStatus>('security_status', {}).catch(() => null);
    if (request !== revision) return;
    set({ hugSession: true, profile: data as Profile, profileError: '', aal2: level?.currentLevel === 'aal2', security });
  },
  setMail: (email, name = null) => {
    if (!email || email !== get().mailEmail) void clearRecovery();
    set({ mailIn: !!email, mailEmail: email, mailName: name });
  },
  async signOutHug() {
    await unregisterPush().catch(() => undefined);
    revision++;
    set(signedOut);
    await Promise.allSettled([clearRecovery(), hug.auth.signOut({ scope: 'local' })]);
  },
  async signOutAll() {
    await unregisterPush().catch(() => undefined);
    revision++;
    set({ ...signedOut, mailIn: false, mailEmail: null, mailName: null });
    await Promise.allSettled([clearRecovery(), mail.logout(), hug.auth.signOut({ scope: 'local' })]);
  },
}));

useSession.subscribe((next, previous) => {
  if (next.profile?.id !== previous.profile?.id || next.mailEmail !== previous.mailEmail || next.mailIn !== previous.mailIn) {
    resetFiles(next.profile && next.mailIn ? next.profile.id : '');
  }
});

hug.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') {
    revision++;
    useSession.setState(signedOut);
    void clearRecovery();
  } else if (session && useSession.getState().profile && session.user.id !== useSession.getState().profile?.id) {
    revision++;
    useSession.setState(signedOut);
  }
});

setMailRevokedHandler(() => useSession.getState().setMail(null));

export const isAdminRole = (r?: Role | null) => portalIsAdmin(r);
export const useProfile = () => useSession((s) => s.profile);
export const useIsAdmin = () => useSession((s) => portalIsAdmin(s.profile?.role));
