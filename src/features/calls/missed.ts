import Storage from 'expo-sqlite/kv-store';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import i18n from '../../portal/lib/i18n';
import { command, supabase } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { callsNative, staysAwake } from '../../../modules/etsawaa-calls';
import { noteBody } from '../notifications/open';

const KEY = 'missed-calls';
const SHOWN = 'missed-calls-shown';

async function unseen(me: string): Promise<Row[]> {
  const { data, error } = await supabase.from('notifications').select('id,title,body,href,created_at')
    .eq('recipient_id', me).eq('kind', 'missed_call').is('read_at', null).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return data as Row[];
}

/** Missed calls not looked at yet: the number on the calls icon. */
export const useMissedCalls = (me: string) => useQuery({ queryKey: [KEY, me], enabled: !!me, queryFn: () => unseen(me), refetchInterval: 60_000 }).data ?? [];
export const refreshMissed = (qc: QueryClient) => void qc.invalidateQueries({ queryKey: [KEY] });

/** The call history is open: they count as seen. */
export async function missedSeen(qc: QueryClient, rows: Row[]) {
  callsNative?.clearMissed?.();
  await Promise.all(rows.map((n) => command('read_notifications', { id: n.id }).catch(() => undefined)));
  refreshMissed(qc);
  await qc.invalidateQueries({ queryKey: ['notes'] });
}

const shown = (): string[] => { try { return JSON.parse(Storage.getItemSync(SHOWN) || '[]'); } catch { return []; } };
const remember = (id: string) => Storage.setItemSync(SHOWN, JSON.stringify([id, ...shown()].slice(0, 100)));

/** Put a missed call in the phone's notifications, once. Version 3.9.0 and older cannot do it while the app is on the screen. */
export function showMissed(n: Row, inFront: boolean) {
  const id = String(n.id);
  if (shown().includes(id)) return;
  const title = i18n.t(String(n.title ?? ''));
  if (callsNative?.showMissed) callsNative.showMissed(id, title, noteBody(n));
  else if (!inFront && staysAwake && callsNative?.showNotice) callsNative.showNotice(id, title, noteBody(n));
  else return;
  remember(id);
}

/**
 * iPhone, leaving the app: iOS drops a notification that arrives while the app is on the screen, so a call
 * missed there, or while the app was closed, is put in the phone's notifications now.
 */
export async function showMissedLater(me: string) {
  if (!staysAwake) return;
  const day = Date.now() - 24 * 3600_000;
  for (const n of (await unseen(me).catch(() => [] as Row[])).reverse()) if (Date.parse(n.created_at) > day) showMissed(n, false);
}
