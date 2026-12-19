import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { errorText, rpc, useTeamDirectory } from '../../portal/lib/api';
import { PersonAvatar } from '../team/parts';
import { reactionMeta, REACTIONS, summarizeReactions, tapReaction, type Reaction, type ReactionRow } from '../../portal/lib/team';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Sheet, toast } from '../../ui/Overlays';
import { Icon, Row as HRow, Txt } from '../../ui/primitives';
import { AnimatedEmoji } from '../chats/reactions';

const Emoji = ({ r, size }: { r: Reaction; size: number }) => <AnimatedEmoji code={reactionMeta[r].code} emoji={reactionMeta[r].emoji} size={size} />;

/**
 * Post and comment reactions (the website's six emoji). A tap likes or removes my reaction;
 * a long press opens the picker. One reaction per person.
 */
export function PostReactions({ kind, itemId, reactions, mine, onChanged, compact }: {
  kind: 'post' | 'comment'; itemId: string; reactions: ReactionRow[]; mine: string | null; onChanged: () => void; compact?: boolean;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [picker, setPicker] = useState(false);
  const [who, setWho] = useState(false);
  const [local, setLocal] = useState<{ mine: Reaction | null; at: number } | null>(null);
  const current = (local ? local.mine : (mine as Reaction | null)) ?? null;
  const summary = summarizeReactions(reactions);
  // Website dcd80b4: each person's photo in the reactions list, from the team directory.
  const directory = useTeamDirectory();
  const photoOf = (id: string) => (directory.data ?? []).find((p) => p.id === id)?.avatar_path ?? null;
  const send = (next: Reaction | null, chosen: Reaction) => {
    setPicker(false);
    setLocal({ mine: next, at: Date.now() });
    void Haptics.selectionAsync();
    void rpc('team_react', { p_kind: kind, p_id: itemId, p_reaction: chosen })
      .then(() => { onChanged(); setTimeout(() => setLocal(null), 1500); })
      .catch((e) => { setLocal(null); toast(errorText(e)); });
  };
  const label = current ? t(reactionMeta[current].label) : t('Like');
  return (
    <View style={{ gap: 6 }}>
      <HRow gap={compact ? 10 : 8}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} delayLongPress={300}
          onPress={() => send(tapReaction(current), current ?? 'like')} onLongPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setPicker(true); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: compact ? 2 : 6, paddingHorizontal: compact ? 0 : 10, borderRadius: 12, backgroundColor: compact ? 'transparent' : current ? c.blueSoft : c.cardAlt }}>
          {current ? <Animated.View key={`${current}-${local?.at ?? 0}`} entering={local ? ZoomIn.springify().damping(9) : undefined}><Emoji r={current} size={compact ? 16 : 20} /></Animated.View>
            : <Icon name="thumbs-up" size={compact ? 14 : 17} color={c.inkMuted} />}
          <Txt v={compact ? 'xs' : 'small'} color={current ? c.blue : c.inkMuted} style={{ fontFamily: font.bold }}>{label}</Txt>
        </Pressable>
        {summary.total ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('{{count}} reactions', { count: summary.total })} onPress={() => setWho(true)}>
            <HRow gap={2}>
              {summary.top.slice(0, 3).map(([r]) => <Emoji key={r} r={r} size={compact ? 14 : 17} />)}
              <Txt v="xs" color={c.inkMuted}> {summary.total}</Txt>
            </HRow>
          </Pressable>
        ) : null}
      </HRow>
      {picker ? (
        <Animated.View entering={ZoomIn.duration(160)} style={{ flexDirection: 'row', alignSelf: 'flex-start', gap: 4, padding: 6, borderRadius: 26, backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
          shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4 }}>
          {REACTIONS.map((r) => (
            <Pressable key={r} accessibilityLabel={t(reactionMeta[r].label)} onPress={() => send(current === r ? null : r, r)}
              style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: current === r ? c.blueSoft : 'transparent' }}>
              <Emoji r={r} size={30} />
            </Pressable>
          ))}
          <Pressable accessibilityLabel={t('Close')} onPress={() => setPicker(false)} style={{ width: 30, alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={16} color={c.inkMuted} /></Pressable>
        </Animated.View>
      ) : null}
      <Sheet visible={who} onClose={() => setWho(false)} title={t('{{count}} reactions', { count: summary.total })}>
        {reactions.map((r) => (
          <HRow key={r.profile_id} gap={10}>
            <PersonAvatar person={{ full_name: r.full_name, avatar_path: photoOf(r.profile_id) }} size={36} />
            {REACTIONS.includes(r.reaction as Reaction) ? <Emoji r={r.reaction as Reaction} size={22} /> : null}
            <Txt v="body" style={{ flex: 1 }}>{r.full_name}</Txt>
          </HRow>
        ))}
      </Sheet>
    </View>
  );
}
