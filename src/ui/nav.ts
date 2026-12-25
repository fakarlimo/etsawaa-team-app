import { router, type Href } from 'expo-router';

/** The five bottom-bar pages. */
const TABS = new Set(['/', '/chats', '/merchants', '/mail', '/account']);

/**
 * Open an app path. Bottom-bar pages use navigate, so the tabs already open are reused: pushing one from a
 * page above the tabs (Menu, Notifications, Dashboard) put a second copy of the tabs on the stack, and its
 * second live chat subscription crashed the app. Every other page is pushed as usual.
 */
export function openPath(href: string) {
  const [path, query] = href.split('?');
  const clean = path.replace(/\/+$/, '') || '/';
  // Missed-call notifications link to the website's calls view.
  if (clean === '/chats' && /(^|&)view=calls(&|$)/.test(query ?? '')) { router.push('/calls?tab=history' as Href); return; }
  if (clean === '/profile' || TABS.has(clean)) {
    const tab = clean === '/profile' ? '/account' : clean === '/' ? '' : clean;
    router.navigate(`/(tabs)${tab}${query ? `?${query}` : ''}` as Href);
    return;
  }
  router.push(href as Href);
}
