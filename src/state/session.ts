import { create } from 'zustand';
import { hug } from '../api/hug';
import { mail, setMailRevokedHandler } from '../api/mail';
import { isAdminRole as portalIsAdmin, type Profile, type Role } from '../portal/lib/domain';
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

export const useSession = create<Session>((set, get) => ({
  ready: false, mailIn: false, mailEmail: null, mailName: null,
  hugSession: false, profile: null, profileError: '', aal2: false, security: null,
  async load() {
    const [mailIn, mailEmail] = await Promise.all([mail.hasSession(), mail.signedInEmail()]);
    set({ mailIn, mailEmail });
    await get().loadHug().catch(() => undefined);
    set({ ready: true });
  },
  async loadHug() {
    const { data: { session } } = await hug.auth.getSession();
    if (!session) { set({ hugSession: false, profile: null, aal2: false, security: null }); return; }
    const { data, error } = await hug.from('profiles').select('*').eq('id', session.user.id).single();
    if (error || !data?.active) {
      set({ hugSession: true, profile: null, profileError: 'Your account has not been provisioned. Contact your administrator.' });
      return;
    }
    const { data: level } = await hug.auth.mfa.getAuthenticatorAssuranceLevel();
    let security: SecurityStatus | null = null;
    if (portalIsAdmin(data.role)) security = await rpc<SecurityStatus>('security_status', {}).catch(() => null);
    set({ hugSession: true, profile: data as Profile, profileError: '', aal2: level?.currentLevel === 'aal2', security });
  },
  setMail: (email, name = null) => set({ mailIn: !!email, mailEmail: email, mailName: name }),
  async signOutHug() {
    await hug.auth.signOut().catch(() => undefined);
    set({ hugSession: false, profile: null, aal2: false, security: null });
  },
  async signOutAll() {
    await Promise.allSettled([mail.logout(), hug.auth.signOut()]);
    set({ mailIn: false, mailEmail: null, mailName: null, hugSession: false, profile: null, aal2: false, security: null });
  },
}));

setMailRevokedHandler(() => useSession.getState().setMail(null));

export const isAdminRole = (r?: Role | null) => portalIsAdmin(r);
export const useProfile = () => useSession((s) => s.profile);
export const useIsAdmin = () => useSession((s) => portalIsAdmin(s.profile?.role));
