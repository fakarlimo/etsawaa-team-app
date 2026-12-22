import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../state/session';
import { mail } from '../../api/mail';

export type Addr = { name: string | null; email: string };
export type Mailbox = { id: string; name: string; role: string | null; parentId: string | null; totalEmails: number; unreadEmails: number; sortOrder: number; color?: string };
export type ListItem = {
  id: string; threadId: string; mailboxIds: Record<string, boolean>; keywords: Record<string, boolean>;
  from: Addr[] | null; to: Addr[] | null; subject: string | null; preview: string; receivedAt: string; hasAttachment: boolean;
};
export type Attachment = { blobId: string; name: string; type: string; size: number };
export type FullMessage = ListItem & {
  cc: Addr[]; bcc: Addr[]; replyTo: Addr[]; textBody: string; html: string; editableHtml: string; blockedImages: boolean; showImages: boolean;
  headerMessageId: string; inReplyTo: string; references: string[]; attachments: Attachment[];
};
export type MailSettings = {
  email: string; displayName: string; signature: string;
  vacation: { enabled: boolean; subject: string; body: string; fromDate: string; untilDate: string };
  mailSetup: { username: string; imapHost: string; imapPort: number; imapSecurity: string; smtpHost: string; smtpPort: number; smtpSecurity: string };
};

export const GROUP_COLORS: Record<string, string> = {
  slate: '#526071', red: '#b91c1c', orange: '#b45309', olive: '#75700a', green: '#28734b',
  teal: '#0f766e', blue: '#245bb5', indigo: '#5146ac', violet: '#793fa7', rose: '#aa3563',
};

/** Order and icons of the system folders, same as the webmail. */
export const ROLE_ICON: Record<string, string> = { inbox: 'inbox', drafts: 'file-pen', sent: 'send', archive: 'archive', junk: 'shield-alert', trash: 'trash' };
export const ROLE_LABEL: Record<string, string> = { inbox: 'mail.inbox', drafts: 'mail.drafts', sent: 'mail.sent', archive: 'mail.archive', junk: 'mail.junk', trash: 'mail.trash' };

const useMailboxOwner = () => useSession((s) => s.mailEmail);
export const useMailboxes = () => useQuery({
  queryKey: ['mail', 'boxes', useMailboxOwner()],
  queryFn: async () => (await mail.mailboxes()).mailboxes as Mailbox[],
  staleTime: 20_000,
  refetchInterval: 60_000,
});

export const PAGE = 40;
export function useMessages(params: { mailboxId?: string; q?: string; filter?: string }) {
  return useInfiniteQuery({
    queryKey: ['mail', 'list', useMailboxOwner(), params],
    enabled: !!params.mailboxId || !!params.q,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const r = await mail.messages({ mailboxId: params.mailboxId, q: params.q || undefined, filter: params.filter, allMail: params.q ? 1 : undefined, position: pageParam, limit: PAGE });
      return r as { items: ListItem[]; total: number; position: number };
    },
    getNextPageParam: (last) => (last.position + last.items.length < last.total ? last.position + last.items.length : undefined),
    staleTime: 15_000,
    refetchInterval: 45_000,
  });
}

export const useMessage = (id: string, showImages = false) => useQuery({
  queryKey: ['mail', 'msg', useMailboxOwner(), id, showImages],
  queryFn: async () => (await mail.message(id, showImages)).message as FullMessage,
  staleTime: 5 * 60_000,
});

export const useMailSettings = () => useQuery({ queryKey: ['mail', 'settings', useMailboxOwner()], queryFn: () => mail.settings() as Promise<MailSettings> });
export const useDirectory = () => useQuery({
  queryKey: ['mail', 'directory', useMailboxOwner()], staleTime: 10 * 60_000,
  queryFn: async () => ((await mail.directory()).people ?? []) as { name: string; email: string }[],
});

export type MailSignature = {
  id: string; name: string; mode: 'text' | 'calligraphy' | 'image'; imageAbsoluteUrl?: string | null; imageWidth?: number | null;
  details?: string | null; showPhoto?: boolean; align: 'left' | 'center' | 'right'; html?: string;
};
export type MailSignatures = { items: MailSignature[]; defaultId: string | null; auto: boolean; photo: string | null };
export const useMailSignatures = () => useQuery({
  queryKey: ['mail', 'signatures', useMailboxOwner()], staleTime: 5 * 60_000,
  queryFn: async () => { const r = await mail.signatures(); return { items: r.items ?? [], defaultId: r.defaultId ?? null, auto: !!r.auto, photo: r.photo ?? null } as MailSignatures; },
});
/** Hug photos by email (lower case), for avatars in mail. */
export function useMailPhotos() {
  const q = useQuery({ queryKey: ['mail', 'photos'], staleTime: 10 * 60_000, queryFn: async () => ((await mail.photos()).photos ?? {}) as Record<string, string> });
  const map = q.data ?? {};
  return (email?: string | null) => (email ? map[email.toLowerCase()] ?? map[email] : undefined);
}

export function useMailRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['mail'] });
}

export const senderOf = (m: { from: Addr[] | null }) => m.from?.[0]?.name || m.from?.[0]?.email || '';
export const isUnread = (m: { keywords: Record<string, boolean> }) => !m.keywords?.$seen;
export const isStarred = (m: { keywords: Record<string, boolean> }) => !!m.keywords?.$flagged;

/** Time for a list row: hour today, day name this week, else short date. */
export function mailTime(iso: string, lang: string) {
  const d = new Date(iso);
  const now = new Date();
  const locale = lang === 'ar' ? 'ar-EG' : 'en-GB';
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' });
  const diff = (now.getTime() - d.getTime()) / 86400000;
  if (diff < 6) return d.toLocaleDateString(locale, { weekday: 'long' });
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

export const sizeText = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
