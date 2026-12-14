import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../state/session';
import { chatStories, stillLive, type Story } from './api';

/**
 * Stories on every profile photo, like WhatsApp: a ring when the person has a live story
 * (red when there is one I have not seen, grey when all are seen), and a tap opens them.
 * Uses the same cached list as the stories strip, so it costs no extra request.
 */
export function useLiveStories(): Story[] {
  const me = useSession((s) => s.profile?.id ?? '');
  const q = useQuery({ queryKey: ['hug-chat', me, 'stories'], enabled: !!me, queryFn: chatStories, refetchInterval: 30_000, staleTime: 15_000 });
  return (q.data ?? []).filter(stillLive);
}

/** 'new' = a story I have not seen, 'seen' = only seen ones, null = no live story. */
export function useStoryState(personId?: string | null): 'new' | 'seen' | null {
  const stories = useLiveStories();
  if (!personId) return null;
  // Like the website: stories of people I muted show no ring.
  const own = stories.filter((s) => s.author_id === personId && !s.muted);
  if (!own.length) return null;
  return own.some((s) => !s.seen) ? 'new' : 'seen';
}

/** Which person's stories are open in the app-wide viewer (StoryHost). */
export const useStoryOpen = create<{ author: string | null; open: (author: string) => void; close: () => void }>((set) => ({
  author: null,
  open: (author) => set({ author }),
  close: () => set({ author: null }),
}));

/**
 * Wraps a profile photo: when the person has a live story, a tap opens it (the photo's own
 * press, like opening the profile, is used only when there is no story).
 */
export function StoryTap({ personId, name, children }: { personId?: string | null; name?: string; children: ReactNode }) {
  const { t } = useTranslation();
  const state = useStoryState(personId);
  const open = useStoryOpen((s) => s.open);
  if (!state || !personId) return <>{children}</>;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('View the story of {{name}}', { name: name ?? '' })} onPress={() => open(personId)} hitSlop={4}>{children}</Pressable>;
}
