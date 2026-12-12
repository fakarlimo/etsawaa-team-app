import i18n from '../../portal/lib/i18n';
import { router, type Href } from 'expo-router';
import { command } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';

/** Marks a notification read and opens its page (app paths mirror the website paths). */
export function openNotification(n: Row) {
  if (!n.read_at) void command('read_notifications', { id: n.id }).catch(() => undefined);
  const href = String(n.href || '/notifications');
  const path = href.startsWith('http') ? new URL(href).pathname + new URL(href).search : href;
  router.push((path === '/' ? '/(tabs)' : path) as Href);
}

const COUNT_BODY: Record<string, string> = {
  'Approve the cycle ratings so salaries can be fixed': '{{count}} people are waiting for cycle rating approval.',
  'The work cycle ends soon': '{{count}} attendance days are not recorded yet.',
  'Salaries are not fixed for payment yet': '{{count}} salaries are not fixed yet.',
};
/** Body text of a notification, same rule as the website. */
export const noteBody = (n: Row): string =>
  !n.body ? '' : COUNT_BODY[n.title] ? i18n.t(COUNT_BODY[n.title], { count: Number(n.body) }) : i18n.t(String(n.body));
