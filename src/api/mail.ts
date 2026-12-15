import { privateDirectory } from '../state/private-files';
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

let generation = 0;
let refreshing: Promise<string | null> | null = null;
async function accessToken(): Promise<string | null> {
  const start = generation;
  const [tok, exp] = await Promise.all([secure.get(K.access), secure.get(K.exp)]);
  if (start !== generation) return null;
  if (tok && exp && Number(exp) - Date.now() > 60_000) return tok;
  return refreshOnce();
}
function refreshOnce() {
  const start = generation;
  if (!refreshing) refreshing = refresh(start).finally(() => { if (start === generation) refreshing = null; });
  return refreshing;
}

async function refresh(start: number): Promise<string | null> {
  const rt = await secure.get(K.refresh);
  if (!rt || start !== generation) return null;
  try {
    const b = await raw('auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) });
    if (start !== generation) return null;
    await save(b);
    return start === generation ? b.accessToken : null;
  } catch (e) {
    if (start === generation && e instanceof MailError && e.status === 401) await revoke();
    return null;
  }
}

async function save(b: { accessToken: string; refreshToken: string; expiresAt: number }) {
  await Promise.all([secure.set(K.access, b.accessToken), secure.set(K.refresh, b.refreshToken), secure.set(K.exp, String(b.expiresAt))]);
}
async function clear() {
  generation++;
  refreshing = null;
  await Promise.all(Object.values(K).map((k) => secure.del(k)));
}
async function revoke() {
  onRevoked?.();
  await clear();
}

/** Authenticated call; one retry after a refresh on 401. */
export async function mailApi<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const start = generation;
  let tok = await accessToken();
  if (!tok) throw new MailError('NO_SESSION', 'Not signed in', 401);
  try {
    const response = await raw(path, { ...init, token: tok });
    if (start !== generation) throw new MailError('NO_SESSION', 'Not signed in', 401);
    return response;
  } catch (e) {
    if (start !== generation) throw e;
    if (e instanceof MailError && e.code === 'ACCOUNT_REVOKED') { await revoke(); throw e; }
    if (e instanceof MailError && e.status === 401) {
      tok = await refreshOnce();
      if (!tok || start !== generation) throw e;
      try {
        const response = await raw(path, { ...init, token: tok });
        if (start !== generation) throw e;
        return response;
      } catch (retry) {
        if (start === generation && retry instanceof MailError && retry.status === 401) await revoke();
        throw retry;
      }
    }
    throw e;
  }
}

export const mail = {
  /** A bare name gets @etsawaa.com added by the server. */
  async login(email: string, password: string, deviceName: string) {
    const b = await raw('auth/login', { method: 'POST', body: JSON.stringify({ email, password, deviceName }) });
    generation++;
    refreshing = null;
    await save(b);
    await secure.set(K.email, b.account.email);
    return b as { account: MailAccount; mailboxes: unknown[]; pushConfigured: boolean };
  },
  async logout() {
    const tok = await secure.get(K.access).catch(() => null);
    await clear();
    if (tok) await raw('auth/logout', { method: 'POST', token: tok }).catch(() => undefined);
  },
  /** Keep the new tokens the server returns after a password change. */
  adoptTokens: (b: { accessToken: string; refreshToken: string; expiresAt: number }) => save(b),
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
    const directory = privateDirectory();
    const tok = await accessToken();
    const { File } = await import('expo-file-system');
    const { fetch: efetch } = await import('expo/fetch');
    const res = await efetch(`${BASE}/attachments/${encodeURIComponent(blobId)}?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`, { headers: { Authorization: `Bearer ${tok}` } });
    if (!res.ok) throw new MailError('DOWNLOAD_FAILED', 'Download failed', res.status);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const file = new File(directory(), `${Date.now()}-${name.replace(/[\\/:*?"<>|]/g, '_')}`);
    file.write(bytes);
    return file.uri;
  },
  settings: () => mailApi('settings'),
  /** Saved signatures (made on the web): items, defaultId, auto, own photo. */
  signatures: () => mailApi('signatures'),
  /** Hug profile photos of staff: { email: url }. */
  photos: () => mailApi('photos'),
  saveProfile: (p: unknown) => mailApi('settings/profile', { method: 'POST', body: JSON.stringify(p) }),
  savePassword: (p: unknown) => mailApi('settings/password', { method: 'POST', body: JSON.stringify(p) }),
  saveVacation: (p: unknown) => mailApi('settings/vacation', { method: 'POST', body: JSON.stringify(p) }),
  registerDevice: (fcmToken: string) => mailApi('devices', { method: 'POST', body: JSON.stringify({ fcmToken }) }),
  unregisterDevice: () => mailApi('devices', { method: 'DELETE' }),
};
