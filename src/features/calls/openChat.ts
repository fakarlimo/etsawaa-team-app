import { router, useNavigationContainerRef, usePathname, type Href } from 'expo-router';
import { toast } from '../../ui/Overlays';
import i18n from '../../portal/lib/i18n';
import { chatDirect, chatError } from '../chats/api';

type Route = { name: string; params?: object; state?: { routes: Route[] } };
/** The page under the call screen. */
function underCall(routes: Route[] = []): Route | null {
  const i = routes.findIndex((r) => r.name === 'call');
  if (i >= 0) return routes[i - 1] ?? null;
  for (const r of routes) { const found = underCall(r.state?.routes); if (found) return found; }
  return null;
}

/** Open a chat during a call. The call screen leaves and the call goes on in the green bar. */
export function useOpenChat() {
  const nav = useNavigationContainerRef();
  const pathname = usePathname();
  const open = (chat: string) => {
    if (pathname === `/chats/${chat}`) return;
    if (pathname !== '/call') { router.push(`/chats/${chat}` as Href); return; }
    const under = underCall(nav.isReady() ? (nav.getRootState() as unknown as { routes: Route[] }).routes : []);
    // The call was started from this very chat: go back to it instead of opening it twice.
    if (under?.name === 'chats/[id]/index' && (under.params as { id?: string } | undefined)?.id === chat) router.back();
    else router.replace(`/chats/${chat}` as Href);
  };
  return {
    open,
    withPerson: (id: string) => chatDirect(id).then(open).catch((e) => toast(i18n.t(chatError(e)))),
  };
}
