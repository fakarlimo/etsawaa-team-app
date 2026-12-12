import { secure } from '../state/storage';

/**
 * Etsawaa Mail mobile API (Stalwart behind the webmail): https://mail.etsawaa.com/api/mobile/v1
 * Separate account from Hug. Access token refreshes itself; ACCOUNT_REVOKED (password changed)
 * signs the mail account out so the user logs in again.
 */
const BASE = 'https://mail.etsawaa.com/api/mobile/v1';
const K = { access: 'mail.access', refresh: 'mail.refresh', exp: 'mail.exp', email: 'mail.email' };

export type MailAccount = { email: string; name: string | null; signature: string };
export class MailError extends Error { constructor(public code: string, msg: string, public status: number) { super(msg); } }

let onRevoked: (() => void) | null = null;
export const setMailRevokedHandler = (fn: () => void) => { onRevoked = fn; };

async function raw(path: string, init: RequestInit & { token?: string } = {}) {
  const res = await fetch(`${BASE}/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok === false) throw new MailError(body.code ?? 'REQUEST_FAILED', body.error ?? 'Request failed', res.status);
  return body;
}

let refreshing: Promise<string | null> | null = null;
async function accessToken(): Promise<string | null> {
  const [tok, exp] = await Promise.all([secure.get(K.access), secure.get(K.exp)]);
  if (tok && exp && Date.parse(exp) - Date.now() > 60_000) return tok;
  if (!refreshing) refreshing = refresh().finally(() => { refreshing = null; });
  return refreshing;
}

async function refresh(): Promise<string | null> {
  const rt = await secure.get(K.refresh);
  if (!rt) return null;
  try {
    const b = await raw('auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) });
    await save(b);
    return b.accessToken;
  } catch (e) {
    if (e instanceof MailError && e.status === 401) { await clear(); onRevoked?.(); }
    return null;
  }
}

async function save(b: { accessToken: string; refreshToken: string; expiresAt: string }) {
  await Promise.all([secure.set(K.access, b.accessToken), secure.set(K.refresh, b.refreshToken), secure.set(K.exp, String(b.expiresAt))]);
}
async function clear() { await Promise.all(Object.values(K).map((k) => secure.del(k))); }

/** Authenticated call; one retry after a refresh on 401. */
export async function mailApi<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  let tok = await accessToken();
  if (!tok) throw new MailError('NO_SESSION', 'Not signed in', 401);
  try {
    return await raw(path, { ...init, token: tok });
  } catch (e) {
    if (e instanceof MailError && e.code === 'ACCOUNT_REVOKED') { await clear(); onRevoked?.(); throw e; }
    if (e instanceof MailError && e.status === 401) {
      tok = await refresh();
      if (!tok) throw e;
      return raw(path, { ...init, token: tok });
    }
    throw e;
  }
}

export const mail = {
  /** A bare name gets @etsawaa.com added by the server. */
  async login(email: string, password: string, deviceName: string) {
    const b = await raw('auth/login', { method: 'POST', body: JSON.stringify({ email, password, deviceName }) });
    await save(b);
    await secure.set(K.email, b.account.email);
    return b as { account: MailAccount; mailboxes: unknown[]; pushConfigured: boolean };
  },
  async logout() {
    const tok = await secure.get(K.access);
    await raw('auth/logout', { method: 'POST', token: tok ?? undefined }).catch(() => undefined);
    await clear();
  },
  /** Keep the new tokens the server returns after a password change. */
  adoptTokens: (b: { accessToken: string; refreshToken: string; expiresAt: string }) => save(b),
  signedInEmail: () => secure.get(K.email),
  hasSession: async () => !!(await secure.get(K.refresh)),
  bootstrap: () => mailApi('bootstrap'),
  mailboxes: () => mailApi('mailboxes'),
  groupColors: () => mailApi('groups/colors'),
  /** mailboxId, q, filter (unread|starred|attachments), allMail=1, position, limit */
  messages: (q: Record<string, string | number | undefined>) => mailApi(`messages?${new URLSearchParams(Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))}`),
  message: (id: string, showImages = false) => mailApi(`messages/${encodeURIComponent(id)}${showImages ? '?showImages=1' : ''}`),
  sync: (body: unknown) => mailApi('sync', { method: 'POST', body: JSON.stringify(body) }),
  /** seen | unread | flag | unflag | trash | spam | notspam | move (targetMailboxId) | destroy */
  action: (action: string, ids: string[], targetMailboxId?: string) => mailApi('messages/actions', { method: 'POST', body: JSON.stringify({ action, ids, targetMailboxId }) }),
  send: (msg: unknown) => mailApi('messages/send', { method: 'POST', body: JSON.stringify(msg) }),
  saveDraft: (d: unknown) => mailApi('drafts', { method: 'POST', body: JSON.stringify(d) }),
  directory: () => mailApi('directory'),
  /** intent: create | edit | delete; delete moves the group's messages back to the inbox. */
  group: (body: { intent: 'create' | 'edit' | 'delete'; id?: string; name?: string; color?: string }) => mailApi('groups', { method: 'POST', body: JSON.stringify(body) }),
  deleteDraft: (id: string) => mailApi(`drafts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  /** Upload a local file (uri) as an attachment, max 25 MB. */
  async upload(uri: string, name: string, type: string) {
    const tok = await accessToken();
    const { File } = await import('expo-file-system');
    const { fetch: efetch } = await import('expo/fetch');
    const res = await efetch(`${BASE}/attachments/upload?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': type || 'application/octet-stream' }, body: new File(uri) });
    const b = await res.json().catch(() => ({}));
    if (!res.ok || b.ok === false) throw new MailError(b.code ?? 'UPLOAD_FAILED', b.error ?? 'Upload failed', res.status);
    return b.attachment as { blobId: string; name: string; type: string; size: number };
  },
  /** Download an attachment to the cache folder and return its local uri. */
  async download(blobId: string, name: string, type: string) {
    const tok = await accessToken();
    const { File, Paths } = await import('expo-file-system');
    const { fetch: efetch } = await import('expo/fetch');
    const res = await efetch(`${BASE}/attachments/${encodeURIComponent(blobId)}?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`, { headers: { Authorization: `Bearer ${tok}` } });
    if (!res.ok) throw new MailError('DOWNLOAD_FAILED', 'Download failed', res.status);
    const file = new File(Paths.cache, `${Date.now()}-${name.replace(/[\\/:*?"<>|]/g, '_')}`);
    file.write(new Uint8Array(await res.arrayBuffer()));
    return file.uri;
  },
  settings: () => mailApi('settings'),
  saveProfile: (p: unknown) => mailApi('settings/profile', { method: 'POST', body: JSON.stringify(p) }),
  savePassword: (p: unknown) => mailApi('settings/password', { method: 'POST', body: JSON.stringify(p) }),
  saveVacation: (p: unknown) => mailApi('settings/vacation', { method: 'POST', body: JSON.stringify(p) }),
  registerDevice: (fcmToken: string) => mailApi('devices', { method: 'POST', body: JSON.stringify({ fcmToken }) }),
  unregisterDevice: () => mailApi('devices', { method: 'DELETE' }),
};
