import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSession } from '../state/session';
import { useTheme } from '../theme/ThemeProvider';
import { Screen } from '../ui/Screen';
import { Button, Card, Row as HRow, Txt } from '../ui/primitives';
import { Note, ToggleRow } from '../ui/controls';
import { Picker } from '../ui/Picker';
import { toast } from '../ui/Overlays';
import { audienceChoices, chatError, chatPersonal, chatPrivacy, chatPrivacySave, timerChoices, type ChatPrivacy } from '../features/chats/api';
import { ChatAvatar, PeoplePicker, useChatPeople } from '../features/chats/parts';

const everyone = [['all', 'Everyone on Hug'], ['team', 'My team']] as const;

/** Chat privacy and blocked colleagues, like the website's chat settings. */
export default function ChatPrivacyPage() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const me = useSession((s) => s.profile?.id ?? '');
  const privacy = useQuery({ queryKey: ['hug-chat', me, 'privacy'], enabled: !!me, queryFn: () => chatPrivacy(me) });
  const people = useChatPeople(me);
  const [settings, setSettings] = useState<ChatPrivacy>();
  const [busy, setBusy] = useState(false);
  const data = settings ?? privacy.data?.settings;
  const patch = <K extends keyof ChatPrivacy>(k: K, v: ChatPrivacy[K]) => { if (data) setSettings({ ...data, [k]: v }); };
  const fields = [
    ['last_seen', 'Who can see my last seen and online status', [...everyone, ['nobody', 'Nobody']]],
    ['profile_photo', 'Who can see my profile photo', everyone],
    ['who_can_message', 'Who can message me', everyone],
    ['who_can_add_to_groups', 'Who can add me to groups', everyone],
    ['story_audience', 'Default story audience', audienceChoices],
  ] as const;
  return (
    <Screen title={t('Chat privacy')} loading={privacy.isPending}
      footer={<Button title={t('Save')} style={{ flex: 1 }} disabled={!settings || busy} onPress={async () => {
        if (!data) return; setBusy(true);
        const { user_id: _u, last_seen_at: _l, ...editable } = data;
        try { await chatPrivacySave(editable); await privacy.refetch(); setSettings(undefined); toast(t('Saved successfully')); } catch (e) { toast(t(chatError(e))); } finally { setBusy(false); }
      }} />}>
      {data ? <Card>
        {fields.map(([k, label, options]) => <Picker key={k} label={t(label)} value={String(data[k])} onChange={(v) => patch(k, v as never)} options={options.map(([v, n]) => ({ value: v, label: t(n) }))} />)}
        {data.story_audience === 'except' || data.story_audience === 'only' ? <PeoplePicker people={people} ids={data.story_audience === 'except' ? data.story_except : data.story_only} onChange={(ids) => patch(data.story_audience === 'except' ? 'story_except' : 'story_only', ids)} /> : null}
        <Picker label={t('Default message timer')} value={String(data.default_disappearing_seconds ?? '')} onChange={(v) => patch('default_disappearing_seconds', Number(v) || null)} options={timerChoices.map(([v, l]) => ({ value: v, label: t(l) }))} />
        <ToggleRow label={t('Read receipts')} sub={t('Turn off read receipts to hide them in both directions.')} value={data.read_receipts} onChange={(v) => patch('read_receipts', v)} />
      </Card> : null}
      <Card>
        <Txt v="h3">{t('Blocked colleagues')}</Txt>
        {!privacy.data?.blocks.length ? <Txt v="small" color={c.inkMuted}>{t('No blocked colleagues')}</Txt> : null}
        {(privacy.data?.blocks ?? []).map((id) => {
          const p = people.find((x) => x.user_id === id);
          return <HRow key={id}><ChatAvatar person={p} size={36} /><Txt v="body" style={{ flex: 1 }}>{p?.full_name || t('Group member')}</Txt>
            <Button small kind="soft" title={t('Unblock colleague')} onPress={() => void chatPersonal(id, 'block', false).then(() => privacy.refetch()).catch((e) => toast(t(chatError(e))))} /></HRow>;
        })}
      </Card>
      <View><Note icon="shield-check">{t('Messages are encrypted. Administrators cannot read them. Only someone with full (root) access to the server itself could in theory reach the keys.')}</Note></View>
    </Screen>
  );
}
